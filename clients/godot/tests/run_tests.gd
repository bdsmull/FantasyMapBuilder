## The Godot world-coordinate addon against the shared test suite
## (clients/conformance/expected.json, written by the editor's reference implementation).
##
## Run (from the repository root):
##   godot --headless --path clients/godot --import
##   godot --headless --path clients/godot --script res://tests/run_tests.gd
## Exits 0 when every check passes, 1 otherwise.
extends SceneTree

const TOL := 1e-6

var _failures := 0
var _checks := 0


func _init() -> void:
	var conformance := ProjectSettings.globalize_path("res://").path_join("../conformance").simplify_path()
	var expected = JSON.parse_string(FileAccess.get_file_as_string(conformance.path_join("expected.json")))
	var ws := WorldSetCoords.open(conformance.path_join("Conformance"))
	if typeof(expected) != TYPE_DICTIONARY or ws == null:
		printerr("Couldn't read the conformance files under ", conformance)
		quit(1)
		return
	_run(ws, expected)
	var expected_heights = JSON.parse_string(FileAccess.get_file_as_string(conformance.path_join("expected_heights.json")))
	if typeof(expected_heights) != TYPE_DICTIONARY:
		_check(false, "can't read expected_heights.json")
	else:
		_run_heights(ws, expected_heights)
	_check_scales(conformance.path_join("../../frontend/src/data/mapScales.json").simplify_path())
	var expected_locations = JSON.parse_string(FileAccess.get_file_as_string(conformance.path_join("expected_locations.json")))
	if typeof(expected_locations) != TYPE_DICTIONARY:
		_check(false, "can't read expected_locations.json")
	else:
		_run_locations(ws, expected_locations)
	var expected_plans = JSON.parse_string(FileAccess.get_file_as_string(conformance.path_join("expected_floorplans.json")))
	if typeof(expected_plans) != TYPE_DICTIONARY:
		_check(false, "can't read expected_floorplans.json")
	else:
		_run_floor_plans(ws, expected_plans)
	print("%d checks, %d failed" % [_checks, _failures])
	quit(1 if _failures > 0 else 0)


func _check(ok: bool, what: String) -> void:
	_checks += 1
	if not ok:
		_failures += 1
		printerr("FAIL: ", what)


func _close(got: Variant, want: Array, what: String) -> void:
	var ok: bool = got != null and absf(float(got.x) - float(want[0])) <= TOL and absf(float(got.y) - float(want[1])) <= TOL
	_check(ok, "%s: got %s, want %s" % [what, str(got), str(want)])


## The addon embeds the scale table (it must work outside this repository). The editor and
## its server share one file; this fails if the addon's copy drifts from it.
func _check_scales(path: String) -> void:
	var shared = JSON.parse_string(FileAccess.get_file_as_string(path))
	if typeof(shared) != TYPE_ARRAY or shared.is_empty():
		_check(false, "can't read the shared scale table %s" % path)
		return
	var ids := []
	for s in shared:
		ids.append(s["id"])
	for id in WorldSetCoords.SCALES:
		_check(id in ids, "scale '%s' is in the addon but not in the shared table" % id)
	var ws := WorldSetCoords.new()
	for s in shared:
		var id: String = s["id"]
		var meters := float(s["metric"]["metersPerUnit"])
		var feet := float(s["imperial"]["feetPerUnit"])
		var embedded = WorldSetCoords.SCALES.get(id)
		_check(embedded != null and embedded[0] == meters and embedded[1] == feet,
			"scale '%s': the addon has %s, the shared table [%s, %s]" % [id, str(embedded), meters, feet])
		# And through the addon's own code, with its unit conversion
		ws._maps[id] = {"properties": [{"name": "scale", "type": "string", "value": id}]}
		for units in ["metric", "imperial"]:
			ws.units = units
			var want := meters if units == "metric" else feet * 0.3048
			_check(absf(ws.cell_size(id) - want) <= 1e-12 * want,
				"%s cell size of scale '%s': got %s, want %s" % [units, id, ws.cell_size(id), want])


func _run(ws: WorldSetCoords, expected: Dictionary) -> void:
	_check(ws.name == "Conformance", "world set name")
	_check(Array(ws.roots()) == expected["roots"], "roots: %s" % str(ws.roots()))

	for map_name in expected["cellSizes"]:
		var want = expected["cellSizes"][map_name]
		var got := ws.cell_size(map_name)
		_check((want == null and got < 0) or (want != null and absf(got - want) <= 1e-9 * absf(want)),
			"cell size of %s: got %s, want %s" % [map_name, got, want])

	for map_name in expected["frames"]:
		var want = expected["frames"][map_name]
		var f = ws.frame(map_name)
		if want == null:
			_check(f == null, "%s has no frame" % map_name)
			continue
		_check(f != null and f.root == want["root"], "root of %s" % map_name)
		var r = ws.world_rect(map_name)
		for side in want["rect"]:
			_check(r != null and absf(r[side] - want["rect"][side]) <= TOL,
				"%s rect %s: got %s, want %s" % [map_name, side, str(r), want["rect"][side]])

	for c in expected["pixelToWorld"]:
		_close(ws.pixel_to_world(c["map"], c["pixel"][0], c["pixel"][1]), c["world"], "pixel_to_world %s %s" % [c["map"], c["pixel"]])
	for c in expected["cellToWorld"]:
		_close(ws.cell_to_world(c["map"], int(c["cell"][0]), int(c["cell"][1])), c["world"], "cell_to_world %s %s" % [c["map"], c["cell"]])
	for c in expected["worldToPixel"]:
		_close(ws.world_to_pixel(c["map"], c["world"][0], c["world"][1]), c["pixel"], "world_to_pixel %s %s" % [c["map"], c["world"]])
	for c in expected["worldToCell"]:
		var got = ws.world_to_cell(c["map"], c["world"][0], c["world"][1])
		var want = c["cell"]
		var ok: bool = (want == null and got == null) or (want != null and got != null and got.x == int(want[0]) and got.y == int(want[1]))
		_check(ok, "world_to_cell %s %s: got %s, want %s" % [c["map"], c["world"], str(got), str(want)])
	for c in expected["mapsAt"]:
		var got := ws.maps_at(c["root"], c["world"][0], c["world"][1])
		var names := []
		for m in got:
			names.append(m.name)
		var want_names := []
		for m in c["maps"]:
			want_names.append(m["name"])
		_check(names == want_names, "maps_at %s %s: got %s, want %s" % [c["root"], c["world"], names, want_names])
		if names == want_names:
			for i in got.size():
				_check(got[i].z == int(c["maps"][i]["z"]), "maps_at z of %s" % got[i].name)
				_close(got[i].pixel, c["maps"][i]["pixel"], "maps_at pixel of %s" % got[i].name)

	for root in expected["worldWidths"]:
		var want = expected["worldWidths"][root]
		_check(ws.world_width(root) == (0.0 if want == null else float(want)), "world width of %s: got %s, want %s" % [root, ws.world_width(root), str(want)])
	for c in expected["wrapDelta"]:
		_check(absf(ws.wrap_delta(c["root"], c["from"], c["to"]) - float(c["delta"])) <= TOL, "wrap_delta %s" % str(c))

	_check(expected["regionsAt"].size() > 0, "region cases")
	for c in expected["regionsAt"]:
		var got = ws.regions_at(c["map"], c["world"][0], c["world"][1])
		var want = c["regions"]
		if want == null:
			_check(got == null, "regions_at %s %s: got %s, want null" % [c["map"], c["world"], str(got)])
			continue
		var pairs := []
		if got != null:
			for r in got:
				pairs.append([r.name, r.map])
		_check(got != null and pairs == want, "regions_at %s %s: got %s, want %s" % [c["map"], c["world"], str(pairs), str(want)])
	_check(ws.in_region("city", 391250.0, -293428.571429, "THE BOWL"), "in_region ignores case")
	_check(not ws.in_region("city", 391250.0, -293428.571429, "Far Isles"), "in_region: not there")
	_check(ws.pixel_to_world("loose", 0, 0) == null, "unplaced map has no world position")
	_check(ws.frame("no-such-map") == null, "unknown map has no frame")


func _run_heights(ws: WorldSetCoords, expected: Dictionary) -> void:
	for root in ws.roots():
		_check((ws.world_heights(root) != null) == (root in expected["rasters"]), "world heights of %s" % root)
	_check(ws.world_height("band", 0, 0) == null, "a map that isn't a root has no world heights")
	for c in expected["worldHeight"]:
		var got = ws.world_height(c["root"], c["world"][0], c["world"][1])
		var want = c["height"]
		var ok: bool = (want == null and got == null) or (want != null and got != null and absf(got - float(want)) <= TOL)
		_check(ok, "world_height %s %s: got %s, want %s" % [c["root"], c["world"], str(got), str(want)])


static func _same(a: Variant, b: Variant) -> bool:
	return JSON.stringify(a, "", true) == JSON.stringify(b, "", true)


func _pair(got: Variant, want: Variant, what: String) -> void:
	if want == null:
		_check(got == null, "%s: got %s, want null" % [what, str(got)])
		return
	var ok: bool = got != null and absf(float(got[0]) - float(want[0])) <= TOL and absf(float(got[1]) - float(want[1])) <= TOL
	_check(ok, "%s: got %s, want %s" % [what, str(got), str(want)])


## Prop locations and the default chooser (clients/conformance/expected_locations.json).
func _run_locations(ws: WorldSetCoords, expected: Dictionary) -> void:
	for c in expected["hashes"]:
		_check(WorldSetCoords.fnv1a32(c["text"]) == int(c["fnv1a32"]), "fnv1a32 '%s'" % c["text"])
	for c in expected["draws"]:
		var rnd := WorldSetCoords.location_random(c["seed"], c["map"])
		for v in c["values"]:
			var got := rnd.next()
			_check(got == float(v), "draw for %s/%s: got %s, want %s" % [c["seed"], c["map"], var_to_str(got), var_to_str(float(v))])
	_check(ws.location_kinds() == null, "location_kinds: none of its own, so null")
	for map_name in expected["maps"]:
		var want: Dictionary = expected["maps"][map_name]
		_check(absf(ws.pixels_per_meter(map_name) - float(want["pixelsPerMeter"])) <= TOL, "pixels_per_meter %s" % map_name)
		var got := ws.locations(map_name)
		_check(got.size() == want["locations"].size(), "%s: %d locations, want %d" % [map_name, got.size(), want["locations"].size()])
		for i in mini(got.size(), want["locations"].size()):
			var g: Dictionary = got[i]
			var w: Dictionary = want["locations"][i]
			var what := "%s location %d" % [map_name, int(w["id"])]
			_check(g.id == int(w["id"]) and g.layer == w["layer"] and g.name == w["name"] and g.kind == w["kind"] and g.group == w["group"],
				"%s: got %s" % [what, str([g.id, g.layer, g.name, g.kind, g.group])])
			_check(_same(g.properties, w["properties"]), "%s properties: got %s, want %s" % [what, str(g.properties), str(w["properties"])])
			_pair([g.x, g.y], w["pixel"], what + " pixel")
			_pair(null if g.world == null else [g.world.x, g.world.y], w["world"], what + " world")
			_pair(g.footprint, w["footprint"], what + " footprint")
			_check(absf(g.facing - float(w["facing"])) <= TOL, "%s facing %s" % [what, str(g.facing)])
			_check(absf(g.chance - float(w["chance"])) <= 1e-12, "%s chance %s" % [what, str(g.chance)])
		var rules := ws.group_rules(map_name)
		var want_rules := {}
		for g in want["groupRules"]:
			var r: Dictionary = want["groupRules"][g]
			want_rules[g] = {"together": float(r["together"])} if r.has("together") else {"min": int(r["min"]), "max": int(r["max"])}
		_check(_same(rules, want_rules), "%s group rules: got %s, want %s" % [map_name, str(rules), str(want["groupRules"])])
		for c in want["choices"]:
			var ids := []
			for l in ws.choose_locations(map_name, c["seed"]):
				ids.append(l.id)
			var want_ids := []
			for id in c["used"]:
				want_ids.append(int(id))
			_check(ids == want_ids, "%s choice for seed '%s': got %s, want %s" % [map_name, c["seed"], str(ids), str(want_ids)])
	var as_int := []
	for l in ws.choose_locations("cellar", 42):
		as_int.append(l.id)
	var as_text := []
	for l in ws.choose_locations("cellar", "42"):
		as_text.append(l.id)
	_check(as_int == as_text, "a number seed is its digits")
	_check(ws.locations("world").is_empty() and ws.choose_locations("world", 1).is_empty(), "a map without locations")
	# A roller: successive rolls of one map from one seed
	for c in expected["rolls"]:
		var roller := ws.location_roller(c["seed"])
		for i in c["rolls"].size():
			var ids := []
			for l in roller.choose_locations(c["map"]):
				ids.append(l.id)
			var want := []
			for id in c["rolls"][i]:
				want.append(int(id))
			_check(ids == want, "roll %d of %s with seed '%s': got %s, want %s" % [i + 1, c["map"], c["seed"], str(ids), str(want)])
	var alone := ws.location_roller("tavern")
	var mixed := ws.location_roller("tavern")
	var alone_ids := []
	var mixed_ids := []
	for i in 4:
		alone_ids.append(_ids(alone.choose_locations("cellar")))
		mixed.choose_locations("province")
		mixed_ids.append(_ids(mixed.choose_locations("cellar")))
	_check(alone_ids[0] == _ids(ws.choose_locations("cellar", "tavern")), "a roller's first roll is choose_locations")
	_check(mixed_ids == alone_ids, "rolls of other maps in between change nothing")
	# A roller on a game's own list: different picks on different rolls
	var own := WorldSetCoords.LocationRoller.new("x")
	var own_list := []
	for l in ws.locations("cellar"):
		if l.group == "Patrons":
			own_list.append(l)
	var picks := {}
	for i in 12:
		picks[own.choose_among(own_list, {}, "cellar")[0].id] = true
	_check(picks.size() > 1, "a roller on a game's own list picks differently on different rolls")
	# A game can filter or add locations first: the rules apply to what it passes
	var patrons := ws.locations("cellar").filter(func(l): return l.group == "Patrons")
	_check(WorldSetCoords.choose_among(patrons, {}, "x", "cellar").size() == 1, "choose_among: no rule, exactly one")
	_check(WorldSetCoords.choose_among(patrons, {"Patrons": {"min": 5, "max": 9}}, "x", "cellar").size() == 3, "choose_among: capped at what there is")
	_check(WorldSetCoords.choose_among(patrons, {"Patrons": {"together": 1.0}}, "x", "cellar").size() == 3
		and WorldSetCoords.choose_among(patrons, {"Patrons": {"together": 0.0}}, "x", "cellar").is_empty(), "choose_among: all together, or none")


## A position {x, y} (or null) against [x, y] (or null).
func _spot(got: Variant, want: Variant, what: String) -> void:
	_pair(null if got == null else [got.x, got.y], want, what)


## Floor plans and their copies (clients/conformance/expected_floorplans.json).
func _run_floor_plans(ws: WorldSetCoords, expected: Dictionary) -> void:
	var names := []
	for want in expected["plans"]:
		names.append(want["name"])
		var plan = ws.floor_plan(want["name"])
		var levels := []
		for z in plan.levels:
			levels.append([float(z), plan.levels[z]])
		for h in want["heights"]:
			_pair([plan.heights[int(h[0])], plan.floors[int(h[0])]], [h[1], h[2]], "heights of %s level %d" % [want["name"], h[0]])
		_check(plan.storey == want["storey"] and plan.type == want["type"] and _same(levels, want["levels"]), "floor plan %s: got %s" % [want["name"], str(plan)])
		_check(_same(plan.outline, want["outline"]), "outline of %s: got %s" % [want["name"], str(plan.outline)])
	names.sort()
	_check(Array(ws.floor_plans()) == names, "floor_plans: got %s" % str(ws.floor_plans()))
	_check(ws.floor_plan("No Such Plan") == null, "a missing floor plan")
	_check(ws.copies("world").is_empty() and ws.copies("no-such-map").is_empty(), "maps without copies")

	for want in expected["levels"]:
		var level: String = want["name"]
		for c in want["cells"]:
			_spot(ws.cell_to_plan(level, int(c["cell"][0]), int(c["cell"][1])), c["plan"], "cell_to_plan %s %s" % [level, c["cell"]])
		for s in want["spots"]:
			_spot(ws.plan_to_pixel(level, s["plan"][0], s["plan"][1]), s["pixel"], "plan_to_pixel %s %s" % [level, s["plan"]])
			_spot(ws.pixel_to_plan(level, s["pixel"][0], s["pixel"][1]), s["plan"], "pixel_to_plan %s %s" % [level, s["pixel"]])
			var cell = ws.plan_to_cell(level, s["plan"][0], s["plan"][1])
			_pair(null if cell == null else [cell.x, cell.y], s["cell"], "plan_to_cell %s %s" % [level, s["plan"]])
	_check(WorldSetCoords.level_name("Great Hall", -1) == "Great Hall@-1", "level_name")
	_check(ws.frame("Great Hall@0") == null and ws.cell_to_plan("Great Hall@7", 0, 0) == null, "a level has no place; a missing one no cells")

	var by_seed := {}
	for map_name in expected["copies"]:
		var got := ws.copies(map_name)
		var want: Array = expected["copies"][map_name]
		_check(got.size() == want.size(), "%s: %d copies, want %d" % [map_name, got.size(), want.size()])
		for i in mini(got.size(), want.size()):
			var g: Dictionary = got[i]
			var w: Dictionary = want[i]
			var what := "copy %s" % w["seed"]
			by_seed[g.seed] = g
			_check(g.id == int(w["id"]) and g.map == map_name and g.layer == w["layer"] and g.name == w["name"] and g.plan == w["plan"]
				and g.mirror == w["mirror"] and g.seed == w["seed"] and _same(g.properties, w["properties"]), "%s: got %s" % [what, str(g)])
			_check(absf(g.rotation - float(w["rotation"])) <= TOL, "%s rotation %s" % [what, str(g.rotation)])
			_pair([g.x, g.y], w["pixel"], what + " pixel")
			_spot(g.world, w["world"], what + " world")
			_spot(ws.ground_point(g), w["groundPoint"], what + " ground_point")
			for s in w["spots"]:
				_spot(ws.plan_to_world(g, s["plan"][0], s["plan"][1]), s["world"], "%s plan_to_world %s" % [what, s["plan"]])
				if s["world"] != null:
					_spot(ws.world_to_plan(g, s["world"][0], s["world"][1]), s["plan"], "%s world_to_plan %s" % [what, s["world"]])
					_check_node(g, s["plan"], s["world"], what)
	_check(ws.world_to_plan(ws.copies("vault")[0], 1, 1) == null, "a copy on an unplaced map")

	for c in expected["copiesAt"]:
		var got := ws.copies_at(c["map"], c["world"][0], c["world"][1])
		var want: Array = c["copies"] if c["copies"] != null else []
		var got_ids := got.map(func(h): return h.copy.id)
		_check(got_ids == want.map(func(h): return int(h["id"])), "copies_at %s %s: got %s, want %s" % [c["map"], c["world"], str(got_ids), str(want)])
		for i in mini(got.size(), want.size()):
			_spot(got[i].plan_point, want[i]["plan"], "copies_at %s %s spot" % [c["map"], c["world"]])

	for c in expected["locations"]:
		var copy: Dictionary = by_seed["%s#%d" % [c["map"], int(c["copy"])]]
		var what := "%s in %s" % [c["level"], copy.seed]
		var placed := ws.place_locations(copy, ws.locations(c["level"]))
		_check(placed.size() == c["locations"].size(), "%s: %d locations" % [what, placed.size()])
		for i in mini(placed.size(), c["locations"].size()):
			var w: Dictionary = c["locations"][i]
			_check(placed[i].id == int(w["id"]) and absf(wrapf(placed[i].facing - float(w["facing"]), -180.0, 180.0)) <= TOL,
				"%s location %d: got %s" % [what, int(w["id"]), str(placed[i])])
			_spot(placed[i].world, w["world"], "%s location %d world" % [what, int(w["id"])])
		_check(_ids(ws.choose_locations(c["level"], copy.seed)) == c["used"].map(func(id): return int(id)), "%s: the ones its seed uses" % what)


## A copy as a Node3D (x east, -z north), as the addon's README places one: a spot of the plan
## comes out where plan_to_world says. Local to the copy, as Node3D has 32-bit floats.
func _check_node(copy: Dictionary, plan: Array, world: Array, what: String) -> void:
	var node := Node3D.new()
	node.rotation.y = -deg_to_rad(copy.rotation)
	node.scale.x = -1.0 if copy.mirror else 1.0
	var p := node.transform * Vector3(plan[0], 0.0, -plan[1])
	_check(absf(p.x - (world[0] - copy.world.x)) < 1e-4 and absf(-p.z - (world[1] - copy.world.y)) < 1e-4,
		"%s as a node: plan %s came out at %s" % [what, str(plan), str(p)])
	node.free()


func _ids(locs: Array) -> Array:
	var out := []
	for l in locs:
		out.append(int(l.id))
	return out
