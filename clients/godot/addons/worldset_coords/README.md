# WorldSetCoords (Godot 4)

World coordinates for Fantasy Map Builder world sets, read straight from the files: meters
east (x) and north (y) of the world origin on the root map. Pure GDScript, so it works on
every platform Godot exports to.

## Install

Copy this folder to `res://addons/worldset_coords/`. The `WorldSetCoords` class is then
available everywhere; there's no plugin to enable.

Put your world set folder (`<name>.worldset.json` plus `maps/`) in the project, e.g.
`res://world_sets/Brakka/`. For an exported game, make sure the export includes the `.tmj` and
`.json` files: in the export preset, under **Resources → Filters to export non-resource
files**, add `*.tmj, *.json` (and `*.r32` for heights).

## Use

```gdscript
var ws := WorldSetCoords.open("res://world_sets/Brakka")   # folder or .worldset.json
var w = ws.cell_to_world("nauram-town", 12, 7)             # {x, y} meters, or null
var p = ws.pixel_to_world("nauram-town", 400.0, 224.0)     # any map pixel
var cell = ws.world_to_cell("nauram-town", w.x, w.y)       # Vector2i, or null off the map
var rect = ws.world_rect("nauram-town")                    # {west, east, south, north}
for m in ws.maps_at(ws.roots()[0], w.x, w.y):              # most detailed first
	print(m.name, " (z ", m.z, ") pixel ", m.pixel)
var h = ws.world_height(ws.roots()[0], w.x, w.y)          # ground height in meters, or null
for r in ws.regions_at("nauram-town", w.x, w.y):           # {name, map, id}, innermost first
	print(r.name)
var inside := ws.in_region("nauram-town", w.x, w.y, "The Bowl")   # any case
```

### Prop locations

```gdscript
for l in ws.locations("nauram-inn"):                      # every prop location on the map
	print(l.kind, " ", l.world, " ", l.facing, " ", l.footprint, " ", l.chance, " ", l.group)
var rules := ws.group_rules("nauram-inn")                 # {"Loot": {min: 1, max: 2}, "Secret": {together: 0.5}}
for l in ws.choose_locations("nauram-inn", 42):           # the ones used, seed 42
	print(l.kind, " at ", l.world)
var friendly := ws.locations("nauram-inn").filter(func(l): return not l.properties.get("hostile", false))
WorldSetCoords.choose_among(friendly, rules, 42, "nauram-inn")   # choose from your own list

var roller := ws.location_roller(42)                      # one seed, many rolls (thirty houses, one floor plan):
for house in 30:
	var props := roller.choose_locations("house")         #   each call gives the map's next roll
roller.choose_among(friendly, rules, "nauram-inn")        # …on your own list
```

`locations(map)` reads a map's prop locations, as dictionaries: `kind` (the object type), centre
(`x`, `y` in map pixels; `world` in meters), `facing` (degrees clockwise from north), `footprint`
(meters; `footprint_px` in pixels), `chance`, `group` and `properties`. `choose_locations(map,
seed)` picks the ones a game uses by the default chooser, and `choose_among(locations, rules,
seed, map)` does the same for a list you've filtered. The same seed (a `String`, or an `int`)
gives the same result here, in the Python package and in the editor, every time. For different
results from one seed, use a roller: `location_roller(seed)` (or
`WorldSetCoords.LocationRoller.new(seed)` for `choose_among` only) carries on through each map's
random numbers, so successive rolls of a map differ; rolls of other maps in between don't change
them. Its first roll of a map is `choose_locations(map, seed)`, and roll *n* matches roll *n* in
the editor's sample roll. `location_kinds()` gives
the world set's own kinds, or `null` when it uses the editor's built-in ones. JSON numbers come
back as floats, so an `int` property reads as `3.0`.

### Floor plans

```gdscript
for copy in ws.copies("nauram-town"):                      # every building placed on the map
	print(copy.plan, " ", copy.name, " ", copy.world, " ", copy.rotation, " ", copy.mirror, " ", copy.seed)
	var level := WorldSetCoords.level_name(copy.plan, 0)   # "House A@0": works wherever a map's name does
	for l in ws.place_locations(copy, ws.choose_locations(level, copy.seed)):
		print(l.kind, " at ", l.world)                     #   its props, furnished by its own seed
for hit in ws.copies_at("nauram-town", w.x, w.y):          # the building a spot is in
	print(hit.copy.seed, " at ", hit.plan_point, " cell ",
		ws.plan_to_cell(WorldSetCoords.level_name(hit.copy.plan, 0), hit.plan_point.x, hit.plan_point.y))
```

`floor_plans()` lists the library, and `floor_plan(name)` gives a plan's `type`, `levels`,
`floors`, `heights` and `outline`. A plan's coordinates are meters from the centre of its level 0, `x` east and `y` north.
`plan_to_world` and `world_to_plan` convert them for one copy; `cell_to_plan`, `pixel_to_plan`,
`plan_to_cell` and `plan_to_pixel` convert a level's cells and pixels.

To make a scene for a plan and an instance for each copy, build the scene around the plan's origin
(`x` = east, `z` = −north), with level `z`'s floor at `y = plan.floors[z]`, then:

```gdscript
var house: Node3D = scenes[copy.plan].instantiate()
var stands = ws.ground_point(copy)                 # the ground under the middle of the building
var ground := my_terrain_height(stands.x, stands.y)  # your game's own terrain
house.position = Vector3(copy.world.x - near.x, ground, -(copy.world.y - near.y))   # near: a spot close by, to keep precision
house.rotation.y = -deg_to_rad(copy.rotation)
house.scale.x = -1.0 if copy.mirror else 1.0
```

In 2D, use `Vector2(copy.world.x - near.x, -(copy.world.y - near.y))` and `rotation =
deg_to_rad(copy.rotation)`, with the same `scale.x`. Copies are shared, read-only dictionaries.

### Heights, regions and the rest

`world_height` reads the world's height raster (`world_heights/<root>.r32` and `.json`), which
the editor's server builds and keeps up to date. It's `null` when the root map has no heights, or
off the raster.

Positions are dictionaries of 64-bit floats, not `Vector2` (32-bit; about half a meter of error
at world scale). Use `Vector2(w.x, w.y)` near your local origin if you need one.

`regions_at` lists the named regions holding a world point, seen from a map: its own
(innermost first), then those of the maps above it, each name once (compared in lower case).

Methods return `null` for maps that aren't placed in the world set.

`WorldSetCoords.VERSION` is the addon's version, the same as the Python package's: both get the
same features and pass the same shared tests.

The method is specified in `docs/world-coordinates.md` of the Fantasy Map Builder repository.
`clients/godot/tests/run_tests.gd` checks this addon against the shared test suite.
