# Getting Started

## Prerequisites

- Python 3.11 or later (developed on 3.14)
- [Node.js 20+](https://nodejs.org/)
- Git

---

## Installation

```bash
git clone https://github.com/bdsmull/FantasyMapBuilder.git
cd FantasyMapBuilder
python -m venv .venv
```

Activate the environment:

| Platform | Command |
|----------|---------|
| Windows | `.venv\Scripts\activate` |
| macOS / Linux | `source .venv/bin/activate` |

Install the dependencies:

```bash
pip install -r requirements.txt
cd frontend
npm ci
cd ..
```

---

## Running the editor

### Development mode (two terminals)

**Terminal 1 — API server** (reloads Python changes):

```bash
python main.py --dev
```

**Terminal 2 — Vite dev server** (hot-reloads frontend changes):

```bash
cd frontend
npm run dev
```

Open `http://localhost:5173`. The Vite dev server passes `/api` requests to the API server on
port 8000.

### Production mode (one server, including iPad access)

```bash
cd frontend
npm run build
cd ..
python main.py
```

The server serves both the API and the editor on `http://localhost:8000`.

!!! note "Build again after updating"
    Port 8000 shows the editor as it was last **built**. After pulling or changing the code, run
    `npm run build` again and reload the page. Port 5173 (development mode) always runs the
    current code.

**From an iPad or another computer on the same network:** find this computer's address
(`ipconfig | findstr IPv4` on Windows, `ip addr show | grep "inet "` on macOS / Linux) and open
`http://<address>:8000`. The server has no login and is meant for a home or studio network only.

### Where maps are stored

Each world set is a folder in the **data folder**, by default `world_sets/` in the project.
To keep your maps somewhere else (for example a synced drive), use one of these, highest
priority first:

| How | Example |
|-----|---------|
| Command-line option | `python main.py --data-dir D:\Maps` |
| Environment variable | `MAPEDITOR_DATA_DIR=D:\Maps` |
| Config file `mapeditor.config.json` in the project | `{"dataDir": "D:/Maps"}` |

See [World Sets & Scales](world-sets.md#on-disk) for what's inside a world set folder.

---

## The editor at a glance

| Area | Contents |
|------|----------|
| **Menu bar** | File, Edit and View menus |
| **Toolbar** | Tools, undo/redo, zoom, grid |
| **Left panel** | What the map is: the **World set** hierarchy, its **Floor plans**, **Layers**, and **Show** (what's drawn over the map). Click a section's title to collapse it |
| **Canvas** | The map |
| **Tool panel** (right) | The active tool's settings, e.g. the tile palette for Terrain (hide it with × or `P`; show it again from View → Tool Panel, or by choosing the tool again) |
| **Status bar** | Parent map link, map name (`*` = unsaved), size, scale, elevation under the cursor, zoom |

Drag the inner edge of either side panel to make it wider or narrower; double-click the edge for its
usual width. Each browser remembers its own sizes, and the map always keeps some room.

In the left panel, **World set** and **Floor plans** each scroll on their own. Drag the divider under one to
give it more or less room; double-click a divider for the usual heights.

For more room for the map, the **View** menu hides the **Toolbar**, **Left Panel**, **Tool Panel**
and **Status Bar** (a check mark means shown). The editor remembers your choice in this browser.
With the toolbar hidden, switch tools with their keys (`I`, `1`–`7`) and use the Edit and View
menus for undo, zoom and the grid.

On narrow screens (an iPad in portrait) the left panel slides in from the **☰** button and the
tool panel sits under the map; drag its top edge to change its height. There, **View → Left Panel** slides the panel in too, which is
handy when the toolbar (and its ☰ button) is hidden.

Each section of the panels (Layers, Show, the Height tool's Brush and Elevation …) collapses
from its header; the editor remembers which ones you closed.

---

## Creating and opening maps

**File → New Map…** (`Ctrl+N`):

1. Choose the **world set** the map belongs to, a **name**, and **Type**: square tiles or hexes.
2. Pick a **Scale** (Room 1 m … World 500 km) and, if needed, **Units** (metric or imperial;
   by default the world set's).
3. Set the size in cells and the on-screen cell size: tile width and height in pixels for square
   maps, the side length for hex maps (new hex maps are regular, flat-topped hexes; pointy-topped
   maps made in Tiled open fine).
4. Leave **Include default tilesets** checked to start with color tilesets: **Coarse Detail**
   (plains, forest, mountains…) for Town scale and larger, **Fine Detail** (grass, stone floor,
   walls…) for Site scale and smaller. Town, City and Local maps get both, so you can paint
   roads, ponds and fields into the landscape.

The new map opens as soon as you click **Create**. **Place under** puts it inside a map of the
world set: it starts at the open map, and the new map is centred in your view there, at the next
finer scale. **Nothing (top level)** keeps it outside the other maps; a world set's first map is its top.
For a cellar or a cave, set its **Z level** below 0.
To place it at a particular spot, see [Placing a child map](world-sets.md#placing-a-child-map).

**File → Open…** (`Ctrl+O`) lists the maps of the active world set, or of **All world sets**.
You can also upload a `.tmj` file from your device.

**File → Map Properties…** changes a map's scale and units, and its [Z level](world-sets.md#z-levels) when it's placed on another.

---

## Tools

Tools are grouped by subject; each one only changes its own kind of thing.

| Tool | Key | What it does |
|------|-----|--------------|
| **Inspect** | `I` | Click to see what's at a point (terrain on each layer, elevation, regions, objects and their properties, child maps); drag to pan. Never changes the map |
| **Terrain** | `1` | Tiles on the selected tile layer: **Paint** the selected tile (a whole stroke is one undo step), **Fill** a connected area of the same tile, or **Erase**. On desktop, **Shift+click** fills and **dragging with the right button** erases, whatever the mode |
| **Height** | `2` | Add the map's elevation, then paint it, place spot heights or draw contour lines (see [Elevation](elevation.md)) |
| **Water** | `3` | **Lakes & sea** (needs elevation) and **Rivers**: draw rivers, streams, brooks and canals, turn the Flow view's streams into rivers, carve them in (see [Water](elevation.md#water)) |
| **Roads** | `4` | Draw and edit roads, paths and trails (see [Roads & Rivers](roads-rivers.md)) |
| **Points** | `5` | Place points and prop locations (doors, chests, beds, spawn points…) where you click; select one to edit it, drag it to move it, turn it by its handle; `Delete` removes it. The panel lists them by kind, and a **Sample roll** shows one possible furnishing (see [Prop locations](props.md)) |
| **Regions** | `6` | Draw and name regions: a kingdom, a forest, "the Bowl" (see [Regions](regions.md)) |
| **Shapes** | `7` | Draw, move, turn and reshape buildings, fields and other areas, and edit their properties (see [Shapes](shapes.md)) |

Erasing belongs to each tool: Terrain erases tiles, and the others delete what you select
(a spot, a lake, a road …) with **Delete** or the panel's delete button.

The tool panel's fields (names, heights, reaches, headroom …) apply as you type: there's no
`Enter` or Apply, and selecting something else keeps what you entered. A value that's only
half typed is outlined in red and not applied. Undo takes back a whole visit to a field at
once, not each keystroke.

### Navigating the map

| Action | Mouse | Touch |
|--------|-------|-------|
| Pan | Middle-drag, or drag with the Inspect tool | Drag with the Inspect tool |
| Zoom | Scroll wheel, or the toolbar − / + | Pinch |
| Reset to 100% | Toolbar ⤢, View → Reset Zoom | Toolbar ⤢ |
| Grid on/off | `G` | Toolbar Grid |

### Undo and redo

`Ctrl+Z` and `Ctrl+Y` (or the toolbar). Every edit is undoable: tiles, objects, layer changes,
heights, spot heights, contours, water and lines.

---

## Layers and Show

The **Layers** section lists the map's layers, top first.

- **Select** a layer by clicking it; Terrain paints on the selected tile layer, Points places on
  the selected object layer.
- **Show / hide** with the checkbox (hidden layers can still be edited).
- **+ Tile** / **+ Objects** add a layer above the selected one.
- **↑ / ↓** reorder, **Rename** (or double-click), **Delete** (asks first if the layer has content),
  and the **Opacity** slider.

The **Show** section sets what's drawn over the map, whatever tool you're using; nothing in it
changes the map. It's grouped by where things come from:

- **This map**
  - **Terrain symbols**, **Roads & rivers** and **Regions**, from this map's shown layers (see
    [Roads & Rivers](roads-rivers.md#showing-lines) and [Regions](regions.md))
  - **Elevation** with its opacity and hillshade; **Water**; **Flow** with its stream detail;
    **Headroom** (see [Elevation](elevation.md#viewing-heights))
- **Maps above** (when the map has a parent)
  - **Roads & rivers** — the parent's and grandparents' lines, faded
  - **Regions** — their named regions whose borders cross this map (see
    [Regions](regions.md#regions-of-other-maps))
  - **Shapes** — their buildings, fields and other shapes, faded (see
    [Shapes](shapes.md#across-map-scales))
- **Maps below** (when the map has child maps)
  - **Footprints** — child maps' outlines and names. Turn them off to paint, fill or edit this
    map's cells under a child map: footprints are then neither drawn nor clicked (see
    [World Sets](world-sets.md#footprints)).
  - **Elevation** — child maps' heights inside their footprints
  - **Roads & rivers** — child maps' lines, faded
  - **Regions** — child maps' named regions
  - **Shapes** — child maps' buildings, fields and other shapes, faded
  - **Terrain vs. child maps** — outlines on cells whose terrain disagrees with the child map
    over them (see [World Sets](world-sets.md#terrain))

**Maps above** and **Maps below** each have a checkbox of their own that hides the whole group
without changing its rows, like a layer group in Tiled. It shows partly checked when only some
rows are on. A group with no maps in it isn't shown. Every row and group is remembered in this
browser.

---

## Saving and sharing

| Action | Where | Notes |
|--------|-------|-------|
| Save | File → Save, `Ctrl+S` | Saves the map, its elevation and any changed tilesets. If saving fails, a message says why and the map stays marked unsaved (`*`) |
| Download | File → Download .tmj | The raw Tiled file |
| Close | File → Close Map, File → Close World Set | Close World Set closes its open map too. With unsaved changes, the editor asks first: **Save & Close**, **Discard Changes** or **Keep Editing** |
| Export image | File → Export as PNG | The whole map as a picture |
| Export a world set | File → World Sets… → Export | One `.mapset` file with every map, tileset, height file and floor plan |
| Import | File → World Sets… → Import .mapset… / Import map… | See [World Sets](world-sets.md#moving-world-sets-between-computers) |

---

## Tilesets

**Edit → Manage Tilesets…** lists the map's tilesets:

- **Add Coarse Detail** / **Add Fine Detail** — a built-in color tileset (see [Tilesets](tilesets.md#built-in-tilesets))
- **Add from PNG…** — your own sprite sheet (name and tile size)
- **Heights…** — base height (or, for detail tilesets, offset from the ground) and relief per terrain type (see [Elevation](elevation.md#heights-from-terrain))
- **Remove** — only when no layer uses the tileset

Tilesets are shared by every map in the world set. See [Tilesets](tilesets.md).

---

## Keyboard shortcuts

| Key | Action |
|-----|--------|
| `Ctrl+N` / `Ctrl+O` | New map / Open |
| `Ctrl+S` (`Cmd+S` on a Mac) | Save, also while typing in a panel field: what you typed is saved too |
| `Ctrl+Z` / `Ctrl+Y` | Undo / Redo (in a text field, they undo your typing there instead) |
| `I`, `1`–`7` | Tools: Inspect, Terrain, Height, Water, Roads, Points, Regions, Shapes |
| `Shift`+click | Terrain: fill, in any mode |
| Right-drag | Terrain: erase, in any mode |
| `G` | Grid on/off |
| `P` | Tool panel on/off |
| `Esc` | Close a dialog or the inspector; cancel a line being drawn |
| `Enter` / `Backspace` / `Delete` | Roads, and Water → Rivers: finish a line / remove its last point / delete the selected point or line. Regions: close the shape / remove its last corner / delete the selected corner or region |

---

## Next steps

- [World Sets & Scales](world-sets.md) — link maps from world to room
- [Core Concepts](concepts.md) — how maps, layers, tilesets and objects fit together
- [Testing](testing.md) and [Contributing](contributing.md) — for development
