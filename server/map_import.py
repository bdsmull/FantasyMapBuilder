"""
Import a single map, or a floor plan with its levels, from another world set (or an
unpacked .mapset) into a target world set, bringing along the tilesets it uses.

Two steps, so the user can decide before anything is written:

- ``plan_import``, ``plan_floorplan_import``
                   report whether the name is taken and, per tileset,
                   whether the target already has it: ``new``, ``identical`` or
                   ``conflict`` (same name, different tiles), with a summary.
- ``import_map``, ``import_floorplan``
                   copy it with the user's choice for each conflict:
                     merge       combine into the target's tileset (color-only only);
                     keep_both   store the imported one under a new name;
                     use_target  point the map at the target's version.

Merging never changes how an existing map looks: tiles are matched by ID; where
the same ID holds a different tile, the target's tile keeps the ID and the
imported tile is added under a new ID (the imported map is renumbered).
The imported map arrives unplaced (not in the target's hierarchy).
"""

from __future__ import annotations

import copy
import json
import shutil
from dataclasses import dataclass, field
from pathlib import Path
from typing import Any, Optional

from server import floorplans as fp
from server.heights import HEIGHTS_PROPERTY, copy_heights
from server.heights import property_value as heights_property_value
from server.tileset_files import (
    SWATCH_PROPERTY, TILESETS_DIR, _comparable, resolve_source,
    externalize_tilesets, image_url, same_image, same_tileset, safe_file_stem, tsj_image_file,
)

#: Tiled stores flip/rotation flags in the top four bits of a GID.
GID_FLAGS = 0xF0000000

CHOICES = ("merge", "keep_both", "use_target")


class ImportError_(ValueError):
    """An import that can't proceed (unknown map, invalid choice...)."""


# ---------------------------------------------------------------------------
# Reading tilesets
# ---------------------------------------------------------------------------

def _load_tsj(path: Path) -> dict:
    tsj = json.loads(path.read_text(encoding="utf-8"))
    for key in ("type", "version", "tiledversion"):
        tsj.pop(key, None)
    return tsj


def _source_tilesets(map_data: dict, world_set_dir: Path) -> list[tuple[dict, dict, Optional[Path]]]:
    """(map entry, tileset content, real image file or None) for each tileset of a map,
    whether referenced (.tsj) or still embedded."""
    result = []
    for entry in map_data.get("tilesets", []):
        if entry.get("source"):
            path = resolve_source(entry["source"], world_set_dir)
            if path is None or not path.is_file():
                raise ImportError_(f"Tileset file {entry['source']} is missing")
            content = _load_tsj(path)
            image = tsj_image_file(content, path.parent)
        else:
            content = {k: v for k, v in copy.deepcopy(entry).items() if k != "firstgid"}
            img = Path(str(content.get("image") or ""))
            image = img if img.is_absolute() and img.is_file() else None
        result.append((entry, content, image))
    return result


def _target_tileset(target_dir: Path, name: str) -> Optional[tuple[Path, dict]]:
    path = target_dir / TILESETS_DIR / f"{safe_file_stem(name)}.tsj"
    return (path, _load_tsj(path)) if path.is_file() else None


def _tile_count(tileset: dict) -> int:
    ids = [t["id"] for t in tileset.get("tiles", [])]
    return max([int(tileset.get("tilecount", 0))] + [i + 1 for i in ids])


# ---------------------------------------------------------------------------
# Comparing and merging
# ---------------------------------------------------------------------------

def _tiles_by_id(tileset: dict) -> dict[int, dict]:
    return {t["id"]: t for t in _comparable(tileset)["tiles"]}


def _settings(tileset: dict) -> dict:
    return {k: v for k, v in _comparable(tileset).items() if k not in ("tiles", "tilecount", "columns", "name")}


def can_merge(target: dict, target_image: Optional[Path], source: dict, source_image: Optional[Path]) -> bool:
    """Merging by tile ID only makes sense for color-only tilesets with the same tile size."""
    return target_image is None and source_image is None and _settings(target) == _settings(source)


def merge_tilesets(target: dict, source: dict) -> tuple[dict, dict[int, int]]:
    """Combine two tilesets. Returns (merged tileset, source tile ID -> merged ID).

    Target tiles keep their IDs. A source tile with an ID the target lacks keeps
    its ID; one whose ID holds a different tile in the target is appended.
    """
    merged = copy.deepcopy(target)
    target_tiles = _tiles_by_id(target)
    raw_source = {t["id"]: t for t in source.get("tiles", [])}
    next_id = _tile_count(target)
    id_map: dict[int, int] = {}
    # Source IDs the target doesn't use are kept, so reserve them first.
    free_ids = {i for i in raw_source if i not in target_tiles}
    next_id = max([next_id] + [i + 1 for i in free_ids])
    for sid, tile in sorted(_tiles_by_id(source).items()):
        if target_tiles.get(sid) == tile:
            id_map[sid] = sid
        elif sid in free_ids:
            id_map[sid] = sid
            merged["tiles"].append(copy.deepcopy(raw_source[sid]))
        else:
            id_map[sid] = next_id
            merged["tiles"].append({**copy.deepcopy(raw_source[sid]), "id": next_id})
            next_id += 1
    merged["tiles"].sort(key=lambda t: t["id"])
    merged["tilecount"] = max(next_id, _tile_count(merged))
    return merged, id_map


def _summary(target: dict, source: dict) -> dict[str, Any]:
    t, s = _tiles_by_id(target), _tiles_by_id(source)
    differing = [
        {"id": i, "target": t[i].get("type", ""), "imported": s[i].get("type", "")}
        for i in sorted(set(t) & set(s)) if t[i] != s[i]
    ]
    return {
        "targetTiles": len(t),
        "importedTiles": len(s),
        "sameTiles": sum(1 for i in set(t) & set(s) if t[i] == s[i]),
        "differingTiles": differing,
        "onlyImported": sorted(set(s) - set(t)),
    }


# ---------------------------------------------------------------------------
# Plan
# ---------------------------------------------------------------------------

def _read_map(world_set_dir: Path, name: str) -> dict:
    """A map, or a floor plan's level (``House A@0``), with its paths as a map in maps/ has them."""
    path = fp.map_file(world_set_dir, name)
    if not path.is_file():
        raise ImportError_(f"Map '{name}' not found")
    return fp.level_from_disk(json.loads(path.read_text(encoding="utf-8")), name)


def _plan_tilesets(source_dir: Path, map_names: list[str], target_dir: Path) -> list[dict[str, Any]]:
    """What each tileset these maps use needs, once per tileset however many of them share it."""
    tilesets: dict[str, dict[str, Any]] = {}
    seen: dict[str, tuple[dict, Optional[Path]]] = {}
    for map_name in map_names:
        for _, content, image in _source_tilesets(_read_map(source_dir, map_name), source_dir):
            name = str(content.get("name", ""))
            if name in seen:
                if not (same_tileset(seen[name][0], content) and same_image(seen[name][1], image)):
                    raise ImportError_(f"There are two different tilesets named '{name}'")
                continue
            seen[name] = (content, image)
            tilesets[name] = _plan_tileset(name, content, image, target_dir)
    return list(tilesets.values())


def _plan_tileset(name: str, content: dict, image: Optional[Path], target_dir: Path) -> dict[str, Any]:
    existing = _target_tileset(target_dir, name)
    if existing is None:
        return {"name": name, "status": "new"}
    path, target = existing
    target_image = tsj_image_file(target, path.parent)
    if same_tileset(target, content) and same_image(target_image, image):
        return {"name": name, "status": "identical"}
    return {
        "name": name, "status": "conflict",
        "canMerge": can_merge(target, target_image, content, image),
        "summary": _summary(target, content),
    }


def _point_types(source_dir: Path, map_names: list[str]) -> list[str]:
    """The types of the points on these maps: a prop location's is its kind's ID."""
    return sorted({
        o["type"]
        for name in map_names
        for layer in _read_map(source_dir, name).get("layers", []) if layer.get("type") == "objectgroup"
        for o in layer.get("objects", []) if o.get("type") and "polygon" not in o and "polyline" not in o
    })


def plan_import(source_dir: Path, map_name: str, target_dir: Path) -> dict[str, Any]:
    """
    Describe what importing ``map_name`` into ``target_dir`` would involve. ``floorPlans``: the
    plans its copies use, and whether the target has one of that name (they aren't imported).
    """
    used = sorted({p["value"] for p in fp.copy_properties(_read_map(source_dir, map_name))})
    here = {p["name"] for p in fp.list_plans(target_dir)}
    return {
        "name": map_name,
        "exists": fp.map_file(target_dir, map_name).exists(),
        "tilesets": _plan_tilesets(source_dir, [map_name], target_dir),
        "pointTypes": _point_types(source_dir, [map_name]),
        "floorPlans": [{"name": name, "here": name in here} for name in used],
    }


def _levels(source_dir: Path, plan: str) -> dict[int, str]:
    """A floor plan's levels: z -> the name that reads its map."""
    return {lv["z"]: fp.level_name(plan, lv["z"]) for lv in fp.existing_manifest(source_dir, plan)["levels"]}


def plan_floorplan_import(source_dir: Path, plan: str, target_dir: Path) -> dict[str, Any]:
    """Describe what importing a floor plan, with all its levels, would involve."""
    levels = _levels(source_dir, plan)
    return {
        "name": plan,
        "exists": fp.plan_dir(target_dir, plan).exists(),
        "levels": len(levels),
        "tilesets": _plan_tilesets(source_dir, list(levels.values()), target_dir),
        "pointTypes": _point_types(source_dir, list(levels.values())),
    }


# ---------------------------------------------------------------------------
# Import
# ---------------------------------------------------------------------------

def _remap_gid(gid: int, old: list[tuple[int, int, int, dict[int, int]]]) -> int:
    """Map a GID through (old firstgid, count, new firstgid, id map) ranges, keeping flags."""
    flags, raw = gid & GID_FLAGS, gid & ~GID_FLAGS
    if raw == 0:
        return gid
    for old_first, count, new_first, id_map in old:
        if old_first <= raw < old_first + count:
            local = raw - old_first
            return flags | (new_first + id_map.get(local, local))
    return gid  # GID outside every tileset: leave it alone


def _remap_layers(layers: list, ranges: list) -> list:
    result = []
    for layer in layers:
        layer = copy.deepcopy(layer)
        if layer.get("type") == "tilelayer" and isinstance(layer.get("data"), list):
            layer["data"] = [_remap_gid(g, ranges) for g in layer["data"]]
        elif layer.get("type") == "objectgroup":
            for obj in layer.get("objects", []):
                if obj.get("gid"):
                    obj["gid"] = _remap_gid(obj["gid"], ranges)
        elif layer.get("type") == "group":
            layer["layers"] = _remap_layers(layer.get("layers", []), ranges)
        result.append(layer)
    return result


@dataclass
class _Import:
    """One import: what was chosen, and where each tileset went, so maps that share one share the result."""
    source_dir: Path
    target_dir: Path
    choices: dict[str, str]
    source_units: Optional[str]
    target_units: Optional[str]
    plan: dict[str, dict[str, Any]]
    #: Tileset name -> (as stored in the target, imported tile ID -> its ID there)
    stored: dict[str, tuple[dict, dict[int, int]]] = field(default_factory=dict)

    def check_choices(self) -> None:
        """Raise unless every conflict has a choice that can be carried out (before anything is written)."""
        for name, tileset in self.plan.items():
            if tileset["status"] != "conflict":
                continue
            if self.choices.get(name) not in CHOICES:
                raise ImportError_(f"Choose merge, keep_both or use_target for tileset '{name}'")
            if self.choices[name] == "merge" and not tileset["canMerge"]:
                raise ImportError_(f"Tileset '{name}' can't be merged (it has a sprite sheet or a different tile size)")

    def _tileset(self, content: dict, image: Optional[Path]) -> tuple[dict, dict[int, int]]:
        """A tileset as the imported map will use it, and the new IDs of its tiles."""
        name = str(content.get("name", ""))
        if name in self.stored:
            return self.stored[name]
        id_map: dict[int, int] = {}
        status, choice = self.plan[name]["status"], self.choices.get(name)
        if status == "new" or (status == "conflict" and choice == "keep_both"):
            # no source: stored under its name, or a new one when that's taken by a different tileset
            tileset = {**content, "image": str(image) if image else ""}
        else:
            path, target = _target_tileset(self.target_dir, name)
            if status == "conflict" and choice == "merge":
                target, id_map = merge_tilesets(target, content)
            tileset = {**target, "source": f"../{TILESETS_DIR}/{path.name}"}
        if not tileset.get("image") or any(p.get("name") == SWATCH_PROPERTY for p in tileset.get("properties", [])):
            # color-only (or a stored swatch): let externalize regenerate the swatch
            tileset["image"] = ""
            tileset["properties"] = [p for p in tileset.get("properties", []) if p.get("name") != SWATCH_PROPERTY]
            if not tileset["properties"]:
                del tileset["properties"]
        elif not Path(str(tileset["image"])).is_absolute():
            # a sprite sheet already stored in the target: reference it, don't copy it
            tileset["image"] = image_url(self.target_dir.name, str(tileset["image"]))
        return tileset, id_map

    def copy(self, name: str, target_name: str) -> list[dict[str, Any]]:
        """Copy one map (or floor plan level) with its heights; returns its tileset references."""
        map_data = _read_map(self.source_dir, name)
        names, new_tilesets, ranges = [], [], []
        next_gid = 1
        for entry, content, image in _source_tilesets(map_data, self.source_dir):
            tileset, id_map = self._tileset(content, image)
            ranges.append((entry["firstgid"], _tile_count(content), next_gid, id_map))
            names.append((str(content.get("name", "")), id_map))
            new_tilesets.append({**tileset, "firstgid": next_gid})
            next_gid += _tile_count(tileset)
        # A tileset that has grown since the map was saved can reach into the next one's GIDs,
        # which are the next one's: look from the highest firstgid down
        ranges.sort(key=lambda r: r[0], reverse=True)

        result = {**map_data, "tilesets": new_tilesets, "layers": _remap_layers(map_data.get("layers", []), ranges)}
        props = result.get("properties", [])
        if not any(p["name"] == "units" for p in props) and not result.get("units") \
                and (self.source_units or "metric") != (self.target_units or "metric"):
            result["properties"] = props + [{"name": "units", "type": "string", "value": self.source_units or "metric"}]

        # Heights travel with the map, renamed to the imported map's name
        if copy_heights(self.source_dir, name, self.target_dir, target_name):
            props = [p for p in result.get("properties", []) if p["name"] != HEIGHTS_PROPERTY]
            result["properties"] = props + [
                {"name": HEIGHTS_PROPERTY, "type": "file", "value": heights_property_value(target_name)},
            ]

        from server.api.maps import format_tmj  # local import: avoids an import cycle
        on_disk, refs = externalize_tilesets(result, self.target_dir, self.target_dir.name)
        for (tileset_name, id_map), tileset, ref in zip(names, new_tilesets, refs):
            self.stored[tileset_name] = ({**tileset, "source": ref["source"], "name": ref["name"]}, id_map)
        path = fp.map_file(self.target_dir, target_name)
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_text(format_tmj(fp.level_to_disk(on_disk, target_name)), encoding="utf-8")
        return refs


def _start(source_dir: Path, map_names: list[str], target_dir: Path, choices: dict[str, str],
           source_units: Optional[str], target_units: Optional[str]) -> _Import:
    plan = {t["name"]: t for t in _plan_tilesets(source_dir, map_names, target_dir)}
    job = _Import(source_dir, target_dir, choices, source_units, target_units, plan)
    job.check_choices()
    return job


def import_map(
    source_dir: Path,
    map_name: str,
    target_dir: Path,
    new_name: Optional[str],
    choices: dict[str, str],
    source_units: Optional[str],
    target_units: Optional[str],
) -> dict[str, Any]:
    """Copy a map into the target world set. ``choices`` resolves each conflicting
    tileset by name. Units the map inherited from its old world set are pinned
    when the target's default differs, so the map keeps its size."""
    target_name = new_name or map_name
    if fp.map_file(target_dir, target_name).exists():
        raise FileExistsError(target_name)
    job = _start(source_dir, [map_name], target_dir, choices, source_units, target_units)
    return {"imported": target_name, "tilesets": job.copy(map_name, target_name)}


def import_floorplan(
    source_dir: Path,
    plan: str,
    target_dir: Path,
    new_name: Optional[str],
    choices: dict[str, str],
    source_units: Optional[str],
    target_units: Optional[str],
) -> dict[str, Any]:
    """Copy a floor plan, with its levels, heights and tilesets, into the target world set's
    library. As ``import_map``, but a failure leaves no part of the plan behind."""
    target_name = new_name or plan
    folder = fp.plan_dir(target_dir, target_name)
    if folder.exists():
        raise FileExistsError(target_name)
    manifest, levels = fp.existing_manifest(source_dir, plan), _levels(source_dir, plan)
    job = _start(source_dir, list(levels.values()), target_dir, choices, source_units, target_units)
    try:
        for z, name in levels.items():
            job.copy(name, fp.level_name(target_name, z))
        fp.write_manifest(target_dir, target_name, manifest)  # last: a plan without one isn't listed
    except Exception:
        shutil.rmtree(folder, ignore_errors=True)
        raise
    return {"imported": target_name}
