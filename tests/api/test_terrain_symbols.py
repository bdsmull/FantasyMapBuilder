"""
Terrain symbols in the swatch PNG written for Tiled (server/terrain_symbols.py), which mirrors
the editor's frontend/src/canvas/terrainSymbols.ts.
"""
import copy
import json
import re
from pathlib import Path

import pytest
from PIL import Image

from server import terrain_symbols as ts
from server.tileset_files import write_swatch

_TS_FILE = Path(__file__).resolve().parents[2] / "frontend" / "src" / "canvas" / "terrainSymbols.ts"


def _tile(tid, name, rgb, **props):
    r, g, b = rgb
    return {"id": tid, "type": name, "properties": [
        {"name": "color_r", "type": "int", "value": r},
        {"name": "color_g", "type": "int", "value": g},
        {"name": "color_b", "type": "int", "value": b},
        *({"name": k, "type": "string", "value": v} for k, v in props.items()),
    ]}


def _editor_symbols() -> list[str]:
    """TERRAIN_SYMBOLS as the editor lists them."""
    block = re.search(r"export const TERRAIN_SYMBOLS = \[(.*?)\] as const;", _TS_FILE.read_text(encoding="utf-8"), re.S)
    return re.findall(r"'([\w-]+)'", re.sub(r"//.*", "", block.group(1)))


class TestSameAsEditor:
    def test_draws_every_symbol_the_editor_has(self):
        assert sorted(ts.TERRAIN_SYMBOLS) == sorted(_editor_symbols())

    def test_tables_name_known_symbols(self):
        assert set(ts.SYMBOL_BY_CODE.values()) == set(ts.TERRAIN_SYMBOLS)
        assert set(ts._SYMBOL_BY_BUILTIN_NAME.values()) <= set(ts.TERRAIN_SYMBOLS)


class TestTileSymbol:
    def test_symbol_property_then_code_then_builtin_name(self):
        assert ts.tile_symbol(_tile(0, "T", (0, 0, 0), code="M")) == "mountains-rocky-large"
        assert ts.tile_symbol(_tile(0, "T", (0, 0, 0), code="M", symbol="volcano")) == "volcano"
        assert ts.tile_symbol(_tile(0, "T", (0, 0, 0), code="M", symbol="nope")) == "mountains-rocky-large"
        assert ts.tile_symbol(_tile(0, " Deep Water ", (0, 0, 0))) == "water-deep"
        assert ts.tile_symbol(_tile(0, "Volcano", (0, 0, 0), code="M")) == "mountains-rocky-large"

    def test_none_for_other_tiles(self):
        assert ts.tile_symbol(_tile(0, "Canyon", (0, 0, 0))) is None
        assert ts.tile_symbol(_tile(0, "T", (0, 0, 0), code="?")) is None
        assert ts.tile_symbol({"id": 0}) is None

    def test_ink_dark_on_light_and_light_on_dark(self):
        assert ts.symbol_ink((236, 244, 252)) == (0, 0, 0, 0.6)
        assert ts.symbol_ink((20, 80, 30)) == (255, 255, 255, 0.75)


@pytest.mark.parametrize("symbol", ts.TERRAIN_SYMBOLS)
def test_each_symbol_draws_inside_its_tile(symbol):
    """Ink inside the tile, the tiles beside it and the tile's border untouched."""
    gray = (128, 128, 128, 255)
    image = Image.new("RGBA", (96, 32), gray)
    ts.draw_symbol(image, symbol, 32, 0, 32, 32, (128, 128, 128))
    changed = [(x, y) for y in range(32) for x in range(96) if image.getpixel((x, y)) != gray]
    assert len(changed) > 20
    assert all(33 <= x <= 62 and 1 <= y <= 30 for x, y in changed)


class TestSwatch:
    def _tileset(self, size, tiles):
        return {"name": "T", "tilewidth": size, "tileheight": size, "tilecount": len(tiles),
                "columns": 8, "image": "", "tiles": tiles}

    def _plain(self, image, tid, size, rgb):
        x0 = tid * size
        return all(image.getpixel((x, y)) == rgb for y in range(size) for x in range(x0, x0 + size))

    def test_tiles_with_a_symbol_get_it_over_their_color(self, tmp_path):
        tiles = [_tile(0, "Grassy Hills", (160, 140, 90), code="h"), _tile(1, "Canyon", (150, 90, 60))]
        write_swatch(self._tileset(32, tiles), tmp_path / "t.png")
        image = Image.open(tmp_path / "t.png").convert("RGB")
        assert image.getpixel((1, 1)) == (160, 140, 90)
        assert not self._plain(image, 0, 32, (160, 140, 90))
        assert self._plain(image, 1, 32, (150, 90, 60))  # no symbol for Canyon

    def test_small_tiles_get_no_symbols(self, tmp_path):
        tiles = [_tile(0, "Grassy Hills", (160, 140, 90), code="h")]
        write_swatch(self._tileset(ts.MIN_SYMBOL_TILE_PX - 1, tiles), tmp_path / "t.png")
        image = Image.open(tmp_path / "t.png").convert("RGB")
        assert self._plain(image, 0, ts.MIN_SYMBOL_TILE_PX - 1, (160, 140, 90))

    def test_tileset_data_unchanged_but_for_the_image(self, tmp_path):
        tiles = [_tile(0, "Grassy Hills", (160, 140, 90), code="h")]
        tileset = self._tileset(32, tiles)
        write_swatch(tileset, tmp_path / "t.png")
        assert tileset["tiles"] == tiles
        assert json.loads(json.dumps(tileset))["image"] == "t.png"

    def test_every_builtin_tile_gets_a_symbol(self, tmp_path):
        """Both built-ins (as the Python library writes them), one symbol per tile."""
        from map_editor.io.tmj_writer import _tileset_to_dict
        from map_editor.models.tileset import make_default_hex_tileset, make_default_tile_tileset

        for made in (make_default_hex_tileset(output_dir=None), make_default_tile_tileset(output_dir=None)):
            tileset = _tileset_to_dict(made, tmp_path / "m.tmj")
            assert all(ts.tile_symbol(t) for t in tileset["tiles"]), made.name
            write_swatch(copy.deepcopy(tileset), tmp_path / "b.png")
