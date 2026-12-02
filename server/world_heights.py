"""
Whole-world height raster (#47): the ground of each world, sampled on a regular grid in
world meters, so tools can read heights anywhere without opening every map.

    <world set>/world_heights/<root>.r32    float32 little-endian, meters, row-major from the north-west
    <world set>/world_heights/<root>.json   the grid (see raster_meta)
    <world set>/world_heights/.source       fingerprint of the files the rasters were built from

One raster per root map that has heights. Each sample is the assembled ground surface at
its centre, at the finest detail there: the root's own heights, with every Z = 0
descendant that has heights blended in (the most detailed map covering a point wins,
easing into its parent at its edge), as the editor shows it. Maps smaller than a quarter
of the sample spacing are left out, with their descendants: one sample would catch a
single point of them.

The grid: 25 km apart (or the world set's ``worldHeightSpacingM``, in meters), finer if
that gives fewer than 64 samples along the root's longer side, coarser if more than
4096. The sample spacing is then adjusted so whole samples fit the root's extent, or once
round the world when it wraps east-west.

Rasters are rebuilt whenever their sources change: the server schedules a rebuild after
every change to a world set (see ``schedule``) and checks the fingerprint before serving
one. They're derived data: .mapset packages leave them out.

@mirrors frontend/src/utils/worldHeights.ts (with heightGrid.ts and worldSurface.ts for
the surface). The shared test suite in clients/conformance checks the two agree.
"""

from __future__ import annotations

import array
import hashlib
import json
import logging
import math
import sys
import threading
from dataclasses import dataclass, field
from pathlib import Path
from typing import Callable, Dict, List, Optional, Sequence, Tuple

from worldset_coords import MapGeometry, WorldSet, child_top_left

from server import data_dir as dd
from server import heights as hs

log = logging.getLogger(__name__)

FOLDER = "world_heights"
SOURCE_FILE = ".source"
SPACING_PROPERTY = "worldHeightSpacingM"
_WRAP_PROPERTY = "wrapX"
FORMAT = "float32le"
#: Bump when the build changes, so existing rasters are rebuilt
BUILD_VERSION = 1

_DEFAULT_SPACING_M = 25_000.0
_MIN_ACROSS = 64
_MAX_ACROSS = 4096
#: Maps whose longer side is shorter than this share of the spacing are left out
_MIN_EXTENT = 0.25

#: Seconds to wait after a change before rebuilding (more changes restart the wait).
#: 0 rebuilds at once (tests); None turns automatic rebuilds off.
DELAY_S: Optional[float] = 1.0


# ---------------------------------------------------------------------------
# One map's heights
# ---------------------------------------------------------------------------

@dataclass
class _Source:
    """A map with its geometry, cell size and heights (centimeters, row-major)."""
    name: str
    data: dict
    geo: MapGeometry
    mpu: float
    cols: int
    rows: int
    cm: Sequence[int]
    #: Wraps east-west (worldWrap.ts wrapsX)
    wraps: bool = False
    _neighbours: Dict[Tuple[int, int], list] = field(default_factory=dict)

    @property
    def period_px(self) -> float:
        """Map pixels once round a wrapped map (worldWrap.ts wrapPeriodPx)."""
        g = self.geo
        if not g.hexagonal:
            return g.width * g.tilewidth
        return g.width * (g.column_width if g.stagger_x else g.hex_width + g.side_x)


def _mod(a: float, n: float) -> float:
    return ((a % n) + n) % n


def _square_height(s: _Source, x: float, y: float) -> float:
    """Bilinear between the 4 cell corners (heightGrid.ts squareHeightAt)."""
    g = s.geo
    fx = min(max(x / g.tilewidth, 0), s.cols - 1)
    fy = min(max(y / g.tileheight, 0), s.rows - 1)
    if s.cols < 2 or s.rows < 2:
        return s.cm[0]
    c0 = min(math.floor(fx), s.cols - 2)
    r0 = min(math.floor(fy), s.rows - 2)
    tx = fx - max(c0, 0)
    ty = fy - max(r0, 0)
    i = r0 * s.cols + c0
    h00, h10 = s.cm[i], s.cm[i + 1]
    h01, h11 = s.cm[i + s.cols], s.cm[i + s.cols + 1]
    return (h00 * (1 - tx) + h10 * tx) * (1 - ty) + (h01 * (1 - tx) + h11 * tx) * ty


def _hex_polygon(g: MapGeometry) -> List[Tuple[float, float]]:
    """hexGeometry.ts hexPolygon: corners relative to the hex's top-left."""
    return [
        (0, g.row_height), (0, g.offset_y), (g.offset_x, 0), (g.column_width, 0),
        (g.hex_width, g.offset_y), (g.hex_width, g.row_height), (g.column_width, g.hex_height),
        (g.offset_x, g.hex_height),
    ]


def _point_in_polygon(px: float, py: float, poly: List[Tuple[float, float]]) -> bool:
    inside = False
    j = len(poly) - 1
    for i in range(len(poly)):
        ax, ay = poly[i]
        bx, by = poly[j]
        if (ay > py) != (by > py) and px < ((bx - ax) * (py - ay)) / (by - ay) + ax:
            inside = not inside
        j = i
    return inside


def _pixel_to_hex(g: MapGeometry, x: float, y: float, cols: int, rows: int) -> Tuple[int, int]:
    """hexGeometry.ts pixelToHex: the hex holding a pixel, clamped to the map."""
    if g.stagger_x:
        guess_col = math.floor(x / g.column_width)
        guess_row = math.floor(y / (g.hex_height + g.side_y))
    else:
        guess_col = math.floor(x / (g.hex_width + g.side_x))
        guess_row = math.floor(y / g.row_height)
    poly = _hex_polygon(g)
    best, best_d = (0, 0), math.inf
    for dc in range(-2, 3):
        for dr in range(-2, 3):
            col = min(cols - 1, max(0, guess_col + dc))
            row = min(rows - 1, max(0, guess_row + dr))
            tx, ty = g._hex_top_left(col, row)
            if _point_in_polygon(x - tx, y - ty, poly):
                return col, row
            cx, cy = g.hex_centre(col, row)
            d = math.hypot(x - cx, y - cy)
            if d < best_d:
                best_d, best = d, (col, row)
    return best


def _hex_neighbours(s: _Source, col: int, row: int) -> list:
    """heightGrid.ts hexNeighbours: up to 6 neighbouring centres, sorted by angle."""
    key = (col, row)
    if key in s._neighbours:
        return s._neighbours[key]
    g = s.geo
    cx, cy = g.hex_centre(col, row)
    reach = 1.5 * max(g.hex_width, g.hex_height)
    found = []
    for dc in (-1, 0, 1):
        for dr in (-1, 0, 1):
            nc, nr = col + dc, row + dr
            if (dc == 0 and dr == 0) or nr < 0 or nr >= g.height:
                continue
            if not s.wraps and (nc < 0 or nc >= g.width):
                continue
            nx, ny = g.hex_centre(nc, nr)
            d = math.hypot(nx - cx, ny - cy)
            if d <= reach:
                found.append((d, int(_mod(nc, g.width)), nr, nx, ny))
    found.sort(key=lambda n: n[0])
    found = found[:6]
    found.sort(key=lambda n: math.atan2(n[4] - cy, n[3] - cx))
    s._neighbours[key] = found
    return found


def _hex_height(s: _Source, x: float, y: float) -> float:
    """Interpolated in the triangle of the hex centre and two neighbours (heightGrid.ts hexHeightWeights)."""
    g = s.geo
    if s.wraps:
        x = _mod(x, s.period_px)
        col, row = _pixel_to_hex(g, x + s.period_px, y, 3 * g.width, g.height)
        col -= g.width
    else:
        col, row = _pixel_to_hex(g, x, y, g.width, g.height)
    cx, cy = g.hex_centre(col, row)
    own = int(_mod(col, g.width)) if s.wraps else col
    ns = _hex_neighbours(s, col, row)
    cm, cols = s.cm, s.cols
    for i in range(len(ns)):
        _, a_col, a_row, ax, ay = ns[i]
        _, b_col, b_row, bx, by = ns[(i + 1) % len(ns)]
        det = (ay - by) * (cx - bx) + (bx - ax) * (cy - by)
        if abs(det) < 1e-9:
            continue
        w1 = ((ay - by) * (x - bx) + (bx - ax) * (y - by)) / det
        w2 = ((by - cy) * (x - bx) + (cx - bx) * (y - by)) / det
        w3 = 1 - w1 - w2
        if w1 >= -1e-9 and w2 >= -1e-9 and w3 >= -1e-9:
            return w1 * cm[row * cols + own] + w2 * cm[a_row * cols + a_col] + w3 * cm[b_row * cols + b_col]
    return cm[row * cols + own]


def height_at(s: _Source, x: float, y: float) -> float:
    """Height (cm) at a map pixel; past the sides of a wrapped map, round the world (heightGrid.ts heightAt)."""
    if s.geo.hexagonal:
        return _hex_height(s, x, y)
    if s.wraps and (x < 0 or x > s.geo.width * s.geo.tilewidth):
        x = _mod(x, s.period_px)
    return _square_height(s, x, y)


# ---------------------------------------------------------------------------
# The assembled surface (worldSurface.ts)
# ---------------------------------------------------------------------------

@dataclass
class _Placement:
    """Where a child sits on its parent, in parent cell space."""
    left: float
    top: float
    width: float
    height: float
    scale: float
    band: float

    def weight(self, u: float, v: float) -> float:
        """How much the child counts at (u, v): 0 outside, easing to 1 inside the band (blendWeight)."""
        d = min(u - self.left, self.left + self.width - u, v - self.top, self.top + self.height - v)
        if d <= 0:
            return 0.0
        if self.band <= 0 or d >= self.band:
            return 1.0
        t = d / self.band
        return t * t * (3 - 2 * t)


@dataclass
class _Node:
    src: _Source
    children: List[Tuple["_Node", _Placement]]


def _place(child: _Source, parent_mpu: float, node: dict) -> _Placement:
    """worldSurface.ts placeChild."""
    left, top = child_top_left(child.geo.width, child.geo.height, child.mpu, parent_mpu,
                               node["parentAnchor"], node.get("parentOffset"))
    width = child.geo.width * child.mpu / parent_mpu
    height = child.geo.height * child.mpu / parent_mpu
    return _Placement(left, top, width, height, parent_mpu / child.mpu, min(1, min(width, height) / 4))


def _tree(name: str, src: _Source, nodes: List[dict], load: Callable[[str], Optional[_Source]],
          min_extent_m: float, seen: frozenset) -> _Node:
    """A map and its placed Z = 0 descendants with heights (worldSurface.ts placedChildren / buildSurface)."""
    children = []
    for n in nodes:
        child_name = n.get("mapName")
        if (n.get("parentMapName") != name or not n.get("parentAnchor") or n.get("z") != 0
                or child_name in seen):
            continue
        child = load(child_name)
        if child is None or max(child.geo.width, child.geo.height) * child.mpu < min_extent_m:
            continue
        children.append((_tree(child_name, child, nodes, load, min_extent_m, seen | {child_name}),
                         _place(child, src.mpu, n)))
    return _Node(src, children)


def surface_at(node: _Node, x: float, y: float) -> float:
    """Height (cm) of the assembled surface at a map pixel, at the finest detail there (worldSurface.ts surfaceAt)."""
    src = node.src
    own = height_at(src, x, y)
    if not node.children:
        return own
    g = src.geo
    u, v = g.pixel_to_cell_space(x, y)
    shifts = (0, -g.width, g.width) if src.wraps else (0,)
    best = None
    for child, place in node.children:
        for s in shifts:
            w = place.weight(u + s, v)
            if w > 0 and (best is None or w > best[0]):
                best = (w, child, place, u + s)
    if best is None:
        return own
    w, child, place, cu = best
    px, py = child.src.geo.cell_space_to_pixel((cu - place.left) * place.scale, (v - place.top) * place.scale)
    return own + (surface_at(child, px, py) - own) * w


# ---------------------------------------------------------------------------
# The raster
# ---------------------------------------------------------------------------

@dataclass
class RasterGrid:
    """Where a world's samples are: sample (i, j) is at (west + (i + 0.5) * spacing_x, north - (j + 0.5) * spacing_y)."""
    root: str
    cols: int
    rows: int
    west: float
    north: float
    spacing_x: float
    spacing_y: float
    #: Meters once round the world when the root wraps east-west (= cols * spacing_x)
    circumference: Optional[float]

    def meta(self) -> dict:
        return {
            "root": self.root,
            "format": FORMAT,
            "units": "m",
            "cols": self.cols,
            "rows": self.rows,
            "west": self.west,
            "north": self.north,
            "east": self.west + self.cols * self.spacing_x,
            "south": self.north - self.rows * self.spacing_y,
            "spacingX": self.spacing_x,
            "spacingY": self.spacing_y,
            "wrapsX": self.circumference is not None,
        }


def _round(x: float) -> int:
    """Math.round, as the TypeScript reference rounds."""
    return math.floor(x + 0.5)


def _spacing(world_set: WorldSet) -> float:
    s = world_set.data.get(SPACING_PROPERTY)
    if isinstance(s, (int, float)) and not isinstance(s, bool) and math.isfinite(s) and s > 0:
        return float(s)
    return _DEFAULT_SPACING_M


def raster_grid(world_set: WorldSet, root: str) -> Optional[RasterGrid]:
    """The sample grid of a root map's world, or None if the root can't be placed."""
    rect = world_set.world_rect(root)
    if rect is None:
        return None
    circumference = world_set.world_width(root)
    width = circumference or (rect["east"] - rect["west"])
    height = rect["north"] - rect["south"]
    longer = max(width, height)
    if not longer > 0:
        return None
    spacing = max(min(_spacing(world_set), longer / _MIN_ACROSS), longer / _MAX_ACROSS)
    cols = max(1, _round(width / spacing))
    rows = max(1, _round(height / spacing))
    return RasterGrid(root, cols, rows, rect["west"], rect["north"], width / cols, height / rows, circumference)


def _load_source(world_set: WorldSet, name: str) -> Optional[_Source]:
    """A map with its heights, or None if it has none (or no cell size)."""
    data, geo, mpu = world_set.map_data(name), world_set.geometry(name), world_set.cell_size(name)
    if data is None or geo is None or mpu is None:
        return None
    props = {p.get("name"): p.get("value") for p in data.get("properties") or [] if isinstance(p, dict)}
    if not props.get(hs.HEIGHTS_PROPERTY):
        return None
    try:
        found = hs.read_heights(world_set.folder, name)
    except (OSError, ValueError):
        log.warning("Couldn't read the heights of map '%s'", name)
        return None
    if found is None:
        return None
    cols, rows, heights_le, _ = found
    if (cols, rows) != hs.sample_grid(data):
        return None
    cm = array.array("i", heights_le)
    if sys.byteorder == "big":
        cm.byteswap()
    return _Source(name, data, geo, mpu, cols, rows, cm, wraps=props.get(_WRAP_PROPERTY) is True and geo.can_wrap())


def build_raster(world_set: WorldSet, root: str) -> Optional[Tuple[RasterGrid, array.array]]:
    """A root's grid and its samples (float32 meters, row-major from the north-west), or None."""
    grid = raster_grid(world_set, root)
    root_src = _load_source(world_set, root)
    frame = world_set.frame(root)
    if grid is None or root_src is None or frame is None:
        return None
    cache: Dict[str, Optional[_Source]] = {}

    def load(name: str) -> Optional[_Source]:
        if name not in cache:
            cache[name] = _load_source(world_set, name)
        return cache[name]

    tree = _tree(root, root_src, world_set.nodes, load, _MIN_EXTENT * min(grid.spacing_x, grid.spacing_y),
                 frozenset([root]))
    geo, mpu = root_src.geo, root_src.mpu
    values = array.array("f", bytes(4 * grid.cols * grid.rows))
    k = 0
    for j in range(grid.rows):
        v = (frame.oy - (grid.north - (j + 0.5) * grid.spacing_y)) / mpu
        for i in range(grid.cols):
            u = (grid.west + (i + 0.5) * grid.spacing_x + frame.ox) / mpu
            x, y = geo.cell_space_to_pixel(u, v)
            values[k] = surface_at(tree, x, y) / 100
            k += 1
    return grid, values


# ---------------------------------------------------------------------------
# Files
# ---------------------------------------------------------------------------

def raster_path(folder: Path, root: str) -> Path:
    return folder / FOLDER / f"{root}.r32"


def meta_path(folder: Path, root: str) -> Path:
    return folder / FOLDER / f"{root}.json"


def fingerprint(folder: Path) -> str:
    """Changes whenever the world set file, a map or a height patch does."""
    h = hashlib.sha256(f"world-heights {BUILD_VERSION}".encode())
    files = [p for p in folder.glob(f"*{dd.WORLD_SET_SUFFIX}")]
    files += sorted((folder / "maps").glob("*.tmj")) + sorted((folder / hs.HEIGHTS_DIR).glob("*.tif"))
    for p in files:
        try:
            st = p.stat()
        except OSError:
            continue
        h.update(f"\n{p.relative_to(folder).as_posix()} {st.st_size} {st.st_mtime_ns}".encode())
    return h.hexdigest()


def _write_le(path: Path, values: array.array) -> None:
    if sys.byteorder == "big":
        values = array.array(values.typecode, values)
        values.byteswap()
    path.write_bytes(values.tobytes())


def _world_set_file(folder: Path) -> Path:
    return folder / f"{folder.name}{dd.WORLD_SET_SUFFIX}"


def is_current(folder: Path) -> bool:
    """Whether the rasters were built from the files as they are now."""
    try:
        return (folder / FOLDER / SOURCE_FILE).read_text(encoding="utf-8") == fingerprint(folder)
    except OSError:
        return False


_build_locks: Dict[Path, threading.Lock] = {}
_locks_guard = threading.Lock()


def _build_lock(folder: Path) -> threading.Lock:
    with _locks_guard:
        return _build_locks.setdefault(folder.resolve(), threading.Lock())


def refresh(folder: Path) -> bool:
    """
    Rebuild a world set's rasters if their sources changed; True if it rebuilt. Rasters
    of maps that are no longer roots with heights are removed.
    """
    with _build_lock(folder):
        if not _world_set_file(folder).is_file():
            return False
        stamp = fingerprint(folder)
        out = folder / FOLDER
        try:
            if (out / SOURCE_FILE).read_text(encoding="utf-8") == stamp:
                return False
        except OSError:
            pass
        world_set = WorldSet.load(_world_set_file(folder))
        built = set()
        for root in world_set.roots:
            result = build_raster(world_set, root)
            if result is None:
                continue
            grid, values = result
            out.mkdir(exist_ok=True)
            meta = grid.meta()
            meta["min"] = min(values) if values else None
            meta["max"] = max(values) if values else None
            _write_le(raster_path(folder, root), values)
            meta_path(folder, root).write_text(json.dumps(meta, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
            built.add(root)
        if out.is_dir():
            for p in out.iterdir():
                if p.suffix in (".r32", ".json") and p.stem not in built:
                    p.unlink()
            # Fingerprint taken before reading: a change during the build leaves it stale
            (out / SOURCE_FILE).write_text(stamp, encoding="utf-8")
        return True


def read_meta(folder: Path) -> List[dict]:
    """The grids of a world set's rasters (as built; call refresh first to bring them up to date)."""
    out = folder / FOLDER
    if not out.is_dir():
        return []
    return [json.loads(p.read_text(encoding="utf-8")) for p in sorted(out.glob("*.json"))]


# ---------------------------------------------------------------------------
# Rebuilding after changes
# ---------------------------------------------------------------------------

_timers: Dict[Path, threading.Timer] = {}
_timers_guard = threading.Lock()


def _refresh_quietly(folder: Path) -> None:
    try:
        refresh(folder)
    except Exception:  # a broken map mustn't take the server down; the next change retries
        log.exception("Building the world heights of '%s' failed", folder.name)


def schedule(world_set: Optional[str]) -> None:
    """Rebuild a world set's rasters (or every world set's, with None) once changes settle."""
    if DELAY_S is None:
        return
    try:
        folders = [dd.world_set_dir(world_set)] if world_set else [dd.world_set_dir(n) for n in dd.world_set_names()]
    except Exception:
        return  # not a valid world set name: nothing to rebuild
    for folder in folders:
        if DELAY_S <= 0:
            _refresh_quietly(folder)
            continue
        with _timers_guard:
            old = _timers.pop(folder, None)
            if old is not None:
                old.cancel()
            timer = threading.Timer(DELAY_S, _refresh_quietly, (folder,))
            timer.daemon = True
            _timers[folder] = timer
            timer.start()
