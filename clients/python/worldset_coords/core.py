"""
World coordinates for Fantasy Map Builder world sets, read straight from the files.

World coordinates are meters, x east and y north of the world origin: the
``world-origin`` point object in the world's root map, or that map's centre. A world
whose root map wraps east-west repeats in x: positions are continuous, and lookups from
a world point accept any x. The algorithm is specified in docs/coordinates.md of the Fantasy Map Builder repository.

@mirrors frontend/src/utils/worldCoords.ts (and worldSurface.ts / worldSetUtils.ts /
hexGeometry.ts for the geometry it uses, and planCoords.ts for floor plans). The shared test suite in
clients/conformance checks that this and the other implementations agree.
"""

from __future__ import annotations

import array
import json
import math
import re
import sys
from dataclasses import dataclass, field, replace
from pathlib import Path
from typing import Any, Dict, List, Optional, Tuple, Union

WORLD_ORIGIN_TYPE = "world-origin"
REGION_TYPE = "region"
WORLD_SET_SUFFIX = ".worldset.json"
WORLD_HEIGHTS_DIR = "world_heights"
CHANCE_PROPERTY = "chance"
GROUP_PROPERTY = "group"
LOCATION_GROUPS_PROPERTY = "locationGroups"
FLOORPLANS_DIR = "floorplans"
FLOORPLAN_SUFFIX = ".floorplan.json"
FLOORPLAN_PROPERTY = "floorplan"
MIRROR_PROPERTY = "mirror"
#: From one level's floor to the next, in meters, when a floor plan doesn't say
DEFAULT_STORY = 3.0
_LEVEL_RE = re.compile(r"^(.+)@(-?\d{1,3})$")
#: Object types the editor gives other meanings: never prop locations.
_NOT_LOCATION_TYPES = frozenset(("spot height", "water", WORLD_ORIGIN_TYPE, "contour", "ceiling", "ceiling (open)"))

_METERS_PER_FOOT = 0.3048
_FEET_PER_MILE = 5280
_WHOLE_CELL_TOLERANCE = 1e-9
_MIN_WRAP_WIDTH = 4

#: Scale preset id -> (meters per cell in metric, feet per cell in imperial). Only
#: needed for map files without a ``metersPerUnit`` property (saved by older editors).
#: A copy of the editor's frontend/src/data/mapScales.json; the tests check they match.
SCALES: Dict[str, Tuple[float, float]] = {
    "room": (1, 2),
    "battle": (2, 5),
    "dungeon": (5, 10),
    "site": (10, 30),
    "town": (50, 150),
    "city": (250, _FEET_PER_MILE / 8),
    "local": (1e3, _FEET_PER_MILE),
    "province": (5e3, _FEET_PER_MILE * 6),
    "kingdom": (25e3, _FEET_PER_MILE * 30),
    "continent": (100e3, _FEET_PER_MILE * 100),
    "world": (500e3, _FEET_PER_MILE * 500),
}

Point = Tuple[float, float]


# ---------------------------------------------------------------------------
# One map: its grid geometry
# ---------------------------------------------------------------------------

def _trunc_half(n: float) -> int:
    """C++ integer halving (toward zero), as Tiled computes its hex parameters."""
    return int(n / 2)


class MapGeometry:
    """A map's grid: cell <-> pixel, and its cell space (one unit per cell, both axes)."""

    def __init__(self, data: dict) -> None:
        self.width = int(data["width"])
        self.height = int(data["height"])
        self.tilewidth = float(data["tilewidth"])
        self.tileheight = float(data["tileheight"])
        self.hexagonal = data.get("orientation") == "hexagonal"
        if self.hexagonal:
            self.stagger_x = (data.get("staggeraxis") or "x") == "x"
            self.stagger_even = data.get("staggerindex") == "even"
            side = int(data.get("hexsidelength") or 0)
            self.side_x = side if self.stagger_x else 0
            self.side_y = 0 if self.stagger_x else side
            self.offset_x = _trunc_half(self.tilewidth - self.side_x)
            self.offset_y = _trunc_half(self.tileheight - self.side_y)
            self.column_width = self.offset_x + self.side_x
            self.row_height = self.offset_y + self.side_y
            self.hex_width = self.column_width + self.offset_x
            self.hex_height = self.row_height + self.offset_y
            c00 = self.hex_centre(0, 0)
            self._ox, self._oy = c00
            self._px = (self.hex_centre(1, 0)[0] - c00[0]) or 1
            self._py = (self.hex_centre(0, 1)[1] - c00[1]) or 1
        else:
            self._px, self._py = self.tilewidth, self.tileheight
            self._ox, self._oy = self.tilewidth / 2, self.tileheight / 2

    @property
    def pitch(self) -> float:
        """Pixels from one cell to the next: the mean of across and down (on a hex map they differ)."""
        return (abs(self._px) + abs(self._py)) / 2

    def _plan_unit(self, size: float) -> Point:
        """
        Plan meters per unit of cell space, across and down, on a floor plan's level with cells of
        ``size`` meters. A hex level has one scale both ways, so its hexes keep their shape.
        """
        return (size * abs(self._px) / self.pitch, size * abs(self._py) / self.pitch) if self.hexagonal else (size, size)

    # Hex layout (Tiled's HexagonalRenderer)
    def _staggered(self, i: int) -> bool:
        return ((i & 1) == 1) != self.stagger_even

    def _hex_top_left(self, col: int, row: int) -> Point:
        if self.stagger_x:
            return (col * self.column_width,
                    row * (self.hex_height + self.side_y) + (self.row_height if self._staggered(col) else 0))
        return (col * (self.hex_width + self.side_x) + (self.column_width if self._staggered(row) else 0),
                row * self.row_height)

    def hex_centre(self, col: int, row: int) -> Point:
        x, y = self._hex_top_left(col, row)
        return (x + self.hex_width / 2, y + self.hex_height / 2)

    # Cell space
    def pixel_to_cell_space(self, x: float, y: float) -> Point:
        return (0.5 + (x - self._ox) / self._px, 0.5 + (y - self._oy) / self._py)

    def cell_space_to_pixel(self, u: float, v: float) -> Point:
        return (self._ox + (u - 0.5) * self._px, self._oy + (v - 0.5) * self._py)

    def cell_centre(self, col: int, row: int) -> Point:
        """Centre of cell (col, row), in map pixels."""
        if self.hexagonal:
            return self.hex_centre(col, row)
        return self.cell_space_to_pixel(col + 0.5, row + 0.5)

    def pixel_size(self) -> Point:
        """The map's extent in pixels, from (0, 0)."""
        if not self.hexagonal:
            return (self.width * self.tilewidth, self.height * self.tileheight)
        if self.stagger_x:
            return (self.width * self.column_width + self.offset_x,
                    self.height * (self.hex_height + self.side_y) + (self.row_height if self.width > 1 else 0))
        return (self.width * (self.hex_width + self.side_x) + (self.column_width if self.height > 1 else 0),
                self.height * self.row_height + self.offset_y)

    def can_wrap(self) -> bool:
        """Whether the grid can meet itself east-west: flat-topped hexes need an even width."""
        return self.width >= _MIN_WRAP_WIDTH and not (self.hexagonal and self.stagger_x and self.width % 2)

    def pixel_to_cell(self, x: float, y: float, wrap: bool = False) -> Optional[Tuple[int, int]]:
        """
        The cell holding a pixel (hex: the nearest centre), or None off the map. With
        ``wrap`` the columns continue round the world.
        """
        u, v = self.pixel_to_cell_space(x, y)
        if not self.hexagonal:
            col, row = math.floor(u), math.floor(v)
            if wrap:
                col %= self.width
            return (col, row) if 0 <= col < self.width and 0 <= row < self.height else None
        best, best_d = None, math.inf
        for col in range(math.floor(u) - 1, math.floor(u) + 2):
            for row in range(math.floor(v) - 1, math.floor(v) + 2):
                if not 0 <= row < self.height or not (wrap or 0 <= col < self.width):
                    continue
                cx, cy = self.hex_centre(col, row)
                d = (cx - x) ** 2 + (cy - y) ** 2
                if d < best_d - 1e-9:
                    best, best_d = (col % self.width, row), d
        if best is None or math.sqrt(best_d) > max(self.hex_width, self.hex_height) / 2:
            return None
        return best


# ---------------------------------------------------------------------------
# Placement of a child map on its parent
# ---------------------------------------------------------------------------

def _ceil_cells(x: float) -> int:
    nearest = math.floor(x + 0.5)
    if abs(x - nearest) <= _WHOLE_CELL_TOLERANCE * max(1.0, abs(x)):
        return int(nearest)
    return math.ceil(x)


def child_top_left(child_w: int, child_h: int, child_mpu: float, parent_mpu: float,
                   anchor: dict, offset: Optional[dict]) -> Point:
    """Top-left of a child map's cell space, in its parent's cell space."""
    fp_cols = _ceil_cells((child_w * child_mpu) / parent_mpu)
    fp_rows = _ceil_cells((child_h * child_mpu) / parent_mpu)
    col, row = int(anchor["col"]), int(anchor["row"])
    col_min, col_max = col - fp_cols // 2, col + (fp_cols - 1) // 2
    row_min, row_max = row - fp_rows // 2, row + (fp_rows - 1) // 2
    width = (child_w * child_mpu) / parent_mpu
    height = (child_h * child_mpu) / parent_mpu
    cu = (col_min + col_max + 1) / 2 + float((offset or {}).get("x") or 0)
    cv = (row_min + row_max + 1) / 2 + float((offset or {}).get("y") or 0)
    return (cu - width / 2, cv - height / 2)


# ---------------------------------------------------------------------------
# World set
# ---------------------------------------------------------------------------

@dataclass(frozen=True)
class MapFrame:
    """Where a placed map sits in its world: enough to convert any of its points."""
    name: str
    root: str
    meters_per_cell: float
    #: The map's cell-space origin, meters east / south of the root's cell-space origin
    bx: float
    by: float
    #: The world origin, the same way
    ox: float
    oy: float
    #: Meters once round the world when its root map wraps east-west, else None
    circumference: Optional[float] = None


@dataclass(frozen=True)
class MapAtPoint:
    """A map covering a world point, and where the point is on it (pixels)."""
    name: str
    z: int
    meters_per_cell: float
    pixel: Point


def wrap_delta(start: float, end: float, circumference: Optional[float]) -> float:
    """
    Meters east from one world x to another, the short way round a world that wraps
    (negative: west): at least minus half the circumference, less than half of it.
    """
    d = end - start
    return d - circumference * math.floor(d / circumference + 0.5) if circumference else d


@dataclass(frozen=True)
class WorldHeights:
    """
    A world's height raster, as the editor's server builds it (``world_heights/<root>.r32``
    and ``.json``): the ground in meters on a regular grid. Sample (i, j) is at world
    (west + (i + 0.5) * spacing_x, north - (j + 0.5) * spacing_y).
    """
    root: str
    cols: int
    rows: int
    west: float
    north: float
    spacing_x: float
    spacing_y: float
    #: Whether x repeats every cols * spacing_x meters (the root wraps east-west)
    wraps_x: bool
    #: Heights in meters, row-major from the north-west
    values: Tuple[float, ...]

    def height_at(self, x: float, y: float) -> Optional[float]:
        """
        Ground height (meters) at world point (x, y): bilinear between the samples around
        it, holding the edge value past the outer ones. None off the raster; a world that
        wraps continues round.
        """
        east = self.west + self.cols * self.spacing_x
        south = self.north - self.rows * self.spacing_y
        if y > self.north or y < south or (not self.wraps_x and not self.west <= x <= east):
            return None
        fx = (x - self.west) / self.spacing_x - 0.5
        fx = fx % self.cols if self.wraps_x else min(max(fx, 0.0), self.cols - 1)
        fy = min(max((self.north - y) / self.spacing_y - 0.5, 0.0), self.rows - 1)
        c0, r0 = math.floor(fx), math.floor(fy)
        tx, ty = fx - c0, fy - r0
        c1 = (c0 + 1) % self.cols if self.wraps_x else min(c0 + 1, self.cols - 1)
        r1 = min(r0 + 1, self.rows - 1)
        v = self.values
        n = self.cols
        return ((v[r0 * n + c0] * (1 - tx) + v[r0 * n + c1] * tx) * (1 - ty)
                + (v[r1 * n + c0] * (1 - tx) + v[r1 * n + c1] * tx) * ty)


@dataclass(frozen=True)
class Region:
    """A named region holding a spot: its name (as written) and the map it's drawn on."""
    name: str
    map: str
    id: int


def region_key(name: str) -> str:
    """A region name as compared: trimmed, lower case."""
    return name.strip().lower()


def _inside(points: List[Point], x: float, y: float) -> bool:
    """Even-odd rule: whether (x, y) is inside the closed shape."""
    inside = False
    j = len(points) - 1
    for i in range(len(points)):
        (ax, ay), (bx, by) = points[i], points[j]
        if (ay > y) != (by > y) and x < ((bx - ax) * (y - ay)) / (by - ay) + ax:
            inside = not inside
        j = i
    return inside


def _shape_holds(points: List[Point], x: float, y: float, period: float) -> bool:
    """Whether the shape holds (x, y); with a period, also a whole number of turns either way."""
    if not period:
        return _inside(points, x, y)
    x0 = min(p[0] for p in points)
    x1 = max(p[0] for p in points)
    k = math.ceil((x0 - x) / period)
    while x + k * period <= x1:
        if _inside(points, x + k * period, y):
            return True
        k += 1
    return False


def _area(points: List[Point]) -> float:
    a = 0.0
    j = len(points) - 1
    for i in range(len(points)):
        a += (points[j][0] + points[i][0]) * (points[j][1] - points[i][1])
        j = i
    return abs(a) / 2


# ---------------------------------------------------------------------------
# Prop locations: spots a game may fill (a door, a chest, a spawn point)
# ---------------------------------------------------------------------------

@dataclass(frozen=True)
class Location:
    """
    A prop location: a spot where a game may put something. ``kind`` is the object's type as
    written (compare it without regard to case; empty: a plain point). ``x``, ``y`` are its
    centre in map pixels, ``world`` the same in world meters (None if the map isn't placed).
    ``facing``: degrees clockwise from up the map (north), 0-360. ``footprint``: width across
    the facing and length along it, in meters (None for a point, or a map without a scale);
    ``footprint_px`` the same in map pixels. ``chance``: how likely it's used, 0-1. ``group``:
    the group it's chosen with ('' for none). ``properties``: its other custom properties.
    """
    id: int
    map: str
    layer: str
    name: str
    kind: str
    x: float
    y: float
    world: Optional[Point]
    facing: float
    footprint: Optional[Tuple[float, float]]
    footprint_px: Optional[Tuple[float, float]]
    chance: float
    group: str
    properties: Dict[str, Any]


@dataclass(frozen=True)
class GroupRule:
    """
    How many of a group's locations are used: between ``min`` and ``max``; or, when ``together``
    is a chance (0-1), all of them with that chance, else none (``min`` and ``max`` are None).
    """
    min: Optional[int] = None
    max: Optional[int] = None
    together: Optional[float] = None

    def __post_init__(self) -> None:
        counts = (self.min, self.max)
        if (None in counts) if self.together is None else counts != (None, None):
            raise ValueError("A GroupRule takes min and max, or together")


#: A group with no rule of its own uses exactly one of its locations.
DEFAULT_GROUP_RULE = GroupRule(1, 1)


def _first_prop(obj: dict, name: str):
    for p in obj.get("properties") or []:
        if isinstance(p, dict) and p.get("name") == name:
            return p.get("value")
    return None


def _is_number(v: Any) -> bool:
    return isinstance(v, (int, float)) and not isinstance(v, bool) and math.isfinite(v)


def _object_kind(obj: dict) -> str:
    kind = obj.get("type")
    if kind is None:
        kind = obj.get("class")
    return kind if isinstance(kind, str) else ""


def is_location(obj: dict) -> bool:
    """
    Whether a map object is a prop location: a point, or a rectangle with an area, that the
    editor gives no other meaning (not a spot height, water body, world origin, contour or
    ceiling; not a polygon, line, ellipse, tile or text).
    """
    if _object_kind(obj) in _NOT_LOCATION_TYPES:
        return False
    if obj.get("polygon") is not None or obj.get("polyline") is not None or obj.get("ellipse") or "gid" in obj or "text" in obj:
        return False
    w, h = float(obj.get("width") or 0), float(obj.get("height") or 0)
    return bool(obj.get("point")) or (w == 0 and h == 0) or (w > 0 and h > 0)


def read_group_rules(map_data: dict) -> Dict[str, GroupRule]:
    """A map's group rules (its ``locationGroups`` property); damaged ones are left out."""
    raw = _first_prop(map_data, LOCATION_GROUPS_PROPERTY)
    if not isinstance(raw, str):
        return {}
    try:
        parsed = json.loads(raw)
    except ValueError:
        return {}
    if not isinstance(parsed, dict):
        return {}
    out: Dict[str, GroupRule] = {}
    for name, rule in parsed.items():
        if not isinstance(rule, dict):
            continue
        together = rule.get("together")
        if _is_number(together):
            out[name] = GroupRule(together=min(1.0, max(0.0, float(together))))
            continue
        lo, hi = rule.get("min"), rule.get("max")
        if _is_number(lo) and _is_number(hi) and lo >= 0 and hi >= lo:
            out[name] = GroupRule(math.floor(lo), math.floor(hi))
    return out


def fnv1a32(text: str) -> int:
    """32-bit FNV-1a hash of a text's UTF-8 bytes."""
    h = 0x811C9DC5
    for byte in text.encode("utf-8"):
        h = ((h ^ byte) * 0x01000193) & 0xFFFFFFFF
    return h


class Mulberry32:
    """The default chooser's random numbers: Mulberry32, ``next()`` in [0, 1)."""

    def __init__(self, seed: int) -> None:
        self.state = seed & 0xFFFFFFFF

    def next(self) -> float:
        m = 0xFFFFFFFF
        self.state = (self.state + 0x6D2B79F5) & m
        t = self.state
        t = ((t ^ (t >> 15)) * (t | 1)) & m
        t ^= (t + ((t ^ (t >> 7)) * (t | 61))) & m
        return ((t ^ (t >> 14)) & m) / 4294967296


def location_random(seed: Union[str, int], map_name: str) -> Mulberry32:
    """The random numbers for one map's choice: seeded from ``<seed>/<map name>``."""
    return Mulberry32(fnv1a32(f"{seed}/{map_name}"))


def choose_among(locations: List[Location], rules: Dict[str, GroupRule], seed: Union[str, int],
                 map_name: str) -> List[Location]:
    """
    The default chooser on any list of locations (e.g. one a game has filtered) and group
    rules: which of them a game uses, the same for the same seed in every client and in the
    editor (see "The default chooser" in docs/file-format.md). ``seed``: text, or a whole
    number (as its decimal digits). ``map_name`` seeds the numbers with the seed. Returns the
    used ones in ID order. It's a new roller's first roll; for more rolls of one seed, use a
    LocationRoller.
    """
    return _roll_with(location_random(seed, map_name), locations, rules)


class LocationRoller:
    """
    Rolls from one seed: each call for a map gives that map's next roll, carrying on from where
    its last one stopped, so the same floor plan used for thirty houses gets thirty
    furnishings. Each map has its own numbers, so rolls of other maps in between change
    nothing. The first roll of a map is ``choose_among`` / ``choose_locations`` with the seed.
    Results repeat when the rolls for each map come in the same order.
    """

    def __init__(self, seed: Union[str, int], world_set: Optional["WorldSet"] = None) -> None:
        self.seed = seed
        self.world_set = world_set
        self._streams: Dict[str, Mulberry32] = {}

    def choose_among(self, locations: List[Location], rules: Dict[str, GroupRule], map_name: str) -> List[Location]:
        """The next roll of map ``map_name``, over ``locations`` (any list, e.g. one a game filtered)."""
        rnd = self._streams.get(map_name)
        if rnd is None:
            rnd = self._streams[map_name] = location_random(self.seed, map_name)
        return _roll_with(rnd, locations, rules)

    def choose_locations(self, map_name: str) -> List[Location]:
        """The next roll of a map of the world set the roller came from (WorldSet.location_roller)."""
        if self.world_set is None:
            raise ValueError("This roller has no world set: use choose_among, or WorldSet.location_roller")
        return self.choose_among(self.world_set.locations(map_name), self.world_set.group_rules(map_name), map_name)


def _roll_with(rnd: Mulberry32, locations: List[Location], rules: Dict[str, GroupRule]) -> List[Location]:
    """One roll, drawing from ``rnd``: the locations used, in ID order."""
    ordered = sorted(locations, key=lambda l: l.id)
    used = set()
    groups: Dict[str, List[Location]] = {}
    for loc in ordered:
        if loc.group:
            groups.setdefault(loc.group, []).append(loc)
        elif rnd.next() < loc.chance:
            used.add(loc.id)
    for group, members in groups.items():
        left = [l for l in members if l.chance > 0]
        rule = rules.get(group, DEFAULT_GROUP_RULE)
        if rule.together is not None:
            if rnd.next() < rule.together:
                used.update(l.id for l in left)
            continue
        lo, hi = min(rule.min, len(left)), min(rule.max, len(left))
        count = lo + math.floor(rnd.next() * (hi - lo + 1))
        for _ in range(count):
            total = 0.0
            for l in left:
                total += l.chance
            target = rnd.next() * total
            run, pick = 0.0, len(left) - 1
            for i, l in enumerate(left):
                run += l.chance
                if target < run:
                    pick = i
                    break
            used.add(left.pop(pick).id)
    return [l for l in ordered if l.id in used]


# ---------------------------------------------------------------------------
# Floor plans: buildings drawn once and placed on maps as copies
# ---------------------------------------------------------------------------

@dataclass(frozen=True)
class OutlinePiece:
    """One piece of a floor plan's outline, in plan meters: its outer ring and any courtyards."""
    outer: List[Point]
    holes: List[List[Point]] = field(default_factory=list)


@dataclass(frozen=True)
class FloorPlan:
    """
    A floor plan of the world set's library. ``levels``: z -> label ('' for none), 0 the ground
    floor. ``outline``: level 0's filled cells in plan meters (east, north of the centre of level
    0), largest piece first; empty when level 0 is. ``type``: a shape type ('' for none).
    ``heights``: z -> meters from that level's floor to the next one's (``story``, the plan's usual,
    unless the level has its own). ``floors``: z -> meters from the ground the building stands on
    (``WorldSet.ground_point``) up to that level's floor: 0 for level 0, negative below ground.
    """
    name: str
    type: str
    levels: Dict[int, str]
    outline: List[OutlinePiece]
    story: float = DEFAULT_STORY
    heights: Dict[int, float] = field(default_factory=dict)
    floors: Dict[int, float] = field(default_factory=dict)


@dataclass(frozen=True)
class PlanCopy:
    """
    A copy of a floor plan on a map. ``name`` is the building's own ('' when it goes by its
    plan's). ``x``, ``y``: the plan's origin (the centre of level 0) in map pixels; ``world`` the
    same in world meters (None if the map isn't placed). ``mirror``: flipped left to right, before
    turning. ``rotation``: degrees clockwise, 0-360. ``seed``: the copy's own (``<map>#<id>``), the
    same however many other copies there are. ``properties``: its other custom properties.
    """
    id: int
    map: str
    layer: str
    name: str
    plan: str
    x: float
    y: float
    world: Optional[Point]
    mirror: bool
    rotation: float
    seed: str
    properties: Dict[str, Any]
    #: Its object's own corners in plan meters, for when the plan is missing
    _corners: List[Point] = field(default_factory=list, repr=False, compare=False)

    def facing_in_world(self, facing: float) -> float:
        """A direction on the plan (degrees clockwise from north), as it is in the world."""
        return ((-facing if self.mirror else facing) + self.rotation) % 360


@dataclass(frozen=True)
class CopyAtPoint:
    """A copy holding a world point, and where the point is on its plan (plan meters)."""
    copy: PlanCopy
    plan_point: Point


def level_name(plan: str, z: int) -> str:
    """The name of a floor plan's level, as the methods that take a map's name know it: ``House A@0``."""
    return f"{plan}@{z}"


def _prop(data: dict, name: str):
    for p in data.get("properties") or []:
        if isinstance(p, dict) and p.get("name") == name:
            return p.get("value")
    return data.get(name)


class WorldSet:
    """
    A world set folder (``<name>.worldset.json`` plus ``maps/*.tmj``). Maps are read
    when first needed. Coordinates are meters, x east and y north of the world origin.
    """

    def __init__(self, folder: Path, data: dict) -> None:
        self.folder = folder
        self.data = data
        self.name: str = data.get("name") or folder.name
        units = data.get("units")
        self.units: str = units if units in ("metric", "imperial") else "metric"
        self.nodes: List[dict] = [n for n in data.get("nodes") or [] if isinstance(n, dict)]
        self._by_name = {n.get("mapName"): n for n in self.nodes}
        self._maps: Dict[str, Optional[dict]] = {}
        self._geometry: Dict[str, MapGeometry] = {}
        self._heights: Dict[str, Optional[WorldHeights]] = {}
        self._plans: Dict[str, Optional[FloorPlan]] = {}
        self._copies: Dict[str, List[PlanCopy]] = {}

    @classmethod
    def load(cls, path: Union[str, Path]) -> "WorldSet":
        """Open a world set from its folder or its ``.worldset.json`` file."""
        path = Path(path)
        if path.is_dir():
            files = sorted(path.glob(f"*{WORLD_SET_SUFFIX}"))
            if not files:
                raise FileNotFoundError(f"No {WORLD_SET_SUFFIX} file in {path}")
            path = files[0]
        return cls(path.parent, json.loads(path.read_text(encoding="utf-8")))

    # Maps
    def map_data(self, name: str) -> Optional[dict]:
        """The TMJ JSON of a map, or of a floor plan's level (``House A@0``); None if there's no such file."""
        if name not in self._maps:
            level = _LEVEL_RE.match(name)
            path = (self.folder / FLOORPLANS_DIR / level[1] / "levels" / f"{int(level[2])}.tmj" if level
                    else self.folder / "maps" / f"{name}.tmj")
            self._maps[name] = json.loads(path.read_text(encoding="utf-8")) if path.is_file() else None
        return self._maps[name]

    def geometry(self, name: str) -> Optional[MapGeometry]:
        if name not in self._geometry:
            data = self.map_data(name)
            if data is None:
                return None
            self._geometry[name] = MapGeometry(data)
        return self._geometry[name]

    def cell_size(self, name: str) -> Optional[float]:
        """A map's cell size in meters: its ``metersPerUnit``, else its scale preset."""
        data = self.map_data(name)
        if data is None:
            return None
        mpu = _prop(data, "metersPerUnit")
        if isinstance(mpu, (int, float)) and not isinstance(mpu, bool) and math.isfinite(mpu) and mpu > 0:
            return float(mpu)
        scale = _prop(data, "scale")
        preset = SCALES.get(scale) if isinstance(scale, str) else None
        if preset is None:
            return None
        units = _prop(data, "units")
        if units not in ("metric", "imperial"):
            units = self.units
        return preset[1] * _METERS_PER_FOOT if units == "imperial" else float(preset[0])

    @property
    def roots(self) -> List[str]:
        """Maps with no parent: each is the root of its own world (frame of coordinates)."""
        return [n["mapName"] for n in self.nodes if n.get("parentMapName") is None]

    def origin_pixel(self, name: str) -> Optional[Point]:
        """A map's world origin in its pixels: its ``world-origin`` point object, else its centre."""
        data, geo = self.map_data(name), self.geometry(name)
        if data is None or geo is None:
            return None
        for layer in data.get("layers") or []:
            if not isinstance(layer, dict) or layer.get("type") != "objectgroup":
                continue
            for obj in layer.get("objects") or []:
                if isinstance(obj, dict) and obj.get("type", obj.get("class")) == WORLD_ORIGIN_TYPE:
                    return (float(obj.get("x", 0)), float(obj.get("y", 0)))
        return geo.cell_space_to_pixel(geo.width / 2, geo.height / 2)

    # Frames
    def frame(self, name: str) -> Optional[MapFrame]:
        """Where a placed map sits in its world; None if it isn't placed (or can't be)."""
        node = self._by_name.get(name)
        geo, mpu = self.geometry(name), self.cell_size(name)
        if node is None or geo is None or mpu is None:
            return None
        bx = by = 0.0
        child_geo, child_mpu = geo, mpu
        seen = {name}
        while node.get("parentMapName") is not None:
            parent = node["parentMapName"]
            parent_node = self._by_name.get(parent)
            parent_geo, parent_mpu = self.geometry(parent), self.cell_size(parent)
            if (not node.get("parentAnchor") or parent_node is None or parent_geo is None
                    or parent_mpu is None or parent in seen):
                return None
            seen.add(parent)
            left, top = child_top_left(child_geo.width, child_geo.height, child_mpu, parent_mpu,
                                       node["parentAnchor"], node.get("parentOffset"))
            bx += left * parent_mpu
            by += top * parent_mpu
            child_geo, child_mpu, node = parent_geo, parent_mpu, parent_node
        root = node["mapName"]
        ou, ov = child_geo.pixel_to_cell_space(*self.origin_pixel(root))
        return MapFrame(name, root, mpu, bx, by, ou * child_mpu, ov * child_mpu, self.world_width(root))

    def world_width(self, root: str) -> Optional[float]:
        """Meters once round the world of a root map that wraps east-west, else None."""
        data, geo, mpu = self.map_data(root), self.geometry(root), self.cell_size(root)
        if data is None or geo is None or mpu is None:
            return None
        return geo.width * mpu if _prop(data, "wrapX") is True and geo.can_wrap() else None

    def wrap_delta(self, root: str, start: float, end: float) -> float:
        """Meters east from world x ``start`` to ``end``, the short way round (negative: west)."""
        return wrap_delta(start, end, self.world_width(root))

    def _nearest_turn(self, f: MapFrame, x: float) -> float:
        """On a wrapped world, the same place's x on the turn nearest the middle of the map."""
        if not f.circumference:
            return x
        r = self.world_rect(f.name)
        assert r is not None
        middle = (r["west"] + r["east"]) / 2
        return middle + wrap_delta(middle, x, f.circumference)

    # Conversions
    def pixel_to_world(self, name: str, x: float, y: float) -> Optional[Point]:
        """A map pixel -> world meters (x east, y north)."""
        f, geo = self.frame(name), self.geometry(name)
        if f is None or geo is None:
            return None
        u, v = geo.pixel_to_cell_space(x, y)
        return (f.bx + u * f.meters_per_cell - f.ox, f.oy - (f.by + v * f.meters_per_cell))

    def cell_to_world(self, name: str, col: int, row: int) -> Optional[Point]:
        """The centre of a map cell -> world meters."""
        geo = self.geometry(name)
        return None if geo is None else self.pixel_to_world(name, *geo.cell_centre(col, row))

    def world_to_pixel(self, name: str, x: float, y: float) -> Optional[Point]:
        """
        World meters -> a map pixel (which may lie off the map). On a wrapped world any x
        does; the pixel is the one nearest the middle of the map.
        """
        f, geo = self.frame(name), self.geometry(name)
        if f is None or geo is None:
            return None
        u = (self._nearest_turn(f, x) + f.ox - f.bx) / f.meters_per_cell
        v = (f.oy - y - f.by) / f.meters_per_cell
        return geo.cell_space_to_pixel(u, v)

    def world_to_cell(self, name: str, x: float, y: float) -> Optional[Tuple[int, int]]:
        """World meters -> the map cell there, or None when it's off the map."""
        f, p, geo = self.frame(name), self.world_to_pixel(name, x, y), self.geometry(name)
        if f is None or p is None or geo is None:
            return None
        return geo.pixel_to_cell(*p, wrap=f.circumference is not None and f.name == f.root)

    def world_rect(self, name: str) -> Optional[Dict[str, float]]:
        """A map's extent in world meters: west, east, south, north."""
        geo = self.geometry(name)
        a = self.pixel_to_world(name, 0, 0)
        if geo is None or a is None:
            return None
        b = self.pixel_to_world(name, *geo.pixel_size())
        assert b is not None
        return {"west": min(a[0], b[0]), "east": max(a[0], b[0]), "south": min(a[1], b[1]), "north": max(a[1], b[1])}

    def maps_at(self, root: str, x: float, y: float) -> List[MapAtPoint]:
        """
        Maps of ``root``'s world covering world point (x, y): most detailed (smallest cells)
        first; among equals, ground level (Z = 0) before other levels, then by name.
        """
        found = []
        for node in self.nodes:
            name = node.get("mapName")
            f = self.frame(name)
            if f is None or f.root != root:
                continue
            r = self.world_rect(name)
            if r is None or not (r["west"] <= self._nearest_turn(f, x) <= r["east"] and r["south"] <= y <= r["north"]):
                continue
            pixel = self.world_to_pixel(name, x, y)
            assert pixel is not None
            found.append(MapAtPoint(name, int(node.get("z") or 0), f.meters_per_cell, pixel))
        found.sort(key=lambda m: (m.meters_per_cell, m.z != 0, m.name))
        return found

    # Regions
    def regions(self, name: str) -> List[Tuple[str, int, List[Point]]]:
        """
        A map's named regions as (name, object id, corners in map pixels), in drawing order:
        polygon objects of type "region" (any case; Tiled 1.9's ``class`` too) with a name.
        """
        data = self.map_data(name)
        out = []
        for layer in (data or {}).get("layers") or []:
            if not isinstance(layer, dict) or layer.get("type") != "objectgroup":
                continue
            for obj in layer.get("objects") or []:
                if not isinstance(obj, dict):
                    continue
                kind = obj.get("type") or obj.get("class") or ""
                poly = obj.get("polygon") or []
                label = str(obj.get("name") or "").strip()
                if str(kind).lower() != REGION_TYPE or len(poly) < 3 or not label:
                    continue
                ox, oy = float(obj.get("x", 0)), float(obj.get("y", 0))
                out.append((label, int(obj.get("id", 0)), [(ox + float(p["x"]), oy + float(p["y"])) for p in poly]))
        return out

    def _regions_holding(self, name: str, x: float, y: float) -> List[Tuple[str, int]]:
        """The map's regions holding its pixel (x, y): smallest area first, then drawing order."""
        data, geo = self.map_data(name), self.geometry(name)
        if data is None or geo is None:
            return []
        # A map that wraps east-west (as the editor draws it): shapes count a turn either way
        period = geo.width * geo._px if self.world_width(name) else 0.0
        hits = [(_area(pts), i, label, oid) for i, (label, oid, pts) in enumerate(self.regions(name))
                if _shape_holds(pts, x, y, period)]
        hits.sort(key=lambda h: (h[0], h[1]))
        return [(label, oid) for _, _, label, oid in hits]

    def regions_at(self, name: str, x: float, y: float) -> Optional[List[Region]]:
        """
        The named regions holding world point (x, y), seen from map ``name``: its own
        (innermost first), then its parent's, and so on up to the root. Names are compared
        without regard to case; each is listed once (the first found). None if the map
        isn't placed. For a cell: ``regions_at(name, *cell_to_world(name, col, row))``.
        """
        if self.frame(name) is None:
            return None
        out: List[Region] = []
        seen = set()
        current: Optional[str] = name
        while current is not None:
            pixel = self.world_to_pixel(current, x, y)
            assert pixel is not None
            for label, oid in self._regions_holding(current, *pixel):
                key = region_key(label)
                if key not in seen:
                    seen.add(key)
                    out.append(Region(label, current, oid))
            current = self._by_name[current].get("parentMapName")
        return out

    def in_region(self, name: str, x: float, y: float, region: str) -> bool:
        """Whether world point (x, y), seen from map ``name``, is in the region (any case)."""
        key = region_key(region)
        return any(region_key(r.name) == key for r in self.regions_at(name, x, y) or [])

    # Prop locations
    def location_kinds(self) -> Optional[List[Dict[str, Any]]]:
        """
        The world set's own kinds of prop location (``locationKinds``: id, name, icon, color,
        category, footprintM, properties), or None when it uses the editor's built-in ones.
        A location's ``kind`` is a kind's ID either way.
        """
        own = self.data.get("locationKinds")
        return own if isinstance(own, list) and own else None

    def pixels_per_meter(self, name: str) -> Optional[float]:
        """Map pixels per meter on map ``name`` (the mean of its cells' pitch across and down), or None without a scale."""
        geo, size = self.geometry(name), self.cell_size(name)
        if geo is None or not size:
            return None
        return geo.pitch / size

    def locations(self, name: str) -> List[Location]:
        """
        A map's prop locations, in layer order then object order. Every object layer counts,
        shown or hidden in the editor.
        """
        data = self.map_data(name)
        ppm = self.pixels_per_meter(name)
        out: List[Location] = []
        for layer in (data or {}).get("layers") or []:
            if not isinstance(layer, dict) or layer.get("type") != "objectgroup":
                continue
            for obj in layer.get("objects") or []:
                if isinstance(obj, dict) and is_location(obj):
                    out.append(self._location(name, str(layer.get("name") or ""), obj, ppm))
        return out

    def _location(self, name: str, layer: str, obj: dict, ppm: Optional[float]) -> Location:
        facing = float(obj.get("rotation") or 0) % 360
        w, h = float(obj.get("width") or 0), float(obj.get("height") or 0)
        rect = not obj.get("point") and not (w == 0 and h == 0)
        x, y = float(obj.get("x") or 0), float(obj.get("y") or 0)
        if rect:
            # Tiled turns a rectangle about its top-left corner: its centre turns with it
            a = math.radians(facing)
            x += (w / 2) * math.cos(a) - (h / 2) * math.sin(a)
            y += (w / 2) * math.sin(a) + (h / 2) * math.cos(a)
        chance = _first_prop(obj, CHANCE_PROPERTY)
        group = _first_prop(obj, GROUP_PROPERTY)
        props = {p["name"]: p.get("value") for p in obj.get("properties") or []
                 if isinstance(p, dict) and isinstance(p.get("name"), str) and p["name"] not in (CHANCE_PROPERTY, GROUP_PROPERTY)}
        return Location(
            id=int(obj.get("id") or 0), map=name, layer=layer, name=str(obj.get("name") or ""), kind=_object_kind(obj),
            x=x, y=y, world=self.pixel_to_world(name, x, y), facing=facing,
            footprint=(w / ppm, h / ppm) if rect and ppm else None, footprint_px=(w, h) if rect else None,
            chance=min(1.0, max(0.0, float(chance))) if _is_number(chance) else 1.0,
            group=group.strip() if isinstance(group, str) else "", properties=props,
        )

    def group_rules(self, name: str) -> Dict[str, GroupRule]:
        """How many of each group's locations map ``name`` uses; a group not listed uses exactly one."""
        return read_group_rules(self.map_data(name) or {})

    def choose_locations(self, name: str, seed: Union[str, int]) -> List[Location]:
        """
        The locations of map ``name`` a game uses, by the default chooser (see choose_among):
        the first roll of the seed. For more rolls of one seed (many copies of one floor
        plan), use ``location_roller(seed)``.
        """
        return choose_among(self.locations(name), self.group_rules(name), seed, name)

    def location_roller(self, seed: Union[str, int]) -> LocationRoller:
        """A roller for this world set's maps: each ``choose_locations(map)`` gives the map's next roll."""
        return LocationRoller(seed, self)

    # Floor plans
    @property
    def floor_plans(self) -> List[str]:
        """The names of the floor plans in the world set's library, sorted."""
        folder = self.folder / FLOORPLANS_DIR
        return sorted(p.name for p in folder.iterdir() if (p / f"{p.name}{FLOORPLAN_SUFFIX}").is_file()) if folder.is_dir() else []

    def floor_plan(self, name: str) -> Optional[FloorPlan]:
        """A floor plan of the library, or None if there's no such plan."""
        if name not in self._plans:
            path = self.folder / FLOORPLANS_DIR / name / f"{name}{FLOORPLAN_SUFFIX}"
            self._plans[name] = self._read_plan(name, json.loads(path.read_text(encoding="utf-8"))) if path.is_file() else None
        return self._plans[name]

    @staticmethod
    def _read_plan(name: str, data: dict) -> FloorPlan:
        def ring(points: list) -> List[Point]:
            return [(float(x), float(y)) for x, y in points]
        def height(m: Any, otherwise: float) -> float:
            return float(m) if _is_number(m) and m > 0 else otherwise
        story = height(data.get("storyM"), DEFAULT_STORY)
        heights = {int(l["z"]): height(l.get("heightM"), story) for l in data.get("levels") or []}

        def floor(z: int) -> float:
            between = sum(heights.get(i, story) for i in (range(z) if z >= 0 else range(z, 0)))
            return round(between if z >= 0 else -between, 6)
        return FloorPlan(
            story=story, heights=heights, floors={z: floor(z) for z in heights},
            name=name, type=str(data.get("type") or ""),
            levels={int(l["z"]): str(l.get("label") or "") for l in data.get("levels") or []},
            outline=[OutlinePiece(ring(p["outer"]), [ring(h) for h in p.get("holes") or []]) for p in data.get("outline") or []],
        )

    def copies(self, name: str) -> List[PlanCopy]:
        """
        The copies of floor plans on a map, in layer order then object order. Every object layer
        counts, shown or hidden in the editor.
        """
        if name not in self._copies:
            self._copies[name] = self._read_copies(name)
        return list(self._copies[name])

    def _read_copies(self, name: str) -> List[PlanCopy]:
        ppm = self.pixels_per_meter(name)
        out: List[PlanCopy] = []
        for layer in (self.map_data(name) or {}).get("layers") or []:
            if not isinstance(layer, dict) or layer.get("type") != "objectgroup":
                continue
            for obj in layer.get("objects") or []:
                plan = _first_prop(obj, FLOORPLAN_PROPERTY) if isinstance(obj, dict) else None
                if isinstance(plan, str) and plan.strip() and len(obj.get("polygon") or []) >= 3:
                    out.append(self._copy(name, str(layer.get("name") or ""), obj, plan, ppm))
        return out

    def _copy(self, name: str, layer: str, obj: dict, plan: str, ppm: Optional[float]) -> PlanCopy:
        x, y, oid = float(obj.get("x") or 0), float(obj.get("y") or 0), int(obj.get("id") or 0)
        mirror = _first_prop(obj, MIRROR_PROPERTY) is True
        across = (-1 if mirror else 1) / (ppm or 1)
        return PlanCopy(
            id=oid, map=name, layer=layer, name=str(obj.get("name") or ""), plan=plan, x=x, y=y,
            world=self.pixel_to_world(name, x, y), mirror=mirror, rotation=float(obj.get("rotation") or 0) % 360, seed=f"{name}#{oid}",
            properties={p["name"]: p.get("value") for p in obj.get("properties") or []
                        if isinstance(p, dict) and isinstance(p.get("name"), str) and p["name"] not in (FLOORPLAN_PROPERTY, MIRROR_PROPERTY)},
            _corners=[(float(p["x"]) * across, -float(p["y"]) / (ppm or 1)) for p in obj["polygon"]],
        )

    def plan_to_world(self, copy: PlanCopy, east: float, north: float) -> Optional[Point]:
        """
        Where a spot of the plan (meters east and north of its origin) is in the world for one of
        its copies. None if the copy's map isn't placed. A copy is never stretched.
        """
        if copy.world is None:
            return None
        a = math.radians(copy.rotation)
        c, s, e = math.cos(a), math.sin(a), -east if copy.mirror else east
        return (copy.world[0] + e * c + north * s, copy.world[1] + north * c - e * s)

    def world_to_plan(self, copy: PlanCopy, x: float, y: float) -> Optional[Point]:
        """Where world point (x, y) is on the plan of one of its copies, in plan meters (it may lie outside)."""
        f = self.frame(copy.map)
        return None if f is None else self._on_plan(copy, x, y, f.circumference)

    @staticmethod
    def _on_plan(copy: PlanCopy, x: float, y: float, circumference: Optional[float]) -> Optional[Point]:
        if copy.world is None:
            return None
        a = math.radians(copy.rotation)
        c, s = math.cos(a), math.sin(a)
        dx, dy = wrap_delta(copy.world[0], x, circumference), y - copy.world[1]
        e = dx * c - dy * s
        return (-e if copy.mirror else e, dx * s + dy * c)

    def ground_point(self, copy: PlanCopy) -> Optional[Point]:
        """
        The world point whose ground height a copy stands on: the middle of its outline's largest
        piece. None if its map isn't placed. A copy whose plan is missing goes by its own corners.
        """
        plan = self.floor_plan(copy.plan)
        ring = plan.outline[0].outer if plan and plan.outline else copy._corners
        xs, ys = [p[0] for p in ring], [p[1] for p in ring]
        return self.plan_to_world(copy, (min(xs) + max(xs)) / 2, (min(ys) + max(ys)) / 2)

    def copies_at(self, name: str, x: float, y: float) -> List[CopyAtPoint]:
        """
        The copies on map ``name`` whose outline holds world point (x, y), and where the point is on
        the plan: the smallest outline first, equal ones in drawing order. A courtyard isn't in the
        building. A copy whose plan is missing goes by the corners saved on the map.
        """
        f = self.frame(name)
        found = []
        for copy in self.copies(name) if f else []:
            point = self._on_plan(copy, x, y, f.circumference)
            if point is None:
                continue
            plan = self.floor_plan(copy.plan)
            pieces = plan.outline if plan and plan.outline else [OutlinePiece(copy._corners)]
            outer, holes = [p.outer for p in pieces], [h for p in pieces for h in p.holes]
            if sum(_inside(ring, *point) for ring in outer + holes) % 2:
                found.append((sum(map(_area, outer)) - sum(map(_area, holes)), CopyAtPoint(copy, point)))
        found.sort(key=lambda f: f[0])
        return [at for _, at in found]

    def pixel_to_plan(self, level: str, x: float, y: float) -> Optional[Point]:
        """A pixel of a level's map (``House A@1``) -> plan meters. Every level is centred on the plan's origin."""
        geo, size = self.geometry(level), self.cell_size(level)
        if geo is None or size is None:
            return None
        u, v = geo.pixel_to_cell_space(x, y)
        mx, my = geo._plan_unit(size)
        return ((u - geo.width / 2) * mx, (geo.height / 2 - v) * my)

    def cell_to_plan(self, level: str, col: int, row: int) -> Optional[Point]:
        """The centre of a cell of a level -> plan meters."""
        geo = self.geometry(level)
        return None if geo is None else self.pixel_to_plan(level, *geo.cell_centre(col, row))

    def plan_to_pixel(self, level: str, east: float, north: float) -> Optional[Point]:
        """Plan meters -> a pixel of a level's map (which may lie off it)."""
        geo, size = self.geometry(level), self.cell_size(level)
        if geo is None or size is None:
            return None
        mx, my = geo._plan_unit(size)
        return geo.cell_space_to_pixel(east / mx + geo.width / 2, geo.height / 2 - north / my)

    def plan_to_cell(self, level: str, east: float, north: float) -> Optional[Tuple[int, int]]:
        """Plan meters -> the cell of a level there, or None off the level."""
        geo, p = self.geometry(level), self.plan_to_pixel(level, east, north)
        return None if geo is None or p is None else geo.pixel_to_cell(*p)

    def place_locations(self, copy: PlanCopy, locations: List[Location]) -> List[Location]:
        """
        Prop locations of the copy's plan (``locations`` or ``choose_locations`` of its levels) as they
        are for this copy: with ``world`` and ``facing`` in the world. ``x``, ``y`` stay the level's.
        """
        out = []
        for l in locations:
            p = self.pixel_to_plan(l.map, l.x, l.y)
            out.append(replace(l, world=self.plan_to_world(copy, *p) if p else None, facing=copy.facing_in_world(l.facing)))
        return out

    # Heights
    def world_heights(self, root: str) -> Optional[WorldHeights]:
        """
        The height raster of ``root``'s world, or None if there isn't one (the root has no
        heights, or the editor hasn't built it). Read once; open the world set again for
        a fresh copy.
        """
        if root not in self._heights:
            self._heights[root] = self._read_world_heights(root)
        return self._heights[root]

    def world_height(self, root: str, x: float, y: float) -> Optional[float]:
        """Ground height (meters) at world point (x, y) of ``root``'s world, or None (see WorldHeights)."""
        heights = self.world_heights(root)
        return None if heights is None else heights.height_at(x, y)

    def _read_world_heights(self, root: str) -> Optional[WorldHeights]:
        folder = self.folder / WORLD_HEIGHTS_DIR
        try:
            meta = json.loads((folder / f"{root}.json").read_text(encoding="utf-8"))
            raw = (folder / f"{root}.r32").read_bytes()
        except (OSError, ValueError):
            return None
        values = array.array("f")
        values.frombytes(raw[: len(raw) - len(raw) % 4])
        if sys.byteorder == "big":
            values.byteswap()
        cols, rows = int(meta["cols"]), int(meta["rows"])
        if meta.get("format") != "float32le" or cols < 1 or rows < 1 or len(values) != cols * rows:
            return None
        return WorldHeights(root, cols, rows, float(meta["west"]), float(meta["north"]),
                            float(meta["spacingX"]), float(meta["spacingY"]), bool(meta.get("wrapsX")),
                            tuple(values))
