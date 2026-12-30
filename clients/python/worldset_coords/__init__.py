"""
World coordinates for Fantasy Map Builder world sets (meters, x east, y north).

    from worldset_coords import WorldSet

    ws = WorldSet.load("world_sets/Brakka")
    ws.cell_to_world("nauram-town", 12, 7)      # (x, y) meters
    ws.world_to_cell("nauram-town", x, y)       # (col, row) or None
    ws.maps_at(ws.roots[0], x, y)               # most detailed map first
    ws.world_height(ws.roots[0], x, y)          # ground height in meters, or None
    ws.regions_at("nauram-town", x, y)          # named regions there, innermost first
    ws.locations("nauram-inn")                  # prop locations: doors, chests, spawn points...
    ws.choose_locations("nauram-inn", 42)       # the ones used, by the default chooser
    roller = ws.location_roller(42)             # many copies of one floor plan:
    roller.choose_locations("house")            #   each call gives the next roll

See docs/world-coordinates.md in the Fantasy Map Builder repository for the algorithm.
"""

from .core import (
    DEFAULT_GROUP_RULE,
    GroupRule,
    Location,
    LocationRoller,
    Mulberry32,
    SCALES,
    WORLD_HEIGHTS_DIR,
    WORLD_ORIGIN_TYPE,
    CopyAtPoint,
    FloorPlan,
    MapAtPoint,
    MapFrame,
    MapGeometry,
    OutlinePiece,
    PlanCopy,
    REGION_TYPE,
    Region,
    WorldHeights,
    WorldSet,
    child_top_left,
    choose_among,
    fnv1a32,
    is_location,
    level_name,
    location_random,
    read_group_rules,
    region_key,
    wrap_delta,
)

__all__ = [
    "DEFAULT_GROUP_RULE",
    "GroupRule",
    "Location",
    "LocationRoller",
    "Mulberry32",
    "SCALES",
    "WORLD_HEIGHTS_DIR",
    "WORLD_ORIGIN_TYPE",
    "CopyAtPoint",
    "FloorPlan",
    "MapAtPoint",
    "MapFrame",
    "MapGeometry",
    "OutlinePiece",
    "PlanCopy",
    "REGION_TYPE",
    "Region",
    "WorldHeights",
    "WorldSet",
    "child_top_left",
    "choose_among",
    "fnv1a32",
    "is_location",
    "level_name",
    "location_random",
    "read_group_rules",
    "region_key",
    "wrap_delta",
]

__version__ = "0.6.0"
