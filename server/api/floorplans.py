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

A level's map is read, saved and deleted through the map routes, named ``<plan>@<z>``, and
its heights through the heights routes; saving a level's map lists it in the manifest.
"""

from __future__ import annotations

from fastapi import APIRouter, HTTPException

from server import data_dir as dd
from server import floorplans as fp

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
