"""
Floor plans and their copies against the shared test suite
(clients/conformance/expected_floorplans.json, written by the editor's reference implementation).
"""
import json
from pathlib import Path

import pytest

from worldset_coords import WorldSet, level_name

CONFORMANCE = Path(__file__).resolve().parents[2] / "conformance"
EXPECTED = json.loads((CONFORMANCE / "expected_floorplans.json").read_text(encoding="utf-8"))
TOL = 1e-6


@pytest.fixture(scope="module")
def ws() -> WorldSet:
    return WorldSet.load(CONFORMANCE / "Conformance")


def _pair(got, want):
    assert (got is None) == (want is None)
    if want is not None:
        assert got == pytest.approx(want, abs=TOL)


def _by_id(ws, name):
    return {c.id: c for c in ws.copies(name)}


def test_the_library(ws):
    assert ws.floor_plans == sorted(p["name"] for p in EXPECTED["plans"])
    for want in EXPECTED["plans"]:
        plan = ws.floor_plan(want["name"])
        assert plan.storey == want["storey"]
        assert [[z, plan.heights[z], plan.floors[z]] for z in plan.levels] == want["heights"]
        assert (plan.name, plan.type, [[z, label] for z, label in plan.levels.items()]) == (want["name"], want["type"], want["levels"])
        assert [{"outer": [list(p) for p in piece.outer], "holes": [[list(p) for p in h] for h in piece.holes]}
                for piece in plan.outline] == want["outline"]
    assert ws.floor_plan("No Such Plan") is None


def test_a_world_set_without_floor_plans(ws, tmp_path):
    assert WorldSet(tmp_path, ws.data).floor_plans == []
    assert ws.copies("world") == [] and ws.copies("no-such-map") == [] and ws.copies_at("world", 0, 0) == []


@pytest.mark.parametrize("want", EXPECTED["levels"], ids=lambda l: l["name"])
def test_levels(ws, want):
    name = want["name"]
    for c in want["cells"]:
        _pair(ws.cell_to_plan(name, *c["cell"]), c["plan"])
    for s in want["spots"]:
        _pair(ws.plan_to_pixel(name, *s["plan"]), s["pixel"])
        _pair(ws.pixel_to_plan(name, *s["pixel"]), s["plan"])
        assert ws.plan_to_cell(name, *s["plan"]) == (tuple(s["cell"]) if s["cell"] else None)


def test_a_level_is_a_map_without_a_place(ws):
    assert level_name("Great Hall", -1) == "Great Hall@-1"
    assert ws.cell_size("Great Hall@1") == 1
    assert ws.frame("Great Hall@0") is None
    assert [l.world for l in ws.locations("Great Hall@0")] == [None] * 6
    assert ws.map_data("Great Hall@7") is None and ws.cell_to_plan("Great Hall@7", 0, 0) is None


@pytest.mark.parametrize("name", sorted(EXPECTED["copies"]))
def test_copies(ws, name):
    got = ws.copies(name)
    assert [c.id for c in got] == [c["id"] for c in EXPECTED["copies"][name]]
    for g, w in zip(got, EXPECTED["copies"][name]):
        assert (g.map, g.layer, g.name, g.plan, g.mirror, g.seed, g.properties) == (
            name, w["layer"], w["name"], w["plan"], w["mirror"], w["seed"], w["properties"])
        assert g.rotation == pytest.approx(w["rotation"], abs=TOL)
        _pair((g.x, g.y), w["pixel"])
        _pair(g.world, w["world"])
        _pair(ws.ground_point(g), w["groundPoint"])
        for s in w["spots"]:
            _pair(ws.plan_to_world(g, *s["plan"]), s["world"])
            if s["world"]:
                _pair(ws.world_to_plan(g, *s["world"]), s["plan"])


def test_copies_at(ws):
    for case in EXPECTED["copiesAt"]:
        got = ws.copies_at(case["map"], *case["world"]) if case["copies"] is not None else []
        want = case["copies"] or []
        assert [h.copy.id for h in got] == [h["id"] for h in want], case
        for g, w in zip(got, want):
            _pair(g.plan_point, w["plan"])


def test_a_copy_on_an_unplaced_map(ws):
    copy = ws.copies("vault")[0]
    assert copy.world is None and ws.plan_to_world(copy, 1, 1) is None and ws.world_to_plan(copy, 1, 1) is None
    assert ws.copies_at("vault", 0, 0) == []
    assert ws.place_locations(copy, ws.locations("Great Hall@0"))[0].world is None


def test_locations_in_a_copy(ws):
    for case in EXPECTED["locations"]:
        copy = _by_id(ws, case["map"])[case["copy"]]
        placed = ws.place_locations(copy, ws.locations(case["level"]))
        assert [l.id for l in placed] == [l["id"] for l in case["locations"]]
        for g, w in zip(placed, case["locations"]):
            _pair(g.world, w["world"])
            assert abs((g.facing - w["facing"] + 180) % 360 - 180) <= TOL
        assert [l.id for l in ws.choose_locations(case["level"], copy.seed)] == case["used"]
