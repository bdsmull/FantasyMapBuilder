# worldset-coords

World coordinates for Fantasy Map Builder world sets, read straight from the files: meters
east (x) and north (y) of the world origin on the root map. No dependencies; Python 3.8+.

```bash
pip install ./clients/python
```

```python
from worldset_coords import WorldSet

ws = WorldSet.load("world_sets/Brakka")          # the folder, or its .worldset.json
x, y = ws.cell_to_world("nauram-town", 12, 7)    # centre of a cell, in meters
ws.pixel_to_world("nauram-town", 400.0, 224.0)   # any map pixel (Tiled object coordinates)
ws.world_to_cell("nauram-town", x, y)            # (col, row), or None off the map
ws.world_to_pixel("nauram-town", x, y)
ws.world_rect("nauram-town")                     # {"west", "east", "south", "north"}
[m.name for m in ws.maps_at(ws.roots[0], x, y)]  # most detailed map first
ws.world_height(ws.roots[0], x, y)               # ground height in meters, or None
ws.regions_at("nauram-town", x, y)               # [Region(name, map, id)], innermost first
ws.in_region("nauram-town", x, y, "The Bowl")    # any case
```

### Prop locations

```python
from worldset_coords import choose_among

for l in ws.locations("nauram-inn"):              # every prop location on the map
    print(l.kind, l.world, l.facing, l.footprint, l.chance, l.group)
ws.group_rules("nauram-inn")                      # {"Loot": GroupRule(min=1, max=2), "Secret": GroupRule(together=0.5)}
for l in ws.choose_locations("nauram-inn", 42):   # the ones used, seed 42
    print(l.kind, "at", l.world)
friendly = [l for l in ws.locations("nauram-inn") if not l.properties.get("hostile")]
choose_among(friendly, ws.group_rules("nauram-inn"), 42, "nauram-inn")   # choose from your own list

roller = ws.location_roller(42)                   # one seed, many rolls (thirty houses, one floor plan):
for house in range(30):
    props = roller.choose_locations("house")      #   each call gives the map's next roll
roller.choose_among(friendly, ws.group_rules("nauram-inn"), "nauram-inn")   # …on your own list
```

`locations(map)` reads a map's prop locations: `kind` (the object type), centre (`x`, `y` in map
pixels; `world` in meters), `facing` (degrees clockwise from north), `footprint` (meters;
`footprint_px` in pixels), `chance`, `group` and `properties`. `choose_locations(map, seed)` picks
the ones a game uses by the default chooser, and `choose_among(locations, rules, seed, map)`
does the same for a list you've filtered. The same seed (text, or a whole number) gives the same
result here, in the Godot addon and in the editor, every time. For different results from one
seed, use a roller: `location_roller(seed)` (or `LocationRoller(seed)` for `choose_among` only)
carries on through each map's random numbers, so successive rolls of a map differ; rolls of other
maps in between don't change them. Its first roll of a map is `choose_locations(map, seed)`, and
roll *n* matches roll *n* in the editor's sample roll. `location_kinds()` gives the world set's own
kinds, or `None` when it uses the editor's built-in ones.

### Floor plans

```python
from worldset_coords import level_name

for copy in ws.copies("nauram-town"):             # every building placed on the map
    print(copy.plan, copy.name, copy.world, copy.rotation, copy.mirror, copy.seed)
    level = level_name(copy.plan, 0)              # "House A@0": works wherever a map's name does
    for l in ws.place_locations(copy, ws.choose_locations(level, copy.seed)):
        print(l.kind, "at", l.world)              #   its props, furnished by its own seed
for hit in ws.copies_at("nauram-town", x, y):     # the building a spot is in
    print(hit.copy.seed, "cell", ws.plan_to_cell(level_name(hit.copy.plan, 0), *hit.plan_point))
```

`floor_plans` lists the library, and `floor_plan(name)` gives a plan's `type`, `levels`, `floors`,
`heights` and `outline`. Level z's floor is `plan.floors[z]` meters above the ground at
`ws.ground_point(copy)`, and the next one `plan.heights[z]` above that.
A plan's coordinates are meters from the centre of its level 0, x east and y north.
`plan_to_world` and `world_to_plan` convert them for one copy; `cell_to_plan`, `pixel_to_plan`,
`plan_to_cell` and `plan_to_pixel` convert a level's cells and pixels.

### Heights, regions and the rest

`world_height` reads the world's height raster (`world_heights/<root>.r32`), which the editor's
server builds and keeps up to date. It's `None` when the root map has no heights, or off the
raster.

`regions_at` lists the named regions holding a world point, seen from a map: its own
(innermost first), then those of the maps above it, each name once (compared in lower case).

Methods return `None` for maps that aren't placed in the world set.

The method is specified in `docs/world-coordinates.md` of the Fantasy Map Builder repository;
`tests/` checks this package against the shared test suite in `clients/conformance`.
