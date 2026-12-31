# Tilesets

A **tileset** is a palette of tiles: a PNG sprite sheet, or a set of plain colors. Tiles are
painted onto tile layers; each tile can carry a name and custom properties.

---

## Shared by the world set

A world set keeps its tilesets as **Tiled external tilesets** (`tilesets/<Name>.tsj`) that every
map in it refers to. Change a tile (its name, color, or height settings) and every map using that
tileset shows the change. Tiled opens these files directly.

Color-only tilesets also get a generated swatch image (`tilesets/<Name>.png`) so Tiled can show
them, with each tile's [terrain symbol](#terrain-symbols); the editor draws them from each tile's
`color_r` / `color_g` / `color_b` properties.

---

## Managing tilesets

**Edit → Manage Tilesets…** lists the open map's tilesets:

| Action | Effect |
|---|---|
| **Add Coarse Detail** / **Add Fine Detail** | Adds a built-in color tileset (once): the world set's copy if it has one (see [Existing world sets](#existing-world-sets)); the one that suits the map's scale is listed first |
| **Add from PNG…** | Adds your own sprite sheet: give a name and the tile size; one tile per cell of the sheet |
| **Heights…** | Base height or offset, and relief, for each terrain type (see below) |
| **Remove** | Removes a tileset no layer uses |

The **tile palette**, in the Terrain tool's panel, shows every tileset of the map, each under its
name when there are several; hover a tile to see
its name, click to select it for painting and filling. Hide the tool panel with its × or `P`.

---

## Terrain heights

Each tile can have optional custom properties (floats, meters), used by
[Heights from terrain](elevation.md#heights-from-terrain) and [Generate](elevation.md#generate):

| Property | Meaning |
|---|---|
| `heightBase` | **Absolute**: typical ground height of this terrain, above sea level |
| `heightOffset` | **Relative**: how far this terrain sits above (+) or below (−) the ground around it |
| `heightRelief` | How much the ground varies within it |

A tileset is either absolute or relative. Landscape tilesets (world to province maps) use
base heights; detail tilesets (towns, sites, rooms) use offsets, so a pond is 1.5 m below the
fields around it wherever the town is. The ground is the parent map's
([Relative terrain](elevation.md#relative-terrain-detail-maps)).

Edit them with **Heights…** (in the map's units), choosing **Absolute (landscape)** or
**Relative to the parent's ground (detail)**. A tileset that has settings opens in its own
mode; one without any starts on Relative, except Coarse Detail. **Suggest values** fills blanks for common
terrain names, with base heights or offsets to suit; nothing changes until **Apply**. They're
saved into the shared `.tsj` when the map is saved.

The built-in **Coarse Detail** comes with the suggested base heights on every landscape tile,
and **Fine Detail** with the suggested offsets on its ground tiles (Fresh Water −1.5 m,
Deep Salt Water −8 m, Road +0.1 m, floors +0.2 m, Sand −0.3 m, Grass 0 m with 1 m relief …;
walls and objects have none). City and Dungeon have none. Heights from terrain works on a new
world set straight away.

---

## Terrain symbols

Color-only tiles also carry a small symbol, so types with similar colors are easy to tell
apart: peaks for mountains, bumps for hills, trees for forest, waves for water, ticks for
grass, dots for rocks, a star for ice, and for Fine Detail floors, walls, doors and stairs. They're drawn in the tile palette and on the map; on the
map only when cells are at least 20 px on screen, so zoomed-out maps stay clean. Turn them off
with **Terrain symbols** in the left panel's Show section (remembered in this browser).

A tile's symbol comes from its [code](#legend-codes): every tile with a built-in's `code`
gets one, in any tileset. A tile without a code can name one in a `symbol` property (a Tiled string
property), which also overrides the code's symbol. A tile with neither gets the symbol of the
built-in tile with its name, if there is one: that covers world sets whose copy of a built-in
predates the codes, including the 12-tile Coarse Detail and 16-tile Fine Detail of version 2.1.0
and earlier.

| Symbol | Drawn as | Codes |
|---|---|---|
| `mountains-rocky-large` / `-small` | Two peaks / one peak | `M` / `m` |
| `mountains-forested-large` / `-small` | Two peaks with two small trees / one peak with a tree | `L` / `l` |
| `volcano` | Cone with smoke | `v` |
| `foothills-grassy`, `-rocky`, `-forested` | Two low peaks, with grass, rocks or two small trees | `H`, `R`, `T` |
| `hills-grassy`, `-rocky`, `-forested` | Two rounded hills, with grass, rocks or two small trees | `h`, `r`, `t` |
| `plateau` | Flat-topped hill | `P` |
| `plains` | Grass | `p`, Fine Detail's grass `g` |
| `desert-sandy` / `desert-rocky` | Dunes / scattered rocks | `D` / `d`, Fine Detail's sand `b` / gravel `G` |
| `forest-dense` / `forest-plains` | Three trees / two trees and grass | `F` / `f` |
| `water-deep` / `water-shallow` | Three waves / two waves (fresh and salt water differ by color) | `W` `O` / `w` `o` |
| `ice-high` / `ice-low` | Large star / small star over a line | `I` / `i` |
| `tundra` | Sparse grass and stones | `u` |
| `wetlands` / `swamp` | Reeds over water / reeds and pools | `S` / `s` |
| `city` / `dungeon` | Buildings / a doorway | `C` / `c` |

Fine Detail's own types:

| Symbol | Drawn as | Code |
|---|---|---|
| `dirt` / `mud` | Short dashes / puddles | `e` / `q` |
| `lava` | Cracks | `V` |
| `road` / `path` | Two edges and a center line / a dotted track | `J` / `j` |
| `floor-stone` / `floor-wood` | Open paving / planks | `n` / `z` |
| `wall-stone` / `wall-brick` | Large blocks / bricks | `N` / `B` |
| `wall-wood` / `wall-ice` | Palisade / a block with a star | `Z` / `K` |
| `cliff` | An edge with teeth on the low side | `X` |
| `tree` / `rock` | One tree / a boulder | `y` / `k` |
| `bridge` / `stairs` | Deck with planks / steps | `a` / `U` |
| `door` / `chest` / `spawn` | Door with a handle / chest / a target (tiles only in older world sets' copies of Fine Detail) | `E` / `x` / `A` |

Tiles drawn from a sprite sheet (**Add from PNG…**) have their own art and get no symbol.

**In Tiled:** the swatch image the editor writes for a color-only tileset has the symbols drawn
on its tiles, so Tiled shows them too. The swatch is rewritten whenever a map using the tileset is
saved, so a world set saved before this shows plain colors in Tiled until one of its maps is saved
again. The symbol is sized to fit inside a hex (Tiled stretches each tile to the map's cell), and
tiles smaller than 16 px get none. Tiled shows them at every zoom; there's no toggle.

---

## Built-in tilesets

Two color tilesets come with the editor. They differ by level of detail, not map shape: squares
and hexes work with either. A new map gets the one that suits its scale.

World sets made before these names keep their tilesets as **Default Tile** (now Fine Detail) and
**Default Hex** (now Coarse Detail); the tiles are the same.

### "Fine Detail" — Local scale and smaller (29 tiles)

Ground, water, floors, walls and objects for rooms, dungeons and sites. New Town, City and
Local maps get it after Coarse Detail, for roads, ponds and fields in the landscape.

| Local ID | Name | Category | Code |
|----------|------|----------|------|
| 0 | Grass | Terrain | `g` |
| 1 | Dirt | Terrain | `e` |
| 2 | Mud | Terrain | `q` |
| 3 | Sand | Terrain | `b` |
| 4 | Gravel | Terrain | `G` |
| 5 | Snow | Terrain | `i` |
| 6 | Ice | Terrain | `I` |
| 7 | Tundra | Terrain | `u` |
| 8 | Fresh Water | Terrain | `w` |
| 9 | Deep Fresh Water | Terrain | `W` |
| 10 | Salt Water | Terrain | `o` |
| 11 | Deep Salt Water | Terrain | `O` |
| 12 | Wetlands | Terrain | `S` |
| 13 | Swamp | Terrain | `s` |
| 14 | Dense Forest | Terrain | `F` |
| 15 | Lava | Terrain | `V` |
| 16 | Road | Terrain | `J` |
| 17 | Path | Terrain | `j` |
| 18 | Stone Floor | Terrain | `n` |
| 19 | Wood Floor | Terrain | `z` |
| 20 | Stone Wall | Wall | `N` |
| 21 | Brick Wall | Wall | `B` |
| 22 | Wood Wall | Wall | `Z` |
| 23 | Ice Wall | Wall | `K` |
| 24 | Cliff | Wall | `X` |
| 25 | Tree | Object | `y` |
| 26 | Rock | Object | `k` |
| 27 | Bridge | Object | `a` |
| 28 | Stairs | Object | `U` |

Doors, chests and spawn points are [prop locations](props.md) now (the Points tool), not tiles.
World sets made earlier keep their copy of Fine Detail with them as tiles 29–31 (Door `E`,
Chest `x`, Spawn `A`), as their maps may use them.

### "Coarse Detail" — Town scale and larger (28 tiles)

Landscape types for towns, regions, kingdoms and the world: a tile for every terrain type of
the [world legend](#legend-codes), in the legend's order, plus volcano (after the rocky
mountains), tundra (after the ice), city and dungeon.

| Local ID | Name | Category | Code |
|----------|------|----------|------|
| 0 | Large Rocky Mountains | Terrain | `M` |
| 1 | Small Rocky Mountains | Terrain | `m` |
| 2 | Volcano | Terrain | `v` |
| 3 | Large Forested Mountains | Terrain | `L` |
| 4 | Small Forested Mountains | Terrain | `l` |
| 5 | Grassy Foothills | Terrain | `H` |
| 6 | Grassy Hills | Terrain | `h` |
| 7 | Rocky Foothills | Terrain | `R` |
| 8 | Rocky Hills | Terrain | `r` |
| 9 | Forested Foothills | Terrain | `T` |
| 10 | Forested Hills | Terrain | `t` |
| 11 | Grassy Plateau | Terrain | `P` |
| 12 | Grassy Plains | Terrain | `p` |
| 13 | Sandy Desert | Terrain | `D` |
| 14 | Rocky Desert | Terrain | `d` |
| 15 | Dense Forest | Terrain | `F` |
| 16 | Forested Plains | Terrain | `f` |
| 17 | Deep Fresh Water | Terrain | `W` |
| 18 | Shallow Fresh Water | Terrain | `w` |
| 19 | Deep Salt Water | Terrain | `O` |
| 20 | Shallow Salt Water | Terrain | `o` |
| 21 | High Ice | Terrain | `I` |
| 22 | Low Ice | Terrain | `i` |
| 23 | Tundra | Terrain | `u` |
| 24 | Wetlands | Terrain | `S` |
| 25 | Swamp | Terrain | `s` |
| 26 | City | Object | `C` |
| 27 | Dungeon | Special | `c` |

Up to version 2.1.0, Coarse Detail had 12 tiles: Plains, Forest, Hills, Mountains, Ocean, Coast,
Desert, Swamp, Tundra, Volcano, City and Dungeon (IDs 0–11 in that order). Seven of them now
have legend names: Grassy Plains, Forested Plains, Grassy Hills, Large Rocky Mountains, Deep
Salt Water, Shallow Salt Water and Sandy Desert.

Each built-in tile carries `color_r`, `color_g`, `color_b` and `category` properties, and a
`code` property: every Coarse Detail tile has one, and Fine Detail's tiles that match a legend
type.

### Legend codes

The letters come from the original world legend: one letter per terrain type, upper case for
the larger or rougher form. A tile's letter is its `code` property (a Tiled string property),
so a grid of letters can be matched to tiles.

| Code | Terrain | Code | Terrain |
|------|---------|------|---------|
| `M` / `m` | Rocky mountains, large / small | `P` / `p` | Grassy plateau / plains |
| `L` / `l` | Forested mountains, large / small | `D` / `d` | Rolling sandy / flat rocky desert |
| `H` / `h` | Grassy foothills / hills | `F` / `f` | Dense forest / forested plains |
| `R` / `r` | Rocky foothills / hills | `W` / `w` | Deep / shallow fresh water |
| `T` / `t` | Forested foothills / hills | `O` / `o` | Deep / shallow salt water |
| `I` / `i` | High / low ice | `S` / `s` | Wetlands / swamp |

The editor adds four codes for Coarse Detail's types that aren't in the original legend:

| Code | Terrain | Code | Terrain |
|------|---------|------|---------|
| `v` | Volcano | `C` | City |
| `u` | Tundra | `c` | Dungeon |

Fine Detail uses a legend letter only where a tile is that very type: fresh water (`w`/`W`),
salt water (`o`/`O`), snow (`i`), ice (`I`), tundra (`u`), wetlands (`S`), swamp (`s`) and dense
forest (`F`). Its other tiles have letters of their own, none of them used by Coarse Detail, so a
code means one thing in both tilesets:

| Code | Tile | Code | Tile | Code | Tile |
|------|------|------|------|------|------|
| `g` | Grass | `J` / `j` | Road / path | `X` | Cliff |
| `e` | Dirt | `n` / `N` | Stone floor / wall | `y` | Tree |
| `q` | Mud | `z` / `Z` | Wood floor / wall | `k` | Rock |
| `b` | Sand | `B` | Brick wall | `a` | Bridge |
| `G` | Gravel | `K` | Ice wall | `U` | Stairs |
| `V` | Lava | | | | |

The legend's road symbols (`* = - | .`) are road classes, not tiles: see
[Roads & Rivers](roads-rivers.md#classes).

### Existing world sets

A world set keeps the copy of a built-in it was given, so updating the editor doesn't change
it. New maps share that copy: a new map, or **Add Coarse Detail** / **Add Fine Detail**, uses the
world set's `Coarse Detail.tsj` or `Fine Detail.tsj` if it has one, with your edits to it
(heights, names, colors). Only a world set without one gets a fresh copy of the built-in.

A copy named **Default Hex** or **Default Tile**, from before the built-ins were renamed, isn't
reused: it lacks most of the legend's types. A new map in such a world set gets Coarse Detail or
Fine Detail beside it.

---

## Global tile IDs (GIDs)

Layer data stores **global** tile IDs, as in Tiled: each tileset in a map has a `firstgid`, and a
tile's GID is `firstgid + local ID`. `0` means an empty cell. The top bits of a GID are Tiled's
flip flags; the editor preserves them.

A tileset can grow after a map using it was saved: an import merged tiles into it, or you added some in
Tiled. If it then needs more GIDs than there are before the next tileset's `firstgid`, opening the map
moves the later tilesets up and renumbers the cells painted with them. The map looks the same, and the
added tiles can be painted. The file changes the next time you save the map.
A map from Tiled with encoded or chunked tile layers is left as it is: in Tiled, set the map's
**Tile Layer Format** to CSV and turn off **Infinite** first.

For a sprite sheet, a tile's position follows from its local ID:

```
srcX = (localId % columns) * tilewidth
srcY = floor(localId / columns) * tileheight
```

---

## Python model

The Python library (`map_editor/models/tileset.py`) models tilesets as `Tileset` objects with
`TileDefinition` entries (1-based `id`, `name`, RGB `color`, `category`, sheet position) and can
generate placeholder PNG sheets with Pillow (rectangles for square maps, flat-topped hexagons for
hex maps) into `map_editor/assets/placeholders/`. The web editor doesn't need these files.

| Category | `TileCategory` | Notes |
|----------|---------------|-------|
| Terrain | `TERRAIN` | Passable |
| Wall | `WALL` | Impassable (`is_passable` is `False` only for walls) |
| Object | `OBJECT` | Passable |
| Special | `SPECIAL` | Doors, traps, triggers |

```python
ts = tile_map.tileset_for_gid(gid)   # which tileset owns this GID
local = tile_map.local_id(gid)       # 1-based ID within it
tile_def = ts.tile_by_id(local)      # the TileDefinition
```
