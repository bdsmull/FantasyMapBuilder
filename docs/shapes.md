# Shapes

A **shape** is an area drawn over the ground: a house, a barn, a field, a yard, a market
square, a bridge. It's one object you can select, move, turn and reshape, with a name, a type
and properties, unlike a patch of painted cells. The ground stays painted underneath it.

Shapes are stored as standard Tiled polygon objects, so maps stay Tiled-compatible. Every
polygon on a map counts as a shape except regions, contours and ceilings, which have tools of
their own.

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
