"""
Whole-world height rasters (see server/world_heights.py). Both endpoints rebuild the
rasters first if their sources changed since they were built.

Endpoints
---------
GET /api/world_sets/{ws}/world_heights          The grids: [{root, cols, rows, west, north, ...}]
GET /api/world_sets/{ws}/world_heights/{root}   A root's samples as binary (404 if it has none)

Binary layout (application/octet-stream): cols * rows little-endian float32 heights in
meters, row-major from the north-west. Headers ``X-Height-Cols`` / ``X-Height-Rows``
give the grid size.
"""

from __future__ import annotations

from fastapi import APIRouter, HTTPException
from fastapi.responses import Response

from server import data_dir as dd
from server import world_heights as wh

router = APIRouter(tags=["world heights"])

_GRID_HEADERS = ("X-Height-Cols", "X-Height-Rows")


# Plain functions: building can take a few seconds, so FastAPI runs them in a thread
@router.get("/world_sets/{world_set}/world_heights")
def list_world_heights(world_set: str):
    folder = dd.existing_world_set_dir(world_set)
    wh.refresh(folder)
    return wh.read_meta(folder)


@router.get("/world_sets/{world_set}/world_heights/{root}")
def get_world_heights(world_set: str, root: str):
    folder = dd.existing_world_set_dir(world_set)
    dd.check_name(root, "map")
    wh.refresh(folder)
    meta = next((m for m in wh.read_meta(folder) if m.get("root") == root), None)
    path = wh.raster_path(folder, root)
    if meta is None or not path.is_file():
        raise HTTPException(status_code=404, detail=f"'{root}' is not a root map with heights in world set '{world_set}'")
    return Response(
        content=path.read_bytes(),
        media_type="application/octet-stream",
        headers={"X-Height-Cols": str(meta["cols"]), "X-Height-Rows": str(meta["rows"]),
                 "Access-Control-Expose-Headers": ", ".join(_GRID_HEADERS)},
    )
