"""
Floor plans (#86): a library of buildings in the world set, placed on maps as copies.

On disk::

    <world set>/floorplans/<plan>/<plan>.floorplan.json   manifest
    <world set>/floorplans/<plan>/levels/<z>.tmj           one map per level (0 = ground)
    <world set>/floorplans/<plan>/heights/<z>.tif          a level's heights (and .mask.png)

The editor and the API name a level ``<plan>@<z>`` (``House A@0``, ``House A@-1``) wherever
they name a map: ``@`` never appears in a map name, so the map and heights routes serve
levels too. A level map's file references are relative to its own folder (tilesets are
``../../../tilesets/…``, heights ``../heights/<z>.tif``), so Tiled opens it directly; the
server rewrites them to the maps/ form the editor uses (``../tilesets/…``,
``../heights/<plan>@<z>.tif``) when reading, and back when writing.

Manifest::

    {"name": "House A", "type": "house", "version": 1,
     "levels": [{"z": 0, "label": "Ground", "heightM": 4.5}, {"z": 1, "slabM": 0.5}],
     "outline": [{"outer": [[x, y], …], "holes": [[[x, y], …]]}]}

The server keeps ``levels`` (a level is added when its map is first saved, removed when it's
deleted; levels are numbered without gaps, so the ones beyond it then move towards 0) and
``outline``: level 0's filled cells, in meters from the centre of level 0, x east
and y north, traced whenever level 0 is saved (server/floorplan_outline.py).
"""

from __future__ import annotations

import json
import math
import re
import shutil
from pathlib import Path
from typing import Any, Iterator, Optional

from fastapi import HTTPException

from server import data_dir as dd
from server.floorplan_outline import meters_per_cell, trace_outline

FLOORPLANS_DIR = "floorplans"
LEVELS_DIR = "levels"
MANIFEST_SUFFIX = ".floorplan.json"
LEVEL_SEP = "@"
_FORMAT_VERSION = 1
_LEVEL_RE = re.compile(r"^(.+)@(-?\d{1,3})$")
_Z_RANGE = range(-99, 100)

# Relative paths in a level map, against the same paths in a map in maps/
_TILESETS_FROM_MAPS = "../tilesets/"
_TILESETS_FROM_LEVEL = "../../../tilesets/"
_HEIGHTS_PROPERTY = "heights"

# On a map's polygon object: the plan it's a copy of
_COPY_PROPERTY = "floorplan"


def split_level(name: str) -> Optional[tuple[str, int]]:
    """``(plan, z)`` for a level's name (``House A@0``), or None for a map's name."""
    if LEVEL_SEP not in name:
        return None
    m = _LEVEL_RE.match(name)
    if not m or int(m.group(2)) not in _Z_RANGE:
        raise HTTPException(status_code=400, detail=f"Invalid floor plan level '{name}'")
    return dd.check_name(m.group(1), "floor plan"), int(m.group(2))


def level_name(plan: str, z: int) -> str:
    """A level's name, as the editor and the API use it."""
    return f"{plan}{LEVEL_SEP}{z}"


def plans_dir(world_set_dir: Path) -> Path:
    """The world set's floorplans/ folder (may not exist)."""
    return world_set_dir / FLOORPLANS_DIR


def plan_dir(world_set_dir: Path, plan: str) -> Path:
    """A floor plan's folder (may not exist)."""
    return plans_dir(world_set_dir) / dd.check_name(plan, "floor plan")


def manifest_path(world_set_dir: Path, plan: str) -> Path:
    folder = plan_dir(world_set_dir, plan)
    return folder / f"{folder.name}{MANIFEST_SUFFIX}"


def map_file(world_set_dir: Path, name: str) -> Path:
    """The .tmj file of a map (``maps/<name>.tmj``) or of a floor plan level."""
    level = split_level(name.removesuffix(".tmj"))
    if level is None:
        return world_set_dir / "maps" / f"{dd.check_name(name.removesuffix('.tmj'), 'map')}.tmj"
    plan, z = level
    return plan_dir(world_set_dir, plan) / LEVELS_DIR / f"{z}.tmj"


def heights_base(world_set_dir: Path, name: str) -> Path:
    """Where a map's heights go, without extension: ``heights/<map>`` or a level's ``heights/<z>``."""
    level = split_level(name)
    if level is None:
        return world_set_dir / "heights" / dd.check_name(name, "map")
    plan, z = level
    return plan_dir(world_set_dir, plan) / "heights" / str(z)


# ---------------------------------------------------------------------------
# Relative paths in a level map
# ---------------------------------------------------------------------------

def _rewrite(map_data: dict, name: str, tilesets: tuple[str, str], heights: tuple[str, str]) -> dict:
    out = dict(map_data)
    out["tilesets"] = [
        {**t, "source": tilesets[1] + t["source"][len(tilesets[0]):]}
        if isinstance(t, dict) and isinstance(t.get("source"), str) and t["source"].startswith(tilesets[0]) else t
        for t in map_data.get("tilesets") or []
    ]
    props = map_data.get("properties")
    if isinstance(props, list):
        out["properties"] = [
            {**p, "value": heights[1]} if isinstance(p, dict) and p.get("name") == _HEIGHTS_PROPERTY and p.get("value") == heights[0] else p
            for p in props
        ]
    return out


def level_to_disk(map_data: dict, name: str) -> dict:
    """A level map as the editor saves it, with paths made relative to the level's own folder."""
    level = split_level(name)
    if level is None:
        return map_data
    return _rewrite(map_data, name, (_TILESETS_FROM_MAPS, _TILESETS_FROM_LEVEL),
                    (f"../heights/{name}.tif", f"../heights/{level[1]}.tif"))


def level_from_disk(map_data: dict, name: str) -> dict:
    """A level map as stored, with paths in the maps/ form the editor uses."""
    level = split_level(name)
    if level is None:
        return map_data
    return _rewrite(map_data, name, (_TILESETS_FROM_LEVEL, _TILESETS_FROM_MAPS),
                    (f"../heights/{level[1]}.tif", f"../heights/{name}.tif"))


# ---------------------------------------------------------------------------
# Manifests
# ---------------------------------------------------------------------------

def _clean_levels(levels: Any) -> list[dict]:
    out: dict[int, dict] = {}
    for lv in levels if isinstance(levels, list) else []:
        if isinstance(lv, dict) and isinstance(lv.get("z"), int) and lv["z"] in _Z_RANGE:
            entry: dict = {"z": lv["z"]}
            if isinstance(lv.get("label"), str) and lv["label"].strip():
                entry["label"] = lv["label"].strip()
            height = lv.get("heightM")
            if isinstance(height, (int, float)) and not isinstance(height, bool) and 0 < height < math.inf:
                entry["heightM"] = height
            slab = lv.get("slabM")
            if isinstance(slab, (int, float)) and not isinstance(slab, bool) and 0 <= slab < math.inf:
                entry["slabM"] = slab
            out[lv["z"]] = entry
    return [out[z] for z in sorted(out)]


def read_manifest(world_set_dir: Path, plan: str) -> Optional[dict]:
    """A floor plan's manifest, or None if there's no such plan."""
    path = manifest_path(world_set_dir, plan)
    try:
        data = json.loads(path.read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return None
    if not isinstance(data, dict):
        return None
    data["name"] = plan_dir(world_set_dir, plan).name
    data["levels"] = _clean_levels(data.get("levels"))
    return data


def existing_manifest(world_set_dir: Path, plan: str) -> dict:
    data = read_manifest(world_set_dir, plan)
    if data is None:
        raise HTTPException(status_code=404, detail=f"Floor plan '{plan}' not found")
    return data


def write_manifest(world_set_dir: Path, plan: str, data: dict) -> dict:
    """Store a manifest (creating the plan's folder). Levels are tidied; returns what was written."""
    clean = {k: v for k, v in data.items() if k not in ("name", "levels", "version")}
    out = {"name": plan_dir(world_set_dir, plan).name, "version": _FORMAT_VERSION, **clean,
           "levels": _clean_levels(data.get("levels"))}
    path = manifest_path(world_set_dir, plan)
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(out, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
    return out


def list_plans(world_set_dir: Path) -> list[dict]:
    """Every floor plan's manifest, by name."""
    folder = plans_dir(world_set_dir)
    if not folder.is_dir():
        return []
    plans = []
    for sub in sorted(folder.iterdir(), key=lambda p: p.name.lower()):
        if sub.is_dir() and not sub.name.startswith("."):
            data = read_manifest(world_set_dir, sub.name)
            if data is not None:
                plans.append(data)
    return plans


def note_level_saved(world_set_dir: Path, name: str, map_data: dict) -> None:
    """
    After a level's map is saved: list the level in its plan's manifest, and when it's level 0
    trace the plan's outline from it (``map_data``, as saved: with its cell size stamped).
    """
    level = split_level(name)
    if level is None:
        return
    plan, z = level
    data = existing_manifest(world_set_dir, plan)
    if not any(lv["z"] == z for lv in data["levels"]):
        data = {**data, "levels": [*data["levels"], {"z": z}]}
    if z == 0:
        data = {**data, "outline": trace_outline(map_data, meters_per_cell(map_data))}
    write_manifest(world_set_dir, plan, data)


def note_level_deleted(world_set_dir: Path, name: str) -> dict[int, int]:
    """
    After a level's map is deleted: drop it from the manifest, and move the levels beyond it
    a step towards the ground, so there's no gap. Returns ``{old z: new z}`` for those that moved.
    """
    level = split_level(name)
    if level is None:
        return {}
    plan, z = level
    data = read_manifest(world_set_dir, plan)
    if data is None:
        return {}
    data = write_manifest(world_set_dir, plan, {**data, "levels": [lv for lv in data["levels"] if lv["z"] != z]})
    moves = {old: new for old, new in closed_up([lv["z"] for lv in data["levels"]]).items() if old != new}
    if moves:
        move_levels(world_set_dir, plan, moves)
    return moves


def delete_plan(world_set_dir: Path, plan: str) -> None:
    existing_manifest(world_set_dir, plan)
    shutil.rmtree(plan_dir(world_set_dir, plan))


def rename_plan(world_set_dir: Path, plan: str, new_name: str) -> dict:
    """Rename a plan: its folder and manifest. Its levels keep their files; its copies on maps follow."""
    data = existing_manifest(world_set_dir, plan)
    old_dir, new_dir = plan_dir(world_set_dir, plan), plan_dir(world_set_dir, new_name)
    if new_dir.exists() and new_dir.resolve() != old_dir.resolve():
        raise HTTPException(status_code=409, detail=f"Floor plan '{new_name}' already exists")
    old_manifest = manifest_path(world_set_dir, plan)
    old_dir.rename(new_dir)
    moved = new_dir / old_manifest.name
    if moved.exists():
        moved.unlink()
    out = write_manifest(world_set_dir, new_name, data)
    rename_copies(world_set_dir, old_dir.name, out["name"])
    return out


def copy_plan(world_set_dir: Path, plan: str, new_name: str) -> dict:
    """Copy a plan, with its levels and heights, under a new name; returns the new manifest."""
    data = existing_manifest(world_set_dir, plan)
    new_dir = plan_dir(world_set_dir, new_name)
    if new_dir.exists():
        raise HTTPException(status_code=409, detail=f"Floor plan '{new_name}' already exists")
    shutil.copytree(plan_dir(world_set_dir, plan), new_dir,
                    ignore=shutil.ignore_patterns(f"*{MANIFEST_SUFFIX}"))
    return write_manifest(world_set_dir, new_name, data)


# ---------------------------------------------------------------------------
# Copies on maps: polygon objects with a ``floorplan`` property (the plan's name)
# ---------------------------------------------------------------------------

def copy_properties(map_data: Any) -> list[dict]:
    """The ``floorplan`` property (in the data) of each copy on a map."""
    return [
        p
        for layer in (map_data.get("layers") or [] if isinstance(map_data, dict) else [])
        if isinstance(layer, dict) and layer.get("type") == "objectgroup"
        for o in layer.get("objects") or [] if isinstance(o, dict) and len(o.get("polygon") or []) >= 3
        for p in o.get("properties") or []
        if isinstance(p, dict) and p.get("name") == _COPY_PROPERTY and isinstance(p.get("value"), str) and p["value"].strip()
    ]


def _maps_with_copies(world_set_dir: Path) -> Iterator[tuple[Path, dict, list[dict]]]:
    """Each map with copies on it: its file, its data and the copies' ``floorplan`` properties (in the data)."""
    for path in sorted((world_set_dir / "maps").glob("*.tmj")):
        try:
            text = path.read_text(encoding="utf-8")
            if f'"{_COPY_PROPERTY}"' not in text:  # most maps have none: no need to parse them
                continue
            data = json.loads(text)
        except (OSError, ValueError):
            continue
        found = copy_properties(data)
        if found:
            yield path, data, found


def count_copies(world_set_dir: Path) -> dict[str, dict[str, int]]:
    """Copies of each plan on the saved maps: ``{plan: {map: count}}``."""
    out: dict[str, dict[str, int]] = {}
    for path, _, found in _maps_with_copies(world_set_dir):
        for p in found:
            maps = out.setdefault(p["value"], {})
            maps[path.stem] = maps.get(path.stem, 0) + 1
    return out


def rename_copies(world_set_dir: Path, old: str, new: str) -> None:
    """Make every copy of plan ``old`` on the saved maps a copy of ``new``."""
    from server.api.maps import format_tmj  # local import: avoids an import cycle

    for path, data, found in _maps_with_copies(world_set_dir):
        mine = [p for p in found if p["value"] == old]
        if mine:
            for p in mine:
                p["value"] = new
            path.write_text(format_tmj(data), encoding="utf-8")


# ---------------------------------------------------------------------------
# Numbering levels
# ---------------------------------------------------------------------------

def closed_up(zs: list[int]) -> dict[int, int]:
    """
    ``{old z: new z}`` for numbering levels without gaps: 0 stays the ground, the levels above
    it count 1, 2, … and those below -1, -2, …, in the same order.
    """
    above = sorted(z for z in zs if z > 0)
    below = sorted((z for z in zs if z < 0), reverse=True)
    return {z: z for z in zs if z == 0} | {z: i for i, z in enumerate(above, 1)} | {z: -i for i, z in enumerate(below, 1)}


def insertion(zs: list[int], next_to: int, side: str) -> tuple[int, dict[int, int]]:
    """
    Where a level added ``side`` ("above" / "below") of level ``next_to`` goes: ``(its z,
    {old z: new z} for the levels that move)``. Level 0 stays the ground, so the levels beyond
    the new one, away from 0, move one step further out. Any gaps in ``zs`` close.
    """
    if next_to not in zs:
        raise HTTPException(status_code=404, detail=f"No level {next_to}")
    if side not in ("above", "below"):
        raise HTTPException(status_code=400, detail="side must be 'above' or 'below'")
    closed = closed_up(zs)
    at = closed[next_to]
    if side == "above":
        new = at + 1 if at >= 0 else at
    else:
        new = at - 1 if at <= 0 else at
    step = 1 if new > 0 else -1
    final = {old: z + step if z * step >= new * step else z for old, z in closed.items()}
    if any(z not in _Z_RANGE for z in [new, *final.values()]):
        raise HTTPException(status_code=400, detail="Too many levels")
    return new, {old: z for old, z in final.items() if old != z}


def move_levels(world_set_dir: Path, plan: str, moves: dict[int, int]) -> dict:
    """
    Renumber levels (``{old z: new z}``), with their heights and labels; returns the manifest.
    The moves must keep the levels' order, so some level can always move to a free number.
    """
    from server.api.maps import format_tmj  # local import: avoids an import cycle

    data = existing_manifest(world_set_dir, plan)
    folder = plan_dir(world_set_dir, plan)
    levels_dir, heights_dir = folder / LEVELS_DIR, folder / "heights"
    pending = {old: z for old, z in moves.items() if old != z}
    while pending:
        old = next(o for o, z in pending.items() if z not in pending)  # never onto a level yet to move
        z = pending.pop(old)
        source = levels_dir / f"{old}.tmj"
        level = json.loads(source.read_text(encoding="utf-8"))
        if isinstance(level.get("properties"), list):
            level["properties"] = [
                {**p, "value": f"../heights/{z}.tif"} if isinstance(p, dict) and p.get("name") == _HEIGHTS_PROPERTY else p
                for p in level["properties"]
            ]
        (levels_dir / f"{z}.tmj").write_text(format_tmj(level), encoding="utf-8")
        source.unlink()
        for suffix in (".tif", ".mask.png"):
            if (heights_dir / f"{old}{suffix}").is_file():
                (heights_dir / f"{old}{suffix}").rename(heights_dir / f"{z}{suffix}")
    levels = [{**lv, "z": moves.get(lv["z"], lv["z"])} for lv in data["levels"]]
    return write_manifest(world_set_dir, plan, {**data, "levels": levels})


def new_level_from(map_data: dict) -> dict:
    """A new level's map from its neighbour (as stored): the same terrain, without objects or heights."""
    return {
        **map_data,
        "nextobjectid": 1,
        "properties": [p for p in map_data.get("properties") or [] if not (isinstance(p, dict) and p.get("name") == _HEIGHTS_PROPERTY)],
        "layers": [{**l, "objects": []} if isinstance(l, dict) and l.get("type") == "objectgroup" else l
                   for l in map_data.get("layers") or []],
    }
