# Floor Plans

A **floor plan** is a building (or a ship, a caravan, the dungeon under a castle…) drawn once
and used many times: one or more **levels**, each a map of its own. A town can use a handful of
floor plans ("House A", "House B", "Shop") across many streets.

Floor plans live in the world set's **library**, outside the hierarchy of maps. You place them on
maps as linked **copies**, which you can move, turn and mirror: change the plan, and every copy
follows.

---

## The library

The **Floor plans** section of the left panel, under the world set's maps, lists the library.
Click a plan to show its levels, top floor first, and click a level to open it.

### A new floor plan

Press **+ New** and give:

| Field | Meaning |
|---|---|
| **Name** | The plan's name (no `@`, `/` or `\`) |
| **Type** | A shape type (house, shop, inn…): it will tint the plan's copies on maps |
| **Scale** | The cell size its levels are drawn at, e.g. Room Scale (1 m) |
| **Cells** | Square or hex, for all the plan's levels. It doesn't have to match the maps you place it on |
| **Size** | Level 0's size in cells |
| **Default tiles for this scale** | Start with the built-in tiles for that scale |

Level 0, the ground floor, opens to draw on. The status bar shows which plan and level you're
editing, e.g. **⌂ House A · Level 0 (Ground)**.

### Levels

Right-click a level to **Add level above** or **Add level below** it, or right-click the plan to
**Add level on top** or **Add level at the bottom**. Level 0 is always the ground floor, so
adding a level between others moves the levels beyond it one step further from the ground,
with their labels and heights: adding a level above the ground floor of a house with levels 0,
1 and 2 makes the old 1 and 2 into 2 and 3.

A new level starts as a copy of the **terrain** of the level below it (or the level above it,
for a new lowest level), without its objects or heights, and opens to draw on. Right-click a
level to open it or delete it. Level 0 can't be deleted.

Levels are always numbered without gaps. Deleting one moves the levels beyond it one step
**towards** the ground, with their labels and heights: delete level 1 of a house with levels
0, 1 and 2, and the old 2 becomes 1. Below the ground it works the same way: delete −1, and
−2 becomes −1. If one of the levels that moves is open, it stays open, unsaved changes and all.

Every tool works on a level as on any map, including heights. Each level is centred on level 0.

!!! note "Every level is level 0's size"
    New levels copy their neighbour, so every level of a plan has level 0's size, and maps
    can't be resized yet. For upper floors that overhang the ground floor, or a cellar that
    reaches further, make level 0 big enough for all of them: only its filled cells make the
    outline, so empty cells around the building cost nothing.

### Editing, renaming and deleting

Right-click a plan for (on a touch screen, press and hold it or tap its **⋯**):

- **Edit…**: its name, its type, its [story height](#heights-and-headroom), and for each level a
  label ("Ground", "Upstairs", "Cellar") and, if it differs, a height.
  Renaming moves its folder, and its copies on maps follow; a level that's open stays open.
- **Place on this map**: picks the Shapes tool, ready to place copies of it.
- **Export…**: saves the plan as a file (see [below](#moving-floor-plans-between-world-sets)).
- **Delete floor plan**: the plan and all its levels, after asking (it says where the plan is
  used). Copies on maps keep their outlines, dashed, but there's nothing to open.

**×37** beside a plan is how many copies it has on the world set's maps; hover over it to see which.

### Heights and headroom

Level 0's floor is on the ground, wherever a copy stands. The other levels are stacked from it. In
**Edit…**, set how high they are, from one floor to the next:

- **Story height:** for every level without a height of its own. Blank: 3 m.
- **A level's own height**, beside its label: a low cellar, or a tall lobby. The levels beyond it move
  to match. With a 4.5 m lobby, level 1's floor is 4.5 m up; with a 2.2 m cellar, the cellar's is
  2.2 m down.
- **A level's floor thickness**, beside its height. Blank: the world set's, or 0.3 m.

A height includes the thickness of the floor above, so a 3 m story under a 0.3 m floor has 2.7 m of
headroom. A level keeps its height and thickness when you add or delete others.

With a level open, the **Height** tool's [Ceiling panel](elevation.md#the-level-height) sets that level's
height and floor thickness too, and shows the headroom they give. They're the same settings in both places.

A level doesn't need elevation. If you add some with the **Height** tool, 0 is **that level's own
floor**: use it for steps, a stage or a sunken bath. It keeps its shape when the levels'
heights change or when you add a level in between.

The **headroom** over a spot is up to the lowest of:

- **The floor above:** of the next level up with something drawn there, less its floor thickness.
  Leave cells empty on level 1 for a hall open to the floor of level 2.
- **The roof**, where no higher level has anything drawn: the level's height up, less the floor thickness
  of the next level, or the world set's on the top one. That's the top floor, and any wing with fewer floors.
- **The ground**, less level 0's floor thickness, over the parts of a cellar that reach past the ground floor.

[Ceiling shapes](elevation.md#ceiling-shapes) replace the roof, up to the
floor above: a high vault, or a low passage. To lower the ceiling of one room, draw a shape of type
**ceiling** over it with the Shapes tool. For a patio, porch or courtyard with no roof, use the type
**ceiling (open)**: the parts under a higher level still have its floor over them. Neither needs elevation.

On a map, the headroom **inside a copy** is its ground floor's, turned and mirrored with it. The
status bar and **Inspect** say so ("in 'House A', floor of 'Level 1'"), and Inspect gives the height
of the ground it stands on: the map's elevation at the middle of the building.

If the map's own [ceiling](elevation.md#ceilings) is lower over a spot, that counts instead. A patio
with no roof is open to the sky in a town, but in a cavern it's under the cavern's ceiling. For a hole
in the cavern too, draw a **ceiling (open)** on that map.

**Show → Headroom** shades buildings on maps. On a level it shades only what's lower or higher than
that level's height gives. All of this also works on maps without elevation. There, a ceiling's height
is given above the ground.

### Moving floor plans between world sets

Press **Import…** beside **+ New** to copy a plan into this world set, with all its levels, their
heights, labels and prop locations:

1. Under **From**, pick another world set, or choose a `.mapset` file: an exported plan or a
   whole world set.
2. Pick the floor plan and press **Check**. You can give it another name, and must if this
   world set already has a plan of that name.
3. For each tileset that's different here, choose **Merge**, **Keep both** or **Use this world
   set's**, as for [importing a map](world-sets.md#moving-world-sets-between-computers). The choice
   counts for every level.
4. Press **Import**.

The plan keeps its size, even if the two world sets use different units. It's a copy: changing
it doesn't change the original.

**Export…** in a plan's menu saves just that plan, with the tilesets it uses, as `<plan>.mapset`, for
another computer or to share. Exporting a whole world set includes its floor plans.

- **A map of buildings:** **Import map…** copies the map, but not the plans its buildings use. The
  dialog lists them: import each one too, under the same name, and the buildings use it.
- **Prop kinds** the plan uses and this world set lacks are added to its list; the dialog shows
  which. If both world sets have a kind with the same ID, this one's stays as it is.

---

## Copies on a map

A copy shows the plan's outline, tinted by its type, above the ground and roads and below points
and labels, with its own name or else the plan's. The map needs a scale, so the copy's size is known.

In the **Shapes** tool (`7`):

| Task | How |
|---|---|
| Place copies | Press **Floor plan**, pick the plan, and click the map for each copy. A faint copy shows where it will go. It's turned and mirrored like the selected copy, so set up the first house of a row and click along the street |
| Move a copy | Drag it |
| Turn it | Drag the round handle above it, or type degrees in **Turn °** |
| Mirror it | Tick **Mirror**: it flips left to right, as seen on the plan before turning. To flip it top to bottom, also add 180° to its turn |
| Name it | **Name** in the panel: "The Old Well" instead of "Tavern B" |
| Swap its plan | Pick another **Plan** |
| Change only this building | **Make unique…** copies the plan under a new name, and this copy uses it |
| Delete it | **Delete copy**, or `Delete`. The plan stays in the library |

The first four also work in **Floor plan** mode, on the copy you've just placed. A copy's corners
come from its plan, so they can't be edited. Separate pieces, such as an outbuilding, belong to the
copy: click or drag any of them. Copies are placed on maps, not on a floor plan's own levels.

### Opening a copy

With the **Terrain**, **Height** or **Water** tool, click a copy to open its plan at level 0, as
you open a child map by its footprint (on a touch screen, tap twice). To work on the ground under
the copies instead, hide their layer. **Inspect** shows an **Open** button, and the Shapes panel **Open plan**.

While a level is open, the status bar says how many times the plan is used, as edits change every
copy, and has a link back to the map you came from.

A plan opened from a **mirrored** copy is shown mirrored, so a door on the building's left on the
map is on the left in the plan too, and the status bar says **⇋ Mirrored**. You can edit as usual:
names and icons read the right way round, and only the picture is flipped, not the saved plan.

**Show mirrored**, at the top of the **Shapes** tool's panel while a level is open, switches between
the two, however you opened the plan: use it to see how a building you're drawing will look
mirrored. It stays as you set it in every tool and on the plan's other levels. A plan opened from
the library starts as drawn, and so does one opened from a copy that's only turned. Numbers in the panels, such as a door's facing in degrees, and
**Export as PNG** are always those of the plan as drawn.

---

## The outline

A floor plan's **outline** is the shape its copies show on maps: level 0's filled cells
(a tile in any layer). Empty cells around the building are left out, so draw the building
only where it stands. A courtyard becomes a hole, and a separate outbuilding a second piece. The
outline is worked out again each time level 0 is saved, so it always matches the building, and
copies show the new one the next time their map is opened.

A **hex** plan's outline runs along the sides of its hexes. They keep their shape on any map: on a hex
map of the same scale they're the size of the map's own.

Upper levels may overhang level 0 (inside its size: see the note above); the outline still follows level 0.

---

## In a game

The Godot and Python [client libraries](world-coordinates.md#using-the-libraries) read the library
and its copies: list a map's buildings, find which one a spot is in and where on its plan, and place
a plan's doors, chests and other [prop locations](props.md) for each copy. They also give the levels'
heights, and the spot whose ground a copy stands on. A plan can become one
scene, with an instance for each copy.

Every copy has its own **seed**, made of its map's name and its object ID, so each house can be
furnished differently and stays that way when you add, move or remove others. Renaming the map
or plan, or placing a building again instead of moving it, gives it a new furnishing.

---

## On disk

Each plan is a folder in the world set: `floorplans/<plan>/`, with a manifest and one map per
level, `levels/0.tmj`, `levels/1.tmj`, `levels/-1.tmj` … Tiled can open a level directly. See
[File Format](file-format.md#floor-plans).
