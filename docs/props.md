# Prop locations

A **prop location** is a spot where a game *may* put something: a door, a chest, a bed, a
campfire, a spawn point. The map says what could go where, and the rules for choosing; the
game (or any other client) decides what actually does, often at random. A fixed prop (the
front door, the quest chest) is just a location that's always used.

Locations sit over the ground: placing a chest never changes the terrain under it.

---

## Placing locations

Use the **Points** tool (`5`). Pick the kind in the panel's **New** list (**Plain point** for
an ordinary named point), then click the map. A new location goes on the active object layer
and is selected.

| Task | How |
|---|---|
| Select one | Click its marker, or anywhere inside its footprint; or its name in the panel's **On this map** list, which also centres the map on it |
| Move it | Drag it |
| Turn it | Drag the round handle beyond its facing arrow, or type the **Facing** in degrees (clockwise from up the map) |
| Delete it | **Delete point**, or `Delete` |

## What a location has

| Field | Meaning |
|---|---|
| **Kind** | Door, chest, bed … It sets the icon and colour, and the footprint a new one gets. Changing the kind gives the location that kind's footprint |
| **Facing** | The way it faces, shown by the arrow: degrees clockwise, 0 facing up the map |
| **Footprint** | The area it takes up, across × along its facing, in meters on a map with a scale. **×** makes it a point with no area; **Add** gives it one |
| **Chance** | How likely a game is to use it, 0–100%. 100% (the default) is always. Below 100% it has dashed outlines; in a group used all together (below), the group's chance decides that. At 0% it's switched off: never used |
| **Group** | A name it shares with other locations chosen together (below): pick one of the map's groups, or **New group…** to start one. Locations in a group have a ring in the group's colour |
| **Name**, **Properties** | Like any object: e.g. a `note`, or anything the game reads |

Every field applies as you type, and each visit to a field is one undo step.

## Groups

A **group** is a set of locations a game chooses among together. The panel's **Groups** section
sets how each group is used:

- **Use some**, with the fewest and the most: **1 – 1** means exactly one of them. A new group
  uses exactly one.
- **All together**, with a chance: every one of them is used, or none is.

For example:

- "Exactly one of these 4 chests": put the chests in one group, **Use some 1 – 1**.
- "One to three of these beds": **Use some 1 – 3**.
- "A table *or* a bed here": put a table and a bed at the same spot, in one group, **Use some 1 – 1**.
- "A trapdoor and the lever that opens it, half the time": put both in one group,
  **All together 50%**. The game uses both or neither.

In a group that uses some, the **chance** of each location is its weight: a location at 50% is
picked half as often as one at 100%. In a group used all together, only the group's chance
counts. When you switch a group to **All together**, it starts with its locations' chance if
they all have the same one, else 100%.

In both, **0% switches a location off**: it's never used, and the rest of its group carries on
without it. So a trapdoor at 0% leaves its lever to appear alone; set the group's chance to 0%
to leave out both. Renaming a group in the **Groups** section renames it on every location in it.

Groups belong to one map. Rules across maps ("at most three taverns in this town") aren't
supported yet.

## Sample roll

To see how a room could come out, tick **Sample roll** in the Points panel. The locations that
roll doesn't use are faded on the map and marked "unused" in the panel's list; the panel says how
many are used. Type any **Seed** (text or a number), then press **🎲 Roll again** to step through
that seed's rolls (**◀** goes back). The panel shows which roll you're on. Turning the sample
roll off and on, or changing the seed, starts again at roll 1, so you see the same sequence
again. The seed is remembered in this browser; the roll shows only with the Points tool.

A roll doesn't change the map. It uses the [default chooser](file-format.md#the-default-chooser),
the same one the client libraries offer, and a game gets exactly the locations shown: roll 1 is
`choose_locations(map, seed)`, and roll *n* is the *n*th `choose_locations(map)` of a
`location_roller(seed)`. So a town of identical houses can share one seed: each house is the
next roll.

## Kinds

The built-in kinds, as the **Kind** menus list them:

| Category | Kinds |
|---|---|
| Openings | Door, Window |
| Furniture | Bed, Table, Chair, Shelf, Cabinet |
| Containers and loot | Chest, Barrel, Crate, Loot (items lying loose) |
| Fire and light | Fireplace, Campfire, Light source |
| Features | Well, Statue, Sign, Lever |
| Characters | Spawn point, NPC |

Each has an icon, a colour and (for things that take up room) a footprint, e.g. a bed is
1 × 2 m. Kinds say *what* goes there; the details are the location's properties. For example,
whose spawn point it is, or whether an NPC is friendly, can be a property such as `for` or
`hostile`, which the game reads.

### Editing a world set's kinds

**Edit → Prop Kinds…** (or **Edit…** beside the Points panel's **New** list) edits the open world
set's kinds. Every map in the world set uses its list; maps don't keep a copy.

| Task | How |
|---|---|
| Change a kind | Edit its icon (an emoji, or one or two letters), name, footprint (blank for a spot with no area) or colour. Pick its **category** from the list's categories, or **New category…** to type a new one |
| Starting properties | **Properties ▾** on its row: properties new locations of the kind start with, e.g. `deity` for an altar |
| Reorder | **↑** / **↓**: the Kind menus follow this order, grouped by category |
| Add a kind | **Add kind**. Its ID follows its name until you type one; the ID can't change once saved |
| Remove a kind | **×** |
| Bring back built-in kinds | **Add missing built-ins** adds the built-in kinds the list lacks, each after the others of its category. The kinds you have stay as they are |
| Start over | **Reset to built-in** |
| Copy from another world set | **Copy from world set…**: add the kinds it has that this list lacks, or use its whole list |

Nothing changes until **Save**. What a change reaches:

- A kind's name, icon, colour and category show on every map at once: locations store only
  the kind's ID (as their type).
- Its footprint and properties are what *new* locations start with; locations already placed
  keep theirs.
- Removing a kind leaves its locations in place: they're drawn in a neutral colour, and the
  panel shows their type as "(no such kind)". Add the kind back (same ID) and they pick it up
  again.

Until you save a change, a world set has no list of its own and uses the built-in kinds, so
kinds added to the editor later appear in it. Once it has its own list (`locationKinds` in the
[world set file](file-format.md#world-set-file)), use **Add missing built-ins** to pick up new
ones. Saving a list that's the same as the built-in one removes it again.

## For game clients

What a client reads is described in [File Format](file-format.md#prop-locations). In short: a
location's kind is its object type, its position is the centre of its footprint (or the point),
and its facing is the object's `rotation`. `chance` and `group` are custom properties, and the
map's `locationGroups` property holds the group rules.

The rules say which choices are valid; how a game picks among them is up to it. The client
libraries for Godot and Python ([Using the libraries](world-coordinates.md#using-the-libraries))
read a map's locations and offer a **default chooser**: give it a seed (e.g. a save game's, or a
day number) and it picks the locations used, the same way every time for that seed and map, in
every library. A game can also filter the locations first, or use its own rules. On a [floor
plan](floorplans.md#in-a-game), they place a level's locations for each copy of the plan.
