# World Sets & Scales

A **world set** links maps into a hierarchy: a world map contains continents, a continent
contains kingdoms, a kingdom contains towns, a town contains buildings. Each map stays an
ordinary Tiled map; the world set records where each one sits on its parent.

---

## Scales and units

Every map has a **scale**: the real-world size of one cell. There are 11 levels; skip any you
don't need. Square cells or hexes can be used at any level (the suggested shape is only the
default for new maps).

| Scale | Metric cell | Imperial cell | Suggested shape | Typical use |
|---|---|---|---|---|
| Room | 1 m | 2 ft | square | Detailed interiors, furniture, close tactical play |
| Battle | 2 m | 5 ft | square | Standard combat grid, buildings, ship decks |
| Dungeon | 5 m | 10 ft | square | Dungeon complexes, caves, castle floors |
| Site | 10 m | 30 ft | square | Castle grounds, villages, ruins |
| Town | 50 m | 150 ft | hex | Walled towns, city districts |
| City | 250 m | ⅛ mi | hex | Whole cities with farmland and surroundings |
| Local | 1 km | 1 mi | hex | A day's travel: a valley or forest |
| Province | 5 km | 6 mi | hex | A barony or county, several days' travel |
| Kingdom | 25 km | 30 mi | hex | A nation and its borders |
| Continent | 100 km | 100 mi | hex | Continents and seas |
| World | 500 km | 500 mi | hex | The whole world |

**Units.** A world set has default units (metric unless you choose imperial in the World Sets
dialog). A map can override them. The map's scale in its units gives its cell size, which is
used everywhere real distances matter: placing child maps, elevation, line widths, generation.

Set a map's scale and units when creating it, or later with **File → Map Properties…**. A map
with no scale still works on its own, but can't be placed precisely in a world set (its
footprint shows as a placeholder) and can't use generation.

---

## Working with world sets

- **Open a world set** with the selector at the top of the left panel, or by clicking it in
  **File → World Sets…**. Its top map (its first map without a parent) opens; if one of its maps
  is already open, that one stays.
- **Close a world set** with **File → Close World Set**. Like closing a project, it closes the
  open map too. If the map has unsaved changes, the editor asks first: **Save & Close**,
  **Discard Changes**, or **Keep Editing**.
- **File → World Sets…** also creates, manages, exports and deletes world sets:
  - **Create** makes an empty world set and goes straight on to **New Map**. Its first map
    becomes the top of its hierarchy.
  - **Manage…** shows its default units, floor thickness and maps, with **Add map node**,
    **Import map…** and **Remove**.
  - **Delete** moves the folder to the data folder's `.trash`, where it can be recovered by hand.
- The **hierarchy panel** shows the active world set as a tree. Click a map to open it.
  Right-click a map for **New map under this…**, **Place a map under this…**, **Parent, position and Z level…** and
  **Remove from world set**. On a touch screen, press and hold the map, or tap its **⋯** button.
- A map can exist in the world set's folder without being placed in the hierarchy ("unplaced");
  that's useful for drafts and imported maps.

### Placing a child map

**A new map**, placed as it's made, centred on a spot and a scale finer than its parent:

- **File → New Map…**: **Place under** starts at the open map, and the new map goes in the
  middle of your view. Pick **Nothing (top level)** for a map of its own, outside the hierarchy's maps.
- On the parent map, right-click the spot → **New map here…**.
- With **Inspect** (`I`), tap or click the spot: the card has **New map here…** (handiest on a tablet).
- In the hierarchy panel, **New map under this…** on the parent: in the middle of the view when it's open.

For a cellar, a cave or an upper floor, set its **Z level** in the dialog (see [Z levels](#z-levels)).

The new map starts with its parent's terrain, if it's on the ground (see [Starting from the parent's terrain](#starting-from-the-parents-terrain)) and
opens; the status bar's **↑** link goes back to the parent. Move it later as below.

**A map that already exists:**

- On the parent map, right-click the spot → **Place a map here…**, or **Place a map here…** in Inspect's card.
- In the hierarchy panel, **Place a map under this…** on the parent.
- In **File → World Sets… → Manage… → Add map node**, choose the map, its **Parent**,
  **Anchor col/row** (the parent cell it sits on) and **Z level**.

**Add** places the map and closes the dialog. **Create new map…** (beside it) makes a new map
instead, places it as set in the form, opens it and closes the dialogs.

The child is centred on its anchor cell. To put it at an exact spot, see below.

A map with no terrain yet (a new one, say) starts with its parent's: see
[Starting from the parent's terrain](#starting-from-the-parents-terrain).

### Changing a map's parent, or removing it

Right-click the map in the hierarchy panel → **Parent, position and Z level…**. When you choose another
**Parent**, the form fills in the position that keeps the map where it is in the world, down to the part
of a cell, and the maps below come along. You can still change it before saving. If its place can't be
kept, because the new parent doesn't cover it, isn't part of the same world, or a map has no scale or can't be read, the
form says so and starts from the middle of the new parent. A map can't go under one below it, so those
aren't in the list.

**Remove from world set** takes out the map **and every map below it**. If there are any, it lists them
and asks first. The map files are kept, but where the maps were placed is lost. To keep the maps below,
give them another parent first. **Remove** in the World Sets dialog does the same.

### Z levels

Maps on the same spot at different heights, such as a building's floors or a cave under a
town, share a parent and anchor but have different **Z levels** (0 = ground; +1, +2 … floors;
−1 … below ground), each with an optional label like "Second Floor". Elevation and roads
assemble only the ground level (Z = 0), and only a map on the ground starts with its parent's terrain. Each level's heights are its floor, and the floor of
the level above (or the ground, below ground) is its ceiling: see
[Ceilings](elevation.md#ceilings).

Set the Z level and label when you make the map (**File → New Map…**, once **Place under** names a map).
To change them later, open the map and choose **File → Map Properties…**, or right-click it in the
hierarchy panel → **Parent, position and Z level…**. Type the level or use **−** and **+**.

---

## Footprints

On a parent map, each child shows as its **footprint**: its real area, with its name.

- A child too small to see at the parent's scale (a 360 m town on 25 km cells) shows as a
  small solid **marker** with its name beside it, so it stays visible and clickable.
- **Hover** a footprint to see a tooltip and, faintly, the whole parent cells it touches.
- **Click** a footprint to open the child (on touch screens, tap once for the name, again to
  open). Overlapping footprints show a picker. Some clicks go to the tool instead: with
  **Inspect**, a click inspects the footprint. Roads and rivers are drawn across footprints.
  A region, contour or shape you have started goes across them too, and their corners and
  outlines can be dragged there.
- The **status bar** shows a link to the parent map; click it to go back up.
- **‹ Back** and **› Forward**, at the start of the status bar, go through the maps you've opened
  in order, like a web browser's: from a floor plan's upper level back to the level you came
  from, or from a map you opened in the hierarchy back to the one you were on. The browser's own
  Back and Forward do the same (Alt+← and Alt+→, a mouse's side buttons, an iPad's edge swipe).
  Hover over a button to see which map it opens; with no map open, **‹** reopens the last one.
  Maps that have been deleted are passed over, and renamed floor plans followed. The list belongs
  to the browser tab, and after a reload the tab reopens the map it had open.
- **Hide them** with **Show → Maps below → Footprints** (or the whole **Maps below** group) to
  work on the parent's own cells under a child map. Footprints are then neither drawn nor
  clicked, so painting, filling and the other tools work there as anywhere else. Open a child
  from the hierarchy panel, or with **Inspect**, whose card has an **Open** button per child.

### Exact placement

Small maps often need to sit at a precise point, such as a town on its city marker, where the
roads meet. On the parent map:

1. Right-click the exact spot, or right-click a **point object** (it snaps to it).
2. Choose **Move &lt;child&gt; here**, or **Move &lt;child&gt; to &lt;point name&gt;**.

On a touch screen, use **Inspect** (`I`): tap the spot, pick the child in the card's
**Maps here** and tap **Move here**.

The world set is saved right away. Elevation, roads and rivers, and generation all use the new
position. Changing the anchor cell later in the World Sets dialog re-centres the child on
that cell.

### Warnings

The hierarchy panel badges maps with problems:

| Warning | Meaning |
|---|---|
| Missing map | The world set refers to a map file that doesn't exist |
| Missing scale | The map has no scale, so it can't be placed or compared |
| Scale inversion | The map is the same size or larger per cell than its parent |
| Footprint overlap | It overlaps a sibling at the same Z level (real areas are compared) |
| Elevation mismatch | Its edges don't meet its parent's ground (see [Elevation](elevation.md#fitting-a-child-to-its-parent)) |
| Line mismatch | A road or river refined on it no longer meets its original at the map's edge (see [Roads & Rivers](roads-rivers.md#when-a-copy-no-longer-meets-its-original)) |
| Terrain mismatch | Cells of its parent disagree with the terrain it shows there (see [Terrain](#terrain)) |

The elevation, line and terrain checks need the maps' data, so they cover the open map and the maps
around it: open a map to check it.

---

## What follows the hierarchy

Because every map knows where it sits in real meters, several features work across maps:

- **Elevation** — a parent shows its children's heights inside their footprints, and children
  can be re-based to fit their parent ([Elevation](elevation.md#across-maps)).
- **Roads and rivers** — lines show faded on parent and child maps and can be copied down and
  refined ([Roads & Rivers](roads-rivers.md#across-map-scales)).
- **Generation** — generated terrain detail is one world-wide pattern, so maps generated
  separately match where they overlap ([Elevation](elevation.md#generate)).
- **Terrain** — a parent's cells are checked against the child maps over them, and can be
  updated from them (see below).
- **World coordinates** — every point has a world position (see below).

### Terrain

Every map's terrain is painted by hand; the editor never changes a parent's terrain on its own.
It does check that a parent agrees with the more detailed maps placed on it, and a new child
map can [start from its parent's terrain](#starting-from-the-parents-terrain).

- **What's compared:** each parent cell that a child map (Z = 0) covers at least half of. The
  editor samples the child's ground under the cell (a cell's ground is its lowest painted tile)
  and finds the child's main terrain there.
- **When it disagrees:** when the parent's terrain makes up less than a quarter of the child's
  ground under the cell. Variants of one terrain count as the same: deep or shallow water, large
  or small mountains, high or low ice. So a world map's Coast over a continent's ocean is fine.
  An unpainted cell over a painted child always disagrees.
- **Which tiles are the same terrain:** tiles with the same [legend code](tilesets.md#legend-codes)
  (built-in tiles from before 2.2.0, which had no codes, count as their codes); tiles without a
  code by name. If the parent has no tile for the child's terrain (a town tileset under a world
  one, say), only water vs. land is compared: a land cell disagrees when over three quarters of
  the child under it is water, a water cell when under a quarter is.

With the parent open:

- **On the map**, cells that disagree get a dashed amber outline; ones that can only be
  compared for water vs. land get a red one. **Show → Maps below → Terrain vs. child
  maps** turns the outlines off and on, and says how many cells differ.
- **Inspect** a cell to see why, e.g. *'andra' is mostly Dense Forest (70%) here*.
- **The Terrain tool's panel** lists the differences by child map, with **Update from child
  maps**: it paints each amber cell with the child's main terrain there, on the layer that
  holds the cell's ground. It's one undo step. Red cells need repainting by hand.

With the child open, the Terrain tool's panel says how many of the parent's cells differ, and the
hierarchy panel gives the child a **Terrain mismatch** warning. Edits to a child show on the
parent once the child is saved and the parent is opened.

#### Starting from the parent's terrain

A child map can start from its parent's terrain, to paint the detail into:

- **Automatically:** when a map with no tiles at all is added under a parent, on the ground (Z = 0), each of its cells
  gets the terrain of the parent cell under the cell's centre. Each parent cell becomes a patch of
  child cells (about 5 × 5 hexes for a continent map on a world map). The filled map is saved
  with the world set. If the map is open in the editor at the time, the fill is one undo step
  instead, saved with the map.
- **By hand:** with a child map open, the Terrain tool's panel has **Fill from parent map (N
  empty cells)**. It fills the cells that have no tile on any layer the same way, and leaves the
  rest alone. It's one undo step.

Tiles are matched as above: by legend code, else by name. If the child's tilesets lack the
parent's terrain, another variant of it is used (shallow water for deep, small mountains for
large). If there's none, those cells stay empty and the panel names the terrain. Fills go on the
child's lowest tile layer.

### World coordinates

Every point of every placed map has a **world position**: meters east (**x**) and north
(**y**) of the **world origin**, a `0, 0` marker on the world set's root map.

- **Where it is:** the origin starts at the root map's centre. The editor stores it in the map
  (a point object on a **World** layer) the first time you save the root, so resizing the map
  later doesn't move anyone's coordinates.
- **Moving it:** with the **Points** tool on the root map, drag the marker. The Points panel's
  **Centre it** puts it back in the middle. Both are undoable.
- **Seeing positions:** the **status bar** shows the world position under the cursor, and the
  **Inspect** card shows it for the clicked point, with **Copy** for the exact meters.

### A world that wraps

A world map can **wrap east–west**, so its east edge continues at its west edge, as on a globe.
Open the world set's root map, choose **File → Map Properties…** and tick **Wraps east–west**.

- **Heights** are eased to meet: at the seam, each row goes to the average of its two ends, and the
  change fades out over 4 cells each side. Hand-set heights are kept where possible. It's one
  undo step together with the setting.
- **Smoothing, the height brush, heights from terrain, fitting and hillshading** then work across
  the seam.
- **Generated detail** repeats once around the world, on the world map and every map inside it. Detail
  generated before still matches, except near the seam, or if the feature size doesn't divide
  evenly into the world's width.
- **The sea, lakes and flow** run across it; only the top and bottom are the map's edge. A stream
  turned into a drawn river carries on across the seam.
- **World coordinates** are continuous, and looking one up works any number of turns around.
- **Scrolling** east or west goes round and round. The world is shown once at a time, however far you
  zoom out, and the picture is cut opposite the middle of the view. With the grid on, a faint dashed
  line marks the seam.
- **Painting, filling, erasing, the height brush and Inspect** work over the seam as anywhere else.
- **Child maps** can be placed and dragged across it: their footprints, ground and roads show on both
  sides, and their heights, the overlap check and **Open** find them there.

- **Roads, rivers and contours** can be drawn and edited across it, each as one line. Carving a river
  and fitting heights to a contour shape the ground on both sides. Child maps show the world's lines
  from whichever side they come, and a copy on a child map replaces the original there.
- **A contour right round the world** ends when you click its first point again; its two ends then
  meet across the seam. (Move both if you move one.)

Each click goes the short way round from the last one, so a segment longer than half the world needs
a point in between. A line across the seam is stored past the map's edge, which is how Tiled shows
it; turning the wrap off leaves it there.

A flat-topped hex map needs an even number of columns.

The **poles** are just the top and bottom edges: the world is a cylinder, and every cell counts as
the same size. On a map that stands for a whole globe, east–west distances are too long away from the
equator (about 2× at 60°, 3× at 70°).

Games and other tools can work out the same positions from the files, without the editor:
[World Coordinates](world-coordinates.md) describes the method and the ready-made Godot 4 and
Python libraries.

---

## Moving world sets between computers

- **Export:** File → World Sets… → **Export** saves the whole world set (maps, tilesets, height
  files, floor plans) as one `.mapset` file.
- **Import:** **Import .mapset…** adds it under its own name, or a new name if that one is taken.
- **Import map…** copies a single map with the tilesets it uses from another world set or a
  `.mapset`. Where a tileset of the same name already exists and differs, you choose: merge it,
  keep both, or use this world set's. The map arrives unplaced.
  [Prop kinds](props.md) it uses that this world set lacks are added. If it has buildings on it,
  the dialog says which floor plans to import too.
- **Floor plans** can be moved one at a time: see
  [Floor Plans](floorplans.md#moving-floor-plans-between-world-sets).

See [File Format](file-format.md#world-set-folders-and-mapset-packages) for the details.

---

## On disk

Each world set is a folder in the data folder (see [Getting Started](getting-started.md#where-maps-are-stored)):

```
<World set>/
  <World set>.worldset.json   the hierarchy, default units, generation settings, line classes
  maps/*.tmj                  every map (Tiled format)
  tilesets/*.tsj, *.png       shared tilesets
  heights/*.tif, *.mask.png   elevation
  floorplans/<plan>/          the floor plan library (see Floor Plans)
```

Tiled can open any map in the folder directly, and any floor plan level. The `.worldset.json` format is described in
[File Format](file-format.md#world-set-file).
