# Shapes

A **shape** is an area drawn over the ground: a house, a barn, a field, a yard, a market
square, a bridge. It's one object you can select, move, turn and reshape, with a name, a type
and properties, unlike a patch of painted cells. The ground stays painted underneath it.

Shapes are stored as standard Tiled polygon objects, so maps stay Tiled-compatible. Every
polygon on a map counts as a shape except regions and contours, which have tools of their own, and
[ceilings](#ceilings), which are drawn here but set the headroom instead of covering the ground.

---

## Drawing shapes

Choose the **Shapes** tool (`7`). The buttons at the top of its panel set what a click does:

| Mode | How to draw |
|---|---|
| **Polygon** | Click to add corners. Click the first corner, double-click or press `Enter` to close the shape (three corners or more). `Backspace` removes the last corner, `Esc` cancels. Clicks inside other shapes add corners too, so a house can be drawn inside a field |
| **Rectangle** | Drag from one corner to the other. Turn it afterwards in **Select** |
| **Floor plan** | Click to place a copy of a floor plan from the world set's library: see [Copies on a map](floorplans.md#copies-on-a-map) |

Set the **Type** for new shapes first: `house`, `field`, `square` … The menu lists common types
and those already on the map; **New type…** lets you type another. A new shape is unnamed and selected, so you can name it
in the panel. The mode stays on, ready for the next shape; `Esc` goes back to **Select**.

**Which layer:** a new shape goes on the active layer if it's an object layer. If a tile layer
is active, it joins the object layer that already has the most shapes of its type (houses go
with the houses), or a new **Shapes** layer.

### Ceilings

A shape of type **ceiling** sets the headroom inside it: a dropped ceiling over a cramped room, a low
passage, a tall hall. Choose the type, set the **Headroom**, and draw it. It's a dashed purple outline
with the headroom written on it, on a **Ceilings** layer whichever layer is active. Edit it like any
other shape, below. Giving another shape the type **ceiling** makes it one, 2 m high until you change
it. See [Ceilings](elevation.md#ceilings) for what else sets the headroom.

**ceiling (open)** is the opposite: no roof over a patio, porch or courtyard. The floor of a level above
still covers what's under it, so draw it over the whole patio, overhang and all.

Ceilings aren't shown on the maps above and below.

---

## Editing shapes

In **Select** mode:

| Task | How |
|---|---|
| Select a shape | Click inside it. Where shapes overlap, the smallest one is picked: a house inside a field, not the field. Or click its name in the panel's **On this map** list, which also centres the map on it |
| Move it | Drag it. A click without moving only selects it |
| Turn it | Drag the round handle above it; it turns about its centre |
| Reshape it | Drag a corner; drag the small dot in the middle of a side to add a corner there |
| Delete a corner | Click the corner to select it, then **Delete corner** in the panel or `Delete`. A shape keeps at least three corners |
| Delete the shape | **Delete shape**, or `Delete` with no corner selected |
| Deselect | `Esc`, or click outside every shape |

The panel shows the selected shape's **Name**, **Type** and **Properties**. They change the shape
as you type or pick from the list: there's nothing to apply, and selecting another shape keeps
what you entered. A number that's only half typed (shown in red) isn't applied. **×** removes
a property; type a name under them and press **Add** for a new text property (e.g. `stories`,
`material`, `use`, `note`). Each visit to a field is one undo step, however much you type.

Shapes on hidden layers, or hidden in Tiled, can't be selected. They're greyed out in the list.

A shape turned in Tiled (with an object `rotation`) is drawn and inspected turned. Editing it
in the editor stores the turn in its corners and clears `rotation`, so it looks the same in
Tiled.

---

## Across map scales

Each shape is stored once, on the map where it was drawn. Like
[roads and rivers](roads-rivers.md#across-map-scales), it also shows, faded and read-only, on the
maps around that one:

- **Show → Maps above → Shapes**: the shapes of the parent, grandparent and so on, inside this map's
  area (not one that covers the whole map, such as the field a farmhouse map lies in);
- **Show → Maps below → Shapes**: child maps' shapes, inside their footprints and up to one of the
  child map's cells past the edge.

They have the colors of their types, and names in italics. Shapes too small to make out (under
3 pixels) appear as you zoom in. Other maps are read when this one opens, so reopen it to see
changes saved to them since.

**Shapes overlapping this map**, in the Shapes panel, lists them all by map. Click one to select it and
centre the map on the part that's here. A shape that holds the whole map is listed too, marked *whole
map*. Those hidden in the Show section are counted under the list.

**Inspect** lists them as well, with their type and properties and the map each is drawn on. So it does
the roads and rivers of other maps.

### Drawing a building in more detail

A house on the town map can be drawn again, in more detail, on the map of its district:

1. On the district's map, choose the **Shapes** tool, **Select** mode, and click the town's faded
   house. Where it's under a shape of this map, that shape is picked unless the faded one is much
   smaller.
2. Press **Copy to this map**. The copy has the original's name, type and properties, and goes on the
   layer any new shape would.
3. Reshape it, or set its properties.

Only the part on this map is copied, up to one cell past its edge, so a building just across the edge
stays whole and a border far away doesn't come along. A shape that comes onto the map more than once
gives a copy for each part: both ends of one that reaches round a world that wraps, for example.
Undo takes them back together. A copy of a floor plan stays a whole copy of that plan.

The copy is linked to the original, so **the most detailed version wins inside its own map's area**:
the district's house shows there on every map, and the town's is hidden there. With **Maps below →
Shapes** off, the town's own house shows again.

A shape across the district's edge changes from one version to the other where the copy was cut off,
one of the district's cells past the edge. The outlines meet there, and the cut itself isn't drawn, so
the two look like one shape. To keep it that way:

- **Leave the corners at the cut where they are**, and reshape the rest. If you move them, the outlines
  no longer meet, and other maps show a step there.
- **Keep the copy within one cell of the edge.** Anything you draw further out shows on the district's
  map but is cut off on the others.
- **Where two child maps side by side both have a version**, each shows inside its own map, and they
  change over at the edge the maps share. Shape both the same there, or a step shows.
  Where the two maps overlap, both versions show.

Roads and rivers are different: they change over at the edge of the map itself.

In the **Shapes** tool a map's own shapes always show whole, so you can select and edit them, with
the more detailed versions faded over them and in the list. Where they overlap, a click selects this
map's shape; pick a detailed version from the list. If the double outlines get in the way, turn off
**Maps below → Shapes**. The panel shows the links both ways, each with an **Open** button:
**Refines "&lt;name&gt;" on &lt;map&gt;** on a copy, **Refined on: &lt;maps&gt;** on an original.

- **To unlink a copy**, remove its `refines` property (**×**). Both versions then show.
- **To link shapes already drawn on both maps**, add a `refines` property to the detailed one:
  `<map>#<object id>` of the original.
- Later changes to the original don't change the copy.

Shapes of a map below can be selected too, to **Open** the map they're on.

---

## How shapes look

Each shape is drawn as a tinted area with an outline, in its type's colour, above the ground
and roads. Its name is drawn when it fits inside the shape at the current zoom, so names
appear as you zoom in. Common types have colours by kind:

| Kind | Types |
|---|---|
| Dwellings | house, farmhouse, cottage, quarters |
| Work buildings | barn, stables, mill, warehouse, workshop, smithy, bakehouse, brewery, kitchen, armourer |
| Trade and civic | shop, tavern, inn, guildhall, townhall, hall, infirmary, market |
| Worship | temple, chapel, shrine |
| Stone and military | tower, keep, barracks, armoury, wall, gatehouse |
| Farmland | field, croft, meadow |
| Green spaces | common, green, park, garden, gardens, wood |
| Paved places | square, yard, bridge, wharf |

Other types are light grey. **Inspect** (`I`) shows a shape's name, type and properties when you
click inside it.
