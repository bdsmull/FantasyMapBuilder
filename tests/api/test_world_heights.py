"""
Whole-world height rasters (#47): <ws>/world_heights/<root>.r32 + .json, built by the
server from the maps' heights and rebuilt when they change.
"""
import array
import io
import json
import math
import shutil
import sys
import zipfile
from pathlib import Path

import pytest

from worldset_coords import MapGeometry, WorldSet

from server import heights as hs
from server import world_heights as wh
from server.main import changed_world_set

_CONFORMANCE = Path(__file__).parents[2] / "clients" / "conformance"


def _test_height(name: str, c: int, r: int) -> int:
    """The shared test suite's heights (frontend/src/__tests__/worldHeights.test.ts)."""
    return math.floor(100 * (10 * len(name) - 30 + 40 * math.sin(0.9 * c + 0.4 * r) + 3 * c - 2 * r) + 0.5)


def _give_heights(folder: Path, name: str, height=_test_height) -> None:
    """Give a map heights (and the property linking them)."""
    path = folder / "maps" / f"{name}.tmj"
    data = json.loads(path.read_text(encoding="utf-8"))
    props = [p for p in data.get("properties") or [] if p.get("name") != hs.HEIGHTS_PROPERTY]
    data["properties"] = props + [{"name": hs.HEIGHTS_PROPERTY, "type": "file", "value": hs.property_value(name)}]
    path.write_text(json.dumps(data), encoding="utf-8")
    cols, rows = hs.sample_grid(data)
    values = array.array("i", (height(name, c, r) for r in range(rows) for c in range(cols)))
    if sys.byteorder == "big":
        values.byteswap()
    hs.write_heights(folder, name, cols, rows, values.tobytes(), bytes(cols * rows))


def _read_r32(path: Path) -> array.array:
    values = array.array("f", path.read_bytes())
    if sys.byteorder == "big":
        values.byteswap()
    return values


@pytest.fixture
def conformance(patch_data_dir: Path) -> Path:
    """The shared test world set, with the test heights, in the data folder."""
    folder = patch_data_dir / "Conformance"
    shutil.copytree(_CONFORMANCE / "Conformance", folder)
    shutil.rmtree(folder / wh.FOLDER)
    expected = json.loads((_CONFORMANCE / "expected_heights.json").read_text(encoding="utf-8"))
    for name in expected["heightMaps"]:
        _give_heights(folder, name)
    return folder


# ---------------------------------------------------------------------------
# The build matches the reference (the editor's TypeScript)
# ---------------------------------------------------------------------------

def test_conformance_rasters_match_the_reference(conformance: Path):
    assert wh.refresh(conformance)
    expected = json.loads((_CONFORMANCE / "expected_heights.json").read_text(encoding="utf-8"))
    built = sorted(p.stem for p in (conformance / wh.FOLDER).glob("*.r32"))
    assert built == sorted(expected["rasters"])
    for root in expected["rasters"]:
        want_meta = json.loads((_CONFORMANCE / "Conformance" / wh.FOLDER / f"{root}.json").read_text(encoding="utf-8"))
        got_meta = json.loads(wh.meta_path(conformance, root).read_text(encoding="utf-8"))
        assert got_meta.keys() == want_meta.keys()
        for key, want in want_meta.items():
            if isinstance(want, float):
                assert got_meta[key] == pytest.approx(want, rel=1e-9, abs=1e-6), (root, key)
            else:
                assert got_meta[key] == want, (root, key)
        want = _read_r32(_CONFORMANCE / "Conformance" / wh.FOLDER / f"{root}.r32")
        got = _read_r32(wh.raster_path(conformance, root))
        assert len(got) == len(want)
        worst = max(abs(a - b) for a, b in zip(got, want))
        assert worst <= 1e-4, (root, worst)


def test_a_wrapped_world_turned_round_gives_the_same_raster(conformance: Path):
    """Moving the world origin a whole number of turns east changes nothing."""
    wh.refresh(conformance)
    before = _read_r32(wh.raster_path(conformance, "ring"))
    west = json.loads(wh.meta_path(conformance, "ring").read_text(encoding="utf-8"))["west"]
    path = conformance / "maps" / "ring.tmj"
    data = json.loads(path.read_text(encoding="utf-8"))
    origins = [o for layer in data["layers"] if layer.get("type") == "objectgroup"
               for o in layer["objects"] if o.get("type") == "world-origin"]
    assert len(origins) == 1
    origins[0]["x"] += 2 * data["width"] * data["tilewidth"]
    path.write_text(json.dumps(data), encoding="utf-8")
    assert wh.refresh(conformance)
    meta = json.loads(wh.meta_path(conformance, "ring").read_text(encoding="utf-8"))
    assert meta["west"] == pytest.approx(west - 2 * 16000)
    after = _read_r32(wh.raster_path(conformance, "ring"))
    assert max(abs(a - b) for a, b in zip(after, before)) <= 1e-4


# ---------------------------------------------------------------------------
# The parts
# ---------------------------------------------------------------------------

def _flat(name: str, w: int, h: int, cm: int, mpu: float = 1000.0, props=None) -> wh._Source:
    """A square map of one height everywhere."""
    data = {"orientation": "orthogonal", "width": w, "height": h, "tilewidth": 32, "tileheight": 32,
            "properties": props or []}
    return wh._Source(name, data, MapGeometry(data), mpu, w + 1, h + 1, [cm] * ((w + 1) * (h + 1)))


def test_the_strongest_child_wins_where_children_overlap():
    root = _flat("root", 20, 20, 0)
    a, b = _flat("a", 2, 2, 10_000), _flat("b", 8, 8, 20_000)
    tree = wh._Node(root, [(wh._Node(a, []), wh._Placement(10, 10, 2, 2, 1, 0.5)),
                           (wh._Node(b, []), wh._Placement(8, 8, 8, 8, 1, 1))])
    # Near a's edge (a barely counts) but deep inside b (b counts fully): b's ground
    assert wh.surface_at(tree, *root.geo.cell_space_to_pixel(11.9, 11)) == pytest.approx(20_000)
    # In a's band, outside b: eased from the root's ground towards a's
    w = wh._Placement(10, 10, 2, 2, 1, 0.5).weight(10.25, 10.25)
    assert 0 < w < 1
    lone = wh._Node(root, [(wh._Node(a, []), wh._Placement(10, 10, 2, 2, 1, 0.5))])
    assert wh.surface_at(lone, *root.geo.cell_space_to_pixel(10.25, 10.25)) == pytest.approx(10_000 * w)


def test_other_levels_and_maps_too_small_are_left_out():
    root = _flat("root", 20, 20, 0)
    maps = {"floor": _flat("floor", 10, 10, 500), "hamlet": _flat("hamlet", 2, 2, 500, mpu=100), "vale": _flat("vale", 10, 10, 500)}
    anchor = {"col": 5, "row": 5}
    nodes = [
        {"mapName": "floor", "parentMapName": "root", "parentAnchor": anchor, "z": 1},
        {"mapName": "hamlet", "parentMapName": "root", "parentAnchor": anchor, "z": 0},
        {"mapName": "vale", "parentMapName": "root", "parentAnchor": anchor, "z": 0},
    ]
    tree = wh._tree("root", root, nodes, maps.get, 1000.0, frozenset(["root"]))
    assert [child.src.name for child, _ in tree.children] == ["vale"]  # hamlet is 200 m across


def _grid_world(w: int, h: int, mpu: float, spacing=None, wrap=False) -> WorldSet:
    data = {"name": "g", "nodes": [{"mapName": "r", "parentMapName": None, "parentAnchor": None, "z": 0}]}
    if spacing is not None:
        data[wh.SPACING_PROPERTY] = spacing
    ws = WorldSet(Path("."), data)
    props = [{"name": "metersPerUnit", "type": "float", "value": mpu}]
    if wrap:
        props.append({"name": "wrapX", "type": "bool", "value": True})
    ws._maps["r"] = {"orientation": "orthogonal", "width": w, "height": h, "tilewidth": 32, "tileheight": 32,
                     "layers": [], "properties": props}
    return ws


@pytest.mark.parametrize("w,h,mpu,spacing,cols,rows", [
    (80, 40, 500_000, None, 1600, 800),      # 25 km
    (20, 10, 1000, None, 64, 32),            # small: 64 along the longer side
    (400, 100, 500_000, None, 4096, 1024),   # huge: at most 4096
    (80, 40, 500_000, 100_000, 400, 200),    # the world set's own spacing
    (80, 40, 500_000, 1e12, 64, 32),         # ... within the limits
    (80, 40, 500_000, 30_000, 1333, 667),    # 1333.3 across rounds down, 666.7 high rounds up
    (7, 3, 1000, None, 64, 27),              # 27.43 samples high rounds down
    (7, 5, 1000, None, 64, 46),              # 45.71 rounds up
])
def test_grid_rules(w, h, mpu, spacing, cols, rows):
    g = wh.raster_grid(_grid_world(w, h, mpu, spacing), "r")
    assert (g.cols, g.rows) == (cols, rows)
    assert g.cols * g.spacing_x == pytest.approx(w * mpu)
    assert g.rows * g.spacing_y == pytest.approx(h * mpu)


def test_a_wrapped_hex_map_reads_the_same_a_turn_round():
    data = {"orientation": "hexagonal", "width": 8, "height": 5, "tilewidth": 80, "tileheight": 70,
            "hexsidelength": 40, "staggeraxis": "x", "staggerindex": "odd"}
    cm = [_test_height("hexring", c, r) for r in range(5) for c in range(8)]
    src = wh._Source("h", data, MapGeometry(data), 2000.0, 8, 5, cm, wraps=True)
    for x, y in [(10.0, 30.0), (333.3, 170.0), (470.0, 300.0)]:
        here = wh.height_at(src, x, y)
        assert wh.height_at(src, x + src.period_px, y) == pytest.approx(here)
        assert wh.height_at(src, x - 2 * src.period_px, y) == pytest.approx(here)


# ---------------------------------------------------------------------------
# Keeping them current
# ---------------------------------------------------------------------------

def test_refresh_only_rebuilds_after_a_change(conformance: Path):
    assert wh.refresh(conformance)
    assert wh.is_current(conformance)
    assert not wh.refresh(conformance)
    _give_heights(conformance, "band", lambda n, c, r: 123456)
    assert not wh.is_current(conformance)
    assert wh.refresh(conformance)


def test_a_root_that_loses_its_heights_loses_its_raster(conformance: Path):
    wh.refresh(conformance)
    assert wh.raster_path(conformance, "hexring").is_file()
    hs.delete_heights(conformance, "hexring")
    wh.refresh(conformance)
    assert not wh.raster_path(conformance, "hexring").exists()
    assert not wh.meta_path(conformance, "hexring").exists()
    assert wh.raster_path(conformance, "ring").is_file()


def test_unreadable_heights_are_skipped(conformance: Path):
    (conformance / hs.HEIGHTS_DIR / "hexring.tif").write_bytes(b"not a tiff")
    wh.refresh(conformance)
    assert not wh.raster_path(conformance, "hexring").exists()
    assert wh.raster_path(conformance, "world").is_file()


@pytest.mark.parametrize("method,path,expected", [
    ("PUT", "/api/world_sets/My%20World/heights/town", "My World"),
    ("POST", "/api/world_sets/Brakka", "Brakka"),
    ("DELETE", "/api/world_sets/Brakka/maps/town", "Brakka"),
    ("POST", "/api/mapsets", "*"),
    ("GET", "/api/world_sets/Brakka/maps/town", None),
    ("POST", "/api/heightmaps/png", None),
    ("POST", "/api/world_sets/", None),
])
def test_which_world_set_a_request_changes(method, path, expected):
    assert changed_world_set(method, path) == expected


# ---------------------------------------------------------------------------
# API
# ---------------------------------------------------------------------------

@pytest.mark.asyncio
async def test_list_builds_and_returns_the_grids(client, conformance: Path):
    resp = await client.get("/api/world_sets/Conformance/world_heights")
    assert resp.status_code == 200
    grids = {g["root"]: g for g in resp.json()}
    assert sorted(grids) == ["hexring", "ring", "world"]
    assert grids["ring"]["wrapsX"] is True
    assert grids["ring"]["cols"] * grids["ring"]["spacingX"] == pytest.approx(16000)


@pytest.mark.asyncio
async def test_get_returns_the_samples(client, conformance: Path):
    resp = await client.get("/api/world_sets/Conformance/world_heights/ring")
    assert resp.status_code == 200
    cols, rows = int(resp.headers["X-Height-Cols"]), int(resp.headers["X-Height-Rows"])
    assert len(resp.content) == cols * rows * 4
    assert resp.content == wh.raster_path(conformance, "ring").read_bytes()


@pytest.mark.asyncio
@pytest.mark.parametrize("root", ["island", "band", "nowhere"])
async def test_get_404s_without_a_raster(client, conformance: Path, root: str):
    # island is a root without heights; band isn't a root
    resp = await client.get(f"/api/world_sets/Conformance/world_heights/{root}")
    assert resp.status_code == 404


@pytest.mark.asyncio
async def test_get_404s_for_a_missing_world_set(client):
    assert (await client.get("/api/world_sets/nope/world_heights")).status_code == 404


@pytest.mark.asyncio
async def test_saving_heights_rebuilds(client, conformance: Path, monkeypatch):
    monkeypatch.setattr(wh, "DELAY_S", 0)
    wh.refresh(conformance)
    before = _read_r32(wh.raster_path(conformance, "ring"))
    data = json.loads((conformance / "maps" / "ring.tmj").read_text(encoding="utf-8"))
    cols, rows = hs.sample_grid(data)
    body = array.array("i", [50_000] * (cols * rows))
    if sys.byteorder == "big":
        body.byteswap()
    resp = await client.put("/api/world_sets/Conformance/heights/ring", content=body.tobytes() + bytes(cols * rows),
                            headers={"X-Height-Cols": str(cols), "X-Height-Rows": str(rows)})
    assert resp.status_code == 200
    assert wh.is_current(conformance)
    after = _read_r32(wh.raster_path(conformance, "ring"))
    assert after != before
    assert max(after) >= 500  # the ring is now 500 m, apart from its children


@pytest.mark.asyncio
async def test_failed_requests_dont_rebuild(client, conformance: Path, monkeypatch):
    monkeypatch.setattr(wh, "DELAY_S", 0)
    resp = await client.put("/api/world_sets/Conformance/heights/ring", content=b"x")
    assert resp.status_code == 400
    assert not (conformance / wh.FOLDER).exists()


@pytest.mark.asyncio
async def test_mapsets_leave_world_heights_out(client, conformance: Path):
    wh.refresh(conformance)
    resp = await client.get("/api/mapsets/Conformance")
    assert resp.status_code == 200
    names = zipfile.ZipFile(io.BytesIO(resp.content)).namelist()
    assert any(n.startswith("Conformance/heights/") for n in names)
    assert not any(f"/{wh.FOLDER}/" in n for n in names)
