# Changelog

All notable changes to this project will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/).

---

## [Unreleased]

### Added
- **A divider between the world set's maps and the floor plans** in the left panel. Drag it, or the one above
  Layers, to choose how much room each gets; double-click for the usual heights. The browser remembers them.

### Fixed
- **World set and Floor plans collapse separately** in the left panel. Hiding the world set's maps also hid the
  floor plans.
- **A long list of floor plans scrolls**, and no longer squeezes out the world set's maps.

---

## [2.6.0] - 2026-12-31

### Added
- **Z level where you make and edit maps**: **New Map…** sets it once **Place under** names a map, and
  **Map Properties…** changes it later. In the hierarchy panel's menu it's under **Parent, position and Z
  level…** (was **Change parent**).
- **Floor thickness for each level of a floor plan**, in its **Edit…** dialog beside the level's height, and in
  the Height tool's Ceiling panel.
- **Hex floor plans** (issue #86, phase 6): choose **Hex** cells for a new floor plan. Its outline
  follows its hexes, which keep their shape on square and hex maps alike, and everything else works as
  for square plans: levels, headroom, mirroring, copies and the client libraries.
- **Open ceilings**: a shape of type **ceiling (open)** takes the roof off a patio, porch or courtyard.
  Where a higher level hangs over it, that level's floor is still its ceiling, and in a building placed in a
  cave, so is the cave's.
- **Mirrored floor plans open mirrored** (issue #108): a plan opened from a mirrored copy is shown
  the way that building is on the map, so left is left on both. It's edited as usual, with names
  and icons readable, and the saved plan isn't flipped. **Show mirrored** in the Shapes panel
  switches any open floor plan between the two, so you can check a building both ways as you draw
  it. The status bar says when a plan is shown mirrored.
- **Regions from the maps above and below** (issue #82): **Show** has a **Regions** row under
  **Maps above** and **Maps below**, so a kingdom's border drawn on the continent shows on the maps
  inside it, and a child map's regions show inside its footprint: faint, dashed outlines with their
  names, in the same color on every map. The Regions panel lists every one that overlaps this map, in
  place of **This map lies in**, which only had those at its centre.
- **Buildings and other shapes across maps** (issue #82): a **Shapes** row under **Maps above** and
  **Maps below** draws the shapes of the maps around this one, faded. With the Shapes tool, click one
  from a map above and **Copy to this map** to draw the part that's here in more detail: the copy is
  linked to the original and replaces it inside this map's area, as roads and rivers do. Floor plan
  copies stay whole copies of their plan. The Shapes panel lists every one that overlaps this map.
  In the Shapes tool, this map's own shapes stay whole and the more detailed versions of them show
  over them; other tools show one version in each place. A copy and its original meet one cell past
  the child map's edge, where the copy was cut off, and look like one shape.
- **Heights and headroom in buildings** (issue #86, phase 5): a floor plan has a **story height**
  (3 m unless you set it in **Edit…**), and a level can have a **height of its own**, such as a low
  cellar or a tall lobby. They stack its levels, so every room has a headroom: up to the floor above,
  or the roof. The status bar and Inspect show it on a floor plan's levels, and on a
  map inside its buildings, along with the ground a building stands on. **Show → Headroom** shades
  both. None of it needs elevation; a level's elevation, if you add it, is measured from its own
  floor. The client libraries (0.6.0) give the height of each level's floor (`floors`) and the spot a
  copy stands on (`ground_point`).
- **Move floor plans between world sets** (issue #86, phase 4): **Import…** in the Floor plans section
  copies a plan, with its levels, heights, labels, props and tilesets, from another world set or a
  `.mapset` file. **Export…** in a plan's menu saves it as a small `.mapset` file of its own. When
  you import a map with buildings on it, the dialog says which floor plans it needs. Prop kinds that
  an imported plan or map uses, and this world set lacks, are added to its list.
- **Floor plans in the client libraries** (issue #86, phase 3; Python package and Godot addon 0.5.0):
  `copies(map)` lists the buildings on a map, `copies_at(map, x, y)` says which one a spot is in and
  where on its plan, and `plan_to_world` / `world_to_plan` convert between a plan and the world for
  one copy. `place_locations` puts a plan's doors, chests and other prop locations where they are for
  a copy. Every copy has its own `seed`, which stays the same as others come and go, so each house
  can be furnished in its own way. Specified in World Coordinates and checked by a new shared test
  file, `expected_floorplans.json`.
- **Inspect sees the maps above and below**: it lists their shapes, roads, rivers and child maps'
  regions at the spot you click, with the map each is drawn on.

### Changed
- **Ceilings are drawn with the Shapes tool**: to set the headroom of one room, draw a shape of type
  **ceiling** and give it a **Headroom**. Drag out a rectangle, and move, turn and reshape it like any
  other shape. It works without elevation. The Height tool's **Ceiling** panel keeps the level's
  height and floor thickness, now without elevation too, and says where to draw a ceiling. Existing
  ceiling shapes work as before.
- **Level height instead of headroom**: the Ceiling panel sets a level's full height, from its floor to the
  next one's, and shows the headroom that leaves under the floor above. On a floor plan's level it's the
  height in the plan's **Edit…** dialog. Maps with a headroom keep it.
- **A bigger status bar**: larger text and buttons, easier to read on a desktop.
- **Copy to this map** on a road or river that crosses the map more than once is one undo step.
- **Maps open with less loading**: the maps around the open one are each read once, not up to six
  times, and changing road classes or other world set settings no longer reads them again.
  Opening a map always reads the ones around it again, so footprints also follow a child map's new
  size.
- Roads and rivers from other maps: **Show** counts only the lines that reach this map, and a child
  map's line shows only inside its own map's area.

### Fixed
- **A Z level below 0 can be typed**: the minus sign used to turn into 0. There are also − and + buttons,
  for tablets.
- **New maps above or below ground start empty**, not with the terrain of the ground they're over or under.
- **Headroom shading drifted off the map**: panning moved it twice as far as the map, so it only
  lined up until you panned or zoomed. It now stays on its cells.
- **Merged tiles stay after an import** (issue #86): importing a map with **Merge** while another map
  using that tileset was open lost the added tiles when the open map was saved. Importing a map again
  after its tileset had grown by a merge could also mix up tiles of two tilesets.
- **Changing a map's parent keeps the maps below it.** It used to take every map below it out of the
  world set (the map files stayed). Choosing a map's own descendant as its parent is now refused.

---

## [2.5.0] - 2026-12-23

### Added
- **Back and forward between maps**: **‹** and **›** at the start of the status bar step through
  the maps you've opened, one at a time, like a web browser. So do the browser's own Back and
  Forward, a mouse's side buttons and an iPad's edge swipe, which used to leave the editor.
  Unsaved changes are asked about first. After a reload, the tab reopens the map it had open.
- **Adding maps on a tablet** (and quicker everywhere): **File → New Map…** has **Place under**,
  starting at the open map, so a new map is placed in the middle of the view at the next finer
  scale, with the parent's terrain under it to paint into, and opened. **New map here…** on the map's right-click menu and in **Inspect**'s card
  makes one centred on a spot; the card also has **Place a map here…** and **Move here** for
  child maps. In the hierarchy and floor plan lists, press and hold a row, or tap its **⋯**
  button, for the menus that had needed a right-click. A new map is always listed in the world
  set's hierarchy now (at the top level when not placed under a map).
- **Copies of floor plans on maps** (issue #86, phase 2): the Shapes tool's **Floor plan** mode
  places a plan from the library with a click. Copies can be moved, turned, mirrored, named and
  swapped for another plan, and show the plan's outline, with courtyards, tinted by type. Changing
  or renaming a plan updates every copy; **Make unique…** gives one building a plan of its own.
  Click a copy to open its plan (or **Open** in Inspect), and use the link in the status bar to go
  back. The library shows how often each plan is used, and so does the status bar while you edit one.
- **Floor plans** (issue #86, phase 1): a library of buildings in each world set, under the
  map tree in the left panel. A floor plan has one or more levels (ground, upstairs, cellars),
  each a map edited with every tool. Create one with **+ New** (name, type, scale, size); add
  a level above or below any level (it starts with its neighbour's terrain, and the levels
  beyond it move up or down; deleting one closes the gap), label them, rename and delete from the right-click menus. Its
  **outline**, level 0's filled cells with courtyards as holes, is traced whenever level 0 is
  saved, for its copies on maps. Stored as `floorplans/<plan>/` in the world set
  folder; Tiled opens each level directly.
- **Hide child maps' footprints** (issue #69): **Show → Maps below → Footprints**. Off, footprints
  are neither drawn nor clicked, so painting, filling and every other tool work on the parent's
  cells under a child map. Children still open from the hierarchy panel or Inspect's card.
- **The Shapes tool** (`7`, issue #63): buildings, fields, squares and other areas as polygons.
  - **Draw** a polygon corner by corner, or a rectangle by dragging. New shapes get the panel's
    type and go on the active object layer, or with others of their type.
  - **Select** a shape by clicking inside it (the smallest where they overlap), or from the
    panel's list. Drag it to move it, the handle above it to turn it, a corner to reshape it,
    a side's midpoint to add a corner.
  - **Edit** its name, type and properties in the panel. They apply as you type, with one undo
    step per visit to a field. Delete corners or the whole shape. Every change can be undone.
  - Stored as plain Tiled polygons. Regions, contours and ceilings keep their own tools.
- **Resizable side panels**: drag the inner edge of the left panel or the tool panel; double-click
  it for the usual width. On narrow screens, where the tool panel sits under the map, drag its top
  edge. Names, kinds and other text fields grow with the panel. Remembered in each browser.
- **Groups used all together** (issue #85): set a group to **All together** in the Points panel,
  with one chance, and a game uses every location in it or none: a trapdoor and its lever,
  present half the time. Below 100% they have dashed outlines, and one set to 0% is switched
  off. The sample roll and both client libraries follow it; what maps without
  such groups give from a seed doesn't change.
- **Sample roll** (Points panel, issue #85): see how a map could be furnished. The locations a
  roll doesn't use are faded on the map and marked in the list. Type a seed and press **🎲 Roll
  again** to step through its rolls; a game using the client libraries gets the same rolls from
  that seed.
- **Prop locations in the client libraries** (issue #85; Python package and Godot addon 0.4.0):
  `locations(map)` reads a map's prop locations (kind, position in pixels and world meters,
  facing, footprint in meters, chance, group, properties), `group_rules(map)` its group rules and
  `location_kinds()` the world set's own kinds. `choose_locations(map, seed)` picks the ones a
  game uses by a **default chooser** that gives the same answer in Python, Godot and the editor
  for the same seed; `choose_among(locations, rules, seed, map)` runs it on a list you've
  filtered. For many different rolls from one seed (a town of houses on one floor plan),
  `location_roller(seed)` gives a roller whose `choose_locations(map)` gives the map's next roll. Specified in File Format and checked by a new shared test file,
  `expected_locations.json`.
- **Prop Kinds dialog** (Edit → Prop Kinds…, or **Edit…** in the Points panel; issue #85): edit
  the world set's kinds of prop location: icon, name, category, footprint, colour, starting
  properties and order; add and remove kinds; **Add missing built-ins** without losing your
  edits; **Reset to built-in**; copy kinds from another world set. Every map in the world set
  uses the list.
- **Prop locations** (issue #85): doors, chests, beds, spawn points and other spots a game may
  fill, placed with the **Points** tool.
  - Pick a **kind** for new points; the kind sets the icon, colour and footprint (a bed is
    1 × 2 m). 20 built-in kinds in six categories: openings, furniture, containers and loot,
    fire and light, features, and characters.
  - Each location has a **facing** (drag the handle, or type degrees), an optional
    **footprint**, a **chance** of being used, and an optional **group**. A group's rule sets
    how many of its locations are used, e.g. exactly one of four chests.
  - Drawn with the kind's icon, a facing arrow and the footprint; dashed when used by chance,
    ringed in the group's colour.
  - The panel lists locations by kind, and edits groups' names and rules.
  - Stored as Tiled points and turned rectangles, with `chance` and `group` properties and a
    `locationGroups` map property. A world set can define its own kinds (`locationKinds`).
- **Colours for common shape types**, by kind: dwellings, work buildings, trade and civic,
  worship, stone and military, farmland, green spaces and paved places. They used to share one
  grey.

### Changed
- **Fine Detail** no longer has Door, Chest and Spawn tiles: they're prop locations now
  (Points tool). New world sets get 29 tiles; older world sets keep their copy with all 32, as
  their maps may use them.
- **Picking a tool picks a layer it works on**, unless the selected layer already suits it:
  Terrain a tile layer (`Ground`), Points an object layer (`Objects` / `Places`), Roads, Shapes,
  Regions and Water their own layers. Opening a map does the same for the tool in use. Each tool
  returns to the layer you last used it on in that map.
- **The Show section is grouped by where things come from** (issue #82):
  - **This map:** terrain symbols, roads and rivers, regions, and elevation with water, flow
    and headroom.
  - **Maps above:** the parent's and grandparents' roads and rivers.
  - **Maps below:** footprints, child maps' elevation (was **Elevation → Child maps**), their
    roads and rivers, and **Terrain vs. child maps**.
  - **Maps above** and **Maps below** each have a checkbox that hides the whole group without
    changing its rows, like a layer group in Tiled. A group with no maps isn't shown.
  - **Roads & rivers** is now three rows. Each starts from the old single setting, so if you'd
    hidden roads and rivers you still see none. A line hidden because a more detailed map
    refines it shows again when that map's lines are hidden, so roads never have gaps.
  - Every row is remembered in this browser, including the elevation rows, which used to reset
    on every visit.

### Fixed
- **Dialogs stay open** when a drag that started inside them (selecting text in a field) ends
  outside. Only a click that starts and ends on the backdrop closes a dialog.
- **Clearer fold arrows** in the panels: bigger and brighter, and the same on section headings and
  in the world set's and floor plans' lists. The list arrows are easier to tap too.
- **`Ctrl+S` saves wherever focus is** (issue #83). With focus in a panel field (a name, a
  height, a layer being renamed) it used to do nothing, or open the browser's own "Save page
  as…" dialog. Now it saves the map, including what you were typing, and the browser's dialog
  never opens; with a dialog open it does nothing. A failed save now shows a message, from the
  keyboard as from File → Save.
- **Fields apply as you type** (names, heights, reaches, water surfaces, headroom, floor
  thickness), in every tool panel and the World Set dialog. They used to apply on `Enter` or
  leaving the field, so a value typed for one object, followed by a click on another on the
  map, went to the other one. Undo takes back each visit to a field as one step.
- **A footprint's tooltip stayed up after opening the child map**, until the pointer moved.
- **Polygons turned in Tiled** (with `rotation`) are drawn and inspected turned. They were drawn
  unturned. The same goes for rectangles turned in Tiled.

---

## [2.4.0] - 2026-12-14

### Added
- **Hide the toolbar, left panel and status bar** (issue #4): **View → Toolbar**, **Left Panel** and
  **Status Bar** turn each one on or off, like **Tool Panel**. The editor remembers each choice in
  this browser. On narrow screens, where the left panel slides in from ☰, **View → Left Panel**
  slides it in too.
- **Named regions** (issue #10): draw named areas (a continent, a kingdom, "the Bowl") with the
  new **Regions** tool (`6`). Each is a closed shape with a name, on a **Regions** layer, drawn
  as a tinted area with its name. Regions can be drawn inside others.
  - **Inspect** lists the regions a spot is in: the map's own (innermost first), then those of
    its parent map at the same place, and so on up the hierarchy. A detailed map placed inside a
    region is in it without storing anything. The Regions panel shows the regions the open map
    lies in.
  - Names are matched without regard to case. Shapes with the same name are one region.
  - The Regions panel lists the map's regions; click one to select it and centre the map on it.
  - **Show → Regions** hides or shows them. In the file a region is a Tiled polygon of type `region`.
  - The Godot addon and Python package (0.3.0) answer the same question from the files:
    `regions_at(map, x, y)` lists the regions holding a world point seen from a map, and
    `in_region` asks about one. The shared conformance suite covers them.
- **Delete corner / Delete point buttons** for regions, ceiling shapes and contours: remove the
  selected corner without a keyboard (on an iPad, say). Each is available while a corner is
  selected and the shape keeps enough: more than three corners for a region, a ceiling shape or a
  closed contour, more than two points for an open contour.

### Changed
- **Menus and left panel tidied** (issue #4):
  - **World Sets…** moved from the Edit menu to the File menu, next to **Open…**.
  - **Edit → Road & River Classes…** is greyed out until a world set is open, like **Manage Tilesets…**.
  - **View → Roads & Rivers** is gone: the **Roads & rivers** row in **Show** does the same.
  - The left panel's **World set** section collapses from its title, like **Layers** and **Show**,
    and its × is gone. To switch world sets, use the list in its header or **File → World Sets…**.
  - **File → Close World Set** closes the world set and its open map, like closing a project.
    Unsaved changes are asked about first (**Save & Close**, **Discard Changes**, **Keep
    Editing**). The panel's × used to close only the world set, leaving its map open.
- **Points tool**:
  - A new point goes exactly where you click, not at the centre of the cell. A click just beside
    an existing point's marker now places a new point instead of selecting that one.
  - **Drag a point to move it** (one undo step). A click without moving only selects it.
  - **Rename** the selected point in the tool panel.
  - The panel lists the map's points under **On this map**; click one to select it and centre
    the map on it. Points on hidden layers are listed dimmed.
  - Points on a child map's footprint can be selected and dragged; a click there used to open
    the child map.

### Fixed
- **Polygon objects drawn as dots**: Tiled saves a polygon with zero width and height, so the
  editor took every polygon for a point and drew a small dot with a letter at one corner
  instead of the shape. Polygons (buildings, fields, land use…) now draw as a tinted shape with
  an outline, coloured by type, with its name in the middle when the name fits inside the
  shape at the current zoom. Hex maps also draw rectangles, ellipses and polygons now; they
  used to draw only points. A tile object's initial no longer drifts off its square when zoomed.
- **Elevation lost when a map was opened again**: clicking the open map again (in the world set
  hierarchy, say) cleared its elevation, and the Height tool stayed on "Loading elevation…" until
  another map was opened. Opening a map now always loads its elevation, the open one included.
- **Close Map discarded unsaved changes**: File → Close Map closed the map without asking. It
  now asks first, as Close World Set does: **Save & Close**, **Discard Changes** or **Keep Editing**.
- **Drawing a contour or ceiling across a child map**: a click on a child map's footprint
  opened the child map and dropped the shape you were drawing. Once a contour, ceiling or
  region is started, such a click adds a corner. Their corners and outlines can be dragged
  over footprints too. A click to *start* a shape on a footprint still opens the child map.

---

## [2.3.0] - 2026-12-10

### Added
- **Parent terrain checked against child maps** (issue #11): a parent map's cells are compared
  with the more detailed child maps placed on them, and the editor offers to update them. Nothing
  changes on its own; every map's terrain is still painted by hand.
  - A cell disagrees when its terrain makes up less than a quarter of the child's ground under it.
    Tiles compare by legend code, so built-in tiles from before 2.2.0 match the coded tiles that
    replaced them. Variants count as the same terrain (deep or shallow water, large or small
    mountains, high or low ice). Where the parent has no tile for the child's terrain, only water
    vs. land is compared.
  - Cells that disagree are outlined on the parent (**Show → Terrain vs. child maps** turns this
    off). **Inspect** says why, and the hierarchy panel warns on the child (**Terrain mismatch**).
  - **Update from child maps**, in the Terrain tool's panel, paints them with each child's main
    terrain there (one undo step).
- **Child maps start from their parent's terrain**: a map with no tiles that is added under a
  parent is filled from it. Each cell gets the terrain of the parent cell under its centre, so
  there is detail to paint into. With a child map open, **Fill from parent map** in the Terrain
  tool's panel does the same for its empty cells (one undo step). Tiles match by legend code,
  falling back to another variant of the terrain (shallow water for deep).
- **Coarse Detail comes with terrain heights**: every landscape tile of the built-in carries the
  values **Suggest values** gives it (Grassy Plains 100 m, Large Rocky Mountains 2,500 m, Deep
  Salt Water −200 m …), so **Heights from terrain** works on a new world set without setting
  them up. City and Dungeon have none. Existing world sets keep their copy.
- `GET /api/world_sets/{ws}/tilesets` lists a world set's tilesets as the editor sees them.
- **Relative terrain heights for detail maps**: a tileset's types can have an **offset** from the
  ground around them (`heightOffset`) instead of a height above sea level. **Heights from
  terrain** puts each place at the parent map's ground under it plus its offset, so a town
  follows the countryside it is in (a pond −1.5 m, a road +0.1 m) instead of sinking to its own
  sea-level heights. Without a parent, a **Ground level** in the panel is used.
  - **Heights…** has an **Absolute (landscape)** / **Relative (detail)** switch, and **Suggest
    values** suggests offsets and relief for relative tilesets. A tileset without settings starts
    on Relative (Fine Detail, a copy made before it came with offsets, your own tilesets); only
    Coarse Detail starts on Absolute.
  - **Fine Detail** comes with offsets and relief on its ground tiles (walls and objects none).
  - **Add variation** (on by default) adds bumps of each type's relief in the same step, so a
    field at town scale isn't flat. **Keep to the parent's ground** re-bases absolute heights to
    the parent's edges in the same step.

### Changed
- **New Town, City and Local maps start with Fine Detail too**, after Coarse Detail, so roads,
  ponds and fields can be painted into the landscape without adding it by hand. Province scale
  and larger keep Coarse Detail only; Site and smaller keep Fine Detail only.
- **New maps share the world set's copy of a built-in tileset** instead of adding
  `Coarse Detail (2)`, so they get its heights and other edits. **Add Coarse Detail** / **Add
  Fine Detail** in Manage Tilesets does the same.
- **Suggest values**: Deep Fresh Water is now −30 m (was −2 m, as shallow), Fine Detail's Salt
  Water −5 m like Shallow Salt Water, and Wood Floor is no longer taken for a wood.
- **Forested relief symbols match the others**: Large Forested Mountains now has the two
  overlapping peaks of Large Rocky Mountains, and Forested Foothills and Forested Hills the two
  side-by-side peaks and mounds of the grassy and rocky ones, each with two small trees where
  those have grass or rocks. In Tiled, a world set's swatch shows them once one of its maps is
  saved.
- **Dialogs finish what you asked for and close.**
  - **Opening a world set** (clicking it in **Edit → World Sets…**, or choosing it in the left
    panel's selector) opens its top map and closes the dialog. Its settings and map list moved
    behind a **Manage…** button, which now has a **Close** button too.
  - **Creating a world set** goes straight on to **New Map**, and a world set's first map
    becomes the top of its hierarchy.
  - **Add** / **Save** in the map placement form close the dialog. **Cancel** closes it when it
    was opened from a map or the hierarchy panel.
  - **Create new map…** in the placement form (now beside **Add**, below the placement fields)
    places the new map as set there, opens it and closes all the dialogs. It asks about unsaved
    changes to the open map first.

### Fixed
- **"Missing map" warning on a newly created map**: the hierarchy panel read the world set's map
  files once, when the world set was opened, so a map created and added afterwards was reported
  as missing until the page was reloaded, even once saved. The list is now read again whenever
  the world set changes, and a map that loads or is saved counts as present.
- **Every tileset shows in the tile palette**: the Terrain tool's palette only showed a map's
  first tileset, so a second one (such as Fine Detail added to a map using Coarse Detail) was
  listed in Manage Tilesets but its tiles couldn't be picked. Each tileset now has its own
  palette, under its name.
- **Removing a tileset no longer changes other tiles**: removing a map's first tileset renumbered
  the ones after it, but the painted cells kept their old numbers, so they turned into other
  tiles (Fine Detail's Sand into Spawn Point, Grass into Stairs once Coarse Detail was removed).
  The other tilesets now keep their numbers.

---

## [2.2.0] - 2026-12-09

### Added
- **Every terrain type of the world legend in Coarse Detail** (issue #7): the built-in tileset for
  Town scale and larger now has 28 tiles, with new tiles for small rocky mountains, forested
  mountains, foothills (grassy, rocky, forested), rocky and forested hills, grassy plateau, rocky
  desert, dense forest, fresh water, ice and wetlands. They're listed in the legend's order
  (mountains, foothills and hills, plateau and plains, desert, forest, water, ice, wetlands).
  - Every Coarse Detail tile carries a letter as a `code` property (`M`, `h`, `O` …): the
    legend's letters, plus four the editor adds for the types the legend doesn't have, Volcano
    (`v`), Tundra (`u`), City (`C`) and Dungeon (`c`).
- **Fine Detail has 32 tiles**: new ground (mud, gravel, ice, tundra, dense forest), salt water
  beside fresh, wetlands and swamp, road and path, wood floor and wall, cliff, bridge and stairs.
  - Every Fine Detail tile has a `code` too: the legend's letter when the tile is that very type
    (fresh and salt water, snow `i`, ice `I`, tundra, wetlands, swamp, dense forest), otherwise a
    letter of its own that no Coarse Detail tile uses (grass `g`, stone wall `N`, door `E` …).
  - The Python library's tiles have a `code` too, read from and written to map files.
  - **Suggest values** for terrain heights knows salt water, foothills, large and small mountains
    (2,500 m and 1,500 m), high ice (2,000 m) and mud.
- **Terrain symbols**: color-only tiles show a small symbol (peaks, hills, trees, waves, grass,
  rocks, ice, and for Fine Detail floors, walls, doors, stairs…) in the tile palette and on the
  map, so similar colors are easy to tell apart. A tile's `code` picks its symbol; a `symbol`
  property sets one for other tiles; and tiles with neither that are named like a built-in tile
  get its symbol, so older world sets (and their 12-tile Coarse Detail and 16-tile Fine Detail)
  show symbols too. On the map they show when cells are at least 20 px on screen; **Terrain
  symbols** in the Show section turns them off.
  - Hovering a tile in the palette shows its legend code after its name, e.g. *Grassy Hills (h)*.
  - The palette is drawn at twice the resolution, so it stays sharp when the panel is wide.
  - **In Tiled too** (issue #7): the swatch image written for a color-only tileset has the
    symbols drawn on its tiles. It's rewritten when a map using the tileset is saved, so older
    world sets show them in Tiled after their next save.

### Changed
- Coarse Detail's original tiles that match a legend type take its names: Plains is now Grassy
  Plains, Forest Forested Plains, Hills Grassy Hills, Mountains Large Rocky Mountains, Ocean Deep
  Salt Water, Coast Shallow Salt Water and Desert Sandy Desert (Swamp keeps its name), and the
  tiles are renumbered in the legend's order. Colors are the same. World sets keep the copy they
  have, so maps already painted don't change; a new map in a world set with the older Coarse
  Detail gets the new one as `Coarse Detail (2)`.
- Fine Detail is reordered (ground, water, floors and walls, objects), Water and Deep Water are
  now Fresh Water and Deep Fresh Water, and its water takes Coarse Detail's colors, so fresh and
  salt water look the same at every scale. As with Coarse Detail, world sets keep their copy; a
  new map in one with the older Fine Detail gets `Fine Detail (2)`.

### Fixed
- **Create new map… in the World Sets dialog** now adds the map to the world set. Before, the
  World Sets dialog closed when the New Map dialog opened, so the map was saved but never placed:
  it didn't appear in the hierarchy, and creating it again said the name was taken. The New Map
  dialog now opens on top, and the new map comes back selected, ready to **Add**. It also no
  longer offers to discard the open map's changes, which it leaves alone.
- **Tooltips stay on screen**: the tile palette's tile names, the hierarchy panel's warnings and
  the canvas's child-map tooltip flip to the left of the cursor near the right edge of the
  window, and above it near the bottom, instead of running off the screen. The hierarchy
  panel's warnings no longer also show a second time as the browser's own tooltip.

---

## [2.1.0] - 2026-12-01

### Added
- **A height raster of the whole world** (issue #47): the server keeps each world's ground,
  sampled on a regular grid in world coordinates, in `world_heights/<root>.r32` (32-bit floats,
  meters) with a `.json` describing the grid.
  - It's the ground as the editor shows it, the most detailed map covering each point winning.
    Samples are 25 km apart (finer for small worlds; a world set can set its own spacing), and a
    world that wraps east–west continues round.
  - It's rebuilt a moment after heights, maps or the world set change, and when the server starts.
  - The Godot and Python libraries read it: `world_height(root, x, y)` gives the ground height in
    meters anywhere in the world. Both are now version 0.2.0: the Godot addon has a version for
    the first time (`WorldSetCoords.VERSION`), kept the same as the Python package's.
  - `GET /api/world_sets/{ws}/world_heights` and `…/world_heights/{root}` serve it. `.mapset`
    packages leave it out; it's rebuilt after an import.

### Changed
- The server now uses the Python library in `clients/python`, installed by `requirements.txt`. After
  updating, run `pip install -r requirements.txt` again.

---

## [2.0.0] - 2026-11-24

Everything since World Sets (1.1.0): elevation, water, roads and rivers, world coordinates and worlds
that wrap east–west. Issue and PR numbers refer to the
[GitHub repository](https://github.com/bdsmull/FantasyMapBuilder).

### Added
- **Worlds that wrap east–west** (issue #36): File → Map Properties → **Wraps east–west** on a world
  set's root map.
  - Turning it on eases the heights near the seam to meet (one undo step with the setting). The
    height brush, smoothing, heights from terrain, fitting, hillshading, the sea, lakes and flow
    then continue across it, and generated detail repeats once around the world.
  - World coordinates stay continuous; looking up a point accepts any x. The Godot and Python
    libraries follow, and gain `world_width` and `wrap_delta`.
  - The poles stay the top and bottom edges of a flat map.
  - Scrolling east or west goes round and round, showing the world once at a time. A faint dashed
    line marks the seam while the grid is on.
  - Painting, filling, the height brush and Inspect work over the seam, and objects beside it can be
    picked from either side.
  - Child maps can be placed and dragged across it; their footprints, ground, roads, heights and
    overlap warnings follow.
  - Roads, rivers and contours cross the seam, each drawn and edited as one line. **Carve rivers**
    and fitting heights to contours work on both sides of it, and **Convert to River** carries on
    across it.
  - Child maps show the world's lines from whichever side of the seam they come; copying one takes
    every part inside the map, and the copy replaces and is checked against the original there.
  - A contour can go right round the world. Ceiling shapes across the seam cover both sides.
- **World coordinates** (issue #9): every point of every placed map has a world position in
  meters, x east and y north of a **world origin**.
  - The origin is a `0, 0` marker on the world set's root map: a point object (type
    `world-origin`) the editor adds at the centre the first time the root is saved. Drag it with
    the Points tool; **Centre it** in the Points panel resets it.
  - The status bar shows the world position under the cursor; the Inspect card shows it with a
    **Copy** button.
  - Every saved map now records its cell size in meters (`metersPerUnit`), also when it uses a
    scale preset, and maps are updated when a world set's default units change.
  - **Libraries for outside tools**, which read world set files without the editor: a **Godot 4
    addon** (`clients/godot/addons/worldset_coords`, GDScript) and a **Python package**
    (`clients/python`). The method is specified in the new World Coordinates docs page. A
    shared test suite (`clients/conformance`) checks both against the editor in CI.
  - The scale table is now one file, `frontend/src/data/mapScales.json`, read by the editor and the
    server. Tests fail if the libraries' copies, or the documented table, differ from it.
- **Heightmaps for game engines** (issue #46): Height tool → Elevation → **Export heightmap…** /
  **Import heightmap…**.
  - Export writes a 16-bit grayscale PNG or 16-bit little-endian RAW (`.r16`), plus a `.json`
    with the lowest and highest heights, meters per step, sample spacing and terrain size (also
    embedded in the PNG). Choose the map's own samples or a square 2ⁿ + 1 size (Unity), the
    map's own range or a fixed one (so neighbours line up), and whether to include child maps'
    heights. Hex maps are resampled to a square grid.
  - Import reads PNG or TIFF (8, 16 or 32-bit) or RAW, stretches it over the map and sets the
    heights across a range you give (filled in from an exported file). Hand-set heights are kept
    unless you choose to overwrite them. One undo step.
- **Ceilings for Z levels** (issue #45): how much headroom there is over each spot of a level.
  - The ceiling is the floor of the next level up (a sibling map at a higher Z on the same parent)
    less its **floor thickness**, or for maps below ground the parent's ground.
  - Floor thickness: a world set default (**Edit → World Sets…**, 0.3 m unless set), which a map
    can override (map property `slab`).
  - A map's own **headroom** (map property `headroom`) and **ceiling shapes** (Height tool →
    **Ceiling** mode; closed shapes of type `ceiling` in a **Ceilings** layer) with their own
    headroom for a low passage or a tall hall. Neither goes above the floor over it.
  - The headroom under the cursor shows in the status bar and the Inspect card, and **Show →
    Headroom** shades where it differs from the map's own.
- **Continuous integration** (#43, issue #42): a GitHub Actions workflow runs `pytest`, the Vitest
  suite, the type check and build, and `mkdocs build --strict` on every pull request and push to
  `main`. Status badge in the README.
- **Water** (issue #8 phase 4)
  - Height tool → **Water** mode: a lake is a surface height placed in a basin and fills the
    connected ground below it. Warnings when it's dry or spills over the map's edge. Stored as
    Tiled points of type `water` in a **Water** layer.
  - **Automatic sea**: ground below 0 m reaching the map's edge; **Sea below 0 m** turns it off per
    map (map property `sea`).
  - **Flow** view: streams where rain would run (following drawn rivers) and hollows where it
    would pool, with a **Streams** detail slider.
  - **Carve rivers**: cuts drawn water lines into the heights, with a bed that never rises
    downstream.
  - **Convert to River** (issue #39): click a Flow stream to make it a drawn river, from where it
    begins to where it ends (a lake or the sea, the map's edge, or a drawn river), typed as a
    brook, stream or river by the land draining into it.
  - The Inspect tool shows the water at a point, with its depth.
- **Contour lines** (#34, issue #8 phase 3d)
  - Height tool → **Contour** mode: draw lines of known height (open, or closed loops around
    hills and hollows) and edit their points, name, height and reach; − / + step the height by
    one contour interval. Stored as Tiled polylines or polygons of type `contour` in a
    **Contours** layer.
  - **Fit to spots & contours** (was *Fit to spot heights*) bends the surface through spot
    heights and along contours together; between nearby contours the ground rises smoothly
    from one to the next.
- **Mismatch flags for refined roads and rivers** (#33, issue #6)
  - A copy refined on a child map is checked against its original at the child's edge: its ends
    should meet the original's crossings (within two child cells).
  - Flagged with rings on the map, a message and **Snap ends to the original** in the Line panel,
    ⚠ in the original's "Refined on" list, and a **Line mismatch** warning in the hierarchy panel.
- **True-size footprints and precise child placement** (#32)
  - A child map's footprint on its parent is now its real area, not the whole parent cells it touches.
    Maps too small to see get a marker with their name; hovering shows the cells touched.
  - Right-click on a parent → **Move &lt;child&gt; here**, or **Move &lt;child&gt; to &lt;point&gt;** to
    snap onto a point object such as a city marker. Stored as an optional `parentOffset` in the
    world set file; existing world sets are unchanged.
  - Overlap warnings compare real areas.
- **Roads and rivers across map scales** (#31)
  - Lines from parent and child maps show as faded, read-only "ghost" lines.
  - **Copy to this map** adopts the part of a parent's line inside the open map, linked back to
    it (`refines`); the most detailed version wins inside its map's area. "Refined on…" and
    "Refines…" links with Open buttons.
  - A fixed **Roads & rivers** row in every map's Layers panel (and **View → Roads & Rivers**)
    shows or hides all lines (since #38, only those on shown layers).
- **Roads and rivers** (#30, issue #6)
  - Tiled polylines with a class (Highway, Major road, Minor road, Path, Trail, River, Stream,
    Brook, Canal) and optional per-point widths in meters.
  - **Line tool** (`6`): draw, select, move and insert points, set point widths, delete.
  - **Edit → Road & River Classes…** to edit a world set's classes.
- **Spot heights** (#29, issue #8 phase 3c) — known heights at points (Height tool → Spot mode),
  and **Fit to spot heights**, which bends the surface through them while keeping its shape.
- **Generated height detail** (#28, #8 phase 3b) — world-anchored noise with a shared seed,
  feature size and roughness per world set, so parent and child maps generated separately match.
- **Inspect tool** (`I`) and a way to hide the tile palette (`P`) (#26).
- **Heights from terrain** (#25, #8 phase 3a) — base height and relief per terrain type (in the
  shared tileset), with suggested values for common names.
- **Elevation across maps** (#23, #24, #8 phase 2) — parents show their children's heights;
  maps whose edges don't fit their parent are flagged and can be **re-based** (offset, optional tilt).
- **Layer controls** (#22) — add, rename, delete, reorder layers and set opacity.
- **Elevation** (#20, #21, #8 phase 1) — per-map height surface stored as a 32-bit integer TIFF
  (whole centimeters), contour-band and hillshade overlay, height readout, and a height brush
  (raise, lower, set, smooth, release) that protects hand-set heights.
- **Single-map import** (#19) from another world set or a `.mapset`, with tileset merge choices.
- **`.mapset` packages** (#18) — export or import a whole world set as one zip file.
- **Shared tilesets** (#17) — each world set keeps its tilesets as Tiled external `.tsj` files.
- **World set folders** (#16) — each world set is a self-contained folder in a configurable data
  folder (`--data-dir`, `MAPEDITOR_DATA_DIR` or `mapeditor.config.json`).
- **Scale system rework** (#5) — 11 levels from Room (1 m) to World (500 km), each with a metric
  and an imperial size; world-set default units with a per-map override; squares or hexes at any level.

### Changed
- **Tools by subject** (issue #38): Inspect, **Terrain** (`1`; Paint / Fill / Erase modes, with
  Shift+click to fill and right-drag to erase), **Height** (`2`), **Water** (`3`; Lakes & sea, and
  Rivers), **Roads** (`4`), **Points** (`5`). They replace Paint, Erase, Fill, Point and Line,
  and Water leaves the Height tool. Roads and Rivers each pick and draw only their own kind of
  line. Height and Water work on maps without elevation (Height offers to add it).
- The **left panel** shows what the map is: the hierarchy, **Layers**, and a new **Show** section
  (roads & rivers, elevation, water, flow). The **right panel** is now the active tool's settings
  (the tile palette moves into Terrain's); **View → Tool Panel** / `P` hides it. Panel sections
  collapse, and the editor remembers which.
- While the Terrain tool is in use, lakes and the sea are drawn translucent, so tiles painted
  under water show (#38).
- **Points** tool: click a point to select it, then **Delete** (panel button or key) removes it,
  inside a world set too (#38).
- A hidden layer hides its roads and rivers; the **Roads & rivers** toggle then shows or hides
  the rest (#38).
- Scale, units and custom cell size are stored as Tiled custom properties; tile data is written
  one row per line (#14).
- Hex geometry matches Tiled's exactly everywhere (#15).
- Footprint outlines keep a constant on-screen width at every zoom (#32).
- Spot heights are fitted with the same smoothest-bend method as contours (issue #8 phase 3d):
  still exact at each spot and fading out at its reach, with a slightly smoother shape.
- The built-in tilesets are named by level of detail instead of map shape: **Coarse Detail**
  (was *Default Hex*; landscape types) and **Fine Detail** (was *Default Tile*; ground, floors,
  walls, objects). New maps get the one that suits their scale; the tileset dialog offers both.
  Existing world sets keep their tilesets.

### Fixed
- A road or river copied both to a map and to a map inside that one no longer shows again inside the
  inner map.
- Keyboard shortcuts (`Ctrl+S`, `Ctrl+Z`, the tool keys, …) keep working after clicking a checkbox,
  radio button or slider; before, they did nothing until you clicked elsewhere.
- After the editor is rebuilt, browsers load the new version: the server now has them check for a
  new page on every load. Before, they could go on showing the old editor from their cache.
- The hierarchy panel's warnings follow the open map: fixing a scale in **Map Properties** clears
  a scale-inversion or missing-scale warning at once, for the map and its children, and it
  stays cleared after moving to another map; before, it lasted until the world set was
  reloaded (#2).
- New point objects take their IDs from the map's `nextobjectid`, so they no longer clash with
  other objects after a reload; redo restores an added point (#38).
- **Heights from terrain** (and **Add from terrain**) now warn which painted terrain types have
  no base height, in which tileset, and how many cells kept their height, instead of silently
  leaving them at the starting height.
- The frontend's `package.json`, lockfile and `tsconfig` are committed; a blanket `*.json`
  ignore rule had kept them out of git, so a fresh clone couldn't build (#27).
- Disabled secondary buttons now look disabled (#25).
- The Layers panel scrolls as a whole, with its header pinned, so tall tool controls (such
  as the Height tool's Water mode) no longer push the rest of the panel out of reach.

---

## [1.1.0] - 2026-05-30 — World Sets

### Added
- **World sets** — link maps into a navigable hierarchy (world → region → town → building),
  stored in `.worldset.json` files alongside the maps.
- World set API: `GET/POST/DELETE /api/world_sets/{name}`, `GET /api/world_sets`.
- **World Sets dialog** (Edit → World Sets…) — create, switch, delete; add maps to the hierarchy
  with a parent, anchor cell and Z level (floors, caves).
- **Hierarchy panel** — collapsible tree of the active world set with warning badges
  (missing map, missing scale, scale inversion, footprint overlap); click to navigate.
- **Footprint overlay** — children shown on their parent; hover for a tooltip, click to open
  (two taps on touch screens); picker for overlapping children.
- **Parent breadcrumb** in the status bar.
- **Right-click "Add child map here"** on a parent map.
- **Map Properties dialog** (File → Map Properties…) to set a map's scale.
- Map scales (`mapScales.ts`) and footprint/overlap utilities.
- Left-panel toggle for narrow screens.

### Fixed
- Mobile viewport overflow (uses `100dvh` and safe-area insets).
- Hex map footprint positions.
- The active world set is remembered between sessions.

---

## [1.0.0] - 2026-02-28

### Changed (breaking — web transition)
- **Backend rewritten as FastAPI server** — PyQt6 desktop application replaced by a
  browser-based editor accessible from desktop and iPad over the local network.
- `main.py` now starts uvicorn on `0.0.0.0:8000` instead of launching a Qt window.
- `requirements.txt` updated: removed `PyQt6`, added `fastapi`, `uvicorn[standard]`,
  `python-multipart`.
- `requirements-dev.txt` updated: removed `pytest-qt`, added `httpx`, `pytest-asyncio`.

### Added
- **`server/` package** — FastAPI application:
  - `server/main.py` — FastAPI app with CORS, API router, static file mount for React build
  - `server/api/maps.py` — CRUD endpoints: `GET/POST/DELETE /api/maps/{name}`,
    `POST /api/maps/upload`, `GET /api/maps/{name}/download`
  - `server/api/tilesets.py` — `GET /api/tilesets/{path:path}` serves sprite sheet images
- **`maps/`** — server-side `.tmj` file storage directory
- **`frontend/`** — React + TypeScript SPA (Vite 6, Zustand 5, Vitest 2):
  - `src/types/tmj.ts` — TypeScript interfaces mirroring the TMJ JSON format
  - `src/store/mapStore.ts` — Zustand store with patch-based undo/redo (`TileChange[]` batches)
  - `src/api/client.ts` — typed fetch wrappers for all API endpoints
  - `src/canvas/tileRenderer.ts` / `hexRenderer.ts` — HTML5 Canvas renderers
  - `src/canvas/canvasUtils.ts` — `screenToTile`, `tileToScreen`, image cache
  - `src/tools/` — Paint, Erase, Fill (BFS flood fill ported from Python), Point tools
  - `src/components/` — MapCanvas (Pointer Events + pinch-zoom), LayerPanel, TilePalette,
    Toolbar, MenuBar, StatusBar, and three dialogs (NewMap, OpenMap, Tileset)
  - `src/App.tsx` — root layout and keyboard shortcuts
  - `src/App.css` — dark theme; responsive CSS for desktop and iPad (≤1024px breakpoint)
- **`tests/api/`** — 14 FastAPI endpoint tests using `httpx.AsyncClient`
- **`frontend/src/__tests__/`** — 25 Vitest unit tests:
  - `fillTool.test.ts` (6), `tileRenderer.test.ts` (7), `mapStore.test.ts` (12)

### Removed
- `map_editor/rendering/` — replaced by `frontend/src/canvas/`
- `map_editor/tools/` — replaced by `frontend/src/tools/`
- `map_editor/commands/` — replaced by Zustand undo stack in `mapStore.ts`
- `map_editor/ui/` — replaced by React components in `frontend/src/components/`
- `tests/rendering/` — Qt-based; replaced by Vitest canvas tests
- `tests/tools/` — Qt-based; replaced by Vitest tool tests
- `tests/ui/` — Qt-based; replaced by Vitest + future Playwright tests

### Kept unchanged
- `map_editor/models/` — all 115 model tests still pass
- `map_editor/io/` — all 23 IO round-trip tests still pass

---

## [0.5.0] - 2026-02-26

### Added
- **TMJ file save/load** — maps round-trip through Tiled's `.tmj` JSON format:
  - `map_editor/io/tmj_writer.py` — `write_tile_map()` and `write_hex_map()`
  - `map_editor/io/tmj_reader.py` — `read_map(path)` returning `TileMap | HexMap`
  - Tileset image paths stored relative to the `.tmj` file (Tiled convention)
  - Full `TileDefinition` metadata (name, color, category) reconstructed on load via per-tile custom properties
  - Hex map orientation, hex size, and stagger metadata round-trip correctly
- **Image export** (`map_editor/rendering/exporter.py`) — `export_tile_map()` / `export_hex_map()` render the complete map (all layers, regardless of visibility) to PNG or JPEG
- **Manage Tilesets dialog** (`map_editor/ui/dialogs/tileset_dialog.py`):
  - Lists all tilesets with name, source path, tile size, and tile count
  - **Add from PNG** — browse for a sprite sheet, configure tile size, auto-builds `TileDefinition` stubs
  - **Remove** — blocked if any tile layer references the tileset; recomputes `first_gid` offsets after removal
- **File menu additions** in `MainWindow`:
  - **Open…** (Ctrl+O) — load a `.tmj` file into a new canvas sub-window
  - **Save** (Ctrl+S) — save to `map_.source_path`; falls through to Save As if not yet saved
  - **Save As…** (Ctrl+Shift+S) — save to a new path and update `source_path`
  - **Export as Image…** — export to PNG/JPEG via a file dialog
  - Save / Save As / Export / Manage Tilesets disabled when no map is open
- **Edit → Manage Tilesets…** — opens the tileset management dialog for the active canvas
- IO test suite (`tests/io/test_tmj_io.py`) — 15 tests covering metadata round-trips, tile data, layer properties, object shapes, custom properties, ID counter reset, hex maps, and PNG export

### Changed
- Viewport-culled rendering: `TileRenderer` and `HexRenderer` both gain `render_clipped()` which renders only the visible viewport region into a smaller `QImage`, then positions it correctly in the scene. Panning and zooming on large maps is now dramatically faster.
- `MapCanvas` initial zoom caps at 60×60 visible cells on first open; maps smaller than this fit the view as before.
- Scroll-wheel always zooms (no Ctrl modifier required).

---

## [0.4.0] - 2026-02-23

### Added
- **Editing tools** — strategy-pattern tool system with four interchangeable tools:
  - `PaintTool` — left-click/drag to paint tiles; one undo step per full stroke
  - `EraseTool` — left-click/drag to erase tiles (set to ID 0); one undo step per stroke
  - `FillTool` — flood-fill a contiguous same-tile region with the active tile
  - `PointObjectTool` — left-click to place a named point object; right-click to remove the nearest one
- **`BaseTool`** — abstract base class defining `on_press`, `on_drag`, `on_release`, and `cursor()` interface
- **Undo/redo commands** (`map_editor/commands/tile_commands.py`):
  - `SetTileRegionCommand` — undoes/redoes a batched paint or erase stroke
  - `FloodFillCommand` — undoes/redoes a flood fill
  - `AddObjectCommand` / `RemoveObjectCommand` — undoes/redoes point object placement and deletion
  - All commands use a `_first=True` skip-first-redo pattern (changes are applied interactively before `push()`)
- **`QUndoStack` per canvas** — each open map has its own independent undo history; `indexChanged` auto-triggers `refresh()`
- **Layer panel** (`LayerPanelWidget`) — `QListWidget` dock showing all layers top-first with per-layer visibility checkboxes
- **Tile palette** (`TilePaletteWidget`) — custom `QWidget` dock displaying the active tileset sprite sheet scaled to dock width; click to select a tile (yellow highlight on selection)
- **Toolbar** — four exclusive checkable tool actions: Paint (Ctrl+1), Erase (Ctrl+2), Fill (Ctrl+3), Point (Ctrl+4)
- **Edit menu** — Undo (Ctrl+Z), Redo (Ctrl+Y), Clear Layer, Fill Layer
- `MapCanvas` additions: `set_tool()`, `set_active_layer()`, `set_active_gid()`, `push_command()`, `undo_stack()`, right-button dispatch for `on_right_press`
- `TileCanvas._cell_to_pixel_center()` and `TileCanvas._get_tile_size()`
- `HexCanvas._cell_to_pixel_center()` and `HexCanvas._get_tile_size()`
- Tool tests (`tests/tools/test_tools.py`) — 7 tests using a headless `CanvasStub` (no QWidget needed)

---

## [0.3.0] - 2026-02-22

### Added
- `MainWindow` — `QMainWindow` with a `QMdiArea` central workspace
  - File menu: New Tile Map (Ctrl+T), New Hex Map (Ctrl+H), Close Map (Ctrl+W), Quit (Ctrl+Q)
  - View menu: Zoom In/Out/Reset (Ctrl+=/−/0), Show Grid toggle (G, checkable)
  - Window menu: Tile Windows, Cascade, Close All sub-windows
  - Help menu: About dialog
  - Dock stubs: Layers panel (left) and Tile Palette (right) — wired up in Phase 4
  - Status bar: active map name, cursor tile coordinates, zoom percentage
- `MapCanvas` — abstract `QGraphicsView` base shared by tile and hex canvases
  - `cursor_moved(int, int)` and `zoom_changed(float)` signals
  - Smooth zoom via Ctrl+scroll wheel (0.1× – 16× range, 1.2× step)
  - Middle-mouse-button panning using `ScrollHandDrag` and a synthetic left-button event
  - `fit_in_view()` on first show via `QTimer.singleShot`
- `TileCanvas` — `MapCanvas` subclass that renders a `TileMap` into a `QGraphicsView`
- `HexCanvas` — `MapCanvas` subclass that renders a `HexMap` into a `QGraphicsView`
- `NewMapDialog` — `QDialog` for creating a new tile or hex map
  - Stacked widget switches between tile settings (name, width, height, tile size) and hex
    settings (name, cols, rows, hex size, orientation)
  - OK button disabled while the map name field is empty
- MkDocs + Material theme documentation site (`docs/`, `mkdocs.yml`)
  - Getting Started, Core Concepts, Map Types, Tilesets, Layers, Objects, Coordinate Systems,
    File Format, Architecture, Testing, Contributing pages
  - `mkdocs>=1.6` and `mkdocs-material>=9.5` added to `requirements-dev.txt`
  - `site/` added to `.gitignore`
- `pytest-qt>=4.4` added to `requirements-dev.txt`
- UI smoke tests (`tests/ui/test_ui.py`) — 7 tests covering window creation, dialog behaviour,
  and canvas rendering

---

## [0.2.0] - 2026-02-22

### Added
- `TileRenderer` — QPainter-based renderer for square tile maps; returns a `QImage` (headless, no display required)
  - Placeholder colour fill and sprite-sheet support with an LRU-style image cache
  - Semi-transparent grid lines (toggled via `show_grid`)
  - Object-layer markers: circles for points, outlines for rects/ellipses/polygons, labelled with the first letter of the object name
- `HexRenderer` — QPainter-based renderer for hex maps; same API as `TileRenderer`
  - Anti-aliased hexagon polygons (flat-top and pointy-top orientations)
  - Sprite-sheet tiles clipped to hex shape via `QPainterPath`
  - Per-hex polygon outline grid
- Rendering test suite (`tests/rendering/`) — 34 tests covering image size, pixel colours, layer visibility, grid toggles, both orientations, and cache invalidation
- Smoke-test renders saved to `map_editor/assets/renders/` on `python main.py`

### Fixed
- `HexMap._pixel_to_axial` assumed axial (0, 0) was at pixel (0, 0); now correctly subtracts the grid origin offset before applying the axial formula
- `HexRenderer` sprite-sheet branch drew a 32 × 32 square at the hex centre instead of scaling to the hex bounding box; destination rect is now derived from `hex_pixel_size()`
- `_generate_placeholder_png` always drew rectangles; hex tilesets now generate flat-top hexagon shapes using Pillow `draw.polygon()`

---

## [0.1.0] - 2026-02-22

### Added
- `TileDefinition` and `Tileset` models with 16 tile-grid types and 12 hex-world types
- Placeholder PNG sprite sheet generator (no external art required)
- `MapObject` model supporting point, rectangle, ellipse, polygon, and tile-object shapes
- `TileLayer` with flood fill, flat data export, and copy support
- `ObjectLayer` with spatial hit-testing
- `TileMap` container with multi-tileset GID resolution and pixel/tile coordinate helpers
- `HexMap` container with axial/offset/pixel coordinate conversion, neighbour lookup, and distance calculation
- Tiled `.tmj` stagger metadata properties on `HexMap`
- Project scaffolding: directory structure, `requirements.txt`, `.gitignore`
