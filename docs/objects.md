# Objects

**Objects** live on object layers at any pixel position, not tied to the grid: named places,
spawn points, regions, roads. Each has an ID, a name, a type, a shape and optional custom
properties, exactly as in Tiled.

---

## Shapes

| Shape | Tiled representation | Typical use |
|---|---|---|
| Point | `"point": true` | Places, NPCs, spawn points, spot heights |
| Rectangle | `width` and `height` | Rooms, trigger zones |
| Ellipse | `"ellipse": true` | Circular areas |
| Polygon | `polygon` points | Regions, ceilings, areas with irregular outlines |
| Polyline | `polyline` points | Roads and rivers |
| Tile object | `gid` | A tile placed as a sprite |

The editor draws all of them, on square and hex maps. Points show as a colored circle with the
first letter of their name; rectangles, ellipses and polygons as a tinted shape with an outline,
and their name in the middle, as region names are. A name only appears when it fits inside its
shape at the current zoom: on a town with hundreds of named buildings, the large ones are named
when zoomed out and the rest appear as you zoom in. The color follows the object's type (types it
doesn't know share one color).

---

## Working with objects

| Task | How |
|---|---|
| Place a point | **Points** tool (`5`): click the map where the point goes (not on another point's marker). It goes on the active object layer and is selected. With **New** set to **Plain point** it's named "Point N"; with a kind (door, chest …) it's a [prop location](props.md) |
| Select a point | **Points** tool: click its marker (a yellow ring shows it's selected), or its name in the tool panel's **On this map** list, which also centres the map on it. `Esc` deselects |
| Rename a point | Select it and type the new name in the tool panel. It changes as you type |
| Move a point | **Points** tool: drag it. A click without moving only selects it. Points on a child map's footprint can be selected and dragged too |
| Remove a point | Select it, then **Delete point** in the tool panel or the `Delete` key. On maps outside a world set, right-click also removes the nearest point |
| See an object's details | **Inspect** tool (`I`): click it to see its name, type, shape, layer and custom properties |
| Spot heights | **Height** tool → Spot mode ([Elevation](elevation.md#spot-heights)) |
| Contour lines | **Height** tool → Contour mode ([Elevation](elevation.md#contour-lines)) |
| Lakes and seas | **Water** tool → Lakes & sea ([Elevation](elevation.md#lakes-and-seas)) |
| Roads and rivers | **Roads** tool (`4`), **Water** tool → Rivers ([Roads & Rivers](roads-rivers.md)) |
| Named regions | **Regions** tool (`6`) ([Regions](regions.md)) |
| Buildings, fields and other areas | **Shapes** tool (`7`): draw, move, turn, reshape, and edit name, type and properties ([Shapes](shapes.md)) |
| Snap a child map to a place | Right-click the point on the parent → **Move &lt;child&gt; to &lt;point&gt;** ([World Sets](world-sets.md#exact-placement)) |

Rectangles and ellipses aren't edited in the editor yet; create them in Tiled and the editor
shows them.

---

## Objects the editor gives meaning to

| Object | Type / properties | Meaning |
|---|---|---|
| Spot height | point, type `spot height`; `height` (m), `reach` (cells) | A known ground height |
| Contour | polyline or polygon (closed), type `contour`; `height` (m), `reach` (cells) | A line of known ground height |
| Water | point, type `water`; `height` (m) | A lake or sea: water fills the basin around it up to this surface |
| Road or river | polyline, type = class ID (e.g. `major-road`); optional `widths`, `refines` | A line with real-world width |
| Region | polygon, type `region`; the name is the object's name | A named area; spots inside it, and on maps placed inside it, are in it ([Regions](regions.md)) |
| Prop location | point or rectangle; type = kind ID (e.g. `chest`); `rotation` = facing; optional `chance`, `group` | A spot a game may fill ([Prop locations](props.md)) |

All other objects are kept exactly as they are. See
[File Format](file-format.md#editor-custom-properties).

---

## Python model

The Python library (`map_editor/models/map_object.py`) models objects as `MapObject` with an
`ObjectShape` (`POINT`, `RECTANGLE`, `ELLIPSE`, `POLYGON`, `TILE`), `object_id`, `name`,
`object_type`, `x`, `y`, `width`, `height`, `gid`, `visible`, a `properties` dict and optional
`polygon` points. It doesn't model polylines.

```python
from map_editor.models.map_object import MapObject

npc = MapObject.make_point("Innkeeper", x=320.0, y=128.0, object_type="NPC")
room = MapObject.make_rect("Boss Room", x=64.0, y=64.0, width=192.0, height=128.0)
barrel = MapObject.make_tile_object("Barrel", gid=14, x=160.0, y=96.0, width=32.0, height=32.0)

npc.set_property("loot_table", "dungeon_common")
npc.get_property("loot_table")   # "dungeon_common"
npc.move_to(330.0, 130.0)

MapObject.reset_id_counter(0)    # IDs come from a class-level counter (reset in tests)
```
