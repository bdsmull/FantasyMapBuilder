"""
Floor plan library (#86): <ws>/floorplans/<plan>/ holds a manifest and one map per level,
named <plan>@<z> in the map and heights routes.
"""
import array
import json
import sys
from pathlib import Path

import pytest

pytestmark = pytest.mark.asyncio

WS = "/api/world_sets/ws"


@pytest.fixture(autouse=True)
def _world_set(patch_maps_dir):
    return patch_maps_dir


@pytest.fixture
def ws_dir(patch_maps_dir):
    return patch_maps_dir.parent


async def _plan(client, name="House A", **extra):
    r = await client.put(f"{WS}/floorplans/{name}", json={"type": "house", **extra})
    assert r.status_code == 200, r.text
    return r.json()


def _copy_of(plan, object_id=1, **extra):
    """A copy of a floor plan on a map: a polygon object with the plan's name."""
    return {"id": object_id, "name": "", "type": "house", "x": 10, "y": 10, "width": 0, "height": 0, "visible": True,
            "polygon": [{"x": 0, "y": 0}, {"x": 4, "y": 0}, {"x": 4, "y": 4}],
            "properties": [{"name": "floorplan", "type": "string", "value": plan}], **extra}


def _with_objects(tmj, objects):
    return {**tmj, "layers": [*tmj["layers"], {"type": "objectgroup", "id": 99, "name": "Buildings", "visible": True,
                                               "opacity": 1, "objects": objects}]}


async def test_copies_are_counted_by_map_and_follow_a_renamed_plan(client, sample_tmj, ws_dir):
    await _plan(client)
    await _plan(client, "Shop")
    point = {**_copy_of("House A", 4), "point": True}
    del point["polygon"]  # a point with the same property isn't a copy
    await client.post(f"{WS}/maps/town", json=_with_objects(sample_tmj, [_copy_of("House A", 1), _copy_of("Shop", 2), _copy_of("House A", 3), point]))
    await client.post(f"{WS}/maps/village", json=_with_objects(sample_tmj, [_copy_of("House A")]))
    await client.post(f"{WS}/maps/empty", json=sample_tmj)
    assert (await client.get(f"{WS}/floorplan_uses")).json() == {"House A": {"town": 2, "village": 1}, "Shop": {"town": 1}}

    untouched = (ws_dir / "maps" / "empty.tmj").read_text()
    before = (await client.get(f"{WS}/maps/town")).json()
    assert (await client.post(f"{WS}/floorplans/House A/rename", json={"name": "Cottage"})).status_code == 200
    assert (await client.get(f"{WS}/floorplan_uses")).json() == {"Cottage": {"town": 2, "village": 1}, "Shop": {"town": 1}}
    after = (await client.get(f"{WS}/maps/town")).json()
    for o in before["layers"][-1]["objects"]:
        if o.get("polygon") and o["properties"][0]["value"] == "House A":
            o["properties"][0]["value"] = "Cottage"
    assert after == before  # nothing else changed
    assert (ws_dir / "maps" / "empty.tmj").read_text() == untouched


async def test_a_plan_is_copied_with_its_levels(client, sample_tmj, ws_dir):
    await _plan(client)
    await client.post(f"{WS}/maps/House A@0", json=sample_tmj)
    await client.post(f"{WS}/maps/House A@1", json=sample_tmj)
    original = (await client.get(f"{WS}/floorplans/House A")).json()
    r = await client.post(f"{WS}/floorplans/House A/copy", json={"name": "House A 2"})
    assert r.status_code == 200 and r.json() == {**original, "name": "House A 2"}
    folder = ws_dir / "floorplans" / "House A 2"
    assert sorted(p.name for p in folder.iterdir() if p.is_file()) == ["House A 2.floorplan.json"]
    assert (await client.get(f"{WS}/maps/House A 2@1")).status_code == 200
    assert (await client.get(f"{WS}/floorplans/House A")).json() == original
    assert (await client.post(f"{WS}/floorplans/House A/copy", json={"name": "House A 2"})).status_code == 409
    assert (await client.post(f"{WS}/floorplans/House A/copy", json={"name": " "})).status_code == 400
    assert (await client.post(f"{WS}/floorplans/Nowhere/copy", json={"name": "X"})).status_code == 404


async def test_a_new_plan_has_no_levels_until_one_is_saved(client, sample_tmj, ws_dir):
    made = await _plan(client)
    assert made == {"name": "House A", "version": 1, "type": "house", "levels": []}
    r = await client.post(f"{WS}/maps/House A@0", json=sample_tmj)
    assert r.status_code == 200 and r.json()["saved"] == "House A@0"
    assert (ws_dir / "floorplans" / "House A" / "levels" / "0.tmj").is_file()
    await client.post(f"{WS}/maps/House A@-1", json=sample_tmj)
    plan = (await client.get(f"{WS}/floorplans/House A")).json()
    assert plan["levels"] == [{"z": -1}, {"z": 0}]
    # Levels are not maps of the world set
    assert (await client.get(f"{WS}/maps")).json() == []


async def test_a_level_reads_back_as_saved(client, sample_tmj):
    await _plan(client)
    await client.post(f"{WS}/maps/House A@0", json=sample_tmj)
    got = (await client.get(f"{WS}/maps/House A@0")).json()
    assert got["width"] == sample_tmj["width"] and got["layers"][0]["name"] == sample_tmj["layers"][0]["name"]


async def test_a_level_of_a_missing_plan_is_refused(client, sample_tmj):
    assert (await client.post(f"{WS}/maps/Nowhere@0", json=sample_tmj)).status_code == 404
    assert (await client.get(f"{WS}/maps/Nowhere@0")).status_code == 404


async def test_bad_level_names_are_refused(client, sample_tmj, ws_dir):
    await _plan(client)
    for bad in ["House A@x", "House A@1000", "../x@0", "House A@0@1"]:
        r = await client.post(f"{WS}/maps/{bad}", json=sample_tmj)
        assert r.status_code >= 400, (bad, r.status_code)
    assert not (ws_dir / "floorplans" / "House A" / "levels").exists()


async def test_paths_in_a_level_are_relative_to_its_own_folder(client, sample_tmj, ws_dir):
    """Tiled can open a level directly; the editor gets the maps/ form back."""
    await _plan(client)
    tileset = {"firstgid": 1, "name": "Ground", "tilewidth": 32, "tileheight": 32, "tilecount": 1,
               "columns": 1, "tiles": [{"id": 0, "type": "grass"}]}
    body = {**sample_tmj, "tilesets": [tileset],
            "properties": [{"name": "heights", "type": "file", "value": "../heights/House A@0.tif"}]}
    r = await client.post(f"{WS}/maps/House A@0", json=body)
    source = r.json()["tilesets"][0]["source"]
    assert source.startswith("../tilesets/")
    on_disk = json.loads((ws_dir / "floorplans" / "House A" / "levels" / "0.tmj").read_text())
    assert on_disk["tilesets"][0]["source"] == "../../../" + source.removeprefix("../")
    assert (ws_dir / "floorplans" / "House A" / "levels" / on_disk["tilesets"][0]["source"]).resolve().is_file()
    assert on_disk["properties"][0]["value"] == "../heights/0.tif"
    back = (await client.get(f"{WS}/maps/House A@0")).json()
    assert back["tilesets"][0]["name"] == "Ground"  # inlined from the shared file
    assert [p["value"] for p in back["properties"] if p["name"] == "heights"] == ["../heights/House A@0.tif"]


async def test_a_levels_heights_live_in_its_plan(client, sample_tmj, ws_dir):
    await _plan(client)
    await client.post(f"{WS}/maps/House A@1", json=sample_tmj)
    values = array.array("i", range(30))
    if sys.byteorder == "big":
        values.byteswap()
    headers = {"X-Height-Cols": "6", "X-Height-Rows": "5", "Content-Type": "application/octet-stream"}
    r = await client.put(f"{WS}/heights/House A@1", content=values.tobytes() + bytes(30), headers=headers)
    assert r.status_code == 200, r.text
    assert (ws_dir / "floorplans" / "House A" / "heights" / "1.tif").is_file()
    assert not (ws_dir / "heights").exists()
    assert (await client.get(f"{WS}/heights/House A@1")).status_code == 200
    # Deleting the level removes its heights and its entry
    assert (await client.delete(f"{WS}/maps/House A@1")).json() == {"deleted": "House A@1", "moved": {}}
    assert not (ws_dir / "floorplans" / "House A" / "heights" / "1.tif").exists()
    assert (await client.get(f"{WS}/floorplans/House A")).json()["levels"] == []


async def test_the_manifest_keeps_type_and_labels_and_drops_levels_without_maps(client, sample_tmj):
    await _plan(client)
    await client.post(f"{WS}/maps/House A@0", json=sample_tmj)
    r = await client.put(f"{WS}/floorplans/House A", json={
        "type": "shop", "levels": [{"z": 0, "label": " Ground "}, {"z": 3, "label": "Ghost"}],
    })
    got = r.json()
    assert (got["type"], got["levels"]) == ("shop", [{"z": 0, "label": "Ground"}])
    assert "outline" in got  # traced from level 0, kept
    assert (await client.get(f"{WS}/floorplans")).json() == [got]


async def test_levels_keep_their_own_heights_when_levels_move(client, sample_tmj):
    await _plan(client)
    for z in (-1, 0, 1):
        await client.post(f"{WS}/maps/House A@{z}", json=sample_tmj)
    levels = [{"z": -1, "heightM": 2.2, "slabM": -1}, {"z": 0, "heightM": 4.5, "slabM": 0}, {"z": 1, "heightM": 0}]  # 0 is a thickness, not a height
    saved = await _plan(client, levels=levels, storyM=3.2)
    assert saved["levels"] == [{"z": -1, "heightM": 2.2}, {"z": 0, "heightM": 4.5, "slabM": 0}, {"z": 1}]
    assert saved["storyM"] == 3.2
    # Saving a level's map, or deleting another level, keeps them
    await client.post(f"{WS}/maps/House A@0", json=sample_tmj)
    r = await client.delete(f"{WS}/maps/House A@1")
    assert r.status_code in (200, 204)
    assert (await client.get(f"{WS}/floorplans/House A")).json()["levels"] == [{"z": -1, "heightM": 2.2}, {"z": 0, "heightM": 4.5, "slabM": 0}]


async def test_rename_and_delete(client, sample_tmj, ws_dir):
    await _plan(client)
    await _plan(client, "Shop")
    await client.post(f"{WS}/maps/House A@0", json=sample_tmj)
    assert (await client.post(f"{WS}/floorplans/House A/rename", json={"name": "Shop"})).status_code == 409
    r = await client.post(f"{WS}/floorplans/House A/rename", json={"name": "Cottage"})
    assert r.json()["name"] == "Cottage" and r.json()["levels"] == [{"z": 0}]
    folder = ws_dir / "floorplans" / "Cottage"
    assert sorted(p.name for p in folder.iterdir()) == ["Cottage.floorplan.json", "levels"]
    assert (await client.get(f"{WS}/maps/Cottage@0")).status_code == 200
    assert [p["name"] for p in (await client.get(f"{WS}/floorplans")).json()] == ["Cottage", "Shop"]
    assert (await client.delete(f"{WS}/floorplans/Cottage")).status_code == 200
    assert not folder.exists()
    assert (await client.delete(f"{WS}/floorplans/Cottage")).status_code == 404


async def test_a_plan_name_must_be_safe(client):
    assert (await client.put(f"{WS}/floorplans/..", json={})).status_code in (400, 404, 405)
    assert (await client.put(f"{WS}/floorplans/.hidden", json={})).status_code == 400


# ---------------------------------------------------------------------------
# The outline (server/floorplan_outline.py), traced when level 0 is saved
# ---------------------------------------------------------------------------

from server.floorplan_outline import trace_outline  # noqa: E402


def _grid(rows, **extra):
    """A square map from rows of '#' (a tile) and '.' (none), with an empty second layer."""
    width, height = len(rows[0]), len(rows)
    return {
        "orientation": "orthogonal", "width": width, "height": height, "tilewidth": 32, "tileheight": 32,
        "layers": [
            {"type": "tilelayer", "name": "Floor", "width": width, "height": height,
             "data": [1 if ch == "#" else 0 for ch in "".join(rows)]},
            {"type": "tilelayer", "name": "Walls", "visible": False, "width": width, "height": height,
             "data": [0] * (width * height)},
        ],
        **extra,
    }


def _area(ring):
    return sum(ring[i][0] * ring[(i + 1) % len(ring)][1] - ring[(i + 1) % len(ring)][0] * ring[i][1] for i in range(len(ring))) / 2


def test_a_rectangle_is_one_piece_in_meters_from_the_centre():
    pieces = trace_outline(_grid(["####", "####"]), 2)
    assert len(pieces) == 1 and pieces[0]["holes"] == []
    assert sorted(map(tuple, pieces[0]["outer"])) == [(-4, -2), (-4, 2), (4, -2), (4, 2)]
    assert _area(pieces[0]["outer"]) == 32  # counter-clockwise, x east and y north


def test_empty_cells_are_left_out_and_an_l_keeps_its_corner():
    pieces = trace_outline(_grid([".....", ".##..", ".###.", "....."]), 1)
    assert len(pieces) == 1 and len(pieces[0]["outer"]) == 6 and _area(pieces[0]["outer"]) == 5


def test_a_courtyard_is_a_hole_and_an_outbuilding_another_piece():
    pieces = trace_outline(_grid([
        "#####...",
        "#...#.##",
        "#.#.#.##",
        "#...#...",
        "#####...",
    ]), 1)
    assert [_area(p["outer"]) for p in pieces] == [25, 4, 1]  # the building, the outbuilding, the well
    assert [_area(h) for h in pieces[0]["holes"]] == [-9]      # clockwise
    assert pieces[1]["holes"] == [] and pieces[2]["holes"] == []


def test_cells_touching_at_a_corner_are_separate():
    pieces = trace_outline(_grid(["#.", ".#"]), 1)
    assert [_area(p["outer"]) for p in pieces] == [1, 1]


def test_hidden_layers_count_and_empty_maps_have_none():
    m = _grid(["..", ".."])
    assert trace_outline(m, 1) == []
    m["layers"][1]["data"][0] = 7
    assert len(trace_outline(m, 1)) == 1
    assert trace_outline({**_grid(["##"]), "orientation": "isometric"}, 1) == []


@pytest.mark.parametrize("hexes", [
    {"tilewidth": 80, "tileheight": 70, "staggeraxis": "x", "staggerindex": "odd"},
    {"tilewidth": 80, "tileheight": 70, "staggeraxis": "x", "staggerindex": "even"},
    {"tilewidth": 70, "tileheight": 80, "staggeraxis": "y", "staggerindex": "odd"},
    {"tilewidth": 70, "tileheight": 80, "staggeraxis": "y", "staggerindex": "even"},
])
def test_a_hex_outline_runs_along_the_hexes(hexes):
    def trace(rows, size=2):
        return trace_outline({**_grid(rows), "orientation": "hexagonal", "hexsidelength": 40, **hexes}, size)

    [one] = trace(["...", ".#.", "..."])
    assert len(one["outer"]) == 6 and one["holes"] == []
    cell = _area(one["outer"])
    assert cell == pytest.approx(4, rel=0.02)  # as much floor as a square cell of that size
    # A ring of cells round an empty one, however the columns or rows are shifted: a hole; then one apart
    rows = [".###...", ".####..", ".####..", ".###...", ".......", ".....#."]
    filled = sum(r.count("#") for r in rows)
    holed = [r if i != 2 else r[:2] + "." + r[3:] for i, r in enumerate(rows)]
    pieces = trace(holed)
    assert [len(p["holes"]) for p in pieces] == [1, 0]
    assert [len(h) for h in pieces[0]["holes"]] == [6] and len(pieces[1]["outer"]) == 6
    rings = [r for p in pieces for r in (p["outer"], *p["holes"])]
    assert _area(pieces[0]["outer"]) > 0 > _area(pieces[0]["holes"][0])
    assert sum(map(_area, rings)) == pytest.approx((filled - 1) * cell, rel=1e-3)


async def test_saving_level_0_traces_the_outline_and_other_levels_dont(client):
    await _plan(client)
    level0 = _grid(["....", ".##.", ".##."], scale="battle")  # battle scale: 2 m cells
    level0.update({"nextlayerid": 3, "nextobjectid": 1, "tilesets": []})
    await client.post(f"{WS}/maps/House A@0", json=level0)
    outline = (await client.get(f"{WS}/floorplans/House A")).json()["outline"]
    assert sorted(map(tuple, outline[0]["outer"])) == [(-2, -3), (-2, 1), (2, -3), (2, 1)]
    await client.post(f"{WS}/maps/House A@1", json=_grid(["####"] * 3, nextlayerid=3, nextobjectid=1, tilesets=[]))
    assert (await client.get(f"{WS}/floorplans/House A")).json()["outline"] == outline
    # A PUT can't replace it
    r = await client.put(f"{WS}/floorplans/House A", json={"type": "house", "outline": [], "levels": [{"z": 0}]})
    assert r.json()["outline"] == outline


# ---------------------------------------------------------------------------
# Adding a level next to another
# ---------------------------------------------------------------------------

from server.floorplans import closed_up, insertion  # noqa: E402


@pytest.mark.parametrize("zs,next_to,side,new,moved", [
    ([0], 0, "above", 1, {}),
    ([0], 0, "below", -1, {}),
    ([0, 1, 2], 0, "above", 1, {1: 2, 2: 3}),      # between ground and first floor
    ([0, 1, 2], 2, "below", 2, {2: 3}),            # between first and second floor
    ([-2, -1, 0], -1, "above", -1, {-1: -2, -2: -3}),  # between ground and the cellar
    ([-2, -1, 0], -2, "below", -3, {}),            # under the lowest
    ([-1, 0, 1], 0, "below", -1, {-1: -2}),
    # Gaps (from before deleting closed them) close: no level is pushed across one
    ([-3, -1, 0, 2], -1, "below", -2, {2: 1}),
    ([0, 2, 5], 0, "above", 1, {5: 3}),
    ([0, 2, 5], 2, "above", 2, {2: 1, 5: 3}),
])
def test_where_a_new_level_goes(zs, next_to, side, new, moved):
    assert insertion(zs, next_to, side) == (new, moved)


async def _level(client, z, rows, **props):
    body = _grid(rows, nextlayerid=4, nextobjectid=2, tilesets=[])
    body["layers"].append({"type": "objectgroup", "name": "Props", "objects": [
        {"id": 1, "name": "", "type": "chest", "x": 0, "y": 0, "width": 0, "height": 0, "point": True}]})
    if props.get("heights"):
        body["properties"] = [{"name": "heights", "type": "file", "value": f"../heights/House A@{z}.tif"}]
    r = await client.post(f"{WS}/maps/House A@{z}", json=body)
    assert r.status_code == 200, r.text


async def test_a_level_between_others_moves_the_far_ones_with_their_heights_and_labels(client, ws_dir):
    await _plan(client)
    await _level(client, 0, ["##"])
    await _level(client, 1, ["#."], heights=True)
    await _level(client, 2, [".#"])
    folder = ws_dir / "floorplans" / "House A"
    (folder / "heights").mkdir()
    (folder / "heights" / "1.tif").write_bytes(b"one")
    await client.put(f"{WS}/floorplans/House A", json={"levels": [{"z": 0, "label": "Ground"}, {"z": 1, "label": "Hall", "heightM": 4, "slabM": 0.5}, {"z": 2, "label": "Attic"}]})

    r = await client.post(f"{WS}/floorplans/House A/levels", json={"nextTo": 0, "side": "above"})
    assert r.status_code == 200, r.text
    got = r.json()
    assert (got["z"], got["moved"]) == (1, {"1": 2, "2": 3})
    assert got["plan"]["levels"] == [{"z": 0, "label": "Ground"}, {"z": 1}, {"z": 2, "label": "Hall", "heightM": 4, "slabM": 0.5}, {"z": 3, "label": "Attic"}]
    # The old first floor is level 2 now, heights and all
    hall = (await client.get(f"{WS}/maps/House A@2")).json()
    assert hall["layers"][0]["data"] == [1, 0]
    assert [p["value"] for p in hall["properties"] if p["name"] == "heights"] == ["../heights/House A@2.tif"]
    assert (folder / "heights" / "2.tif").read_bytes() == b"one" and not (folder / "heights" / "1.tif").exists()
    assert (await client.get(f"{WS}/maps/House A@3")).json()["layers"][0]["data"] == [0, 1]
    # The new level starts from the terrain below it (the ground floor), without objects or heights
    new = (await client.get(f"{WS}/maps/House A@1")).json()
    assert new["layers"][0]["data"] == [1, 1]
    assert new["layers"][2]["objects"] == [] and not any(p["name"] == "heights" for p in new.get("properties") or [])


async def test_a_level_under_the_lowest_starts_from_the_one_above(client):
    await _plan(client)
    await _level(client, 0, ["##"])
    await _level(client, -1, ["#."])
    r = await client.post(f"{WS}/floorplans/House A/levels", json={"nextTo": -1, "side": "below"})
    assert (r.json()["z"], r.json()["moved"]) == (-2, {})
    assert (await client.get(f"{WS}/maps/House A@-2")).json()["layers"][0]["data"] == [1, 0]


async def test_adding_next_to_a_missing_level_is_refused(client):
    await _plan(client)
    await _level(client, 0, ["#"])
    assert (await client.post(f"{WS}/floorplans/House A/levels", json={"nextTo": 4, "side": "above"})).status_code == 404
    assert (await client.post(f"{WS}/floorplans/House A/levels", json={"nextTo": 0, "side": "sideways"})).status_code == 400


# ---------------------------------------------------------------------------
# Deleting a level closes the gap
# ---------------------------------------------------------------------------

@pytest.mark.parametrize("zs,moved", [
    ([0, 1, 2], {0: 0, 1: 1, 2: 2}),
    ([0, 2, 3], {0: 0, 2: 1, 3: 2}),
    ([-3, -1, 0, 2], {-3: -2, -1: -1, 0: 0, 2: 1}),
    ([], {}),
])
def test_levels_number_without_gaps(zs, moved):
    assert closed_up(zs) == moved


async def test_deleting_a_level_moves_the_ones_beyond_it_towards_the_ground(client, ws_dir):
    await _plan(client)
    for z, rows in [(-1, ["##"]), (0, ["##"]), (1, ["#."]), (2, [".#"]), (3, [".."])]:
        await _level(client, z, rows, heights=z == 2)
    folder = ws_dir / "floorplans" / "House A"
    (folder / "heights").mkdir()
    for name in ("1.tif", "2.tif", "2.mask.png"):
        (folder / "heights" / name).write_bytes(name.encode())
    await client.put(f"{WS}/floorplans/House A", json={"levels": [
        {"z": -1, "label": "Cellar"}, {"z": 0}, {"z": 1, "label": "Hall"}, {"z": 2, "label": "Attic"}, {"z": 3}]})

    r = await client.delete(f"{WS}/maps/House A@1")
    assert r.json() == {"deleted": "House A@1", "moved": {"2": 1, "3": 2}}
    assert (await client.get(f"{WS}/floorplans/House A")).json()["levels"] == [
        {"z": -1, "label": "Cellar"}, {"z": 0}, {"z": 1, "label": "Attic"}, {"z": 2}]
    assert sorted(p.name for p in (folder / "levels").iterdir()) == ["-1.tmj", "0.tmj", "1.tmj", "2.tmj"]
    # The attic moved with its map, objects and heights
    attic = (await client.get(f"{WS}/maps/House A@1")).json()
    assert attic["layers"][0]["data"] == [0, 1] and len(attic["layers"][2]["objects"]) == 1
    assert [p["value"] for p in attic["properties"] if p["name"] == "heights"] == ["../heights/House A@1.tif"]
    assert {p.name: p.read_bytes() for p in (folder / "heights").iterdir()} == {"1.tif": b"2.tif", "1.mask.png": b"2.mask.png"}


async def test_deleting_below_the_ground_moves_the_lower_ones_up(client):
    await _plan(client)
    for z in (0, 1, -1, -2):
        await _level(client, z, ["##"])
    r = await client.delete(f"{WS}/maps/House A@-1")
    assert r.json()["moved"] == {"-2": -1}
    assert [lv["z"] for lv in (await client.get(f"{WS}/floorplans/House A")).json()["levels"]] == [-1, 0, 1]


@pytest.mark.parametrize("name, cell", [("Great Hall", 2), ("Hex Keep", 1.5)])
def test_the_shared_test_worlds_outlines_are_the_ones_the_server_traces(name, cell):
    """clients/conformance has plans for the client libraries: their manifests match their level 0."""
    plan = Path(__file__).parents[2] / "clients" / "conformance" / "Conformance" / "floorplans" / name
    level = json.loads((plan / "levels" / "0.tmj").read_text(encoding="utf-8"))
    manifest = json.loads((plan / f"{name}.floorplan.json").read_text(encoding="utf-8"))
    assert trace_outline(level, cell) == manifest["outline"]
