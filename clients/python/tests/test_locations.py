"""
Prop locations and the default chooser against the shared test suite
(clients/conformance/expected_locations.json, written by the editor's reference implementation).
"""
import json
from pathlib import Path

import pytest

from worldset_coords import (
    DEFAULT_GROUP_RULE, GroupRule, LocationRoller, WorldSet, choose_among, fnv1a32, location_random,
)

CONFORMANCE = Path(__file__).resolve().parents[2] / "conformance"
EXPECTED = json.loads((CONFORMANCE / "expected_locations.json").read_text(encoding="utf-8"))
TOL = 1e-6


@pytest.fixture(scope="module")
def ws() -> WorldSet:
    return WorldSet.load(CONFORMANCE / "Conformance")


def _pair(got, want):
    if want is None:
        assert got is None
    else:
        assert got is not None
        assert got[0] == pytest.approx(want[0], abs=TOL)
        assert got[1] == pytest.approx(want[1], abs=TOL)


def test_hash_and_random_numbers():
    for case in EXPECTED["hashes"]:
        assert fnv1a32(case["text"]) == case["fnv1a32"]
    for case in EXPECTED["draws"]:
        rnd = location_random(case["seed"], case["map"])
        assert [rnd.next() for _ in case["values"]] == case["values"]  # exactly


def test_location_kinds_are_the_world_sets_own(ws):
    assert ws.location_kinds() is None  # it uses the built-in kinds
    own = WorldSet(ws.folder, {**ws.data, "locationKinds": [{"id": "altar", "name": "Altar", "icon": "A", "color": "#fff"}]})
    assert [k["id"] for k in own.location_kinds()] == ["altar"]


@pytest.mark.parametrize("name", sorted(EXPECTED["maps"]))
def test_locations(ws, name):
    want = EXPECTED["maps"][name]
    assert ws.pixels_per_meter(name) == pytest.approx(want["pixelsPerMeter"], abs=TOL)
    got = ws.locations(name)
    assert [l.id for l in got] == [l["id"] for l in want["locations"]]
    for g, w in zip(got, want["locations"]):
        assert (g.map, g.layer, g.name, g.kind, g.group, g.properties) == (name, w["layer"], w["name"], w["kind"], w["group"], w["properties"])
        _pair((g.x, g.y), w["pixel"])
        _pair(g.world, w["world"])
        _pair(g.footprint, w["footprint"])
        assert g.facing == pytest.approx(w["facing"], abs=TOL)
        assert g.chance == pytest.approx(w["chance"], abs=1e-12)


@pytest.mark.parametrize("name", sorted(EXPECTED["maps"]))
def test_group_rules(ws, name):
    want = EXPECTED["maps"][name]["groupRules"]
    assert ws.group_rules(name) == {g: GroupRule(**r) for g, r in want.items()}


@pytest.mark.parametrize("name", sorted(EXPECTED["maps"]))
def test_choices(ws, name):
    for case in EXPECTED["maps"][name]["choices"]:
        assert [l.id for l in ws.choose_locations(name, case["seed"])] == case["used"], case["seed"]


def test_a_number_seed_is_its_digits(ws):
    assert ws.choose_locations("cellar", 42) == ws.choose_locations("cellar", "42")


def test_the_chooser_takes_any_list(ws):
    # A game can filter or add locations first: the rules apply to what it passes
    locs = [l for l in ws.locations("cellar") if l.group == "Patrons"]
    used = choose_among(locs, {}, "x", "cellar")
    assert len(used) == 1 and DEFAULT_GROUP_RULE == GroupRule(1, 1)
    assert choose_among(locs, {"Patrons": GroupRule(2, 3)}, "x", "cellar") != []
    assert len(choose_among(locs, {"Patrons": GroupRule(5, 9)}, "x", "cellar")) == 3  # capped at what there is
    assert len(choose_among(locs, {"Patrons": GroupRule(together=1)}, "x", "cellar")) == 3  # all together…
    assert choose_among(locs, {"Patrons": GroupRule(together=0)}, "x", "cellar") == []  # …or none


def test_a_group_rule_is_one_kind_or_the_other():
    # An all-together rule has no min and max to mistake for "exactly one"
    assert (GroupRule(together=0.5).min, GroupRule(together=0.5).max) == (None, None)
    for args in ({}, {"min": 5}, {"max": 1}, {"min": 1, "max": 1, "together": 0.5}):
        with pytest.raises(ValueError):
            GroupRule(**args)


def test_maps_without_locations(ws):
    assert ws.locations("world") == []
    assert ws.choose_locations("world", 1) == []
    assert ws.locations("no-such-map") == []


def test_rolls(ws):
    for case in EXPECTED["rolls"]:
        roller = ws.location_roller(case["seed"])
        got = [[l.id for l in roller.choose_locations(case["map"])] for _ in case["rolls"]]
        assert got == case["rolls"], (case["seed"], case["map"])


def test_a_rollers_first_roll_and_other_maps(ws):
    alone, mixed = ws.location_roller("tavern"), ws.location_roller("tavern")
    rolls = [alone.choose_locations("cellar") for _ in range(4)]
    assert rolls[0] == ws.choose_locations("cellar", "tavern")
    interleaved = []
    for _ in range(4):
        mixed.choose_locations("province")
        interleaved.append(mixed.choose_locations("cellar"))
    assert interleaved == rolls  # each map has its own numbers


def test_a_roller_on_your_own_list(ws):
    roller = LocationRoller("x")
    patrons = [l for l in ws.locations("cellar") if l.group == "Patrons"]
    picks = [roller.choose_among(patrons, {}, "cellar")[0].id for _ in range(12)]
    assert len(set(picks)) > 1  # different patrons on different rolls
    with pytest.raises(ValueError):
        roller.choose_locations("cellar")  # no world set
