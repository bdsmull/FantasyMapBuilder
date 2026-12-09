"""
Tileset model.

A Tileset is a collection of TileDefinitions, each identified by a positive
integer ID (Tiled convention: 0 = empty/no tile, IDs start at 1).

Placeholder generation produces a PNG sprite sheet of solid-colored shapes
(squares for tile tilesets, flat-top hexagons for hex tilesets) so the
editor is usable before any real art is loaded.
"""

from __future__ import annotations

import math

import os
from dataclasses import dataclass, field
from enum import Enum, auto
from pathlib import Path
from typing import Optional

from PIL import Image, ImageDraw, ImageFont


class TileCategory(Enum):
    TERRAIN = auto()   # Ground-level tiles (grass, water, stone, …)
    WALL = auto()      # Blocking / vertical surfaces
    OBJECT = auto()    # Decorative map objects (trees, rocks, …)
    SPECIAL = auto()   # Editor-only tiles (spawn markers, triggers, …)


# ---------------------------------------------------------------------------
# Default placeholder tile definitions
# ---------------------------------------------------------------------------

# Ground, water, floors, walls and objects (Site scale and smaller). Every tile has a `code`:
# the legend's letter when the tile is that very type (w/W fresh water, o/O salt water, i snow,
# I ice, u tundra, S/s wetlands/swamp, F dense forest), and otherwise a letter no landscape
# tile uses:
#   g grass  e dirt  q mud  b sand  G gravel  V lava  J/j road/path  n/N stone floor/wall
#   z/Z wood floor/wall  B brick wall  K ice wall  X cliff  y tree  k rock  a bridge
#   U stairs  E door  x chest  A spawn
_PLACEHOLDER_TILES: list[dict] = [
    {"id": 1,  "name": "Grass",              "color": (106, 168,  79), "category": TileCategory.TERRAIN, "code": "g"},
    {"id": 2,  "name": "Dirt",               "color": (180, 122,  63), "category": TileCategory.TERRAIN, "code": "e"},
    {"id": 3,  "name": "Mud",                "color": ( 95,  75,  50), "category": TileCategory.TERRAIN, "code": "q"},
    {"id": 4,  "name": "Sand",               "color": (230, 210, 140), "category": TileCategory.TERRAIN, "code": "b"},
    {"id": 5,  "name": "Gravel",             "color": (170, 160, 145), "category": TileCategory.TERRAIN, "code": "G"},
    {"id": 6,  "name": "Snow",               "color": (230, 240, 255), "category": TileCategory.TERRAIN, "code": "i"},
    {"id": 7,  "name": "Ice",                "color": (200, 235, 255), "category": TileCategory.TERRAIN, "code": "I"},
    {"id": 8,  "name": "Tundra",             "color": (190, 210, 220), "category": TileCategory.TERRAIN, "code": "u"},
    {"id": 9,  "name": "Fresh Water",        "color": ( 95, 170, 175), "category": TileCategory.TERRAIN, "code": "w"},
    {"id": 10, "name": "Deep Fresh Water",   "color": ( 35, 115, 140), "category": TileCategory.TERRAIN, "code": "W"},
    {"id": 11, "name": "Salt Water",         "color": ( 90, 160, 220), "category": TileCategory.TERRAIN, "code": "o"},
    {"id": 12, "name": "Deep Salt Water",    "color": ( 30,  80, 180), "category": TileCategory.TERRAIN, "code": "O"},
    {"id": 13, "name": "Wetlands",           "color": ( 95, 135, 105), "category": TileCategory.TERRAIN, "code": "S"},
    {"id": 14, "name": "Swamp",              "color": ( 80, 110,  60), "category": TileCategory.TERRAIN, "code": "s"},
    {"id": 15, "name": "Dense Forest",       "color": ( 20,  80,  30), "category": TileCategory.TERRAIN, "code": "F"},
    {"id": 16, "name": "Lava",               "color": (220,  80,  20), "category": TileCategory.TERRAIN, "code": "V"},
    {"id": 17, "name": "Road",               "color": (105, 100,  95), "category": TileCategory.TERRAIN, "code": "J"},
    {"id": 18, "name": "Path",               "color": (195, 165, 115), "category": TileCategory.TERRAIN, "code": "j"},
    {"id": 19, "name": "Stone Floor",        "color": (160, 160, 160), "category": TileCategory.TERRAIN, "code": "n"},
    {"id": 20, "name": "Wood Floor",         "color": (175, 130,  80), "category": TileCategory.TERRAIN, "code": "z"},
    {"id": 21, "name": "Stone Wall",         "color": ( 90,  90,  90), "category": TileCategory.WALL, "code": "N"},
    {"id": 22, "name": "Brick Wall",         "color": (140,  70,  50), "category": TileCategory.WALL, "code": "B"},
    {"id": 23, "name": "Wood Wall",          "color": (105,  70,  40), "category": TileCategory.WALL, "code": "Z"},
    {"id": 24, "name": "Ice Wall",           "color": (180, 220, 240), "category": TileCategory.WALL, "code": "K"},
    {"id": 25, "name": "Cliff",              "color": (115, 100,  85), "category": TileCategory.WALL, "code": "X"},
    {"id": 26, "name": "Tree",               "color": ( 39, 110,  39), "category": TileCategory.OBJECT, "code": "y"},
    {"id": 27, "name": "Rock",               "color": (120, 110, 100), "category": TileCategory.OBJECT, "code": "k"},
    {"id": 28, "name": "Bridge",             "color": (170, 110,  50), "category": TileCategory.OBJECT, "code": "a"},
    {"id": 29, "name": "Stairs",             "color": (200, 195, 180), "category": TileCategory.OBJECT, "code": "U"},
    {"id": 30, "name": "Door",               "color": (140, 100,  60), "category": TileCategory.OBJECT, "code": "E"},
    {"id": 31, "name": "Chest",              "color": (200, 170,  50), "category": TileCategory.OBJECT, "code": "x"},
    {"id": 32, "name": "Spawn",              "color": (255,  80, 180), "category": TileCategory.SPECIAL, "code": "A"},
]

# Landscape placeholder tiles (Town scale and larger). Every terrain type of the
# world legend is here, with its letter as `code`:
#   M/m rocky mountains (large/small)   L/l forested mountains (large/small)
#   H/h grassy foothills/hills  R/r rocky foothills/hills  T/t forested foothills/hills
#   P/p grassy plateau/plains   D/d sandy/rocky desert     F/f dense forest/forested plains
#   W/w deep/shallow fresh water         O/o deep/shallow salt water
#   I/i high/low ice                     S/s wetlands/swamp
# and four codes the editor adds to the legend for its other types:
#   v volcano   u tundra   C city   c dungeon
# In the legend's order, with the other types beside the nearest legend type.
_PLACEHOLDER_HEX_TILES: list[dict] = [
    {"id": 1,  "name": "Large Rocky Mountains",    "color": (110, 100, 110), "category": TileCategory.TERRAIN, "code": "M"},
    {"id": 2,  "name": "Small Rocky Mountains",    "color": (140, 130, 135), "category": TileCategory.TERRAIN, "code": "m"},
    {"id": 3,  "name": "Volcano",                  "color": (180,  50,  20), "category": TileCategory.TERRAIN, "code": "v"},
    {"id": 4,  "name": "Large Forested Mountains", "color": ( 40,  75,  55), "category": TileCategory.TERRAIN, "code": "L"},
    {"id": 5,  "name": "Small Forested Mountains", "color": ( 60,  95,  65), "category": TileCategory.TERRAIN, "code": "l"},
    {"id": 6,  "name": "Grassy Foothills",         "color": (125, 150,  75), "category": TileCategory.TERRAIN, "code": "H"},
    {"id": 7,  "name": "Grassy Hills",             "color": (160, 140,  90), "category": TileCategory.TERRAIN, "code": "h"},
    {"id": 8,  "name": "Rocky Foothills",          "color": (130, 115, 100), "category": TileCategory.TERRAIN, "code": "R"},
    {"id": 9,  "name": "Rocky Hills",              "color": (150, 135, 115), "category": TileCategory.TERRAIN, "code": "r"},
    {"id": 10, "name": "Forested Foothills",       "color": ( 55, 110,  50), "category": TileCategory.TERRAIN, "code": "T"},
    {"id": 11, "name": "Forested Hills",           "color": ( 75, 130,  60), "category": TileCategory.TERRAIN, "code": "t"},
    {"id": 12, "name": "Grassy Plateau",           "color": (170, 200, 110), "category": TileCategory.TERRAIN, "code": "P"},
    {"id": 13, "name": "Grassy Plains",            "color": (144, 200,  80), "category": TileCategory.TERRAIN, "code": "p"},
    {"id": 14, "name": "Sandy Desert",             "color": (220, 195, 110), "category": TileCategory.TERRAIN, "code": "D"},
    {"id": 15, "name": "Rocky Desert",             "color": (185, 160, 120), "category": TileCategory.TERRAIN, "code": "d"},
    {"id": 16, "name": "Dense Forest",             "color": ( 20,  80,  30), "category": TileCategory.TERRAIN, "code": "F"},
    {"id": 17, "name": "Forested Plains",          "color": ( 34, 120,  34), "category": TileCategory.TERRAIN, "code": "f"},
    {"id": 18, "name": "Deep Fresh Water",         "color": ( 35, 115, 140), "category": TileCategory.TERRAIN, "code": "W"},
    {"id": 19, "name": "Shallow Fresh Water",      "color": ( 95, 170, 175), "category": TileCategory.TERRAIN, "code": "w"},
    {"id": 20, "name": "Deep Salt Water",          "color": ( 30,  80, 180), "category": TileCategory.TERRAIN, "code": "O"},
    {"id": 21, "name": "Shallow Salt Water",       "color": ( 90, 160, 220), "category": TileCategory.TERRAIN, "code": "o"},
    {"id": 22, "name": "High Ice",                 "color": (200, 235, 255), "category": TileCategory.TERRAIN, "code": "I"},
    {"id": 23, "name": "Low Ice",                  "color": (236, 244, 252), "category": TileCategory.TERRAIN, "code": "i"},
    {"id": 24, "name": "Tundra",                   "color": (190, 210, 220), "category": TileCategory.TERRAIN, "code": "u"},
    {"id": 25, "name": "Wetlands",                 "color": ( 95, 135, 105), "category": TileCategory.TERRAIN, "code": "S"},
    {"id": 26, "name": "Swamp",                    "color": ( 80, 110,  60), "category": TileCategory.TERRAIN, "code": "s"},
    {"id": 27, "name": "City",                     "color": (190, 190, 190), "category": TileCategory.OBJECT, "code": "C"},
    {"id": 28, "name": "Dungeon",                  "color": ( 80,  60,  80), "category": TileCategory.SPECIAL, "code": "c"},
]


@dataclass
class TileDefinition:
    """Metadata for a single tile type within a tileset."""

    id: int                          # 1-based; 0 is always "empty"
    name: str
    color: tuple[int, int, int]      # RGB, used for placeholder rendering
    category: TileCategory = TileCategory.TERRAIN
    code: Optional[str] = None       # world-legend letter (e.g. "M"), stored as the `code` property
    symbol: Optional[str] = None     # terrain symbol drawn by the editor, when not implied by `code`
    # Pixel rect within the sprite sheet image (col, row) — set after loading
    sheet_col: int = 0
    sheet_row: int = 0

    @property
    def is_passable(self) -> bool:
        """Convenience: walls are impassable by default."""
        return self.category != TileCategory.WALL


@dataclass
class Tileset:
    """
    A named collection of TileDefinitions backed by an image sprite sheet.

    Attributes:
        name:        Human-readable name shown in the palette.
        source:      Path to the PNG sprite sheet (empty string = placeholder).
        tile_width:  Width of each tile in pixels.
        tile_height: Height of each tile in pixels.
        tiles:       Ordered list of TileDefinitions (sorted by id).
        first_gid:   Tiled firstgid value when embedded in a map (default 1).
    """

    name: str
    source: str = ""
    tile_width: int = 32
    tile_height: int = 32
    tiles: list[TileDefinition] = field(default_factory=list)
    first_gid: int = 1

    # ------------------------------------------------------------------
    # Lookup helpers
    # ------------------------------------------------------------------

    def tile_by_id(self, tile_id: int) -> Optional[TileDefinition]:
        """Return the TileDefinition for *tile_id*, or None if not found."""
        for t in self.tiles:
            if t.id == tile_id:
                return t
        return None

    def tile_by_name(self, name: str) -> Optional[TileDefinition]:
        for t in self.tiles:
            if t.name == name:
                return t
        return None

    @property
    def count(self) -> int:
        return len(self.tiles)

    # ------------------------------------------------------------------
    # Columns in the sprite sheet
    # ------------------------------------------------------------------

    @property
    def columns(self) -> int:
        """Number of tile columns in the sprite sheet (8 per row by default)."""
        return min(8, self.count) if self.count else 1

    # ------------------------------------------------------------------
    # Factory: generate placeholder tileset
    # ------------------------------------------------------------------

    @classmethod
    def make_placeholder(
        cls,
        name: str = "Default",
        tile_defs: Optional[list[dict]] = None,
        tile_width: int = 32,
        tile_height: int = 32,
        output_dir: Optional[Path] = None,
        hex_shaped: bool = False,
    ) -> "Tileset":
        """
        Build a Tileset from *tile_defs* (list of dicts with id/name/color/category, optional code and symbol)
        and generate a PNG sprite sheet saved to *output_dir*.

        Parameters
        ----------
        hex_shaped:
            When True, each tile in the sprite sheet is drawn as a flat-top
            hexagon instead of a square.  Use this for hex-map tilesets so the
            palette thumbnail matches the in-editor shape.

        Returns the fully populated Tileset.
        """
        if tile_defs is None:
            tile_defs = _PLACEHOLDER_TILES

        tiles: list[TileDefinition] = []
        for entry in tile_defs:
            t = TileDefinition(
                id=entry["id"],
                name=entry["name"],
                color=entry["color"],
                category=entry["category"],
                code=entry.get("code"),
                symbol=entry.get("symbol"),
            )
            tiles.append(t)

        tileset = cls(
            name=name,
            tile_width=tile_width,
            tile_height=tile_height,
            tiles=tiles,
        )

        # Assign sheet col/row positions
        cols = tileset.columns
        for t in tileset.tiles:
            idx = t.id - 1  # 0-based index
            t.sheet_col = idx % cols
            t.sheet_row = idx // cols

        # Generate the PNG
        if output_dir is not None:
            output_dir = Path(output_dir)
            output_dir.mkdir(parents=True, exist_ok=True)
            png_path = output_dir / f"{name.lower().replace(' ', '_')}_placeholder.png"
            tileset.source = str(png_path)
            _generate_placeholder_png(tileset, png_path, hex_shaped=hex_shaped)

        return tileset


# ---------------------------------------------------------------------------
# Convenience constructors
# ---------------------------------------------------------------------------

def make_default_tile_tileset(output_dir: Optional[Path] = None) -> Tileset:
    """Return the "Fine Detail" placeholder tileset (ground, floors, walls, objects)."""
    return Tileset.make_placeholder(
        name="Fine Detail",
        tile_defs=_PLACEHOLDER_TILES,
        output_dir=output_dir,
    )


def make_default_hex_tileset(output_dir: Optional[Path] = None) -> Tileset:
    """Return the "Coarse Detail" placeholder tileset (landscape types), drawn as hexes."""
    return Tileset.make_placeholder(
        name="Coarse Detail",
        tile_defs=_PLACEHOLDER_HEX_TILES,
        output_dir=output_dir,
        hex_shaped=True,
    )


# ---------------------------------------------------------------------------
# Internal: PNG generation
# ---------------------------------------------------------------------------

def _generate_placeholder_png(
    tileset: Tileset, path: Path, *, hex_shaped: bool = False
) -> None:
    """Draw a sprite sheet of solid-colored tiles with name labels.

    When *hex_shaped* is True each cell is drawn as a flat-top hexagon
    (on a transparent background) instead of a filled rectangle.
    """
    tw = tileset.tile_width
    th = tileset.tile_height
    cols = tileset.columns
    rows = (tileset.count + cols - 1) // cols

    img = Image.new("RGBA", (cols * tw, rows * th), (0, 0, 0, 0))
    draw = ImageDraw.Draw(img)

    # Try to load a small font; fall back to the default if unavailable
    try:
        font = ImageFont.truetype("arial.ttf", max(8, th // 5))
    except (OSError, IOError):
        font = ImageFont.load_default()

    for tile in tileset.tiles:
        x0 = tile.sheet_col * tw
        y0 = tile.sheet_row * th

        if hex_shaped:
            # Draw a flat-top hexagon centred in the cell (2 px margin)
            cx = x0 + tw / 2
            cy = y0 + th / 2
            r = min(tw, th) / 2 - 2
            corners = [
                (cx + r * math.cos(math.radians(60 * i)),
                 cy + r * math.sin(math.radians(60 * i)))
                for i in range(6)
            ]
            draw.polygon(corners, fill=(*tile.color, 255), outline=(0, 0, 0, 180))
        else:
            x1 = x0 + tw - 1
            y1 = y0 + th - 1
            draw.rectangle([x0, y0, x1, y1], fill=(*tile.color, 255))
            draw.rectangle([x0, y0, x1, y1], outline=(0, 0, 0, 180), width=1)

        # Label: first word of the tile name, centred in the cell
        label = tile.name.split()[0]
        cx_i = x0 + tw // 2
        cy_i = y0 + th // 2
        try:
            bbox = draw.textbbox((0, 0), label, font=font)
            lw = bbox[2] - bbox[0]
            lh = bbox[3] - bbox[1]
        except AttributeError:
            lw, lh = draw.textsize(label, font=font)  # older Pillow

        lx = cx_i - lw // 2
        ly = cy_i - lh // 2
        draw.text((lx + 1, ly + 1), label, font=font, fill=(0, 0, 0, 200))
        draw.text((lx, ly), label, font=font, fill=(255, 255, 255, 230))

    img.save(path, "PNG")
