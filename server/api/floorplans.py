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
POST   /api/world_sets/{ws}/floorplans/{plan}/rename   Rename a plan ({"name": new name})
POST   /api/world_sets/{ws}/floorplans/{plan}/levels   Add a level next to another ({"nextTo": z,
                                                       "side": "above" | "below"}), starting
                                                       from its neighbour's terrain

A level's map is read, saved and deleted through the map routes, named ``<plan>@<z>``, and
its heights through the heights routes; saving a level's map lists it in the manifest.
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


@router.post("/world_sets/{world_set}/floorplans/{plan}/rename")
def rename_floorplan(world_set: str, plan: str, body: dict) -> dict:
    new_name = body.get("name")
    if not isinstance(new_name, str) or not new_name.strip():
        raise HTTPException(status_code=400, detail="A new name is required")
    return fp.rename_plan(dd.existing_world_set_dir(world_set), plan, new_name.strip())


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
    levels_dir = fp.plan_dir(folder, plan) / fp.LEVELS_DIR
    heights_dir = fp.plan_dir(folder, plan) / "heights"
    # Move the far levels first, so no file is overwritten
    for old in sorted(shifts, key=abs, reverse=True):
        z = shifts[old]
        level = json.loads((levels_dir / f"{old}.tmj").read_text(encoding="utf-8"))
        level["properties"] = [
            {**p, "value": f"../heights/{z}.tif"} if isinstance(p, dict) and p.get("name") == "heights" else p
            for p in level.get("properties") or []
        ]
        (levels_dir / f"{z}.tmj").write_text(format_tmj(level), encoding="utf-8")
        (levels_dir / f"{old}.tmj").unlink()
        for suffix in (".tif", ".mask.png"):
            if (heights_dir / f"{old}{suffix}").is_file():
                (heights_dir / f"{old}{suffix}").rename(heights_dir / f"{z}{suffix}")
    final = {shifts.get(lv["z"], lv["z"]) for lv in data["levels"]}
    like = new - 1 if new - 1 in final else new + 1
    template = json.loads((levels_dir / f"{like}.tmj").read_text(encoding="utf-8"))
    (levels_dir / f"{new}.tmj").write_text(format_tmj(fp.new_level_from(template)), encoding="utf-8")
    levels = [{**lv, "z": shifts.get(lv["z"], lv["z"])} for lv in data["levels"]] + [{"z": new}]
    manifest = fp.write_manifest(folder, plan, {**data, "levels": levels})
    return {"z": new, "moved": {str(k): v for k, v in shifts.items()}, "plan": manifest}
