# File Format

Everything the editor saves is a plain file in a [world set folder](#world-set-folders-and-mapset-packages):
Tiled maps and tilesets, a world set file, and height files. Tiled can open every map directly,
and a game engine can read them without the editor.

---

## Maps (`.tmj`)

Maps are [Tiled](https://www.mapeditor.org/) JSON maps (`.tmj`). The editor keeps everything Tiled
knows about, and stores its own settings as Tiled **custom properties**, so Tiled keeps them too
when it saves a map.

| Editor concept | Tiled JSON |
|--------|------------|
| Square map | root `map` with `orientation: "orthogonal"` |
| Hex map | root `map` with `orientation: "hexagonal"`, `hexsidelength`, `staggeraxis`, `staggerindex` (see [Map Types](map-types.md#hex-maps)) |
| Tile layer | layer of type `"tilelayer"` |
| Object layer | layer of type `"objectgroup"` |
| Tileset | a `tilesets` entry with `firstgid` and `source` (an external `.tsj`) |
| Object | an object in an object group |

**Tile data** is a flat, row-major array of [global tile IDs](tilesets.md#global-tile-ids-gids)
(`0` = empty). The editor writes it the way Tiled does: one map row per line, which keeps files
small and readable.

---

## Editor custom properties

| Where | Name | Type | Meaning |
|---|---|---|---|
| Map | `scale` | string | Scale preset ID: `room`, `battle`, `dungeon`, `site`, `town`, `city`, `local`, `province`, `kingdom`, `continent`, `world` |
| Map | `units` | string | `metric` or `imperial`; absent = the world set's default |
| Map | `metersPerUnit` | float | Cell size in meters. Written on every save (from `scale` and the units when `scale` is a preset), so readers needn't know the presets; also a custom cell size when `scale` isn't one ([World Coordinates](world-coordinates.md#1-cell-size)) |
| Map | `heights` | file | `../heights/<map>.tif` ([elevation](#elevation-files)) |
| Map | `wrapX` | bool | `true`: a root map whose east edge continues at its west edge ([A world that wraps](world-sets.md#a-world-that-wraps)); absent = off. On square maps the last column of heights then equals the first |
| Map | `sea` | bool | `false` turns off the automatic sea below 0 m ([Elevation](elevation.md#lakes-and-seas)); absent = on |
| Tileset | `mapeditor.swatch` | bool | The tileset's image is a generated color swatch; the real data is each tile's color |
| Tile | `color_r`, `color_g`, `color_b` | int | Display color (color-only tilesets) |
| Tile | `category` | string | `TERRAIN`, `WALL`, `OBJECT` or `SPECIAL` |
| Tile | `heightBase`, `heightRelief` | float | Terrain height settings in meters ([Elevation](elevation.md#heights-from-terrain)) |
| Tile | `heightOffset` | float | Relative terrain height in meters: above (+) or below (−) the ground around it, instead of `heightBase` ([Relative terrain](elevation.md#relative-terrain-detail-maps)) |
| Object (point, type `spot height`) | `height` | float | Known ground height in meters |
| Object (point, type `spot height`) | `reach` | float | How far it pulls the surface, in cells (default 10) |
| Object (polyline or polygon, type `contour`) | `height` | float | Contour height in meters ([Elevation](elevation.md#contour-lines)) |
| Object (polyline or polygon, type `contour`) | `reach` | float | How far it pulls the surface, in cells (default 10) |
| Object (point, type `water`) | `height` | float | A lake's or sea's surface height in meters ([Elevation](elevation.md#lakes-and-seas)) |
| Map | `levelHeight` | float | From this map's floor to the next level's, in meters, the floor above included ([Ceilings](elevation.md#ceilings)); absent = none. Not used on a floor plan's levels, whose heights are [in the plan](#floor-plans) |
| Map | `headroom` | float | From before `levelHeight`: the ceiling's height above the floor, in meters. Read when there's no `levelHeight`, which replaces it when set |
| Map | `slab` | float | Thickness of the map's floor, in meters: the level below's ceiling is this much under it; absent = the world set's `floorSlabM`. Not used on a floor plan's levels |
| Object (polygon, type `ceiling`) | `headroom` | float | Ceiling height above the floor inside the shape, in meters ([Ceilings](elevation.md#ceilings)) |
| Object (polygon, type `ceiling (open)`) | — | — | No roof, ground or map's `headroom` inside the shape: open to the sky, up to any level above |
| Object (polygon, type `region`) | — | — | A named region; the name is the object's name, matched without regard to case ([Regions](regions.md)). The editor puts new ones on a `Regions` layer |
| Object (point, type `world-origin`) | — | — | The world origin, on a world set's root map ([World Coordinates](world-coordinates.md#5-the-world-origin)); the editor puts it on a `World` layer |
| Object (polyline) | type | — | Line class ID, e.g. `major-road`, `river` ([Roads & Rivers](roads-rivers.md)); `contour` is a contour line instead |
| Object (polyline) | `widths` | string | Width in meters per point, comma-separated; blank = class width (e.g. `",,25,40"`) |
| Object (polyline) | `refines` | string | `<map>#<object id>` of the line this one refines |
| Object (polygon: a shape) | `refines` | string | `<map>#<object id>` of the shape this one refines: it's hidden inside this map's area, and this one shows (see [Shapes](shapes.md#across-map-scales)) |
| Map | `locationGroups` | string | JSON: how many of each group's prop locations are used, `{ "<group>": { "min": 1, "max": 3 } }`, or `{ "<group>": { "together": 0.5 } }` for all or none with that chance; a group not listed uses exactly one ([Prop locations](#prop-locations)) |
| Object (point or rectangle) | type | — | A prop location's kind ID, e.g. `chest` ([Prop locations](props.md)) |
| Object (point or rectangle) | `chance` | float | How likely the location is used, 0–1; absent = 1 (always) |
| Object (point or rectangle) | `group` | string | The group it's chosen with |

### Prop locations

A prop location ([Prop locations](props.md)) is a point (`"point": true`, or a width and
height of 0) or a rectangle (width and height above 0) on an object layer, shown or hidden. These
don't count: objects of type `spot height`, `water`, `world-origin`, `contour`, `ceiling` or
`ceiling (open)`, and polygons, polylines, ellipses, tile objects (`gid`) and text objects. Read it as:

- **Kind:** the object's `type` (Tiled 1.9's `class` too; empty: a plain point). Kinds match
  their IDs without regard to case.
- **Facing:** `rotation`, degrees clockwise; 0 faces up the map (towards −y). Absent = 0.
- **Footprint:** a rectangle's `width` (across the facing) and `height` (along it), in map
  pixels. A point has none.
- **Position:** a point's `x`, `y`; a rectangle's centre. Tiled turns a rectangle about its
  top-left corner, so its centre is `x + (w/2)·cos r − (h/2)·sin r`, `y + (w/2)·sin r + (h/2)·cos r`
  for rotation `r`.
- **Chance:** the `chance` property when it's a number, kept within 0–1; otherwise (absent,
  text) 1.
- **Group:** the `group` property when it's text, trimmed; otherwise none.
- **Group rules:** the map's `locationGroups` property. A rule with a finite number `together` is
  an **all together** rule: that's its chance, kept within 0–1, and any `min` and `max` don't
  count. Otherwise a rule counts when its `min` and `max` are finite numbers with
  0 ≤ `min` ≤ `max` (rounded down); a group without one uses exactly one.
- **Footprint in meters:** divide by the map's pixels per meter: the mean of the cell pitch
  across and down (the distance between cell centres, in pixels), divided by the
  [cell size](world-coordinates.md#1-cell-size).

**What the rules mean.** A location not in a group is used with probability `chance`. For each
group, a client uses between `min` and `max` of its locations (at most as many as it has), and
picks which with `chance` as each one's weight. A group with an all together rule is used whole
with its rule's chance, or not at all; its locations' own chances don't count. In either kind
of group, a location with chance 0 is never used.

#### The default chooser

Games may choose however they like. The client libraries and the editor share a default that
gives the same answer everywhere for the same seed and map:

1. **Random numbers:** Mulberry32 (32-bit), seeded with the 32-bit FNV-1a hash of the UTF-8 text
   `<seed>/<map name>`, e.g. `42/nauram-inn`. A seed is text; a whole number is written as its
   decimal digits. Each draw is the generator's 32-bit output divided by 2³², in [0, 1).
2. Take the map's locations in order of object ID.
3. Each location **not in a group**, in that order: one draw. It's used if the draw is below its
   chance.
4. Then each **group**, in the order its first location comes: its candidates are its locations
   with a chance above 0, in ID order. If its rule is **all together**: one draw; all the
   candidates are used if the draw is below the rule's `together`, else none. Otherwise, cap the rule's `min` and `max` at the number of
   candidates; one draw gives how many are used: `min + floor(draw × (max − min + 1))`. Then for
   each one used: add up the candidates' chances (in order), make one draw, multiply it by the
   total, and take the first candidate whose running total of chances is above that. Remove it
   from the candidates.
5. **Rolling again** from the same seed (a *roller*): a map's next roll carries on drawing from
   that map's numbers where its last roll stopped, from step 2. Each map has its own numbers,
   started on its first roll, so rolls of other maps in between change nothing. A roller's
   first roll of a map is the same as a single choice with that seed.

The reference is `frontend/src/utils/locationChoice.ts`; `clients/conformance/expected_locations.json`
gives hashes, draws and choices to test against.

On a map with `wrapX`, a line or shape across the seam is one object: its `x` is on the map, and its
points carry on past the edge (below 0, or beyond the map's width) without jumping back.

---

## Object shapes

| Shape | Tiled representation |
|-------|---------------------|
| Point | `"point": true` |
| Rectangle | `width` and `height` |
| Ellipse | `"ellipse": true` |
| Polygon | `polygon`: points relative to `x`, `y` |
| Polyline (roads, rivers) | `polyline`: points relative to `x`, `y` |
| Tile object | `gid` (anchored at its bottom-left, as in Tiled) |

Object `x`, `y` are map pixels, as in Tiled.

---

## Tilesets (`.tsj`)

Each world set keeps its tilesets as Tiled **external tilesets** in `tilesets/`, shared by its
maps (`"source": "../tilesets/<Name>.tsj"`). Saving a map writes its tilesets back to these files,
so edits are shared. A color-only tileset gets a generated swatch PNG next to it, marked with
`mapeditor.swatch`: each tile's color with its terrain symbol drawn over it. See [Tilesets](tilesets.md).

---

## World set file

`<World set>/<World set>.worldset.json`:

```json
{
  "name": "Brakka",
  "version": "1.0",
  "units": "metric",
  "generation": { "seed": 1474163110, "featureSizeM": 20000, "roughness": 0.5 },
  "lineClasses": [
    { "id": "major-road", "name": "Major road", "kind": "road", "widthM": 8, "color": "#f2e2b8" }
  ],
  "nodes": [
    { "mapName": "world", "parentMapName": null, "parentAnchor": null, "z": 0 },
    {
      "mapName": "nauram-town",
      "parentMapName": "nauram-region",
      "parentAnchor": { "col": 13, "row": 16 },
      "parentOffset": { "x": 0.044, "y": -0.481 },
      "z": 0,
      "zLabel": "Ground"
    }
  ]
}
```

| Field | Meaning |
|---|---|
| `units` | Default units for maps that don't set their own; absent = metric |
| `generation` | Height generation settings shared by the world set ([Generate](elevation.md#generate)); absent until used. `roughness` absent = 0.5 |
| `lineClasses` | Road and river classes; absent = the built-in set |
| `locationKinds` | Prop location kinds: `id`, `name`, `icon`, `color`, optional `category` (the menu heading), `footprintM` (`{ "w": 1, "l": 2 }`, meters) and `properties` (given to new locations); absent = the built-in set ([Prop locations](props.md#kinds)) |
| `floorSlabM` | Floor thickness between Z levels, in meters ([Ceilings](elevation.md#ceilings)); absent = 0.3 |
| `worldHeightSpacingM` | Spacing of the [world heights](#world-heights), in meters; absent = 25 km |
| `nodes` | One entry per placed map |
| `nodes[].parentAnchor` | The parent cell it sits on; `null` for a root |
| `nodes[].parentOffset` | Optional fine position: how far, in parent cells, its centre is moved from its default spot (centred on the anchor) |
| `nodes[].z`, `zLabel` | Level (0 = ground, +1 … floors, −1 … below) and an optional label |

Rules the editor keeps: each map appears at most once; a node has both a parent and an anchor or
neither; there are no cycles. Maps in `maps/` without a node are "unplaced".

---

## Elevation files

| File | Format |
|---|---|
| `heights/<map>.tif` | Single-band 32-bit signed integer TIFF: absolute height in **whole centimeters** (sea level = 0) |
| `heights/<map>.mask.png` | 8-bit grayscale, same size: `255` where the height was set by hand (protected), `0` elsewhere |

Samples are at cell **corners** on square maps (`(width + 1) × (height + 1)`) and at hex
**centres** on hex maps (`width × height`), row-major, top-left first. The map links its heights
with the `heights` file property; the mask sits beside the TIFF by name.

Game engines usually import 16-bit heightmaps with a vertical scale. The editor's
[Export heightmap](elevation.md#heightmaps-for-game-engines) writes those, or a reader can convert
these 32-bit centimeter values itself.

### Exported heightmaps

**Export heightmap** writes `<map>.heightmap.png` (16-bit grayscale) or `<map>.heightmap.r16`
(16-bit unsigned, little-endian, no header), and `<map>.heightmap.json` beside it:

```json
{
  "map": "inn-ground", "format": "png", "width": 21, "height": 21,
  "minM": 96, "maxM": 104.2, "metersPerStep": 0.000125124,
  "spacingXM": 1, "spacingYM": 1, "widthM": 20, "heightM": 20,
  "rowOrder": "top-first"
}
```

A sample of `s` steps (0 … 65535) is `minM + s × metersPerStep` meters high. Rows run from the
map's top (north) edge, columns from its left; samples are `spacingXM` / `spacingYM` meters
apart, `widthM × heightM` from the first to the last. RAW files add `"byteOrder":
"little-endian"`; `"assembled": true` means child maps' heights are included. The PNG also
carries the same JSON in a `heightmap` text chunk.

Square maps export their corner samples as they are; hex maps are sampled onto a square grid
through the hex centres, one sample per hex each way. The **2ⁿ + 1** size stretches either to a
square of 33 … 4097 samples.

### World heights

The server keeps one height raster per root map with heights
([The whole world](elevation.md#the-whole-world)) in `world_heights/`:

| File | Format |
|---|---|
| `world_heights/<root>.r32` | 32-bit floats, little-endian, no header: height in **meters**, row-major from the north-west |
| `world_heights/<root>.json` | The grid |
| `world_heights/.source` | A fingerprint of the files it was built from (the server's, to tell when to rebuild) |

```json
{
  "root": "world", "format": "float32le", "units": "m", "cols": 1600, "rows": 800,
  "west": -20000000, "north": 10000000, "east": 20000000, "south": -10000000,
  "spacingX": 25000, "spacingY": 25000, "wrapsX": true, "min": -4080.02, "max": 4986.86
}
```

Positions are [world coordinates](world-coordinates.md) (meters, x east, y north). Sample
`(i, j)` is at `(west + (i + 0.5) × spacingX, north − (j + 0.5) × spacingY)`: the grid's cells
tile the root map's extent, from `west` to `east` and `north` to `south`. With `wrapsX` the
world repeats every `east − west` meters, and sample `cols − 1` is followed by sample 0.

Reading a height between samples: bilinear between the four around it, holding the edge value
past the outer sample centres (and wrapping round with `wrapsX`). That's what the libraries'
`world_height` does.

The files are derived: the server rebuilds them when their sources change, and `.mapset`
packages leave them out. Changing them by hand has no effect on the maps.

---

## Floor plans

The world set's floor plan library ([Floor Plans](floorplans.md)): one folder per plan.

```
floorplans/<plan>/
  <plan>.floorplan.json   manifest
  levels/<z>.tmj          one map per level: 0 = ground, 1, 2 … above, -1, -2 … below
  heights/<z>.tif, <z>.mask.png   a level's heights, as for maps, but from its own floor
```

A level is an ordinary Tiled map, with its file references relative to its own folder: its
tilesets are the world set's (`../../../tilesets/<name>.tsj`) and its `heights` property is
`../heights/<z>.tif`. The editor and the API name a level `<plan>@<z>` (`House A@0`,
`House A@-1`) wherever they name a map; `@` is never in a map name.

`<plan>.floorplan.json`:

```json
{
  "name": "House A",
  "version": 1,
  "type": "house",
  "storyM": 3.5,
  "levels": [{ "z": -1, "label": "Cellar", "heightM": 2.4 }, { "z": 0, "label": "Ground", "slabM": 0.5 }, { "z": 1 }],
  "outline": [
    { "outer": [[-4, -1], [-1, -1], [-1, 1], [2, 1], [2, 3], [-4, 3]], "holes": [] }
  ]
}
```

| Field | Meaning |
|---|---|
| `name` | The plan's name: its folder's name |
| `version` | `1` |
| `type` | A shape type (`house`, `shop` …): tints its copies; absent = none |
| `storyM` | From one level's floor to the next, in meters; absent = 3. For the levels without a `heightM` |
| `levels` | Every level with a map, by `z`, with an optional `label`, and an optional `heightM`: meters from its floor to the next one's (absent = `storyM`), and an optional `slabM`: the thickness of its floor in meters, 0 or more (absent = the world set's `floorSlabM`). Level 0's floor is on the ground a copy stands on, level 1's is level 0's height above it, a cellar's its own height below it, and so on; a level's heights file, if any, adds to its floor. Kept by the server: a level is listed when its map is first saved, and dropped when it's deleted. Numbered without gaps: adding or deleting a level renumbers the ones beyond it, files included |
| `outline` | Level 0's filled cells (a tile in any tile layer), square or hex, in meters from the center of level 0 ([Plan coordinates](world-coordinates.md#9-floor-plans)), `x` east and `y` north: one or more pieces, largest first, each an `outer` ring (counter-clockwise) and any `holes` (clockwise). Cells touching only at a corner are separate pieces. Traced by the server whenever level 0 is saved; absent until then |

### Copies on maps

A copy of a floor plan is a polygon object on an object layer:

```json
{
  "id": 12, "name": "The Old Well", "type": "house", "x": 512, "y": 320, "rotation": 90,
  "width": 0, "height": 0, "visible": true,
  "polygon": [{ "x": -64, "y": 16 }, { "x": -16, "y": 16 }, { "x": -16, "y": -16 }],
  "properties": [
    { "name": "floorplan", "type": "string", "value": "House A" },
    { "name": "mirror", "type": "bool", "value": true }
  ]
}
```

| Field | Meaning |
|---|---|
| `floorplan` | The plan's name. Renaming a plan in the editor changes it on every map |
| `mirror` | Flipped left to right, before turning; left out when false |
| `x`, `y` | Where the plan's origin (the centre of level 0) is, in map pixels |
| `rotation` | Degrees clockwise about (`x`, `y`), as in Tiled |
| `name` | The building's own name; empty shows the plan's |
| `polygon`, `type` | The largest piece of the plan's outline, mirrored and at the map's scale, and the plan's type. They're for Tiled: the editor takes them from the plan whenever it opens the map, and stores them on the next save |

A spot `(east, north)` on the plan, in meters, is on the map at: negate `east` if `mirror`, multiply by
the map's pixels per meter (`y` down), turn by `rotation`, add `x`, `y`. For world positions, see
[World Coordinates](world-coordinates.md#9-floor-plans).

---

## World set folders and `.mapset` packages

Each world set is a self-contained folder in the data folder (default `world_sets/`; see
[Getting Started](getting-started.md#where-maps-are-stored)):

```
<World set>/
  <World set>.worldset.json   hierarchy, default units, generation, line classes
  maps/*.tmj                  placed and unplaced maps
  tilesets/*.tsj              shared Tiled external tilesets
  tilesets/*.png              generated color swatches and uploaded sprite sheets
  heights/*.tif, *.mask.png   elevation
  world_heights/*.r32, *.json the whole world's heights, built by the server
  floorplans/<plan>/          the floor plan library (see Floor plans below)
```

Maps reference tilesets and heights by relative path, so Tiled can open any map in the folder
directly.

A **`.mapset`** file is the same folder packaged as one plain zip, for moving a world set between
computers (File → World Sets… → Export / Import .mapset…):

```
mapset.json                          manifest
<World set>/<World set>.worldset.json
<World set>/maps/…
<World set>/tilesets/…
<World set>/heights/…
<World set>/floorplans/…
```

`mapset.json`:

| Field | Meaning |
|---|---|
| `format` | Always `"mapset"` |
| `formatVersion` | `1`. Readers should reject versions they don't know |
| `worldSet` | World set name; every other entry lives under `<worldSet>/` |
| `created` | UTC timestamp of the export (ISO 8601) |
| `files` | Every packaged file, as zip entry paths |

Notes for readers (e.g. a game-engine importer):

- Images and height files (`.png`, `.jpg`, `.gif`, `.webp`, `.tif`) are stored uncompressed, so
  they can be read in place; everything else is deflated.
- Hidden files (names starting with `.`) are never included, nor are the
  [world heights](#world-heights): the editor rebuilds them after an import.
- Extracting the zip gives a normal world set folder that Tiled can open.
- On import the editor refuses a name that already exists (HTTP 409) and can import under a new
  name, which renames the folder, the `.worldset.json` file and its `name` field.

An exported **floor plan** (`House A.mapset`) has the same format: a world set named after the plan, with
no maps, only `floorplans/House A/` and the tilesets its levels use. Its `.worldset.json` has the
original's units, line classes, prop kinds and floor thickness.

### Importing a single map or floor plan

File → World Sets… → *Import map…* copies one map, with the tilesets it uses, from another world
set or from a `.mapset` into the active world set. The map arrives unplaced. For each tileset the
target already has under the same name:

| Situation | Result |
|---|---|
| Identical tiles and image | Shared with the target |
| Different | You choose: **merge** (color-only tilesets with the same tile size), **keep both** (the imported one is stored as `<Name> (2)`), or **use this world set's** |

Merging matches tiles by ID and never changes how existing maps look: where the same ID holds a
different tile, the target's tile keeps the ID and the imported tile is added under a new one (the
imported map's GIDs are renumbered, flip flags preserved). If the map inherited its units from
its old world set and the new one's default differs, its units are pinned so it keeps its size.

**Import…** in the Floor plans section copies a floor plan the same way, with its levels, heights and
manifest. A tileset its levels share is added or merged once, and every level uses the result.

If a map using a merged tileset was already open, saving it keeps the tiles the merge added.
