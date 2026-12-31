"""
A floor plan's outline (#86): level 0's filled cells (a tile in any tile layer), traced into
pieces with holes, in plan meters from the centre of the map, x east and y north. The server
writes it into the plan's manifest whenever level 0 is saved.

Cells touching only at a corner make separate pieces. Outer rings run counter-clockwise and
holes clockwise (x east, y north); corners on a straight run are dropped. Pieces come largest
first. A hex level's outline runs along its hexes' sides.
"""

from __future__ import annotations

from typing import Optional

from worldset_coords import MapGeometry

Vertex = tuple[float, float]  # a cell corner: column, row (rows down); on a hex map, map pixels
Point = list[float]       # plan meters: [x east, y north]


def filled_cells(map_data: dict) -> list[bool]:
    """Which cells hold a tile in any tile layer (row-major). Encoded layer data is skipped."""
    width, height = int(map_data.get("width", 0)), int(map_data.get("height", 0))
    filled = [False] * (width * height)
    for layer in map_data.get("layers") or []:
        if not isinstance(layer, dict) or layer.get("type") != "tilelayer" or not isinstance(layer.get("data"), list):
            continue
        for i, gid in enumerate(layer["data"][: len(filled)]):
            if gid:
                filled[i] = True
    return filled


def trace_loops(filled: list[bool], width: int, height: int) -> list[list[Vertex]]:
    """
    The boundary loops of a grid of filled square cells, in cell corners. Each runs with the filled
    cells on its right (rows down): outer loops clockwise on screen, holes the other way.
    """
    def at(c: int, r: int) -> bool:
        return 0 <= c < width and 0 <= r < height and filled[r * width + c]

    out: dict[Vertex, list[Vertex]] = {}

    def add(a: Vertex, b: Vertex) -> None:
        out.setdefault(a, []).append(b)

    for r in range(height):
        for c in range(width):
            if not at(c, r):
                continue
            if not at(c, r - 1):
                add((c, r), (c + 1, r))
            if not at(c + 1, r):
                add((c + 1, r), (c + 1, r + 1))
            if not at(c, r + 1):
                add((c + 1, r + 1), (c, r + 1))
            if not at(c - 1, r):
                add((c, r + 1), (c, r))
    return _join(out)


def trace_hex_loops(filled: list[bool], geo: MapGeometry) -> list[list[Vertex]]:
    """As ``trace_loops``, for a hex map: along the sides of its filled hexes, in map pixels."""
    w, h = geo.hex_width, geo.hex_height
    corners = [(0, geo.row_height), (0, geo.offset_y), (geo.offset_x, 0), (geo.column_width, 0),
               (w, geo.offset_y), (w, geo.row_height), (geo.column_width, h), (geo.offset_x, h)]
    corners = [p for i, p in enumerate(corners) if p != corners[i - 1]]  # two coincide, whichever way the hexes point
    sides: dict[tuple[Vertex, Vertex], None] = {}
    for i, full in enumerate(filled):
        if not full:
            continue
        cx, cy = geo.hex_centre(i % geo.width, i // geo.width)
        ring = [(cx - w / 2 + x, cy - h / 2 + y) for x, y in corners]
        for k, b in enumerate(ring):
            a = ring[k - 1]
            # A side shared by two filled hexes is run both ways: it's inside
            if (b, a) in sides:
                del sides[(b, a)]
            else:
                sides[(a, b)] = None
    out: dict[Vertex, list[Vertex]] = {}
    for a, b in sides:
        out.setdefault(a, []).append(b)
    return _join(out)


def _join(out: dict[Vertex, list[Vertex]]) -> list[list[Vertex]]:
    """Boundary sides (corner -> the corners they lead to) joined into loops, without the corners on straight runs."""
    def take(frm: Vertex, direction: Optional[Vertex]) -> Optional[Vertex]:
        options = out.get(frm)
        if not options:
            return None
        pick = 0
        if len(options) > 1 and direction is not None:
            # Cells touching at a corner: turn right (towards the filled side), keeping them apart
            right = (-direction[1], direction[0])
            for i, v in enumerate(options):
                if (v[0] - frm[0], v[1] - frm[1]) == right:
                    pick = i
                    break
        nxt = options.pop(pick)
        if not options:
            del out[frm]
        return nxt

    loops = []
    while out:
        start = next(iter(out))
        loop = [start]
        here, direction = start, None
        while True:
            nxt = take(here, direction)
            if nxt is None:
                break
            direction = (nxt[0] - here[0], nxt[1] - here[1])
            if nxt == start:
                break
            loop.append(nxt)
            here = nxt
        n = len(loop)
        simple = [
            p for i, p in enumerate(loop)
            if (loop[(i + 1) % n][0] - p[0]) * (p[1] - loop[i - 1][1]) != (loop[(i + 1) % n][1] - p[1]) * (p[0] - loop[i - 1][0])
        ]
        if len(simple) >= 3:
            loops.append(simple)
    return loops


def _area2(ring: list[Point]) -> float:
    """Twice the signed area (positive: counter-clockwise with y up)."""
    return sum(ring[i][0] * ring[(i + 1) % len(ring)][1] - ring[(i + 1) % len(ring)][0] * ring[i][1] for i in range(len(ring)))


def _inside(p: Point, ring: list[Point]) -> bool:
    hit = False
    j = len(ring) - 1
    for i in range(len(ring)):
        (xi, yi), (xj, yj) = ring[i], ring[j]
        if (yi > p[1]) != (yj > p[1]) and p[0] < (xj - xi) * (p[1] - yi) / (yj - yi) + xi:
            hit = not hit
        j = i
    return hit


def _num(v: float) -> float:
    """Whole meters as ints, so the manifest reads 3 rather than 3.0."""
    return int(v) if float(v).is_integer() else v


def trace_outline(map_data: dict, meters_per_cell: float) -> list[dict]:
    """A level's outline: ``[{"outer": [[x, y], …], "holes": [[[x, y], …], …]}, …]``, largest first."""
    width, height = int(map_data.get("width", 0)), int(map_data.get("height", 0))
    filled = filled_cells(map_data)
    if map_data.get("orientation") == "hexagonal":
        # One scale both ways, so hexes keep their shape (pixel_to_plan in the client libraries)
        geo = MapGeometry(map_data)
        (x0, y0), scale = geo.cell_space_to_pixel(width / 2, height / 2), meters_per_cell / geo.pitch
        loops = trace_hex_loops(filled, geo)

        def to_plan(v: Vertex) -> Point:
            return [_num(round((v[0] - x0) * scale, 4)), _num(round((y0 - v[1]) * scale, 4))]
    elif map_data.get("orientation") == "orthogonal":
        loops = trace_loops(filled, width, height)

        def to_plan(v: Vertex) -> Point:
            return [_num((v[0] - width / 2) * meters_per_cell), _num((height / 2 - v[1]) * meters_per_cell)]
    else:
        return []

    # Loops run clockwise on screen, which stays clockwise with y north: reverse them, so
    # outer rings run counter-clockwise and holes clockwise
    rings = [[to_plan(v) for v in reversed(loop)] for loop in loops]
    outers = sorted((r for r in rings if _area2(r) > 0), key=_area2, reverse=True)
    pieces = [{"outer": r, "holes": []} for r in outers]
    for hole in (r for r in rings if _area2(r) < 0):
        # The smallest outer ring around it (outers are largest first)
        owner = next((p for p in reversed(pieces) if _inside(hole[0], p["outer"]) or hole[0] in p["outer"]), None)
        (owner or pieces[0])["holes"].append(hole)
    return pieces


def meters_per_cell(map_data: dict) -> float:
    """The cell size the server stamped on save (``metersPerUnit``); 1 when there's none."""
    for p in map_data.get("properties") or []:
        if isinstance(p, dict) and p.get("name") == "metersPerUnit" and isinstance(p.get("value"), (int, float)) and p["value"] > 0:
            return float(p["value"])
    return 1.0
