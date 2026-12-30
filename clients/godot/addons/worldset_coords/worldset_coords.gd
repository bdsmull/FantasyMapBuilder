## World coordinates for Fantasy Map Builder world sets, read straight from the files.
##
## World coordinates are meters, x east and y north of the world origin: the
## "world-origin" point object in the world's root map, or that map's centre.
## Positions are returned as {"x": float, "y": float} dictionaries (64-bit floats;
## Godot's Vector2 is 32-bit, which loses about half a meter at world scale).
## Cells are Vector2i. A world whose root map wraps east-west repeats in x: positions are
## continuous, and lookups from a world point accept any x.
##
## [codeblock]
## var ws := WorldSetCoords.open("res://world_sets/Brakka")
## var w = ws.cell_to_world("nauram-town", 12, 7)   # {x, y} meters, or null
## var cell = ws.world_to_cell("nauram-town", w.x, w.y)
## for m in ws.maps_at(ws.roots()[0], w.x, w.y): print(m.name)
## var h = ws.world_height(ws.roots()[0], w.x, w.y)   # ground height in meters, or null
## for r in ws.regions_at("nauram-town", w.x, w.y): print(r.name)   # innermost first
## [/codeblock]
##
## The algorithm is specified in docs/coordinates.md of the Fantasy Map Builder
## repository. Mirrors frontend/src/utils/worldCoords.ts (and planCoords.ts for floor plans); the shared test suite in
## clients/conformance checks that the implementations agree.
class_name WorldSetCoords
extends RefCounted

## The addon's version: the same as the Python package's (clients/python), as both
## implement the same features and pass the same shared tests.
const VERSION := "0.6.0"
const WORLD_ORIGIN_TYPE := "world-origin"
const REGION_TYPE := "region"
const WORLD_SET_SUFFIX := ".worldset.json"
const WORLD_HEIGHTS_DIR := "world_heights"
const CHANCE_PROPERTY := "chance"
const GROUP_PROPERTY := "group"
const LOCATION_GROUPS_PROPERTY := "locationGroups"
const FLOORPLANS_DIR := "floorplans"
const FLOORPLAN_SUFFIX := ".floorplan.json"
const FLOORPLAN_PROPERTY := "floorplan"
const MIRROR_PROPERTY := "mirror"
## From one level's floor to the next, in meters, when a floor plan doesn't say.
const DEFAULT_STORY := 3.0
## Object types the editor gives other meanings: never prop locations.
const _NOT_LOCATION_TYPES := ["spot height", "water", WORLD_ORIGIN_TYPE, "contour", "ceiling", "ceiling (open)"]
## A group with no rule of its own uses exactly one of its locations.
const DEFAULT_GROUP_RULE := {"min": 1, "max": 1}

const _METERS_PER_FOOT := 0.3048
const _FEET_PER_MILE := 5280.0
const _WHOLE_CELL_TOLERANCE := 1e-9
const _MIN_WRAP_WIDTH := 4

## Scale preset id -> [meters per cell (metric), feet per cell (imperial)]. Only needed
## for map files without a "metersPerUnit" property (saved by older editors).
## A copy of the editor's frontend/src/data/mapScales.json; the tests check they match.
const SCALES := {
	"room": [1.0, 2.0],
	"battle": [2.0, 5.0],
	"dungeon": [5.0, 10.0],
	"site": [10.0, 30.0],
	"town": [50.0, 150.0],
	"city": [250.0, _FEET_PER_MILE / 8.0],
	"local": [1e3, _FEET_PER_MILE],
	"province": [5e3, _FEET_PER_MILE * 6.0],
	"kingdom": [25e3, _FEET_PER_MILE * 30.0],
	"continent": [100e3, _FEET_PER_MILE * 100.0],
	"world": [500e3, _FEET_PER_MILE * 500.0],
}


## One map's grid: cell <-> pixel, and its cell space (one unit per cell, both axes).
class MapGeometry:
	var width: int
	var height: int
	var tilewidth: float
	var tileheight: float
	var hexagonal: bool
	var stagger_x := true
	var stagger_even := false
	var side_x := 0
	var side_y := 0
	var offset_x := 0
	var offset_y := 0
	var column_width := 0
	var row_height := 0
	var hex_width := 0
	var hex_height := 0
	var _ox: float
	var _oy: float
	var _px: float
	var _py: float

	func _init(data: Dictionary) -> void:
		width = int(data["width"])
		height = int(data["height"])
		tilewidth = float(data["tilewidth"])
		tileheight = float(data["tileheight"])
		hexagonal = data.get("orientation") == "hexagonal"
		if hexagonal:
			var axis = data.get("staggeraxis")
			stagger_x = axis == null or axis == "x"
			stagger_even = data.get("staggerindex") == "even"
			var side_value = data.get("hexsidelength")
			var side := int(side_value) if side_value != null else 0
			side_x = side if stagger_x else 0
			side_y = 0 if stagger_x else side
			offset_x = int((tilewidth - side_x) / 2.0)
			offset_y = int((tileheight - side_y) / 2.0)
			column_width = offset_x + side_x
			row_height = offset_y + side_y
			hex_width = column_width + offset_x
			hex_height = row_height + offset_y
			var c00 := hex_centre(0, 0)
			_ox = c00[0]
			_oy = c00[1]
			_px = hex_centre(1, 0)[0] - c00[0]
			_py = hex_centre(0, 1)[1] - c00[1]
			if _px == 0.0:
				_px = 1.0
			if _py == 0.0:
				_py = 1.0
		else:
			_px = tilewidth
			_py = tileheight
			_ox = tilewidth / 2.0
			_oy = tileheight / 2.0

	func _staggered(i: int) -> bool:
		return ((i & 1) == 1) != stagger_even

	func _hex_top_left(col: int, row: int) -> PackedFloat64Array:
		if stagger_x:
			return PackedFloat64Array([
				col * column_width,
				row * (hex_height + side_y) + (row_height if _staggered(col) else 0)])
		return PackedFloat64Array([
			col * (hex_width + side_x) + (column_width if _staggered(row) else 0),
			row * row_height])

	func hex_centre(col: int, row: int) -> PackedFloat64Array:
		var tl := _hex_top_left(col, row)
		return PackedFloat64Array([tl[0] + hex_width / 2.0, tl[1] + hex_height / 2.0])

	func pixel_to_cell_space(x: float, y: float) -> PackedFloat64Array:
		return PackedFloat64Array([0.5 + (x - _ox) / _px, 0.5 + (y - _oy) / _py])

	func cell_space_to_pixel(u: float, v: float) -> PackedFloat64Array:
		return PackedFloat64Array([_ox + (u - 0.5) * _px, _oy + (v - 0.5) * _py])

	## Centre of cell (col, row), in map pixels.
	func cell_centre(col: int, row: int) -> PackedFloat64Array:
		if hexagonal:
			return hex_centre(col, row)
		return cell_space_to_pixel(col + 0.5, row + 0.5)

	## The map's extent in pixels, from (0, 0).
	func pixel_size() -> PackedFloat64Array:
		if not hexagonal:
			return PackedFloat64Array([width * tilewidth, height * tileheight])
		if stagger_x:
			return PackedFloat64Array([
				width * column_width + offset_x,
				height * (hex_height + side_y) + (row_height if width > 1 else 0)])
		return PackedFloat64Array([
			width * (hex_width + side_x) + (column_width if height > 1 else 0),
			height * row_height + offset_y])

	## Whether the grid can meet itself east-west: flat-topped hexes need an even width.
	func can_wrap() -> bool:
		return width >= _MIN_WRAP_WIDTH and not (hexagonal and stagger_x and width % 2 == 1)

	## The cell holding a pixel (hex: the nearest centre), or null off the map. With wrap the
	## columns continue round the world.
	func pixel_to_cell(x: float, y: float, wrap := false) -> Variant:
		var uv := pixel_to_cell_space(x, y)
		if not hexagonal:
			var c := floori(uv[0])
			var r := floori(uv[1])
			if wrap:
				c = posmod(c, width)
			if c >= 0 and r >= 0 and c < width and r < height:
				return Vector2i(c, r)
			return null
		var best: Variant = null
		var best_d := INF
		for col in range(floori(uv[0]) - 1, floori(uv[0]) + 2):
			for row in range(floori(uv[1]) - 1, floori(uv[1]) + 2):
				if row < 0 or row >= height or (not wrap and (col < 0 or col >= width)):
					continue
				var c := hex_centre(col, row)
				var d := (c[0] - x) * (c[0] - x) + (c[1] - y) * (c[1] - y)
				if d < best_d - 1e-9:
					best = Vector2i(posmod(col, width), row)
					best_d = d
		if best == null or sqrt(best_d) > maxf(hex_width, hex_height) / 2.0:
			return null
		return best


## Where a placed map sits in its world: enough to convert any of its points.
class MapFrame:
	var name: String
	var root: String
	var meters_per_cell: float
	## The map's cell-space origin, meters east / south of the root's cell-space origin.
	var bx: float
	var by: float
	## The world origin, the same way.
	var ox: float
	var oy: float
	## Meters once round the world when its root map wraps east-west, else 0.
	var circumference := 0.0


var folder: String
var data: Dictionary
var name: String
var units := "metric"
var nodes: Array = []
var _by_name := {}
var _maps := {}
var _geometry := {}
var _heights := {}
var _plans := {}
var _copies := {}


## Open a world set from its folder or its .worldset.json file (res://, user:// or an
## absolute path). Returns null if it can't be read.
static func open(path: String) -> WorldSetCoords:
	var file := path
	if DirAccess.dir_exists_absolute(path):
		file = ""
		var names := Array(DirAccess.get_files_at(path))
		names.sort()
		for f in names:
			if f.ends_with(WORLD_SET_SUFFIX):
				file = path.path_join(f)
				break
		if file == "":
			push_error("WorldSetCoords: no %s file in %s" % [WORLD_SET_SUFFIX, path])
			return null
	var parsed = JSON.parse_string(FileAccess.get_file_as_string(file))
	if typeof(parsed) != TYPE_DICTIONARY:
		push_error("WorldSetCoords: can't read %s" % file)
		return null
	var ws := WorldSetCoords.new()
	ws.folder = file.get_base_dir()
	ws.data = parsed
	ws.name = str(parsed.get("name", ws.folder.get_file()))
	if parsed.get("units") in ["metric", "imperial"]:
		ws.units = parsed["units"]
	for n in parsed.get("nodes", []):
		if typeof(n) == TYPE_DICTIONARY:
			ws.nodes.append(n)
			ws._by_name[n.get("mapName")] = n
	return ws


static func _prop(map: Dictionary, prop_name: String) -> Variant:
	for p in map.get("properties", []):
		if typeof(p) == TYPE_DICTIONARY and p.get("name") == prop_name:
			return p.get("value")
	return map.get(prop_name)


static func _ceil_cells(x: float) -> int:
	var nearest := floorf(x + 0.5)
	if absf(x - nearest) <= _WHOLE_CELL_TOLERANCE * maxf(1.0, absf(x)):
		return int(nearest)
	return ceili(x)


## Top-left of a child map's cell space, in its parent's cell space.
static func child_top_left(child_w: int, child_h: int, child_mpu: float, parent_mpu: float,
		anchor: Dictionary, offset: Variant) -> PackedFloat64Array:
	var fp_cols := _ceil_cells((child_w * child_mpu) / parent_mpu)
	var fp_rows := _ceil_cells((child_h * child_mpu) / parent_mpu)
	var col := int(anchor["col"])
	var row := int(anchor["row"])
	var col_min := col - floori(fp_cols / 2.0)
	var col_max := col + floori((fp_cols - 1) / 2.0)
	var row_min := row - floori(fp_rows / 2.0)
	var row_max := row + floori((fp_rows - 1) / 2.0)
	var w := (child_w * child_mpu) / parent_mpu
	var h := (child_h * child_mpu) / parent_mpu
	var dx := 0.0
	var dy := 0.0
	if typeof(offset) == TYPE_DICTIONARY:
		dx = float(offset.get("x", 0.0))
		dy = float(offset.get("y", 0.0))
	var cu := (col_min + col_max + 1) / 2.0 + dx
	var cv := (row_min + row_max + 1) / 2.0 + dy
	return PackedFloat64Array([cu - w / 2.0, cv - h / 2.0])


## The TMJ JSON of a map, or of a floor plan's level ("House A@0"); null if there's no such file.
func map_data(map_name: String) -> Variant:
	if not _maps.has(map_name):
		var level := _split_level(map_name)
		var path := folder.path_join("maps").path_join(map_name + ".tmj")
		if not level.is_empty():
			path = folder.path_join(FLOORPLANS_DIR).path_join(level[0]).path_join("levels").path_join("%d.tmj" % level[1])
		var parsed = JSON.parse_string(FileAccess.get_file_as_string(path)) if FileAccess.file_exists(path) else null
		_maps[map_name] = parsed if typeof(parsed) == TYPE_DICTIONARY else null
	return _maps[map_name]


func geometry(map_name: String) -> MapGeometry:
	if not _geometry.has(map_name):
		var d = map_data(map_name)
		if d == null:
			return null
		_geometry[map_name] = MapGeometry.new(d)
	return _geometry[map_name]


## A map's cell size in meters: its "metersPerUnit", else its scale preset; -1 if unknown.
func cell_size(map_name: String) -> float:
	var d = map_data(map_name)
	if d == null:
		return -1.0
	var mpu = _prop(d, "metersPerUnit")
	if (typeof(mpu) == TYPE_FLOAT or typeof(mpu) == TYPE_INT) and is_finite(mpu) and mpu > 0:
		return float(mpu)
	var scale = _prop(d, "scale")
	if typeof(scale) != TYPE_STRING or not SCALES.has(scale):
		return -1.0
	var map_units = _prop(d, "units")
	if not (map_units in ["metric", "imperial"]):
		map_units = units
	var preset: Array = SCALES[scale]
	return preset[1] * _METERS_PER_FOOT if map_units == "imperial" else float(preset[0])


## Maps with no parent: each is the root of its own world (frame of coordinates).
func roots() -> PackedStringArray:
	var out := PackedStringArray()
	for n in nodes:
		if n.get("parentMapName") == null:
			out.append(n["mapName"])
	return out


## A map's world origin in its pixels: its "world-origin" point object, else its centre.
func origin_pixel(map_name: String) -> Variant:
	var d = map_data(map_name)
	var geo := geometry(map_name)
	if d == null or geo == null:
		return null
	for layer in d.get("layers", []):
		if typeof(layer) != TYPE_DICTIONARY or layer.get("type") != "objectgroup":
			continue
		for obj in layer.get("objects", []):
			if typeof(obj) == TYPE_DICTIONARY and obj.get("type", obj.get("class")) == WORLD_ORIGIN_TYPE:
				return PackedFloat64Array([float(obj.get("x", 0.0)), float(obj.get("y", 0.0))])
	return geo.cell_space_to_pixel(geo.width / 2.0, geo.height / 2.0)


## Where a placed map sits in its world; null if it isn't placed (or can't be).
func frame(map_name: String) -> MapFrame:
	var node = _by_name.get(map_name)
	var geo := geometry(map_name)
	var mpu := cell_size(map_name)
	if node == null or geo == null or mpu <= 0:
		return null
	var bx := 0.0
	var by := 0.0
	var child_geo := geo
	var child_mpu := mpu
	var seen := {map_name: true}
	while node.get("parentMapName") != null:
		var parent: String = node["parentMapName"]
		var parent_node = _by_name.get(parent)
		var parent_geo := geometry(parent)
		var parent_mpu := cell_size(parent)
		if node.get("parentAnchor") == null or parent_node == null or parent_geo == null \
				or parent_mpu <= 0 or seen.has(parent):
			return null
		seen[parent] = true
		var tl := child_top_left(child_geo.width, child_geo.height, child_mpu, parent_mpu,
			node["parentAnchor"], node.get("parentOffset"))
		bx += tl[0] * parent_mpu
		by += tl[1] * parent_mpu
		child_geo = parent_geo
		child_mpu = parent_mpu
		node = parent_node
	var root: String = node["mapName"]
	var o: PackedFloat64Array = origin_pixel(root)
	var ouv := child_geo.pixel_to_cell_space(o[0], o[1])
	var f := MapFrame.new()
	f.name = map_name
	f.root = root
	f.meters_per_cell = mpu
	f.bx = bx
	f.by = by
	f.ox = ouv[0] * child_mpu
	f.oy = ouv[1] * child_mpu
	f.circumference = world_width(root)
	return f


## Meters once round the world of a root map that wraps east-west, else 0.
func world_width(root: String) -> float:
	var d = map_data(root)
	var geo := geometry(root)
	var mpu := cell_size(root)
	if d == null or geo == null or mpu <= 0:
		return 0.0
	var wraps = _prop(d, "wrapX")
	return geo.width * mpu if typeof(wraps) == TYPE_BOOL and wraps and geo.can_wrap() else 0.0


## Meters east from world x start to end, the short way round a world that wraps
## (negative: west): at least minus half the circumference, less than half of it.
func wrap_delta(root: String, start: float, end: float) -> float:
	return _wrap_delta(start, end, world_width(root))


static func _wrap_delta(start: float, end: float, circumference: float) -> float:
	var d := end - start
	return d - circumference * floorf(d / circumference + 0.5) if circumference > 0.0 else d


## On a wrapped world, the same place's x on the turn nearest the middle of the map.
func _nearest_turn(f: MapFrame, x: float) -> float:
	if f.circumference <= 0.0:
		return x
	var r = world_rect(f.name)
	var middle: float = (r.west + r.east) / 2.0
	return middle + _wrap_delta(middle, x, f.circumference)


## A map pixel -> world meters {x (east), y (north)}, or null.
func pixel_to_world(map_name: String, x: float, y: float) -> Variant:
	var f := frame(map_name)
	if f == null:
		return null
	var uv := geometry(map_name).pixel_to_cell_space(x, y)
	return {"x": f.bx + uv[0] * f.meters_per_cell - f.ox, "y": f.oy - (f.by + uv[1] * f.meters_per_cell)}


## The centre of a map cell -> world meters {x, y}, or null.
func cell_to_world(map_name: String, col: int, row: int) -> Variant:
	var geo := geometry(map_name)
	if geo == null:
		return null
	var c := geo.cell_centre(col, row)
	return pixel_to_world(map_name, c[0], c[1])


## World meters -> a map pixel {x, y} (which may lie off the map), or null. On a wrapped
## world any x does; the pixel is the one nearest the middle of the map.
func world_to_pixel(map_name: String, x: float, y: float) -> Variant:
	var f := frame(map_name)
	if f == null:
		return null
	var u := (_nearest_turn(f, x) + f.ox - f.bx) / f.meters_per_cell
	var v := (f.oy - y - f.by) / f.meters_per_cell
	var p := geometry(map_name).cell_space_to_pixel(u, v)
	return {"x": p[0], "y": p[1]}


## World meters -> the map cell there (Vector2i), or null when it's off the map.
func world_to_cell(map_name: String, x: float, y: float) -> Variant:
	var p = world_to_pixel(map_name, x, y)
	if p == null:
		return null
	var f := frame(map_name)
	return geometry(map_name).pixel_to_cell(p.x, p.y, f.circumference > 0.0 and f.name == f.root)


## A map's extent in world meters {west, east, south, north}, or null.
func world_rect(map_name: String) -> Variant:
	var geo := geometry(map_name)
	var a = pixel_to_world(map_name, 0.0, 0.0)
	if geo == null or a == null:
		return null
	var size := geo.pixel_size()
	var b = pixel_to_world(map_name, size[0], size[1])
	return {"west": minf(a.x, b.x), "east": maxf(a.x, b.x), "south": minf(a.y, b.y), "north": maxf(a.y, b.y)}


## Maps of root's world covering world point (x, y), as {name, z, meters_per_cell,
## pixel: {x, y}}: most detailed (smallest cells) first; among equals, ground level
## (Z = 0) before other levels, then by name.
func maps_at(root: String, x: float, y: float) -> Array:
	var found := []
	for n in nodes:
		var map_name: String = n.get("mapName", "")
		var f := frame(map_name)
		if f == null or f.root != root:
			continue
		var r = world_rect(map_name)
		if r == null:
			continue
		var turn_x := _nearest_turn(f, x)
		if turn_x < r.west or turn_x > r.east or y < r.south or y > r.north:
			continue
		found.append({"name": map_name, "z": int(n.get("z", 0)), "meters_per_cell": f.meters_per_cell,
			"pixel": world_to_pixel(map_name, x, y)})
	found.sort_custom(_more_detailed)
	return found


static func _more_detailed(a: Dictionary, b: Dictionary) -> bool:
	if a.meters_per_cell != b.meters_per_cell:
		return a.meters_per_cell < b.meters_per_cell
	if (a.z != 0) != (b.z != 0):
		return a.z == 0
	return a.name < b.name


# ---------------------------------------------------------------------------
# Regions
# ---------------------------------------------------------------------------

## A region name as compared: trimmed, lower case.
static func region_key(region_name: String) -> String:
	return region_name.strip_edges().to_lower()


## A map's named regions as {name, id, points}, in drawing order: polygon objects of type
## "region" (any case; Tiled 1.9's "class" too) with a name. Points are map pixels, each a
## PackedFloat64Array [x, y] (Vector2 is 32-bit).
func regions(map_name: String) -> Array:
	var out := []
	var d = map_data(map_name)
	if d == null:
		return out
	for layer in d.get("layers", []):
		if typeof(layer) != TYPE_DICTIONARY or layer.get("type") != "objectgroup":
			continue
		for obj in layer.get("objects", []):
			if typeof(obj) != TYPE_DICTIONARY:
				continue
			var kind = obj.get("type", "")
			if kind == null or str(kind) == "":
				kind = obj.get("class", "")
			var poly = obj.get("polygon", [])
			var label := str(obj.get("name", "")).strip_edges()
			if str(kind).to_lower() != REGION_TYPE or typeof(poly) != TYPE_ARRAY or poly.size() < 3 or label == "":
				continue
			var ox := float(obj.get("x", 0.0))
			var oy := float(obj.get("y", 0.0))
			var pts := []
			for p in poly:
				pts.append(PackedFloat64Array([ox + float(p["x"]), oy + float(p["y"])]))
			out.append({"name": label, "id": int(obj.get("id", 0)), "points": pts})
	return out


static func _inside(points: Array, x: float, y: float) -> bool:
	var inside := false
	var j := points.size() - 1
	for i in points.size():
		var a: PackedFloat64Array = points[i]
		var b: PackedFloat64Array = points[j]
		if (a[1] > y) != (b[1] > y) and x < ((b[0] - a[0]) * (y - a[1])) / (b[1] - a[1]) + a[0]:
			inside = not inside
		j = i
	return inside


static func _shape_holds(points: Array, x: float, y: float, period: float) -> bool:
	if period <= 0.0:
		return _inside(points, x, y)
	var x0 := INF
	var x1 := -INF
	for p in points:
		x0 = minf(x0, p[0])
		x1 = maxf(x1, p[0])
	var k := ceilf((x0 - x) / period)
	while x + k * period <= x1:
		if _inside(points, x + k * period, y):
			return true
		k += 1.0
	return false


static func _area(points: Array) -> float:
	var a := 0.0
	var j := points.size() - 1
	for i in points.size():
		a += (points[j][0] + points[i][0]) * (points[j][1] - points[i][1])
		j = i
	return absf(a) / 2.0


static func _smaller_region(a: Dictionary, b: Dictionary) -> bool:
	if a.area != b.area:
		return a.area < b.area
	return a.index < b.index


## The map's regions holding its pixel (x, y): smallest area first, then drawing order.
func _regions_holding(map_name: String, x: float, y: float) -> Array:
	var geo := geometry(map_name)
	if geo == null:
		return []
	# A map that wraps east-west (as the editor draws it): shapes count a turn either way
	var period := geo.width * geo._px if world_width(map_name) > 0.0 else 0.0
	var hits := []
	var all := regions(map_name)
	for i in all.size():
		var r: Dictionary = all[i]
		if _shape_holds(r.points, x, y, period):
			hits.append({"name": r.name, "id": r.id, "area": _area(r.points), "index": i})
	hits.sort_custom(_smaller_region)
	return hits


## The named regions holding world point (x, y), seen from map map_name, as {name, map, id}:
## its own (innermost first), then its parent's, and so on up to the root. Names are
## compared without regard to case; each is listed once (the first found). null if the map
## isn't placed. For a cell: var w = cell_to_world(map_name, col, row), then regions_at(map_name, w.x, w.y).
func regions_at(map_name: String, x: float, y: float) -> Variant:
	if frame(map_name) == null:
		return null
	var out := []
	var seen := {}
	var current = map_name
	while current != null:
		var p = world_to_pixel(current, x, y)
		for h in _regions_holding(current, p.x, p.y):
			var key := region_key(h.name)
			if not seen.has(key):
				seen[key] = true
				out.append({"name": h.name, "map": current, "id": h.id})
		current = _by_name[current].get("parentMapName")
	return out


## Whether world point (x, y), seen from map map_name, is in the region (any case).
func in_region(map_name: String, x: float, y: float, region_name: String) -> bool:
	var found = regions_at(map_name, x, y)
	if found == null:
		return false
	var key := region_key(region_name)
	for r in found:
		if region_key(r.name) == key:
			return true
	return false


# ---------------------------------------------------------------------------
# Prop locations: spots a game may fill (a door, a chest, a spawn point)
# ---------------------------------------------------------------------------

## The world set's own kinds of prop location ("locationKinds": id, name, icon, color,
## category, footprintM, properties), or null when it uses the editor's built-in ones.
## A location's kind is a kind's ID either way.
func location_kinds() -> Variant:
	var own = data.get("locationKinds")
	return own if typeof(own) == TYPE_ARRAY and not own.is_empty() else null


## Map pixels per meter on a map (the mean of its cells' pitch across and down); -1 without a scale.
func pixels_per_meter(map_name: String) -> float:
	var geo := geometry(map_name)
	var size := cell_size(map_name)
	if geo == null or size <= 0:
		return -1.0
	return ((absf(geo._px) + absf(geo._py)) / 2.0) / size


static func _first_prop(obj: Dictionary, prop_name: String) -> Variant:
	for p in obj.get("properties", []):
		if typeof(p) == TYPE_DICTIONARY and p.get("name") == prop_name:
			return p.get("value")
	return null


static func _is_number(v: Variant) -> bool:
	return (typeof(v) == TYPE_INT or typeof(v) == TYPE_FLOAT) and is_finite(float(v))


static func _object_kind(obj: Dictionary) -> String:
	var kind = obj.get("type")
	if kind == null:
		kind = obj.get("class")
	return kind if typeof(kind) == TYPE_STRING else ""


## Whether a map object is a prop location: a point, or a rectangle with an area, that the
## editor gives no other meaning (not a spot height, water body, world origin, contour or
## ceiling; not a polygon, line, ellipse, tile or text).
static func is_location(obj: Dictionary) -> bool:
	if _object_kind(obj) in _NOT_LOCATION_TYPES:
		return false
	if obj.get("polygon") != null or obj.get("polyline") != null or bool(obj.get("ellipse", false)) or obj.has("gid") or obj.has("text"):
		return false
	var w := float(obj.get("width", 0.0))
	var h := float(obj.get("height", 0.0))
	return bool(obj.get("point", false)) or (w == 0.0 and h == 0.0) or (w > 0.0 and h > 0.0)


## A map's prop locations, in layer order then object order; every object layer counts, shown
## or hidden in the editor. Each is a dictionary:
##   id, map, layer, name; kind (the object's type as written: compare it without regard to
##   case; "" for a plain point); x, y (its centre, map pixels); world ({x, y} meters, or null
##   if the map isn't placed); facing (degrees clockwise from up the map, north, 0-360);
##   footprint (PackedFloat64Array [width across the facing, length along it] in meters, or
##   null for a point or a map without a scale); footprint_px (the same in map pixels);
##   chance (0-1); group ("" for none); properties (its other custom properties, by name).
func locations(map_name: String) -> Array:
	var out := []
	var d = map_data(map_name)
	if d == null:
		return out
	var ppm := pixels_per_meter(map_name)
	for layer in d.get("layers", []):
		if typeof(layer) != TYPE_DICTIONARY or layer.get("type") != "objectgroup":
			continue
		for obj in layer.get("objects", []):
			if typeof(obj) == TYPE_DICTIONARY and is_location(obj):
				out.append(_location(map_name, str(layer.get("name", "")), obj, ppm))
	return out


func _location(map_name: String, layer: String, obj: Dictionary, ppm: float) -> Dictionary:
	var facing := fposmod(float(obj.get("rotation", 0.0)), 360.0)
	var w := float(obj.get("width", 0.0))
	var h := float(obj.get("height", 0.0))
	var rect: bool = not bool(obj.get("point", false)) and not (w == 0.0 and h == 0.0)
	var x := float(obj.get("x", 0.0))
	var y := float(obj.get("y", 0.0))
	if rect:
		# Tiled turns a rectangle about its top-left corner: its centre turns with it
		var a := deg_to_rad(facing)
		x += (w / 2.0) * cos(a) - (h / 2.0) * sin(a)
		y += (w / 2.0) * sin(a) + (h / 2.0) * cos(a)
	var chance = _first_prop(obj, CHANCE_PROPERTY)
	var group = _first_prop(obj, GROUP_PROPERTY)
	var props := {}
	for p in obj.get("properties", []):
		if typeof(p) == TYPE_DICTIONARY and typeof(p.get("name")) == TYPE_STRING and not (p["name"] in [CHANCE_PROPERTY, GROUP_PROPERTY]):
			props[p["name"]] = p.get("value")
	return {
		"id": int(obj.get("id", 0)), "map": map_name, "layer": layer, "name": str(obj.get("name", "")),
		"kind": _object_kind(obj), "x": x, "y": y, "world": pixel_to_world(map_name, x, y), "facing": facing,
		"footprint": PackedFloat64Array([w / ppm, h / ppm]) if rect and ppm > 0 else null,
		"footprint_px": PackedFloat64Array([w, h]) if rect else null,
		"chance": clampf(float(chance), 0.0, 1.0) if _is_number(chance) else 1.0,
		"group": group.strip_edges() if typeof(group) == TYPE_STRING else "",
		"properties": props,
	}


## A map's group rules ("locationGroups"): group name -> {min, max}, how many of its locations
## are used, or {together}: the chance (0-1) that all of them are used, else none. Damaged ones
## are left out. A group not listed uses exactly one (DEFAULT_GROUP_RULE).
func group_rules(map_name: String) -> Dictionary:
	var d = map_data(map_name)
	return read_group_rules(d) if d != null else {}


static func read_group_rules(map: Dictionary) -> Dictionary:
	var out := {}
	var raw = _first_prop(map, LOCATION_GROUPS_PROPERTY)
	if typeof(raw) != TYPE_STRING:
		return out
	var parsed = JSON.parse_string(raw)
	if typeof(parsed) != TYPE_DICTIONARY:
		return out
	for group_name in parsed:
		var rule = parsed[group_name]
		if typeof(rule) != TYPE_DICTIONARY:
			continue
		var together = rule.get("together")
		if _is_number(together):
			out[str(group_name)] = {"together": clampf(float(together), 0.0, 1.0)}
			continue
		var lo = rule.get("min")
		var hi = rule.get("max")
		if _is_number(lo) and _is_number(hi) and lo >= 0 and hi >= lo:
			out[str(group_name)] = {"min": int(floor(lo)), "max": int(floor(hi))}
	return out


## 32-bit FNV-1a hash of a text's UTF-8 bytes.
static func fnv1a32(text: String) -> int:
	var h := 0x811C9DC5
	for b in text.to_utf8_buffer():
		h = ((h ^ b) * 0x01000193) & 0xFFFFFFFF
	return h


## The low 32 bits of a * b, for a and b below 2^32 (their full product would overflow 64 bits).
static func _imul(a: int, b: int) -> int:
	return ((((a * (b >> 16)) & 0xFFFF) << 16) + a * (b & 0xFFFF)) & 0xFFFFFFFF


## The default chooser's random numbers: Mulberry32. next() is in [0, 1).
class Mulberry32:
	var state: int

	func _init(seed: int) -> void:
		state = seed & 0xFFFFFFFF

	func next() -> float:
		state = (state + 0x6D2B79F5) & 0xFFFFFFFF
		var t := state
		t = WorldSetCoords._imul(t ^ (t >> 15), t | 1)
		t ^= (t + WorldSetCoords._imul(t ^ (t >> 7), t | 61)) & 0xFFFFFFFF
		return float((t ^ (t >> 14)) & 0xFFFFFFFF) / 4294967296.0


## The random numbers for one map's choice: seeded from "<seed>/<map name>".
static func location_random(seed: Variant, map_name: String) -> Mulberry32:
	return Mulberry32.new(fnv1a32("%s/%s" % [str(seed), map_name]))


## The locations of a map a game uses, by the default chooser: the same for the same seed in
## every client and in the editor (see "The default chooser" in docs/file-format.md).
## seed: a String, or an int (as its decimal digits). Returns the used ones in ID order: the
## seed's first roll. For more rolls of one seed (many copies of one floor plan), use
## location_roller(seed).
func choose_locations(map_name: String, seed: Variant) -> Array:
	return choose_among(locations(map_name), group_rules(map_name), seed, map_name)


## A roller for this world set's maps: each choose_locations(map) gives the map's next roll.
func location_roller(seed: Variant) -> LocationRoller:
	return LocationRoller.new(seed, self)


## Rolls from one seed: each call for a map gives that map's next roll, carrying on from where
## its last one stopped, so the same floor plan used for thirty houses gets thirty
## furnishings. Each map has its own numbers, so rolls of other maps in between change
## nothing. The first roll of a map is choose_among / choose_locations with the seed. Results
## repeat when the rolls for each map come in the same order.
class LocationRoller:
	var seed: Variant
	var world_set: WorldSetCoords
	var _streams := {}

	func _init(roll_seed: Variant, ws: WorldSetCoords = null) -> void:
		seed = roll_seed
		world_set = ws

	## The next roll of a map, over any list of its locations (e.g. one a game filtered).
	func choose_among(locs: Array, rules: Dictionary, map_name: String) -> Array:
		if not _streams.has(map_name):
			_streams[map_name] = WorldSetCoords.location_random(seed, map_name)
		return WorldSetCoords._roll_with(_streams[map_name], locs, rules)

	## The next roll of a map of the world set the roller came from (location_roller).
	func choose_locations(map_name: String) -> Array:
		if world_set == null:
			push_error("LocationRoller: no world set; use choose_among, or WorldSetCoords.location_roller")
			return []
		return choose_among(world_set.locations(map_name), world_set.group_rules(map_name), map_name)


static func _by_id(a: Dictionary, b: Dictionary) -> bool:
	return a.id < b.id


## The default chooser on any list of locations (e.g. one a game has filtered) and group
## rules: which of them a game uses. map_name seeds the numbers with the seed. Returns the used
## ones in ID order. It's a new roller's first roll; for more rolls of one seed, use a
## LocationRoller.
static func choose_among(locs: Array, rules: Dictionary, seed: Variant, map_name: String) -> Array:
	return _roll_with(location_random(seed, map_name), locs, rules)


## One roll, drawing from rnd: the locations used, in ID order.
static func _roll_with(rnd: Mulberry32, locs: Array, rules: Dictionary) -> Array:
	var ordered := locs.duplicate()
	ordered.sort_custom(_by_id)
	var used := {}
	var groups := {}
	var group_order := []
	for loc in ordered:
		if loc.group != "":
			if not groups.has(loc.group):
				groups[loc.group] = []
				group_order.append(loc.group)
			groups[loc.group].append(loc)
		elif rnd.next() < loc.chance:
			used[loc.id] = true
	for group_name in group_order:
		var left := []
		for loc in groups[group_name]:
			if loc.chance > 0.0:
				left.append(loc)
		var rule: Dictionary = rules.get(group_name, DEFAULT_GROUP_RULE)
		if rule.has("together"):
			if rnd.next() < float(rule["together"]):
				for loc in left:
					used[loc.id] = true
			continue
		var lo := mini(int(rule["min"]), left.size())
		var hi := mini(int(rule["max"]), left.size())
		var count := lo + int(floor(rnd.next() * (hi - lo + 1)))
		for _n in count:
			var total := 0.0
			for loc in left:
				total += loc.chance
			var target := rnd.next() * total
			var run := 0.0
			var pick := left.size() - 1
			for i in left.size():
				run += left[i].chance
				if target < run:
					pick = i
					break
			used[left[pick].id] = true
			left.remove_at(pick)
	var out := []
	for loc in ordered:
		if used.has(loc.id):
			out.append(loc)
	return out


# ---------------------------------------------------------------------------
# Floor plans: buildings drawn once and placed on maps as copies
# ---------------------------------------------------------------------------

## The name of a floor plan's level, as the methods that take a map's name know it: "House A@0".
static func level_name(plan: String, z: int) -> String:
	return "%s@%d" % [plan, z]


## [plan, z] for a level's name; empty for a map's (which never has an "@").
static func _split_level(map_name: String) -> Array:
	var at := map_name.rfind("@")
	if at < 1 or not map_name.substr(at + 1).is_valid_int():
		return []
	return [map_name.substr(0, at), map_name.substr(at + 1).to_int()]


## The names of the floor plans in the world set's library, sorted.
func floor_plans() -> PackedStringArray:
	var out := PackedStringArray()
	var base := folder.path_join(FLOORPLANS_DIR)
	if DirAccess.dir_exists_absolute(base):
		for plan in DirAccess.get_directories_at(base):
			if FileAccess.file_exists(base.path_join(plan).path_join(plan + FLOORPLAN_SUFFIX)):
				out.append(plan)
	out.sort()
	return out


## A floor plan of the library, or null: {name, type (a shape type, "" for none), levels: {z:
## label}, 0 the ground floor, story, heights, floors, outline}. heights is {z: meters from that
## level's floor to the next one's} (story, the plan's usual, unless the level has its own), and
## floors is {z: meters from the ground (see ground_point) up to that level's floor}: 0 for level 0,
## negative below ground. The outline is level 0's filled cells in plan meters
## (east, north of the centre of level 0): pieces {outer, holes}, largest first, whose rings are
## arrays of PackedFloat64Array [x, y]; empty when level 0 is.
func floor_plan(plan_name: String) -> Variant:
	if not _plans.has(plan_name):
		var path := folder.path_join(FLOORPLANS_DIR).path_join(plan_name).path_join(plan_name + FLOORPLAN_SUFFIX)
		var parsed = JSON.parse_string(FileAccess.get_file_as_string(path)) if FileAccess.file_exists(path) else null
		_plans[plan_name] = _read_plan(plan_name, parsed) if typeof(parsed) == TYPE_DICTIONARY else null
	return _plans[plan_name]


static func _read_plan(plan_name: String, manifest: Dictionary) -> Dictionary:
	var levels := {}
	for l in manifest.get("levels", []):
		levels[int(l["z"])] = str(l.get("label", ""))
	var outline := []
	for piece in manifest.get("outline", []):
		outline.append({"outer": _ring(piece["outer"]), "holes": piece.get("holes", []).map(_ring)})
	var story := _height(manifest.get("storyM"), DEFAULT_STORY)
	var heights := {}
	for l in manifest.get("levels", []):
		heights[int(l["z"])] = _height(l.get("heightM"), story)
	var floors := {}
	for z in heights:
		var up := 0.0
		for i in range(mini(z, 0), maxi(z, 0)):
			up += heights.get(i, story)
		floors[z] = up if z >= 0 else -up
	return {"name": plan_name, "type": str(manifest.get("type", "")), "levels": levels, "story": story, "heights": heights, "floors": floors, "outline": outline}


## A height in meters, or `otherwise` when it isn't one.
static func _height(m: Variant, otherwise: float) -> float:
	return float(m) if (typeof(m) == TYPE_FLOAT or typeof(m) == TYPE_INT) and m > 0 else otherwise


static func _ring(points: Array) -> Array:
	return points.map(func(p): return PackedFloat64Array([float(p[0]), float(p[1])]))


## The copies of floor plans on a map, in layer order then object order; every object layer
## counts, shown or hidden in the editor. Each is a read-only dictionary:
##   id, map, layer; name (the building's own; "" when it goes by its plan's); plan; x, y (the
##   plan's origin, the centre of level 0, in map pixels); world (the same as {x, y} meters, or
##   null if the map isn't placed); mirror (flipped left to right, before turning); rotation
##   (degrees clockwise, 0-360); seed (the copy's own, "<map>#<id>", the same however many other
##   copies there are); properties (its other custom properties, by name).
func copies(map_name: String) -> Array:
	if not _copies.has(map_name):
		_copies[map_name] = _read_copies(map_name)
	return _copies[map_name].duplicate()


func _read_copies(map_name: String) -> Array:
	var out := []
	var d = map_data(map_name)
	if d == null:
		return out
	var ppm := pixels_per_meter(map_name)
	for layer in d.get("layers", []):
		if typeof(layer) != TYPE_DICTIONARY or layer.get("type") != "objectgroup":
			continue
		for obj in layer.get("objects", []):
			if typeof(obj) != TYPE_DICTIONARY:
				continue
			var plan = _first_prop(obj, FLOORPLAN_PROPERTY)
			var poly = obj.get("polygon")
			if typeof(plan) == TYPE_STRING and plan.strip_edges() != "" and typeof(poly) == TYPE_ARRAY and poly.size() >= 3:
				out.append(_copy(map_name, str(layer.get("name", "")), obj, plan, ppm if ppm > 0 else 1.0))
	return out


func _copy(map_name: String, layer: String, obj: Dictionary, plan: String, ppm: float) -> Dictionary:
	var x := float(obj.get("x", 0.0))
	var y := float(obj.get("y", 0.0))
	var id := int(obj.get("id", 0))
	var flip = _first_prop(obj, MIRROR_PROPERTY)
	var mirror: bool = typeof(flip) == TYPE_BOOL and flip
	var props := {}
	for p in obj.get("properties", []):
		if typeof(p) == TYPE_DICTIONARY and typeof(p.get("name")) == TYPE_STRING and not (p["name"] in [FLOORPLAN_PROPERTY, MIRROR_PROPERTY]):
			props[p["name"]] = p.get("value")
	# Its own corners in plan meters, for when the plan is missing
	var corners := []
	for p in obj["polygon"]:
		corners.append(PackedFloat64Array([(-1.0 if mirror else 1.0) * float(p["x"]) / ppm, -float(p["y"]) / ppm]))
	var out := {
		"id": id, "map": map_name, "layer": layer, "name": str(obj.get("name", "")), "plan": plan, "x": x, "y": y,
		"world": pixel_to_world(map_name, x, y), "mirror": mirror, "rotation": fposmod(float(obj.get("rotation", 0.0)), 360.0),
		"seed": "%s#%d" % [map_name, id], "properties": props, "_corners": corners,
	}
	out.make_read_only()
	return out


## Where a spot of the plan (meters east and north of its origin) is in the world for one of its
## copies, as {x, y} meters. null if the copy's map isn't placed. A copy is never stretched.
func plan_to_world(copy: Dictionary, east: float, north: float) -> Variant:
	if copy.world == null:
		return null
	var a := deg_to_rad(copy.rotation)
	var e := -east if copy.mirror else east
	return {"x": copy.world.x + e * cos(a) + north * sin(a), "y": copy.world.y + north * cos(a) - e * sin(a)}


## Where world point (x, y) is on the plan of one of its copies, as {x (east), y (north)} plan
## meters (it may lie outside); null if the copy's map isn't placed.
func world_to_plan(copy: Dictionary, x: float, y: float) -> Variant:
	var f := frame(copy.map)
	return null if f == null else _on_plan(copy, x, y, f.circumference)


static func _on_plan(copy: Dictionary, x: float, y: float, circumference: float) -> Dictionary:
	var a := deg_to_rad(copy.rotation)
	var dx := _wrap_delta(copy.world.x, x, circumference)
	var dy: float = y - copy.world.y
	var e := dx * cos(a) - dy * sin(a)
	return {"x": -e if copy.mirror else e, "y": dx * sin(a) + dy * cos(a)}


## A direction on the plan (degrees clockwise from north), as it is in the world for a copy.
static func facing_in_world(copy: Dictionary, facing: float) -> float:
	return fposmod((-facing if copy.mirror else facing) + copy.rotation, 360.0)


## The world point {x, y} whose ground height a copy stands on: the middle of its outline's largest
## piece. null if its map isn't placed. A copy whose plan is missing goes by its own corners.
func ground_point(copy: Dictionary) -> Variant:
	var plan = floor_plan(copy.plan)
	var ring: Array = plan.outline[0].outer if plan != null and not plan.outline.is_empty() else copy._corners
	var low := [INF, INF]
	var high := [-INF, -INF]
	for p in ring:
		for i in 2:
			low[i] = minf(low[i], p[i])
			high[i] = maxf(high[i], p[i])
	return plan_to_world(copy, (low[0] + high[0]) / 2.0, (low[1] + high[1]) / 2.0)


## The copies on a map whose outline holds world point (x, y), as {copy, plan_point: {x, y}},
## where the point is on the plan: the smallest outline first, equal ones in drawing order. A
## courtyard isn't in the building. A copy whose plan is missing goes by the corners saved on
## the map.
func copies_at(map_name: String, x: float, y: float) -> Array:
	var found := []
	var f := frame(map_name)
	if f == null:
		return found
	var all := copies(map_name)
	for i in all.size():
		var copy: Dictionary = all[i]
		var p := _on_plan(copy, x, y, f.circumference)
		var plan = floor_plan(copy.plan)
		var pieces: Array = plan.outline if plan != null and not plan.outline.is_empty() else [{"outer": copy._corners, "holes": []}]
		var inside := false
		var area := 0.0
		var holes := 0.0
		for piece in pieces:
			area += _area(piece.outer)
			if _inside(piece.outer, p.x, p.y):
				inside = not inside
			for hole in piece.holes:
				holes += _area(hole)
				if _inside(hole, p.x, p.y):
					inside = not inside
		if inside:
			found.append({"copy": copy, "plan_point": p, "area": area - holes, "index": i})
	found.sort_custom(_smaller_region)
	return found.map(func(h): return {"copy": h.copy, "plan_point": h.plan_point})


## A pixel of a level's map ("House A@1") -> plan meters {x (east), y (north)}, or null without
## such a level. Every level is centred on the plan's origin.
func pixel_to_plan(level: String, x: float, y: float) -> Variant:
	var geo := geometry(level)
	var size := cell_size(level)
	if geo == null or size <= 0:
		return null
	var uv := geo.pixel_to_cell_space(x, y)
	var unit := _plan_unit(geo, size)
	return {"x": (uv[0] - geo.width / 2.0) * unit[0], "y": (geo.height / 2.0 - uv[1]) * unit[1]}


## Plan meters per unit of cell space, [across, down], on a floor plan's level with cells of `size`
## meters. A hex level has one scale both ways, so its hexes keep their shape.
static func _plan_unit(geo: MapGeometry, size: float) -> PackedFloat64Array:
	if not geo.hexagonal:
		return PackedFloat64Array([size, size])
	var pitch := (absf(geo._px) + absf(geo._py)) / 2.0
	return PackedFloat64Array([size * absf(geo._px) / pitch, size * absf(geo._py) / pitch])


## The centre of a cell of a level -> plan meters {x, y}, or null.
func cell_to_plan(level: String, col: int, row: int) -> Variant:
	var geo := geometry(level)
	if geo == null:
		return null
	var c := geo.cell_centre(col, row)
	return pixel_to_plan(level, c[0], c[1])


## Plan meters -> a pixel {x, y} of a level's map (which may lie off it), or null.
func plan_to_pixel(level: String, east: float, north: float) -> Variant:
	var geo := geometry(level)
	var size := cell_size(level)
	if geo == null or size <= 0:
		return null
	var unit := _plan_unit(geo, size)
	var p := geo.cell_space_to_pixel(east / unit[0] + geo.width / 2.0, geo.height / 2.0 - north / unit[1])
	return {"x": p[0], "y": p[1]}


## Plan meters -> the cell of a level there (Vector2i), or null off the level.
func plan_to_cell(level: String, east: float, north: float) -> Variant:
	var p = plan_to_pixel(level, east, north)
	return null if p == null else geometry(level).pixel_to_cell(p.x, p.y)


## Prop locations of the copy's plan (locations or choose_locations of its levels) as they are
## for this copy: with world and facing in the world. x, y stay the level's pixels.
func place_locations(copy: Dictionary, locs: Array) -> Array:
	var out := []
	for loc in locs:
		var placed: Dictionary = loc.duplicate()
		var p = pixel_to_plan(loc.map, loc.x, loc.y)
		placed.world = null if p == null else plan_to_world(copy, p.x, p.y)
		placed.facing = facing_in_world(copy, loc.facing)
		out.append(placed)
	return out


# ---------------------------------------------------------------------------
# Heights
# ---------------------------------------------------------------------------

## The height raster of root's world, as the editor's server builds it
## (world_heights/<root>.r32 and .json): {root, cols, rows, west, north, spacing_x,
## spacing_y, wraps_x, values: PackedFloat32Array of meters, row-major from the north-west}.
## Sample (i, j) is at (west + (i + 0.5) * spacing_x, north - (j + 0.5) * spacing_y).
## null if there isn't one (the root has no heights, or the editor hasn't built it).
## Read once; open the world set again for a fresh copy.
func world_heights(root: String) -> Variant:
	if not _heights.has(root):
		_heights[root] = _read_world_heights(root)
	return _heights[root]


## Ground height (meters) at world point (x, y) of root's world: bilinear between the
## samples around it, holding the edge value past the outer ones. null off the raster or
## without one; a world that wraps continues round.
func world_height(root: String, x: float, y: float) -> Variant:
	var h = world_heights(root)
	if h == null:
		return null
	var cols: int = h.cols
	var rows: int = h.rows
	var east: float = h.west + cols * h.spacing_x
	var south: float = h.north - rows * h.spacing_y
	if y > h.north or y < south or (not h.wraps_x and (x < h.west or x > east)):
		return null
	var fx: float = (x - h.west) / h.spacing_x - 0.5
	fx = fposmod(fx, cols) if h.wraps_x else clampf(fx, 0.0, cols - 1)
	var fy: float = clampf((h.north - y) / h.spacing_y - 0.5, 0.0, rows - 1)
	var c0 := floori(fx)
	var r0 := floori(fy)
	var tx := fx - c0
	var ty := fy - r0
	var c1: int = (c0 + 1) % cols if h.wraps_x else mini(c0 + 1, cols - 1)
	var r1 := mini(r0 + 1, rows - 1)
	var v: PackedFloat32Array = h.values
	return ((v[r0 * cols + c0] * (1 - tx) + v[r0 * cols + c1] * tx) * (1 - ty)
		+ (v[r1 * cols + c0] * (1 - tx) + v[r1 * cols + c1] * tx) * ty)


func _read_world_heights(root: String) -> Variant:
	var base := folder.path_join(WORLD_HEIGHTS_DIR).path_join(root)
	if not FileAccess.file_exists(base + ".json") or not FileAccess.file_exists(base + ".r32"):
		return null
	var meta = JSON.parse_string(FileAccess.get_file_as_string(base + ".json"))
	if typeof(meta) != TYPE_DICTIONARY or meta.get("format") != "float32le":
		return null
	var values := FileAccess.get_file_as_bytes(base + ".r32").to_float32_array()
	var cols := int(meta.get("cols", 0))
	var rows := int(meta.get("rows", 0))
	if cols < 1 or rows < 1 or values.size() != cols * rows:
		return null
	return {"root": root, "cols": cols, "rows": rows, "west": float(meta["west"]), "north": float(meta["north"]),
		"spacing_x": float(meta["spacingX"]), "spacing_y": float(meta["spacingY"]),
		"wraps_x": bool(meta.get("wrapsX", false)), "values": values}
