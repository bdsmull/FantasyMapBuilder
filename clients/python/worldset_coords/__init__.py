"""
World coordinates for Fantasy Map Builder world sets (meters, x east, y north).

    from worldset_coords import WorldSet

    ws = WorldSet.load("world_sets/Brakka")
    ws.cell_to_world("nauram-town", 12, 7)      # (x, y) meters
    ws.world_to_cell("nauram-town", x, y)       # (col, row) or None
    ws.maps_at(ws.roots[0], x, y)               # most detailed map first
    ws.world_height(ws.roots[0], x, y)          # ground height in meters, or None
    ws.regions_at("nauram-town", x, y)          # named regions there, innermost first

See docs/world-coordinates.md in the Fantasy Map Builder repository for the algorithm.
"""

from .core import (
    SCALES,
    WORLD_HEIGHTS_DIR,
    WORLD_ORIGIN_TYPE,
    MapAtPoint,
    MapFrame,
    MapGeometry,
    REGION_TYPE,
    Region,
    WorldHeights,
    WorldSet,
    child_top_left,
    region_key,
    wrap_delta,
)

__all__ = [
    "SCALES",
    "WORLD_HEIGHTS_DIR",
    "WORLD_ORIGIN_TYPE",
    "MapAtPoint",
    "MapFrame",
    "MapGeometry",
    "REGION_TYPE",
    "Region",
    "WorldHeights",
    "WorldSet",
    "child_top_left",
    "region_key",
    "wrap_delta",
]

__version__ = "0.3.0"
