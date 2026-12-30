# World Coordinates

Every point of every placed map in a world set has a **world position**: meters **east (x)** and
**north (y)** of the world's origin. A weather system, a MUD or a game can use it to tell where
things are without asking the editor. This page specifies how to work it out from the files
alone. Three implementations follow it and are checked against each other:

| Implementation | Where | Use it from |
|---|---|---|
| **Godot 4 addon** (GDScript) | `clients/godot/addons/worldset_coords/` | Any Godot 4 project, every export platform |
| **Python package** | `clients/python/worldset_coords/` | Scripts, servers (no dependencies) |
| **Editor** (TypeScript, the reference) | `frontend/src/utils/worldCoords.ts`, `regions.ts`, `locations.ts`, `locationChoice.ts`, `planCoords.ts` | The status bar and Inspect card |

Another language only needs to follow the steps below and pass the shared test suite
([Conformance](#conformance)).

---

## What you read

A world set is a folder (see [File Format](file-format.md)):

- `<name>.worldset.json`: `units` (the default unit system, `metric` when absent) and `nodes`,
  one per placed map, with `mapName`, `parentMapName` (null for a root), `parentAnchor`
  `{col, row}`, the optional `parentOffset` `{x, y}`, and `z`.
- `maps/<map>.tmj`: Tiled JSON. You need `orientation`, `width`, `height`, `tilewidth`,
  `tileheight`, for hex maps `hexsidelength`, `staggeraxis`, `staggerindex`, the custom
  properties `metersPerUnit`, `scale` and `units`, from the root map `wrapX` and the origin object,
  and for [regions](#7-named-regions) the polygon objects of type `region`.

A map without a node is not placed, and has no world position. Nor does a map whose chain of
parents is broken (a missing map or anchor, a loop) or one that has no cell size.

---

## 1. Cell size

A map's **cell size** `m` (meters per cell) is its `metersPerUnit` custom property. The editor's
server writes it every time it saves a map.

Older files may lack it. Then use the scale preset named by the `scale` property, in the map's
`units` property, else the world set's `units`, else metric:

| `scale` | metric (m) | imperial (ft) |
|---|---|---|
| `room` | 1 | 2 |
| `battle` | 2 | 5 |
| `dungeon` | 5 | 10 |
| `site` | 10 | 30 |
| `town` | 50 | 150 |
| `city` | 250 | 660 |
| `local` | 1,000 | 5,280 |
| `province` | 5,000 | 31,680 |
| `kingdom` | 25,000 | 158,400 |
| `continent` | 100,000 | 528,000 |
| `world` | 500,000 | 2,640,000 |

One foot is exactly 0.3048 m.

---

## 2. Cell space

Each map has a **cell space** `(u, v)`: one unit per cell along both axes, with `u` growing to the
right (east) and `v` downwards (south), as map pixels do.

A map pixel `(x, y)` converts with a pitch `(px, py)` and the centre `(cx, cy)` of cell (0, 0):

```
u = 0.5 + (x − cx) / px        x = cx + (u − 0.5) × px
v = 0.5 + (y − cy) / py        y = cy + (v − 0.5) × py
```

**Square maps:** `px = tilewidth`, `py = tileheight`, `cx = tilewidth / 2`, `cy = tileheight / 2`.
So `u = x / tilewidth`, and cell `(col, row)` spans `[col, col + 1] × [row, row + 1]`.

**Hex maps** use Tiled's hex layout. With `half(n)` meaning n / 2 truncated towards zero:

```
staggerX     = staggeraxis is "x" (or absent)       staggerEven = staggerindex is "even"
side         = hexsidelength truncated to an integer
sideX, sideY = (side, 0) if staggerX else (0, side)
offsetX      = half(tilewidth − sideX)               offsetY = half(tileheight − sideY)
columnWidth  = offsetX + sideX                       rowHeight = offsetY + sideY
hexWidth     = columnWidth + offsetX                 hexHeight = rowHeight + offsetY
staggered(i) = (i is odd) ≠ staggerEven

top-left of hex (col, row):
  staggerX:  ( col × columnWidth,
               row × (hexHeight + sideY) + (rowHeight if staggered(col) else 0) )
  else:      ( col × (hexWidth + sideX) + (columnWidth if staggered(row) else 0),
               row × rowHeight )
centre = top-left + (hexWidth / 2, hexHeight / 2)
```

Then `(cx, cy)` is the centre of hex (0, 0), `px` is the x distance from it to the centre of hex
(1, 0), and `py` the y distance to the centre of hex (0, 1). Use 1 for either if it comes out as 0.

The **centre of a cell** is `((col + 0.5) × tilewidth, (row + 0.5) × tileheight)` on square
maps, and the hex centre above on hex maps.

---

## 3. Where a child sits on its parent

A child map with `width × height` cells of size `m` on a parent with cells of size `M`, anchored at
`(col, row)` with offset `(ox, oy)` (0, 0 when absent). Everything here is in the parent's cell
space:

```
w = width × m / M                h = height × m / M          (the child's size)
fw = ceilCells(w)                fh = ceilCells(h)           (whole parent cells it covers)
colMin = col − floor(fw / 2)     colMax = col + floor((fw − 1) / 2)
rowMin = row − floor(fh / 2)     rowMax = row + floor((fh − 1) / 2)
centreU = (colMin + colMax + 1) / 2 + ox
centreV = (rowMin + rowMax + 1) / 2 + oy
left = centreU − w / 2           top = centreV − h / 2
```

`ceilCells(x)` rounds up, except that a value within `1e-9 × max(1, |x|)` of a whole number counts as
that number. This matters because unit conversions leave values like `31.000000000000004`.

`(left, top)` is where the child's cell-space (0, 0) lies in the parent's cell space.

---

## 4. Branch position

Walk from the map up its parents to the root (`parentMapName` null), adding up each step in
meters:

```
bx = Σ left × M        by = Σ top × M        (M: that step's parent cell size)
```

`(bx, by)` is the map's cell-space (0, 0) in meters east and south of the root's cell-space (0, 0).
A root has `(0, 0)`. Z levels (floors, cellars) are placed exactly like other children.

---

## 5. The world origin

The root map holds the **world origin**: a point object whose Tiled type (class) is
`world-origin`, in any object layer (the editor uses one called `World`). Its `x`, `y` are root
map pixels. A root without one has its origin at the centre of its cell space:
`(width / 2, height / 2)` in cell space, converted to pixels. The editor adds the object the first
time the root map is saved, and you can drag it with the Points tool.

Convert the origin to the root's cell space `(ou, ov)`. Then:

```
originX = ou × rootCellSize        originY = ov × rootCellSize
```

Each root is its own world. Maps under different roots don't share coordinates.

---

## 6. World position

For a pixel `(x, y)` of a map with cell size `m`, branch position `(bx, by)` and its root's
`(originX, originY)`:

```
(u, v) = cell space of (x, y)
worldX = bx + u × m − originX                 (east)
worldY = originY − (by + v × m)               (north)
```

And back:

```
u = (worldX + originX − bx) / m
v = (originY − worldY − by) / m
(x, y) = pixel of (u, v)
```

The cell at a world point is the one holding that pixel. On a square map that's `floor(u)`,
`floor(v)`. On a hex map it's the hex whose centre is nearest, checking the 3 × 3 cells around
`floor(u)`, `floor(v)`. None if no centre is within half a hex (`max(hexWidth, hexHeight) / 2`).

A map's **extent** is from pixel (0, 0) to its pixel size: `width × tilewidth` by
`height × tileheight` on square maps. On hex maps:
- **staggerX:** `width × columnWidth + offsetX` by `height × (hexHeight + sideY)`, plus `rowHeight` when `width > 1`.
- **otherwise:** `width × (hexWidth + sideX)`, plus `columnWidth` when `height > 1`, by `height × rowHeight + offsetY`.

**Maps at a world point:** the placed maps of a root whose extent holds the point. They're listed
with the smallest cells (most detailed) first; among equal cell sizes, Z = 0 comes before other
levels, then they're sorted by name.

### Worlds that wrap

A world **wraps east–west** when its root map has the `wrapX` custom property set to `true` and can
wrap: it is at least 4 cells wide, and if it is a hex map with `staggeraxis` `x`, its width is
even. (`wrapX` on any other map means nothing here.) Such a world is a cylinder of

```
circumference C = the root map's width × its cell size
```

meters, and a place's x repeats every `C`. Positions are **continuous**: everything above holds
unchanged, so there is no jump in a map that crosses the seam, and the same place can have an x
that differs by a multiple of `C`. Lookups **from** a world point accept any x:

- **The short way round** from `a` to `b` is `wrapDelta = d − C × floor(d / C + 0.5)`, with
  `d = b − a`: at least `−C / 2` and less than `C / 2`.
- **World to pixel, and maps at a world point:** first move the point's x to the turn nearest the
  middle of the map: `middle + wrapDelta(middle, x)`, where `middle` is halfway between the
  map's west and east extents.
- **The cell at a world point on the root map itself:** columns continue round the world. Take
  columns modulo `width`, so only the top and bottom are off the map. On a hex map, measure
  distances to the unwrapped columns before taking the modulo.

Nothing wraps north–south. The map is a flat sheet rolled into a cylinder: every cell counts as
the same size, so east–west distances are too long away from the equator, if the map stands
for a globe.

Heights (z) are already absolute: meters above sea level, in each map's height file (see
[Elevation files](file-format.md#elevation-files)).

---

## 7. Named regions

A [region](regions.md) is a polygon object of type `region` (any case; Tiled 1.9 writes it as
`class`) with three corners or more and a name. Its corners are the object's `x`, `y` plus each
`polygon` point, in map pixels. A region with an empty name (after trimming) doesn't count.

**Regions at a world point, seen from map M.** Start with the list empty, then for M, its
parent, its grandparent and so on up to the root:

1. Convert the point to a pixel of that map (world to pixel, as above).
2. Find the map's regions that hold the pixel, by the even-odd rule. On a map with `wrapX` that
   can wrap, also try the pixel a whole number of turns (`width` × the cell-space pitch in x, in
   pixels) east or west, so a region drawn across the seam holds spots by the other edge too.
3. Sort them by area (shoelace formula, in pixels), smallest first; equal areas keep drawing
   order (layers bottom to top, objects in file order).
4. Append each one whose name isn't in the list yet. Names compare trimmed and in lower case.

The result is innermost first, the map's own regions before those of the maps above. A map
that isn't placed has no answer (null / `None`).

## 8. Prop locations

A map's [prop locations](props.md) (doors, chests, spawn points…) are read as
[File Format](file-format.md#prop-locations) describes: kind, centre, facing, footprint,
chance, group and properties. Their world position is their centre's (pixel to world, as above),
and their facing is clockwise from north, as maps aren't turned. Which ones a game uses is up to
it; the libraries offer the [default chooser](file-format.md#the-default-chooser), which gives
the same answer in every implementation for the same seed.

## 9. Floor plans

A [floor plan](floorplans.md) can stand in many places at once, so a spot inside one has no world
position of its own. Where it is depends on *which copy* you mean: a place inside a building is a
copy plus a spot on its plan.

**Plan coordinates** are meters from the centre of level 0, `east` and `north`, as in the plan's
[outline](file-format.md#floor-plans). Every level is centred on the same spot, so for a level of
`width × height` cells of size `m`, with `(u, v)` in its [cell space](#2-cell-space):

```
east = (u − width / 2) × mx       north = (height / 2 − v) × my
```

On a square level, `mx` and `my` are both `m`. On a **hex level**, whose cells are closer together one
way than the other, they are `mx = m × px / p` and `my = m × py / p`, where `p` is the mean of the
pitches `px` and `py`. That is one scale both ways, `p / m` pixels per meter, so hexes keep their
shape and a hex covers about as much floor as a square cell of the same size.

**A copy** is a polygon object with a `floorplan` property ([File
Format](file-format.md#copies-on-maps)). The world position `(X, Y)` of its `x`, `y` is where
the plan's origin is, and `t` is its `rotation`, clockwise. For a spot on the plan:

```
e = −east if mirror else east
worldX = X + e × cos t + north × sin t
worldY = Y + north × cos t − e × sin t
```

And back, with `dx = worldX − X` (the short way round in a [world that wraps](#worlds-that-wrap))
and `dy = worldY − Y`:

```
e = dx × cos t − dy × sin t       east = −e if mirror else e
north = dx × sin t + dy × cos t
```

A direction `f` on the plan (degrees clockwise from north) is `f + t` in the world, or `−f + t` when
mirrored.

A copy is never stretched. On a square map this is exactly where the editor draws it. A hex
map's pixels don't cover the same distance across and down, so there the outline the editor draws
is approximate, about 8% too long one way and too short the other with the usual hex tiles: go by the
world position.

**Copies at a world point, on map M:** convert the point to plan coordinates for each of M's copies,
and keep those whose plan's outline holds it, by the even-odd rule over all its rings (so a courtyard
isn't in the building, and an outbuilding is). Sort them by the outline's area without its holes,
smallest first; equal areas keep drawing order. If the plan is missing or has no outline, use the
object's own corners: `east = x / ppm` (negated if `mirror`), `north = −y / ppm`, with `ppm` the map's
pixels per meter (the mean of its cell-space pitch in x and y, divided by the cell size).

**Heights.** Level 0's floor stands on the ground at the copy's *ground point*: the middle (of the
bounding box) of its outline's first piece, or of the object's own corners if the plan is missing,
converted to the world. A level's *height*, from its floor to the next one's, is its `heightM`, else the
plan's `storyM`, else 3 m. Level `z`'s floor is then the heights of levels 0 to `z − 1` above the
ground, or for a cellar those of levels `z` to −1 below it. A level's own [heights](file-format.md#floor-plans), if any, are added
to its floor.

**A copy's seed** is the text `<map>#<object id>`, e.g. `nauram-town#12`. It stays the same when other
copies are added, moved or removed, so a house seeded with it keeps its furnishing.

---

## Using the libraries

=== "Godot 4"

    Copy `clients/godot/addons/worldset_coords/` into your project's `addons/` folder.
    Positions come back as `{"x": float, "y": float}` dictionaries of 64-bit floats, not
    `Vector2`, which is 32-bit and loses about half a meter at world scale.

    ```gdscript
    var ws := WorldSetCoords.open("res://world_sets/Brakka")
    var w = ws.cell_to_world("nauram-town", 12, 7)        # {x, y} meters, or null
    var cell = ws.world_to_cell("nauram-town", w.x, w.y)  # Vector2i, or null
    for m in ws.maps_at(ws.roots()[0], w.x, w.y):         # most detailed first
        print(m.name, " z ", m.z, " at pixel ", m.pixel)
    var h = ws.world_height(ws.roots()[0], w.x, w.y)     # ground height in meters, or null
    for r in ws.regions_at("nauram-town", w.x, w.y):    # [{name, map, id}], innermost first
        print(r.name, " (drawn on ", r.map, ")")
    for l in ws.choose_locations("nauram-inn", 42):     # the prop locations used, seed 42
        print(l.kind, " at ", l.world, " facing ", l.facing)
    for hit in ws.copies_at("nauram-town", w.x, w.y):   # the building this spot is in
        print(hit.copy.plan, " ", hit.copy.seed, " at ", hit.plan_point)
    ```

=== "Python"

    ```bash
    pip install ./clients/python        # or put clients/python on PYTHONPATH
    ```

    ```python
    from worldset_coords import WorldSet

    ws = WorldSet.load("world_sets/Brakka")
    x, y = ws.cell_to_world("nauram-town", 12, 7)
    ws.world_to_cell("nauram-town", x, y)      # (col, row) or None
    [m.name for m in ws.maps_at(ws.roots[0], x, y)]
    ws.world_height(ws.roots[0], x, y)         # ground height in meters, or None
    [r.name for r in ws.regions_at("nauram-town", x, y)]   # innermost first
    ws.in_region("nauram-town", x, y, "the bowl")          # any case
    for l in ws.choose_locations("nauram-inn", 42):         # the prop locations used, seed 42
        print(l.kind, l.world, l.facing, l.footprint)
    for hit in ws.copies_at("nauram-town", x, y):           # the building this spot is in
        print(hit.copy.plan, hit.copy.seed, "at", hit.plan_point)
    ```

Both offer: `cell_size`, `roots`, `frame`, `pixel_to_world`, `cell_to_world`, `world_to_pixel`,
`world_to_cell`, `world_rect` (west, east, south, north) and `maps_at`, and for worlds that wrap
`world_width` (Godot: 0, Python: `None` when it doesn't) and `wrap_delta`.

`world_height(root, x, y)` reads the ground height in meters from the world's
[height raster](elevation.md#the-whole-world), which the editor's server keeps in the world set
folder ([format](file-format.md#world-heights)); `world_heights(root)` gives the raster itself. Both
give `null` / `None` when the root has no heights, or off the raster.

`regions_at(map, x, y)` lists the [named regions](#7-named-regions) holding world point (x, y),
seen from `map`: its own, innermost first, then those of the maps above it. Each comes with the
map it's drawn on and its object ID. For a cell, pass `cell_to_world(map, col, row)`; for "where
in the world", pass the first of `maps_at`. `in_region(map, x, y, name)` asks about one region,
ignoring case, and `regions(map)` gives a map's own regions with their corners.

`locations(map)` gives a map's [prop locations](#8-prop-locations): `id`, `layer`, `name`,
`kind`, `x`, `y` (map pixels), `world`, `facing`, `footprint` (meters; `footprint_px` in pixels),
`chance`, `group` and `properties`. `group_rules(map)` gives how many of each group are used
(`min`, `max`), or the chance that all of them are (`together`).
`choose_locations(map, seed)` runs the [default chooser](file-format.md#the-default-chooser) on a
map; `choose_among(locations, rules, seed, map)` runs it on a list you've filtered (Python:
`from worldset_coords import choose_among`; Godot: `WorldSetCoords.choose_among`).
The same seed always gives the same choice. For different choices from one seed (a town of
thirty houses on one floor plan), ask a roller: `location_roller(seed)` gives one, and each
`roller.choose_locations(map)` is that map's next roll (`roller.choose_among(locations, rules,
map)` for your own list). A game can keep one seed per save, and the houses come out the same
each time it rolls them in the same order. `location_kinds()` gives the world set's own kinds, or `null` / `None` when it uses the editor's
built-in ones: the libraries don't carry a copy of those, as a location's `kind` (its ID) is
what a game needs.

For [floor plans](#9-floor-plans):

| Method | Gives |
|---|---|
| `floor_plans` | The library's plans, by name (Python: a property) |
| `floor_plan(name)` | A plan: `type`, `levels` (z → label), `heights` (z → meters to the next floor), `floors` (z → the floor's meters above the ground), `story` and `outline` in plan meters |
| `level_name(plan, z)` | A level's name, `House A@0`. Everything that takes a map's name takes a level's too: `cell_size`, `locations`, `choose_locations`, `map_data`… but a level has no world position |
| `copies(map)` | A map's copies: `id`, `layer`, `name` (the building's own, or empty), `plan`, `x`, `y`, `world`, `mirror`, `rotation`, `seed` and `properties` |
| `copies_at(map, x, y)` | The copies a world point is in, each with its `copy` and the `plan_point` there |
| `ground_point(copy)` | The world point whose ground the copy stands on. The libraries don't read a map's own heights: ask your game's terrain |
| `plan_to_world(copy, east, north)`, `world_to_plan(copy, x, y)` | Between a plan and the world, for one copy |
| `cell_to_plan`, `pixel_to_plan`, `plan_to_cell`, `plan_to_pixel` | Between a level's cells or pixels and plan meters |
| `place_locations(copy, locations)` | A level's prop locations with `world` and `facing` as they are for that copy |

So to furnish every house in a town, each in its own way:

=== "Godot 4"

    ```gdscript
    for copy in ws.copies("nauram-town"):
        var level := WorldSetCoords.level_name(copy.plan, 0)
        for l in ws.place_locations(copy, ws.choose_locations(level, copy.seed)):
            print(l.kind, " at ", l.world, " facing ", l.facing)
    ```

=== "Python"

    ```python
    from worldset_coords import level_name

    for copy in ws.copies("nauram-town"):
        for l in ws.place_locations(copy, ws.choose_locations(level_name(copy.plan, 0), copy.seed)):
            print(l.kind, l.world, l.facing)
    ```

A seed is text, so for a different town in each saved game, put the game's own seed in front:
`"%s/%s" % [save_seed, copy.seed]`. `copies` reads one map. A building can also be drawn again on a
more detailed map, as a copy whose `refines` property names the first one's seed
([Shapes](shapes.md#drawing-a-building-in-more-detail)): they're the same building, so use one.

---

## Conformance

`clients/conformance/` holds a small world set, `Conformance/`, and `expected.json`, the
reference implementation's answers for it. The world set covers square and both kinds of hex
map, offsets, Z levels, imperial units, a file without `metersPerUnit`, a second root without an
origin object, an unplaced map, worlds that wrap, and named regions (nested, inherited, the same
name in another case, equal areas, a region across the seam). Answers are in meters and should match within 1e-6.

CI runs all three implementations against it: pytest for Python, a headless Godot for the addon,
and Vitest for the reference. The scale table has one source, `frontend/src/data/mapScales.json`, which the editor and its server
both read. The libraries embed copies so they work on their own, and the table
[above](#1-cell-size) is another. Tests fail if any of them differs from the source. To change a
scale, edit the source, then update those three.

Prop locations have theirs in `expected_locations.json`, from props on the `cellar` (every
reading rule, groups, damaged rules), `province` (a hex map) and `vault` (groups used all
together) maps: each location as read,
the group rules, the hashes and first draws of the generator, and the default chooser's answers
for several seeds.

Floor plans have theirs in `expected_floorplans.json`, from the library in `Conformance/floorplans/`
(a courtyard, an outbuilding, levels with different cell sizes, a plan with nothing on it, a hex
plan) and its copies on the `city` (turned, mirrored, overlapping, a missing plan), `province` (a hex map), `ring`
(across the seam) and `vault` (not placed) maps.

World heights have their own answers, `expected_heights.json`, and rasters in
`Conformance/world_heights/`, made by the reference (`frontend/src/utils/worldHeights.ts`) from
heights given by a formula to some of the maps. The server's builder is checked against those
rasters, and the libraries' `world_height` against the answers.

After changing the reference, regenerate the answers:

```bash
cd frontend
UPDATE_CONFORMANCE=1 npx vitest run src/__tests__/worldCoords.test.ts src/__tests__/worldHeights.test.ts src/__tests__/locationConformance.test.ts src/__tests__/floorPlanConformance.test.ts   # PowerShell: $env:UPDATE_CONFORMANCE=1
```

Run the Godot tests locally with:

```bash
godot --headless --path clients/godot --import
godot --headless --path clients/godot --script res://tests/run_tests.gd
```
