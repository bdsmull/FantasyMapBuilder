# Regions

A **region** is a named area: a continent, a kingdom, a forest, "the Bowl". You draw it once,
on the map where it makes sense, and every spot inside it belongs to it: on that map, and on
every more detailed map placed inside it.

---

## Drawing regions

Choose the **Regions** tool (`6`).

| Task | How |
|---|---|
| Draw a region | Click to add corners. Click the first corner, double-click or press `Enter` to close it (three corners or more). `Backspace` removes the last corner, `Esc` cancels. Once started, a region goes across child maps: clicking a child map's footprint adds a corner (a click there to *start* one opens the child map) |
| Name it | A new region is called "Region 1", "Region 2" … and is selected: type its name in the tool panel. It changes as you type |
| Select a region | Click its outline, or its name in the panel's list (which also centres the map on it). Clicking inside a region starts a new one, so regions can be drawn inside others |
| Reshape it | Drag a corner; drag the small dot in the middle of a side to add a corner there. This works over child maps' footprints too |
| Delete a corner | Click the corner to select it (it turns yellow), then **Delete corner** in the panel or `Delete`. A region keeps at least three corners, so **Delete corner** is greyed out until a corner is selected and the region has more than three |
| Delete the region | **Delete region**, or `Delete` with no corner selected |

Each change is one undo step. New regions go on a **Regions** object layer, which is created
when it's needed. Hide the layer, or untick **Show → This map → Regions**, to hide them. The Regions tool
always shows them.

Each region is drawn as a tinted area with a colored outline and its name. The color comes from
the name, so a region drawn on several maps has the same color on each of them.

### Regions of other maps

The left panel's **Show** section can also draw the regions of the maps around this one, as faint,
dashed outlines with their names:

- **Maps above → Regions**: those of the parent, grandparent and so on, inside this map's area. A
  region that holds the whole map has no border on it, so it isn't drawn or counted; the row's
  tooltip names it, and the Regions tool lists it.
- **Maps below → Regions**: those of child maps (and the maps below them), inside their footprints.

They're only for looking at: to change one, open the map it's drawn on. Regions with the same name
are one region, so a name this map draws isn't drawn again, and of two maps above (or two levels
below) with the same name, the nearer one's outline shows. Very small ones appear as you zoom in.
As with roads and rivers, a layer hidden on the other map still shows here; a region hidden by
itself in Tiled doesn't. Other maps are read when this one opens, so reopen it to see changes
saved to them since.

**Regions overlapping this map**, in the Regions tool's panel, lists every one of them by map,
wherever it reaches this map: at its centre or only at a corner. Click one to centre the map on the
part that's here. Regions that hold the whole map are listed too, marked *whole map*. Those hidden in
the Show section are counted under the list.

---

## Which regions a spot is in

**Inspect** (`I`) lists the regions holding the spot you click under **Regions**:

1. this map's regions, the innermost (smallest) first;
2. then the regions of its parent map at the same place in the world, then the grandparent's,
   and so on up to the root;
3. then the regions of child maps, and the maps below them.

Those from other maps show which map they're drawn on.

So with "Northern Lands" drawn on the world map, "Kingdom of Andra" on the continent map and
"The Bowl" inside it, a spot in a village in the Bowl reports *The Bowl, Kingdom of Andra,
Northern Lands*. Nothing is copied to the village map: the names are looked up through the
hierarchy, so moving or reshaping a region on the continent changes what the village reports.
Maps above count only once the map is placed in the world (see
[World Sets & Scales](world-sets.md)).

### Names

Names are matched without regard to case. "The Bowl" on the continent and "the bowl" on a more
detailed map are the same region, and it's listed once. The same goes for two shapes with one
name on a map: together they are one region (a kingdom with an island, say).

A region needs a name: the editor won't let you clear one. A region without a name (drawn in
Tiled, or named only with spaces) is still drawn, without a label, and the Regions panel lists
it as "(unnamed)" so you can select it and name it. Until it has a name it isn't part of any
lookup: Inspect doesn't list it, and `regions_at`
in the [Godot and Python libraries](world-coordinates.md#7-named-regions) leaves it out.

---

## Outside the editor

The Godot and Python libraries answer the same question from the files: `regions_at(map, x, y)`
lists the regions holding a world point, seen from a map, in the same order as Inspect (see
[World Coordinates](world-coordinates.md#7-named-regions)).

---

## In the map file

A region is a Tiled polygon object of type `region`. The region's name is the object's name
(see [File Format](file-format.md#editor-custom-properties)). Tiled shows and edits regions as
ordinary polygons. A polygon given the type `region` in Tiled becomes a region in the editor.
