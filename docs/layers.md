# Layers

A map is a stack of **layers**, drawn from bottom to top.

| Kind | Contents |
|------|----------|
| **Tile layer** | One tile per cell; `0` means empty |
| **Object layer** | Free-form objects at pixel positions: points, rectangles, ellipses, polygons, lines ([Objects](objects.md)) |

Elevation is not a layer: it's drawn as an overlay above the tile layers and below the objects
([Elevation](elevation.md)).

---

## In the editor

The **Layers** panel lists layers top first.

| Action | How |
|---|---|
| Select (tools work on it) | Click the layer |
| Show / hide | Its checkbox |
| Add | **+ Tile** or **+ Objects** (added above the selected layer) |
| Rename | **Rename**, or double-click |
| Reorder | **↑** / **↓** |
| Delete | **Delete** (asks first if the layer has tiles or objects; the last layer can't be deleted) |
| Fade | **Opacity** slider |

Adding, renaming, reordering and deleting are undoable; visibility and opacity are display
settings saved with the map.

Hidden layers can still be edited: tools act on the selected layer whether it's visible or not.

### Picking a tool picks a layer

When you pick a tool, or open a map, the selected layer changes to one the tool works on, unless
the selected layer already suits it. Each tool returns to the layer you last used it on in that
map, for as long as the editor stays open.

| Tool | Suits | Otherwise selects |
|---|---|---|
| **Terrain** | Any tile layer | `Ground`, else the bottom tile layer |
| **Points** | Any object layer except those kept for roads, regions, water, spot heights, contours, ceilings and the world origin | `Objects` or `Places`, else the top object layer |
| **Roads** | `Roads and rivers`, or an object layer with roads or rivers on it | `Roads and rivers`, else the top such layer |
| **Shapes** | `Shapes`, or an object layer with shapes on it | `Shapes` or `Buildings`, else the top such layer |
| **Regions**, **Water** | `Regions` / `Water` | That layer, if the map has one |
| **Inspect**, **Height** | — | Nothing: they don't use the selected layer |

If no layer suits the tool, the selection stays. Regions, water, and (from a tile layer) roads
and shapes then make their layer when you draw the first one.

### Roads and rivers

A layer's lines (roads and rivers) also follow **Show → This map → Roads & rivers**: hiding
either the layer or the row hides them. Faded lines from parent and child maps have rows of their
own under **Maps above** and **Maps below**. See [Roads & Rivers](roads-rivers.md#showing-lines).

The **Terrain symbols** row above it shows or hides the symbols on terrain tiles (see
[Tilesets](tilesets.md#terrain-symbols)).

### Example stack

```
[top]    Places        ← object layer: towns, landmarks, spot heights
         Roads         ← object layer: roads and rivers
         Detail        ← tile layer: forests, fields
         Ground        ← tile layer: base terrain
[bottom]
```

The editor creates **Spot heights**, **Contours**, **Water** and **Roads and rivers** object
layers when you first add one of those.

---

## Python model

The Python library (`map_editor/models/layer.py`) has `TileLayer` and `ObjectLayer` classes with
`name`, `visible`, `opacity`, `offset_x` and `offset_y`.

### `TileLayer`

| Method | Description |
|--------|-------------|
| `get_tile(col, row)` / `set_tile(col, row, tile_id)` | Read / write one cell (`0` out of range) |
| `clear()` / `fill(tile_id)` | Whole-layer operations |
| `flood_fill(col, row, new_id)` | Fill the connected same-tile region; returns the changed cells |
| `to_flat()` / `TileLayer.from_flat(data, width, height)` | Row-major list, as in Tiled |
| `copy()` | Deep copy |

### `ObjectLayer`

| Method | Description |
|--------|-------------|
| `add_object(obj)` / `remove_object(obj)` / `remove_by_id(id)` | Manage objects |
| `object_by_id(id)` | Find an object |
| `objects_at(x, y, tile_w, tile_h)` | Visible objects at a pixel (points: circle of radius `tile_w // 2`; others: bounding box) |

Layer order is the order of `map.layers`; use the map's `move_layer_up` / `move_layer_down` /
`remove_layer`.
