"""
Moving floor plans between world sets (#86, phase 4): import from a world set or a .mapset,
export one plan as a .mapset, and whole .mapset files with their library.
"""
import io
import json
import zipfile

import pytest
import pytest_asyncio

from server.tileset_files import GID_FLAGS
from tests.api.test_map_import import GRASS, LAVA, SAND, SEA, _map, _tile, _tileset, make  # noqa: F401 (make: fixture)

pytestmark = pytest.mark.asyncio

TOWN = [_tile(0, "Road", (90, 90, 90)), _tile(1, "Wall", (60, 60, 60))]
KIND = {"id": "altar", "name": "Altar"}


async def _call(client, target, plan="House", source="A", check=False, **body):
    src = {"staging": source[8:]} if source.startswith("staging:") else {"worldSet": source}
    return await client.post(f"/api/world_sets/{target}/import_floorplan{'/plan' if check else ''}",
                             json={"source": src, "name": plan, **body})


async def _put_heights(client, ws, name, value):
    cells = 5 * 2  # corners of a 4 x 1 map
    body = value.to_bytes(4, "little", signed=True) * cells + bytes([1]) * cells
    assert (await client.put(f"/api/world_sets/{ws}/heights/{name}", content=body,
                             headers={"X-Height-Cols": "5", "X-Height-Rows": "2"})).status_code == 200


@pytest_asyncio.fixture
async def house(client, make, sample_tmj, patch_data_dir):  # noqa: F811
    """A's plan House, on three levels that share Terrain (Grass, Lava, Sand); the ground floor also uses Town."""
    await make("A", units="imperial")
    await client.put("/api/world_sets/A/floorplans/House", json={"type": "house", "levels": []})
    terrain = _tileset("Terrain", [GRASS, LAVA, SAND])
    for z, tilesets, data in [
        (0, [terrain, _tileset("Town", TOWN, firstgid=4)], [1, 2, 5, 0]),
        (1, [terrain], [2, 3, 2 | 0x80000000, 0]),
        (-1, [_tileset("Town", TOWN), {**terrain, "firstgid": 3}], [2, 4, 0, 0]),
    ]:
        resp = await client.post(f"/api/world_sets/A/maps/House@{z}", json=_map(sample_tmj, tilesets, data))
        assert resp.status_code == 200
    await client.put("/api/world_sets/A/floorplans/House", json={
        "type": "house", "levels": [{"z": -1, "label": "Cellar"}, {"z": 0}, {"z": 1, "label": "Upstairs"}]})
    await make("B")
    return patch_data_dir


async def _tile_names(client, ws, name):
    """What each cell of a map shows, whatever its GIDs."""
    m = (await client.get(f"/api/world_sets/{ws}/maps/{name}")).json()
    out = []
    for gid in m["layers"][0]["data"]:
        raw = gid & ~GID_FLAGS
        ts = max((t for t in m["tilesets"] if t["firstgid"] <= raw), key=lambda t: t["firstgid"], default=None)
        out.append(next(t["type"] for t in ts["tiles"] if t["id"] == raw - ts["firstgid"]) if ts else "")
    return out


SHOWN = {-1: ["Wall", "Lava", "", ""], 0: ["Grass", "Lava", "Wall", ""], 1: ["Lava", "Sand", "Lava", ""]}


async def _assert_same_house(client, ws, name="House"):
    for z, shown in SHOWN.items():
        assert await _tile_names(client, ws, f"{name}@{z}") == shown


async def test_a_plan_arrives_with_levels_labels_outline_and_tilesets(client, house):
    check = (await _call(client, "B", check=True)).json()
    assert check == {"name": "House", "exists": False, "levels": 3, "unitsPinned": "imperial", "pointTypes": [], "sourceKinds": None,
                     "tilesets": [{"name": "Town", "status": "new"}, {"name": "Terrain", "status": "new"}]}
    resp = await _call(client, "B")
    assert (resp.status_code, resp.json()) == (201, {"imported": "House"})
    [a], [b] = [(await client.get(f"/api/world_sets/{ws}/floorplans")).json() for ws in "AB"]
    assert a == b and a["outline"] and a["levels"][0] == {"z": -1, "label": "Cellar"}
    await _assert_same_house(client, "B")
    level = json.loads((house / "B" / "floorplans" / "House" / "levels" / "1.tmj").read_text(encoding="utf-8"))
    assert level["tilesets"] == [{"firstgid": 1, "source": "../../../tilesets/Terrain.tsj"}]
    assert {"name": "units", "type": "string", "value": "imperial"} in level["properties"]
    assert (await client.get("/api/world_sets/B/maps")).json() == []


async def test_the_prop_kinds_in_use_are_listed(client, house, sample_tmj):
    """The editor adds the ones the target lacks; shapes' types aren't kinds."""
    ws = (await client.get("/api/world_sets/A")).json()
    await client.post("/api/world_sets/A", json={**ws, "locationKinds": [KIND]})
    level = (await client.get("/api/world_sets/A/maps/House@1")).json()
    square = [{"x": 0, "y": 0}, {"x": 9, "y": 0}, {"x": 9, "y": 9}]
    level["layers"].append({"id": 9, "name": "Props", "type": "objectgroup", "objects": [
        {"id": 1, "type": "altar", "x": 1, "y": 1, "point": True}, {"id": 2, "type": "chest", "x": 1, "y": 1, "width": 4, "height": 4},
        {"id": 3, "type": "altar", "x": 5, "y": 5, "point": True}, {"id": 4, "type": "house", "x": 0, "y": 0, "polygon": square},
        {"id": 5, "type": "", "x": 0, "y": 0, "point": True}]})
    await client.post("/api/world_sets/A/maps/House@1", json=level)
    check = (await _call(client, "B", check=True)).json()
    assert (check["pointTypes"], check["sourceKinds"]) == (["altar", "chest"], [KIND])


async def test_heights_come_along_under_a_new_name(client, house):
    await _put_heights(client, "A", "House@1", 340)
    source = json.loads((house / "A" / "floorplans" / "House" / "levels" / "1.tmj").read_text(encoding="utf-8"))
    source["properties"] = [*source.get("properties", []), {"name": "heights", "type": "file", "value": "../heights/1.tif"}]
    (house / "A" / "floorplans" / "House" / "levels" / "1.tmj").write_text(json.dumps(source), encoding="utf-8")
    assert (await _call(client, "B", newName="House from A")).json() == {"imported": "House from A"}
    got = [(await client.get(f"/api/world_sets/{ws}/heights/{n}@1")).content for ws, n in [("A", "House"), ("B", "House from A")]]
    assert got[0] == got[1] and got[0]
    level = json.loads((house / "B" / "floorplans" / "House from A" / "levels" / "1.tmj").read_text(encoding="utf-8"))
    assert [p["value"] for p in level["properties"] if p["name"] == "heights"] == ["../heights/1.tif"]
    await _assert_same_house(client, "B", "House from A")


@pytest.mark.parametrize("choice, files, terrain", [
    ("merge", ["Terrain", "Town"], ["Grass", "Sea", "Sand", "Lava"]),
    ("keep_both", ["Terrain", "Terrain (2)", "Town"], ["Grass", "Sea"]),
])
async def test_a_clashing_tileset_is_resolved_once_for_all_levels(client, house, make, sample_tmj, choice, files, terrain):  # noqa: F811
    await make("B", "b_map", _map(sample_tmj, [_tileset("Terrain", [GRASS, SEA])], [1, 2]))
    clash = [t for t in (await _call(client, "B", check=True)).json()["tilesets"] if t["status"] == "conflict"]
    assert [(t["name"], t["canMerge"]) for t in clash] == [("Terrain", True)]
    assert (await _call(client, "B", tilesetChoices={"Terrain": choice})).status_code == 201
    assert sorted(p.stem for p in (house / "B" / "tilesets").glob("*.tsj")) == files
    stored = json.loads((house / "B" / "tilesets" / "Terrain.tsj").read_text(encoding="utf-8"))
    assert [t["type"] for t in stored["tiles"]] == terrain
    await _assert_same_house(client, "B")
    assert await _tile_names(client, "B", "b_map") == ["Grass", "Sea"]


async def test_nothing_is_written_without_a_choice_or_a_free_name(client, house, make, sample_tmj):  # noqa: F811
    await make("B", "b_map", _map(sample_tmj, [_tileset("Terrain", [GRASS, SEA])], [1, 2]))
    before = sorted(house.glob("B/**/*"))
    resp = await _call(client, "B")
    assert resp.status_code == 400 and "Terrain" in resp.json()["detail"]
    assert sorted(house.glob("B/**/*")) == before
    await client.put("/api/world_sets/B/floorplans/House", json={"levels": []})
    assert (await _call(client, "B", check=True)).json()["exists"] is True
    resp = await _call(client, "B", tilesetChoices={"Terrain": "merge"})
    assert resp.status_code == 409 and "floor plan" in resp.json()["detail"]


async def test_a_failure_halfway_leaves_no_plan(client, house, monkeypatch):
    from server import map_import
    copied, real = [], map_import._Import.copy

    def fail_on_the_last(self, name, target_name):
        copied.append(name)
        if len(copied) == 3:
            raise map_import.ImportError_("disk full")
        return real(self, name, target_name)
    monkeypatch.setattr(map_import._Import, "copy", fail_on_the_last)
    assert (await _call(client, "B")).status_code == 400
    assert not (house / "B" / "floorplans" / "House").exists()


async def test_bad_requests(client, house):
    assert (await _call(client, "A", newName="House 2")).status_code == 400  # into its own world set
    assert (await _call(client, "B", plan="Nope")).status_code == 404
    assert (await _call(client, "B", newName="a@1")).status_code == 400
    assert (await client.get("/api/world_sets/A/floorplans/Nope/export")).status_code == 404


async def test_one_plan_as_a_mapset(client, house, make, sample_tmj):  # noqa: F811
    """An exported plan is a world set of its own: it can be imported whole, or into another one."""
    await make("A", "town", _map(sample_tmj, [_tileset("Unused", [SAND])], [1]))
    ws = (await client.get("/api/world_sets/A")).json()
    await client.post("/api/world_sets/A", json={**ws, "locationKinds": [KIND], "generation": {"seed": 1, "featureSizeM": 2}})
    resp = await client.get("/api/world_sets/A/floorplans/House/export")
    assert resp.status_code == 200 and "House.mapset" in resp.headers["content-disposition"]
    with zipfile.ZipFile(io.BytesIO(resp.content)) as zf:
        names = set(zf.namelist())
        manifest = json.loads(zf.read("mapset.json"))
        settings = json.loads(zf.read("House/House.worldset.json"))
    assert names == {"mapset.json", *manifest["files"]} == {"mapset.json", "House/House.worldset.json", *(
        f"House/{p}" for p in ["floorplans/House/House.floorplan.json", *(f"floorplans/House/levels/{z}.tmj" for z in (-1, 0, 1)),
                               "tilesets/Terrain.tsj", "tilesets/Terrain.png", "tilesets/Town.tsj", "tilesets/Town.png"])}
    assert settings["name"] == "House" and settings["nodes"] == [] and settings["units"] == "imperial"
    assert settings["locationKinds"] == [KIND] and "generation" not in settings

    upload = {"file": ("House.mapset", resp.content, "application/zip")}
    staged = (await client.post("/api/mapsets/inspect", files=upload)).json()
    assert (staged["maps"], staged["floorPlans"]) == ([], ["House"])
    assert (await _call(client, "B", source=f"staging:{staged['staging']}")).status_code == 201
    await _assert_same_house(client, "B")
    whole = await client.post("/api/mapsets", files=upload)
    assert whole.json() == {"imported": "House", "maps": [], "floorPlans": ["House"]}
    await _assert_same_house(client, "House")


async def test_exporting_a_plan_with_a_missing_tileset_says_so(client, house):
    (house / "A" / "tilesets" / "Terrain.tsj").unlink()
    resp = await client.get("/api/world_sets/A/floorplans/House/export")
    assert resp.status_code == 400 and "Terrain.tsj" in resp.json()["detail"]


async def test_a_whole_mapset_carries_the_library(client, house):
    package = (await client.get("/api/mapsets/A")).content
    resp = await client.post("/api/mapsets", files={"file": ("A.mapset", package, "application/zip")}, data={"name": "C"})
    assert resp.json()["floorPlans"] == ["House"]
    plans = [(await client.get(f"/api/world_sets/{ws}/floorplans")).json() for ws in "AC"]
    assert plans[0] == plans[1]
    await _assert_same_house(client, "C")
