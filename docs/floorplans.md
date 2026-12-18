# Floor Plans

A **floor plan** is a building (or a ship, a caravan, the dungeon under a castle…) drawn once
and used many times: one or more **levels**, each a map of its own. A town can use a handful of
floor plans ("House A", "House B", "Shop") across many streets.

Floor plans live in the world set's **library**, outside the hierarchy of maps. Placing them on
maps as linked copies, which you can move, turn and mirror, comes next
([issue #86](https://github.com/bdsmull/FantasyMapBuilder/issues/86)).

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

Right-click a plan for:

- **Edit…**: its name, its type and a label for each level ("Ground", "Upstairs", "Cellar").
  Renaming moves its folder; a level that's open stays open.
- **Delete floor plan**: the plan and all its levels, after asking.

---

## The outline

A floor plan's **outline** is the shape its copies will show on maps: level 0's filled cells
(a tile in any layer). Empty cells around the building are left out, so draw the building
only where it stands. A courtyard becomes a hole, and a separate outbuilding a second piece. The
outline is worked out again each time level 0 is saved, so it always matches the building.

Upper levels may overhang level 0 (inside its size: see the note above); the outline still follows level 0.

---

## On disk

Each plan is a folder in the world set: `floorplans/<plan>/`, with a manifest and one map per
level, `levels/0.tmj`, `levels/1.tmj`, `levels/-1.tmj` … Tiled can open a level directly. See
[File Format](file-format.md#floor-plans).
