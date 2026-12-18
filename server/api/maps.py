"""
Map file CRUD API. Maps live in their world set's folder:
<data folder>/<world set>/maps/<map>.tmj (see server/data_dir.py).

Endpoints
---------
GET    /api/maps                                   List all maps: [{worldSet, name}]
GET    /api/world_sets/{ws}/maps                   List a world set's map names
GET    /api/world_sets/{ws}/maps/{name}            Load a map (returns TMJ JSON)
POST   /api/world_sets/{ws}/maps/{name}            Save a map (accepts TMJ JSON body)
DELETE /api/world_sets/{ws}/maps/{name}            Delete a map file
POST   /api/world_sets/{ws}/maps/upload            Upload a .tmj file (multipart)
GET    /api/world_sets/{ws}/maps/{name}/download   Download raw .tmj file

The upload route must be registered before the {name} routes.

Tilesets are shared per world set as Tiled external tileset files (see
server/tileset_files.py): GET returns them inlined for the editor, POST writes
them back to <ws>/tilesets/ and stores only references in the map file.
"""

from __future__ import annotations

import json
from pathlib import Path
from typing import Optional

from fastapi import APIRouter, HTTPException, UploadFile
from fastapi.responses import FileResponse, JSONResponse

from server import data_dir as dd
from server import floorplans as fp
from server import heights as hs
from server.map_scales import has_own_units, stamp_cell_size
from server.tileset_files import externalize_tilesets, inline_tilesets

router = APIRouter(tags=["maps"])


def world_set_units(world_set_dir: Path) -> Optional[str]:
    """The world set's default unit system ("metric" / "imperial"), or None if unset or unreadable."""
    try:
        data = json.loads((world_set_dir / f"{world_set_dir.name}{dd.WORLD_SET_SUFFIX}").read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return None
    units = data.get("units") if isinstance(data, dict) else None
    return units if units in ("metric", "imperial") else None


def restamp_cell_sizes(world_set_dir: Path, units: Optional[str]) -> list[str]:
    """
    Rewrite ``metersPerUnit`` in the world set's maps that inherit its units (after the
    world set's default units change). Returns the maps changed.
    """
    changed = []
    levels = sorted((world_set_dir / fp.FLOORPLANS_DIR).glob(f"*/{fp.LEVELS_DIR}/*.tmj"))
    for path in [*sorted((world_set_dir / "maps").glob("*.tmj")), *levels]:
        try:
            data = json.loads(path.read_text(encoding="utf-8"))
        except (OSError, ValueError):
            continue
        if not isinstance(data, dict) or has_own_units(data):
            continue
        stamped = stamp_cell_size(data, units)
        if stamped != data:
            path.write_text(format_tmj(stamped), encoding="utf-8")
            changed.append(fp.level_name(path.parent.parent.name, int(path.stem)) if path.parent.name == fp.LEVELS_DIR else path.stem)
    return changed


def _maps_dir(world_set: str) -> Path:
    """maps/ folder of an existing world set (created if missing)."""
    folder = dd.existing_world_set_dir(world_set) / "maps"
    folder.mkdir(exist_ok=True)
    return folder


def _map_path(world_set: str, name: str) -> Path:
    """
    Resolve a map name to its .tmj path, raising 400/404 as appropriate. A floor plan
    level (``House A@0``, server/floorplans.py) resolves to its plan's folder; the plan
    must exist.
    """
    folder = dd.existing_world_set_dir(world_set)
    level = fp.split_level(name.removesuffix(".tmj"))
    if level is None:
        return _maps_dir(world_set) / f"{dd.check_name(name.removesuffix('.tmj'), 'map')}.tmj"
    fp.existing_manifest(folder, level[0])
    return fp.map_file(folder, name)


def _existing_map_path(world_set: str, name: str) -> Path:
    path = _map_path(world_set, name)
    if not path.exists():
        raise HTTPException(status_code=404, detail=f"Map '{name}' not found in world set '{world_set}'")
    return path


def format_tmj(data: dict) -> str:
    """Serialize TMJ JSON the way Tiled does: indented, but with each tile
    layer's ``data`` array written one map row per line.

    Plain ``indent=2`` puts every tile ID on its own line, which makes map
    files roughly three times larger and hard to read or diff.
    """
    rows_by_key: dict[str, tuple[list[int], int]] = {}

    def _replace_data(layers: list) -> list:
        result = []
        for layer in layers:
            if (
                layer.get("type") == "tilelayer"
                and isinstance(layer.get("data"), list)
                and isinstance(layer.get("width"), int)
                and layer["width"] > 0
            ):
                key = f"@@TILE_DATA_{len(rows_by_key)}@@"
                rows_by_key[key] = (layer["data"], layer["width"])
                layer = {**layer, "data": key}
            elif layer.get("type") == "group" and isinstance(layer.get("layers"), list):
                layer = {**layer, "layers": _replace_data(layer["layers"])}
            result.append(layer)
        return result

    payload = data
    if isinstance(data.get("layers"), list):
        payload = {**data, "layers": _replace_data(data["layers"])}
    text = json.dumps(payload, indent=2, ensure_ascii=False)

    for key, (values, width) in rows_by_key.items():
        token = f'"{key}"'
        line_start = text.rfind("\n", 0, text.index(token)) + 1
        indent = text[line_start:len(text) - len(text[line_start:].lstrip())]
        rows = [
            indent + "  " + ", ".join(str(v) for v in values[i:i + width])
            for i in range(0, len(values), width)
        ]
        text = text.replace(token, "[\n" + ",\n".join(rows) + "\n" + indent + "]", 1)
    return text


# ---------------------------------------------------------------------------
# Endpoints
# ---------------------------------------------------------------------------

@router.get("/maps")
def list_all_maps() -> list[dict]:
    """Every map in every world set, sorted by world set then name."""
    return [
        {"worldSet": ws, "name": p.stem}
        for ws in dd.world_set_names()
        for p in sorted((dd.data_dir() / ws / "maps").glob("*.tmj"))
    ]


@router.get("/world_sets/{world_set}/maps")
def list_maps(world_set: str) -> list[str]:
    """Return sorted list of a world set's map names (without .tmj extension)."""
    return sorted(p.stem for p in _maps_dir(world_set).glob("*.tmj"))


@router.post("/world_sets/{world_set}/maps/upload", status_code=201)
async def upload_map(world_set: str, file: UploadFile):
    """Upload a .tmj file. The filename (without extension) becomes the map name."""
    if not file.filename:
        raise HTTPException(status_code=400, detail="No filename provided")
    path = _maps_dir(world_set) / f"{dd.check_name(Path(file.filename).stem, 'map')}.tmj"
    content = await file.read()
    # Validate it is valid JSON before saving
    try:
        json.loads(content)
    except json.JSONDecodeError as exc:
        raise HTTPException(status_code=422, detail=f"Invalid JSON: {exc}") from exc
    path.write_bytes(content)
    return {"uploaded": path.stem}


@router.get("/world_sets/{world_set}/maps/{name}")
def get_map(world_set: str, name: str):
    """Load a .tmj file and return its JSON content, with external tilesets inlined."""
    path = _existing_map_path(world_set, name)
    world_set_dir = dd.existing_world_set_dir(world_set)
    data = fp.level_from_disk(json.loads(path.read_text(encoding="utf-8")), name.removesuffix(".tmj"))
    return JSONResponse(content=inline_tilesets(data, world_set_dir, world_set_dir.name))


@router.post("/world_sets/{world_set}/maps/{name}", status_code=200)
async def save_map(world_set: str, name: str, request_body: dict):
    """Save (create or overwrite) a map from TMJ JSON body.

    Tilesets are written to the world set's shared .tsj files; the response's
    ``tilesets`` lists where each one went ({firstgid, source, name}) so the
    editor can record it. The map's cell size in meters is recorded as its
    ``metersPerUnit`` property (see server/map_scales.py).
    """
    path = _map_path(world_set, name)
    world_set_dir = dd.existing_world_set_dir(world_set)
    body = stamp_cell_size(request_body, world_set_units(world_set_dir))
    on_disk, refs = externalize_tilesets(body, world_set_dir, world_set_dir.name)
    stem = name.removesuffix(".tmj")
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(format_tmj(fp.level_to_disk(on_disk, stem)), encoding="utf-8")
    fp.note_level_saved(world_set_dir, stem, body)
    return {"saved": stem if fp.split_level(stem) else path.stem, "tilesets": refs}


@router.delete("/world_sets/{world_set}/maps/{name}", status_code=200)
def delete_map(world_set: str, name: str):
    """
    Delete a saved map file, and its elevation if it has one. Deleting a floor plan level
    renumbers the levels beyond it; ``moved`` ({old z: new z}) lists them.
    """
    path = _existing_map_path(world_set, name)
    world_set_dir = dd.existing_world_set_dir(world_set)
    stem = name.removesuffix(".tmj")
    path.unlink()
    hs.delete_heights(world_set_dir, stem)
    if fp.split_level(stem):
        moved = fp.note_level_deleted(world_set_dir, stem)
        return {"deleted": stem, "moved": {str(k): v for k, v in moved.items()}}
    return {"deleted": path.stem}


@router.get("/world_sets/{world_set}/maps/{name}/download")
def download_map(world_set: str, name: str):
    """Return the raw .tmj file as a download."""
    path = _existing_map_path(world_set, name)
    return FileResponse(
        path=str(path),
        media_type="application/json",
        filename=path.name,
        headers={"Content-Disposition": f'attachment; filename="{path.name}"'},
    )
