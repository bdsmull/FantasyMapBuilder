"""
Floor plan library API (#86; storage in server/floorplans.py).

Endpoints
---------
GET    /api/world_sets/{ws}/floorplans                 Every floor plan's manifest
GET    /api/world_sets/{ws}/floorplans/{plan}          One manifest
PUT    /api/world_sets/{ws}/floorplans/{plan}          Create or update a manifest (its type and
                                                       level labels); the server keeps its levels
                                                       and outline
DELETE /api/world_sets/{ws}/floorplans/{plan}          Delete a plan and its levels
POST   /api/world_sets/{ws}/floorplans/{plan}/rename   Rename a plan ({"name": new name}), and its copies on maps
POST   /api/world_sets/{ws}/floorplans/{plan}/copy     Copy a plan with its levels ({"name": new name})
GET    /api/world_sets/{ws}/floorplan_uses             Copies of each plan on the saved maps:
                                                       {plan: {map: count}}
POST   /api/world_sets/{ws}/floorplans/{plan}/levels   Add a level next to another ({"nextTo": z,
                                                       "side": "above" | "below"}), starting
                                                       from its neighbour's terrain

A level's map is read, saved and deleted through the map routes, named ``<plan>@<z>``, and
its heights through the heights routes; saving a level's map lists it in the manifest, and
deleting one moves the levels beyond it a step towards level 0, so there are no gaps.
"""

from __future__ import annotations

import json

from fastapi import APIRouter, HTTPException

from server import data_dir as dd
from server import floorplans as fp
from server.api.maps import format_tmj

router = APIRouter(tags=["floorplans"])


@router.get("/world_sets/{world_set}/floorplans")
def list_floorplans(world_set: str) -> list[dict]:
    return fp.list_plans(dd.existing_world_set_dir(world_set))


@router.get("/world_sets/{world_set}/floorplans/{plan}")
def get_floorplan(world_set: str, plan: str) -> dict:
    return fp.existing_manifest(dd.existing_world_set_dir(world_set), plan)


@router.put("/world_sets/{world_set}/floorplans/{plan}")
def put_floorplan(world_set: str, plan: str, body: dict) -> dict:
    folder = dd.existing_world_set_dir(world_set)
    levels_dir = fp.plan_dir(folder, plan) / fp.LEVELS_DIR
    current = fp.read_manifest(folder, plan) or {}
    levels = [lv for lv in body.get("levels") or [] if isinstance(lv, dict)
              and (levels_dir / f"{lv.get('z')}.tmj").is_file()]
    # The outline comes from level 0, never from the request
    kept = {k: v for k, v in body.items() if k != "outline"}
    if "outline" in current:
        kept["outline"] = current["outline"]
    return fp.write_manifest(folder, plan, {**kept, "levels": levels})


@router.delete("/world_sets/{world_set}/floorplans/{plan}")
def delete_floorplan(world_set: str, plan: str) -> dict:
    fp.delete_plan(dd.existing_world_set_dir(world_set), plan)
    return {"deleted": plan}


def _new_name(body: dict) -> str:
    name = body.get("name")
    if not isinstance(name, str) or not name.strip():
        raise HTTPException(status_code=400, detail="A new name is required")
    return name.strip()


@router.post("/world_sets/{world_set}/floorplans/{plan}/rename")
def rename_floorplan(world_set: str, plan: str, body: dict) -> dict:
    return fp.rename_plan(dd.existing_world_set_dir(world_set), plan, _new_name(body))


@router.post("/world_sets/{world_set}/floorplans/{plan}/copy")
def copy_floorplan(world_set: str, plan: str, body: dict) -> dict:
    return fp.copy_plan(dd.existing_world_set_dir(world_set), plan, _new_name(body))


@router.get("/world_sets/{world_set}/floorplan_uses")
def floorplan_uses(world_set: str) -> dict[str, dict[str, int]]:
    return fp.count_copies(dd.existing_world_set_dir(world_set))


@router.post("/world_sets/{world_set}/floorplans/{plan}/levels")
def add_level(world_set: str, plan: str, body: dict) -> dict:
    """
    Add a level above or below another. Level 0 stays the ground: levels beyond the new one
    move a step away from it, with their heights and labels. The new level starts with the
    terrain of the level below it (or above it, at the bottom), without objects or heights.
    Returns ``{"z": its z, "moved": {old: new}, "plan": manifest}``.
    """
    folder = dd.existing_world_set_dir(world_set)
    data = fp.existing_manifest(folder, plan)
    next_to = body.get("nextTo")
    if not isinstance(next_to, int):
        raise HTTPException(status_code=400, detail="nextTo (a level's z) is required")
    new, shifts = fp.insertion([lv["z"] for lv in data["levels"]], next_to, str(body.get("side")))
    manifest = fp.move_levels(folder, plan, shifts)
    zs = {lv["z"] for lv in manifest["levels"]}
    levels_dir = fp.plan_dir(folder, plan) / fp.LEVELS_DIR
    like = new - 1 if new - 1 in zs else new + 1
    template = json.loads((levels_dir / f"{like}.tmj").read_text(encoding="utf-8"))
    (levels_dir / f"{new}.tmj").write_text(format_tmj(fp.new_level_from(template)), encoding="utf-8")
    manifest = fp.write_manifest(folder, plan, {**manifest, "levels": [*manifest["levels"], {"z": new}]})
    return {"z": new, "moved": {str(k): v for k, v in shifts.items()}, "plan": manifest}
