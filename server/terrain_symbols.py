"""
Terrain symbols for the swatch PNG written for Tiled (#7): the same small line drawing the
editor shows on each color-only tile (peaks for mountains, waves for water, walls, doors…),
so Tiled shows them too.

A tile's symbol is its ``symbol`` property if it names a known symbol, else the symbol of its
``code``, else that of a built-in tile with its name. The code and name tables are the
editor's own, frontend/src/data/terrainSymbols.json, read once at startup.

@mirrors frontend/src/canvas/terrainSymbols.ts (tileSymbol, symbolInk and the drawings, which
are ported line for line: change both together). Each symbol is drawn in a unit box (0..1 both
ways, y down) through ``_Pen``, a small part of the canvas 2D API, into a supersampled mask.
"""

from __future__ import annotations

import json
import math
from pathlib import Path
from typing import Callable, Optional

TABLES_FILE = Path(__file__).resolve().parent.parent / "frontend" / "src" / "data" / "terrainSymbols.json"

# Tile property naming a tile's symbol
TILE_SYMBOL = "symbol"

# Symbols are left out of swatch tiles smaller than this (px); Tiled would blur them anyway
MIN_SYMBOL_TILE_PX = 16

# Share of the tile's shorter side the symbol fills: as on the editor's hex maps, so it
# stays inside a hex when Tiled stretches the tile to the cell
_SYMBOL_SHARE = 0.72

# Drawing resolution, per output pixel
_SUPERSAMPLE = 4

_TABLES = json.loads(TABLES_FILE.read_text(encoding="utf-8"))
SYMBOL_BY_CODE: dict[str, str] = _TABLES["byCode"]
_SYMBOL_BY_BUILTIN_NAME: dict[str, str] = _TABLES["byBuiltinName"]

_Pt = tuple[float, float]


# ---------------------------------------------------------------------------
# Choosing a symbol and ink
# ---------------------------------------------------------------------------

def tile_symbol(tile: dict) -> Optional[str]:
    """The symbol to draw on a tile (a TMJ tile entry), or None for none."""
    props = {p.get("name"): p.get("value") for p in tile.get("properties") or []}
    named, code = props.get(TILE_SYMBOL), props.get("code")
    if isinstance(named, str) and named in _DRAW:
        return named
    if isinstance(code, str) and code in SYMBOL_BY_CODE:
        return SYMBOL_BY_CODE[code]
    return _SYMBOL_BY_BUILTIN_NAME.get(str(tile.get("type") or "").strip().lower())


def symbol_ink(color: tuple[int, int, int]) -> tuple[int, int, int, float]:
    """Ink (r, g, b, alpha) for a symbol on a tile of this color: dark on light, light on dark."""
    r, g, b = color
    luminance = (0.299 * r + 0.587 * g + 0.114 * b) / 255
    return (0, 0, 0, 0.6) if luminance > 0.5 else (255, 255, 255, 0.75)


# ---------------------------------------------------------------------------
# Pen: the part of the canvas 2D API the drawings use
# ---------------------------------------------------------------------------

class _Pen:
    """Draws unit-box paths into a Pillow ``ImageDraw`` of a grayscale mask (255 = ink)."""

    def __init__(self, draw, x0: float, y0: float, size: float, line_width: float) -> None:
        self._draw = draw
        self._x0, self._y0, self._size = x0, y0, size
        self._lw = line_width  # px
        self._paths: list[list[_Pt]] = []
        self._cur: list[_Pt] = []
        self._last: _Pt = (0.0, 0.0)
        self._dash: list[float] = []

    def _p(self, x: float, y: float) -> _Pt:
        return (self._x0 + x * self._size, self._y0 + y * self._size)

    def begin_path(self) -> None:
        self._paths, self._cur = [], []

    def move_to(self, x: float, y: float) -> None:
        if self._cur:
            self._paths.append(self._cur)
        self._cur = [self._p(x, y)]
        self._last = (x, y)

    def line_to(self, x: float, y: float) -> None:
        self._cur.append(self._p(x, y))
        self._last = (x, y)

    def quadratic_curve_to(self, cx: float, cy: float, x: float, y: float) -> None:
        x0, y0 = self._last
        for i in range(1, 13):
            t = i / 12
            u = 1 - t
            self._cur.append(self._p(u * u * x0 + 2 * u * t * cx + t * t * x, u * u * y0 + 2 * u * t * cy + t * t * y))
        self._last = (x, y)

    def bezier_curve_to(self, c1x: float, c1y: float, c2x: float, c2y: float, x: float, y: float) -> None:
        x0, y0 = self._last
        for i in range(1, 17):
            t = i / 16
            u = 1 - t
            self._cur.append(self._p(
                u ** 3 * x0 + 3 * u * u * t * c1x + 3 * u * t * t * c2x + t ** 3 * x,
                u ** 3 * y0 + 3 * u * u * t * c1y + 3 * u * t * t * c2y + t ** 3 * y,
            ))
        self._last = (x, y)

    def ellipse(self, x: float, y: float, rx: float, ry: float, a0: float, a1: float) -> None:
        """Clockwise from a0 to a1 (radians), joined to the current point as on a canvas."""
        if a1 <= a0:
            a1 += 2 * math.pi
        for i in range(25):
            a = a0 + (a1 - a0) * i / 24
            self._cur.append(self._p(x + math.cos(a) * rx, y + math.sin(a) * ry))
        self._last = (x + math.cos(a1) * rx, y + math.sin(a1) * ry)

    def arc(self, x: float, y: float, r: float, a0: float, a1: float) -> None:
        self.ellipse(x, y, r, r, a0, a1)

    def rect(self, x: float, y: float, w: float, h: float) -> None:
        self.move_to(x, y)
        self.line_to(x + w, y)
        self.line_to(x + w, y + h)
        self.line_to(x, y + h)
        self.line_to(x, y)

    def close_path(self) -> None:
        if self._cur:
            self._cur.append(self._cur[0])

    def set_line_dash(self, dash: list[float]) -> None:
        self._dash = [d * self._size for d in dash]

    def _all(self) -> list[list[_Pt]]:
        return self._paths + ([self._cur] if self._cur else [])

    def fill(self) -> None:
        for path in self._all():
            if len(path) > 2:
                self._draw.polygon(path, fill=255)

    def fill_rect(self, x: float, y: float, w: float, h: float) -> None:
        self._draw.polygon([self._p(x, y), self._p(x + w, y), self._p(x + w, y + h), self._p(x, y + h)], fill=255)

    def stroke(self) -> None:
        for path in self._all():
            for part in self._dashed(path) if self._dash else [path]:
                self._polyline(part)

    def _polyline(self, pts: list[_Pt]) -> None:
        """A line with round joins and caps (circles at the points)."""
        w, r = self._lw, self._lw / 2
        if len(pts) > 1:
            self._draw.line(pts, fill=255, width=max(1, round(w)))
        for x, y in pts:
            self._draw.ellipse([x - r, y - r, x + r, y + r], fill=255)

    def _dashed(self, pts: list[_Pt]) -> list[list[_Pt]]:
        """The drawn ("on") stretches of a path under the dash pattern."""
        parts: list[list[_Pt]] = []
        k, left, on, seg = 0, self._dash[0], True, [pts[0]]
        for (x0, y0), (x1, y1) in zip(pts, pts[1:]):
            length, pos = math.hypot(x1 - x0, y1 - y0), 0.0
            while length - pos > left:
                pos += left
                f = pos / length
                q = (x0 + (x1 - x0) * f, y0 + (y1 - y0) * f)
                if on:
                    parts.append(seg + [q])
                seg, on = [q], not on
                k = (k + 1) % len(self._dash)
                left = self._dash[k]
            left -= length - pos
            seg.append((x1, y1))
        if on and len(seg) > 1:
            parts.append(seg)
        return parts


# ---------------------------------------------------------------------------
# Drawings (unit box), as in terrainSymbols.ts
# ---------------------------------------------------------------------------

def _peak(c: _Pen, x: float, base: float, w: float, h: float, fill: bool = False) -> None:
    c.begin_path()
    c.move_to(x - w / 2, base)
    c.line_to(x, base - h)
    c.line_to(x + w / 2, base)
    if fill:
        c.close_path()
        c.fill()
    c.stroke()


def _bump(c: _Pen, x: float, base: float, w: float, h: float) -> None:
    c.begin_path()
    c.move_to(x - w / 2, base)
    c.quadratic_curve_to(x, base - 2 * h, x + w / 2, base)
    c.stroke()


def _tree(c: _Pen, x: float, base: float, s: float) -> None:
    c.begin_path()
    c.move_to(x - s * 0.45, base - s * 0.25)
    c.line_to(x, base - s)
    c.line_to(x + s * 0.45, base - s * 0.25)
    c.close_path()
    c.fill()
    c.begin_path()
    c.move_to(x, base - s * 0.25)
    c.line_to(x, base)
    c.stroke()


def _trees(c: _Pen, base: float, s: float) -> None:
    """Two small trees side by side under a forested relief symbol."""
    _tree(c, 0.38, base, s)
    _tree(c, 0.62, base, s)


def _tuft(c: _Pen, x: float, base: float, s: float) -> None:
    """Grass: three upright ticks, the middle one tallest."""
    c.begin_path()
    c.move_to(x - s * 0.35, base); c.line_to(x - s * 0.35, base - s * 0.6)
    c.move_to(x, base); c.line_to(x, base - s)
    c.move_to(x + s * 0.35, base); c.line_to(x + s * 0.35, base - s * 0.6)
    c.stroke()


def _dot(c: _Pen, x: float, y: float, r: float) -> None:
    c.begin_path()
    c.arc(x, y, r, 0, math.pi * 2)
    c.fill()


def _wave(c: _Pen, x0: float, x1: float, y: float, amp: float) -> None:
    n = 2
    step = (x1 - x0) / (n * 2)
    c.begin_path()
    c.move_to(x0, y)
    for i in range(n * 2):
        xa = x0 + step * i
        c.quadratic_curve_to(xa + step / 2, y + (-amp if i % 2 == 0 else amp), xa + step, y)
    c.stroke()


def _star(c: _Pen, x: float, y: float, r: float) -> None:
    c.begin_path()
    for i in range(3):
        a = (math.pi / 3) * i + math.pi / 2
        c.move_to(x - math.cos(a) * r, y - math.sin(a) * r)
        c.line_to(x + math.cos(a) * r, y + math.sin(a) * r)
    c.stroke()


def _rocks(c: _Pen) -> None:
    _dot(c, 0.3, 0.8, 0.04); _dot(c, 0.52, 0.86, 0.04); _dot(c, 0.72, 0.8, 0.04)


def _volcano(c: _Pen) -> None:
    c.begin_path()
    c.move_to(0.16, 0.82); c.line_to(0.42, 0.42); c.line_to(0.58, 0.42); c.line_to(0.84, 0.82)
    c.stroke()
    c.begin_path()
    c.move_to(0.5, 0.36); c.quadratic_curve_to(0.4, 0.27, 0.5, 0.2); c.quadratic_curve_to(0.6, 0.13, 0.52, 0.06)
    c.stroke()


def _plateau(c: _Pen) -> None:
    c.begin_path()
    c.move_to(0.12, 0.7); c.line_to(0.28, 0.4); c.line_to(0.72, 0.4); c.line_to(0.88, 0.7)
    c.stroke()
    _tuft(c, 0.5, 0.36, 0.14)


def _desert_sandy(c: _Pen) -> None:
    c.begin_path()
    c.move_to(0.1, 0.5); c.quadratic_curve_to(0.35, 0.3, 0.6, 0.5)
    c.move_to(0.4, 0.78); c.quadratic_curve_to(0.65, 0.58, 0.9, 0.78)
    c.stroke()


def _desert_rocky(c: _Pen) -> None:
    for x, y in [(0.22, 0.3), (0.62, 0.24), (0.42, 0.52), (0.8, 0.56), (0.24, 0.76), (0.6, 0.82)]:
        _dot(c, x, y, 0.045)


def _ice_low(c: _Pen) -> None:
    _star(c, 0.5, 0.4, 0.18)
    c.begin_path(); c.move_to(0.2, 0.78); c.line_to(0.8, 0.78); c.stroke()


def _tundra(c: _Pen) -> None:
    _tuft(c, 0.3, 0.5, 0.14); _tuft(c, 0.7, 0.76, 0.14); _dot(c, 0.7, 0.36, 0.035); _dot(c, 0.3, 0.8, 0.035)


def _swamp(c: _Pen) -> None:
    _tuft(c, 0.5, 0.5, 0.24)
    c.begin_path()
    c.move_to(0.14, 0.66); c.line_to(0.38, 0.66); c.move_to(0.62, 0.66); c.line_to(0.86, 0.66)
    c.move_to(0.26, 0.82); c.line_to(0.74, 0.82)
    c.stroke()


def _city(c: _Pen) -> None:
    c.begin_path()
    c.rect(0.2, 0.5, 0.36, 0.32)
    c.move_to(0.16, 0.52); c.line_to(0.38, 0.32); c.line_to(0.6, 0.52)
    c.rect(0.62, 0.3, 0.18, 0.52)
    c.stroke()


def _dungeon(c: _Pen) -> None:
    c.begin_path()
    c.move_to(0.3, 0.84); c.line_to(0.3, 0.46); c.arc(0.5, 0.46, 0.2, math.pi, 0); c.line_to(0.7, 0.84)
    c.close_path()
    c.fill()


# Fine Detail

def _dirt(c: _Pen) -> None:
    c.begin_path()
    for x, y, w in [(0.18, 0.3, 0.16), (0.58, 0.24, 0.2), (0.36, 0.5, 0.18), (0.7, 0.56, 0.14), (0.2, 0.76, 0.2), (0.6, 0.8, 0.16)]:
        c.move_to(x, y); c.line_to(x + w, y)
    c.stroke()


def _mud(c: _Pen) -> None:
    c.begin_path(); c.ellipse(0.38, 0.4, 0.22, 0.08, 0, math.pi * 2); c.stroke()
    c.begin_path(); c.ellipse(0.64, 0.7, 0.2, 0.07, 0, math.pi * 2); c.stroke()
    _dot(c, 0.76, 0.34, 0.035); _dot(c, 0.22, 0.72, 0.035)


def _lava(c: _Pen) -> None:
    c.begin_path()
    c.move_to(0.1, 0.36); c.line_to(0.3, 0.3); c.line_to(0.42, 0.42); c.line_to(0.62, 0.34); c.line_to(0.9, 0.4)
    c.move_to(0.1, 0.72); c.line_to(0.34, 0.64); c.line_to(0.5, 0.74); c.line_to(0.72, 0.62); c.line_to(0.9, 0.7)
    c.move_to(0.42, 0.42); c.line_to(0.5, 0.74)
    c.stroke()


def _road(c: _Pen) -> None:
    c.begin_path()
    c.move_to(0.08, 0.32); c.line_to(0.92, 0.32); c.move_to(0.08, 0.68); c.line_to(0.92, 0.68)
    c.move_to(0.14, 0.5); c.line_to(0.3, 0.5); c.move_to(0.42, 0.5); c.line_to(0.58, 0.5); c.move_to(0.7, 0.5); c.line_to(0.86, 0.5)
    c.stroke()


def _path(c: _Pen) -> None:
    c.set_line_dash([0.04, 0.13])  # gaps wider than the round caps (a line width) close
    c.begin_path(); c.move_to(0.1, 0.78); c.bezier_curve_to(0.4, 0.78, 0.6, 0.22, 0.9, 0.22); c.stroke()
    c.set_line_dash([])


def _floor_stone(c: _Pen) -> None:
    # Floors are open paving; walls are framed blocks
    c.begin_path()
    c.move_to(0.1, 0.36); c.line_to(0.9, 0.36); c.move_to(0.1, 0.64); c.line_to(0.9, 0.64)
    c.move_to(0.44, 0.12); c.line_to(0.44, 0.36); c.move_to(0.26, 0.36); c.line_to(0.26, 0.64)
    c.move_to(0.7, 0.36); c.line_to(0.7, 0.64); c.move_to(0.5, 0.64); c.line_to(0.5, 0.88)
    c.stroke()


def _floor_wood(c: _Pen) -> None:
    c.begin_path()
    for y in (0.2, 0.4, 0.6, 0.8):
        c.move_to(0.12, y); c.line_to(0.88, y)
    c.move_to(0.4, 0.2); c.line_to(0.4, 0.4); c.move_to(0.66, 0.4); c.line_to(0.66, 0.6); c.move_to(0.3, 0.6); c.line_to(0.3, 0.8)
    c.stroke()


def _wall_stone(c: _Pen) -> None:
    c.begin_path()
    c.rect(0.12, 0.2, 0.76, 0.6)
    c.move_to(0.12, 0.5); c.line_to(0.88, 0.5)
    c.move_to(0.46, 0.2); c.line_to(0.46, 0.5); c.move_to(0.3, 0.5); c.line_to(0.3, 0.8); c.move_to(0.66, 0.5); c.line_to(0.66, 0.8)
    c.stroke()


def _wall_brick(c: _Pen) -> None:
    c.begin_path()
    c.rect(0.12, 0.2, 0.76, 0.6)
    c.move_to(0.12, 0.4); c.line_to(0.88, 0.4); c.move_to(0.12, 0.6); c.line_to(0.88, 0.6)
    for x in (0.37, 0.63):
        c.move_to(x, 0.2); c.line_to(x, 0.4); c.move_to(x, 0.6); c.line_to(x, 0.8)
    for x in (0.24, 0.5, 0.76):
        c.move_to(x, 0.4); c.line_to(x, 0.6)
    c.stroke()


def _wall_wood(c: _Pen) -> None:
    c.begin_path()
    for x in (0.22, 0.42, 0.62, 0.82):
        c.move_to(x - 0.08, 0.84); c.line_to(x - 0.08, 0.3); c.line_to(x, 0.16); c.line_to(x + 0.08, 0.3); c.line_to(x + 0.08, 0.84)
    c.move_to(0.1, 0.62); c.line_to(0.9, 0.62)
    c.stroke()


def _wall_ice(c: _Pen) -> None:
    c.begin_path(); c.rect(0.12, 0.2, 0.76, 0.6); c.stroke()
    _star(c, 0.5, 0.5, 0.2)


def _cliff(c: _Pen) -> None:
    c.begin_path()
    c.move_to(0.08, 0.36); c.line_to(0.92, 0.36)
    c.stroke()
    for x in (0.2, 0.4, 0.6, 0.8):
        c.begin_path(); c.move_to(x - 0.07, 0.36); c.line_to(x, 0.66); c.line_to(x + 0.07, 0.36); c.close_path(); c.fill()


def _rock(c: _Pen) -> None:
    c.begin_path()
    c.move_to(0.18, 0.76); c.line_to(0.24, 0.48); c.line_to(0.42, 0.3); c.line_to(0.66, 0.32); c.line_to(0.82, 0.54); c.line_to(0.8, 0.76)
    c.close_path()
    c.move_to(0.42, 0.3); c.line_to(0.5, 0.5); c.line_to(0.46, 0.66)
    c.stroke()


def _bridge(c: _Pen) -> None:
    c.begin_path()
    c.move_to(0.1, 0.34); c.line_to(0.9, 0.34); c.move_to(0.1, 0.66); c.line_to(0.9, 0.66)
    for x in (0.26, 0.42, 0.58, 0.74):
        c.move_to(x, 0.34); c.line_to(x, 0.66)
    c.stroke()


def _stairs(c: _Pen) -> None:
    c.begin_path()
    c.move_to(0.14, 0.84); c.line_to(0.14, 0.66); c.line_to(0.38, 0.66); c.line_to(0.38, 0.46)
    c.line_to(0.62, 0.46); c.line_to(0.62, 0.26); c.line_to(0.86, 0.26); c.line_to(0.86, 0.84); c.close_path()
    c.stroke()


def _door(c: _Pen) -> None:
    c.begin_path(); c.rect(0.3, 0.16, 0.4, 0.68); c.stroke()
    _dot(c, 0.6, 0.52, 0.04)


def _chest(c: _Pen) -> None:
    c.begin_path()
    c.rect(0.18, 0.42, 0.64, 0.38)
    c.move_to(0.18, 0.42); c.quadratic_curve_to(0.5, 0.14, 0.82, 0.42)
    c.stroke()
    c.fill_rect(0.45, 0.42, 0.1, 0.14)


def _spawn(c: _Pen) -> None:
    c.begin_path(); c.arc(0.5, 0.5, 0.3, 0, math.pi * 2); c.stroke()
    c.begin_path(); c.move_to(0.5, 0.1); c.line_to(0.5, 0.3); c.move_to(0.5, 0.7); c.line_to(0.5, 0.9)
    c.move_to(0.1, 0.5); c.line_to(0.3, 0.5); c.move_to(0.7, 0.5); c.line_to(0.9, 0.5); c.stroke()
    _dot(c, 0.5, 0.5, 0.06)


_DRAW: dict[str, Callable[[_Pen], None]] = {
    "mountains-rocky-large": lambda c: (_peak(c, 0.72, 0.8, 0.42, 0.38), _peak(c, 0.42, 0.82, 0.66, 0.62)),
    "mountains-rocky-small": lambda c: _peak(c, 0.5, 0.76, 0.5, 0.42),
    "volcano": _volcano,
    # Forested relief: the same shapes as rocky and grassy, with trees where they have rocks or grass
    "mountains-forested-large": lambda c: (_peak(c, 0.72, 0.72, 0.42, 0.38), _peak(c, 0.42, 0.74, 0.66, 0.62), _trees(c, 0.94, 0.2)),
    "mountains-forested-small": lambda c: (_peak(c, 0.42, 0.72, 0.46, 0.4), _tree(c, 0.74, 0.86, 0.32)),
    "foothills-grassy": lambda c: (_peak(c, 0.32, 0.6, 0.4, 0.26), _peak(c, 0.66, 0.6, 0.4, 0.22), _tuft(c, 0.5, 0.88, 0.18)),
    "hills-grassy": lambda c: (_bump(c, 0.32, 0.6, 0.42, 0.18), _bump(c, 0.68, 0.6, 0.42, 0.15), _tuft(c, 0.5, 0.88, 0.18)),
    "foothills-rocky": lambda c: (_peak(c, 0.32, 0.6, 0.4, 0.26), _peak(c, 0.66, 0.6, 0.4, 0.22), _rocks(c)),
    "hills-rocky": lambda c: (_bump(c, 0.32, 0.6, 0.42, 0.18), _bump(c, 0.68, 0.6, 0.42, 0.15), _rocks(c)),
    "foothills-forested": lambda c: (_peak(c, 0.32, 0.6, 0.4, 0.26), _peak(c, 0.66, 0.6, 0.4, 0.22), _trees(c, 0.92, 0.24)),
    "hills-forested": lambda c: (_bump(c, 0.32, 0.6, 0.42, 0.18), _bump(c, 0.68, 0.6, 0.42, 0.15), _trees(c, 0.92, 0.24)),
    "plateau": _plateau,
    "plains": lambda c: (_tuft(c, 0.25, 0.5, 0.18), _tuft(c, 0.72, 0.42, 0.18), _tuft(c, 0.48, 0.82, 0.18)),
    "desert-sandy": _desert_sandy,
    "desert-rocky": _desert_rocky,
    "forest-dense": lambda c: (_tree(c, 0.28, 0.82, 0.5), _tree(c, 0.72, 0.82, 0.5), _tree(c, 0.5, 0.68, 0.5)),
    "forest-plains": lambda c: (_tree(c, 0.3, 0.6, 0.4), _tree(c, 0.72, 0.84, 0.4), _tuft(c, 0.3, 0.88, 0.14)),
    "water-deep": lambda c: (_wave(c, 0.15, 0.85, 0.3, 0.07), _wave(c, 0.15, 0.85, 0.52, 0.07), _wave(c, 0.15, 0.85, 0.74, 0.07)),
    "water-shallow": lambda c: (_wave(c, 0.25, 0.75, 0.42, 0.06), _wave(c, 0.25, 0.75, 0.64, 0.06)),
    "ice-high": lambda c: _star(c, 0.5, 0.5, 0.32),
    "ice-low": _ice_low,
    "tundra": _tundra,
    "wetlands": lambda c: (_tuft(c, 0.3, 0.56, 0.2), _tuft(c, 0.7, 0.5, 0.2), _wave(c, 0.15, 0.85, 0.78, 0.06)),
    "swamp": _swamp,
    "city": _city,
    "dungeon": _dungeon,
    "dirt": _dirt,
    "mud": _mud,
    "lava": _lava,
    "road": _road,
    "path": _path,
    "floor-stone": _floor_stone,
    "floor-wood": _floor_wood,
    "wall-stone": _wall_stone,
    "wall-brick": _wall_brick,
    "wall-wood": _wall_wood,
    "wall-ice": _wall_ice,
    "cliff": _cliff,
    "tree": lambda c: _tree(c, 0.5, 0.86, 0.72),
    "rock": _rock,
    "bridge": _bridge,
    "stairs": _stairs,
    "door": _door,
    "chest": _chest,
    "spawn": _spawn,
}

TERRAIN_SYMBOLS: tuple[str, ...] = tuple(_DRAW)


# ---------------------------------------------------------------------------
# Onto a swatch
# ---------------------------------------------------------------------------

def draw_symbol(image, symbol: str, x: int, y: int, w: int, h: int, color: tuple[int, int, int]) -> None:
    """Draw a symbol over the ``w`` × ``h`` tile at (x, y) of an RGBA Pillow image, centered
    and sized to the tile's shorter side, in the ink for the tile's color."""
    from PIL import Image, ImageDraw  # imported lazily: only needed when saving tilesets

    k = _SUPERSAMPLE
    mask = Image.new("L", (w * k, h * k), 0)
    size = min(w, h) * _SYMBOL_SHARE * k
    line_width = max(1.0, size / k / 18) * k  # as the editor: 1/18 of the symbol, at least 1 px
    pen = _Pen(ImageDraw.Draw(mask), (w * k - size) / 2, (h * k - size) / 2, size, line_width)
    _DRAW[symbol](pen)
    mask = mask.resize((w, h), Image.LANCZOS)

    r, g, b, alpha = symbol_ink(color)
    ink = Image.new("RGBA", (w, h), (r, g, b, 0))
    ink.putalpha(mask.point(lambda v: round(v * alpha)))
    tile = image.crop((x, y, x + w, y + h))
    image.paste(Image.alpha_composite(tile, ink), (x, y))
