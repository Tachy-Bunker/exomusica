# Exomusica backlog (kept through chat compaction: update this file with every delivery)

Last updated: 2026-12-09, the fourth round (the reel of all chats replaces the figure; see the end of this file). Before that: 2026-12-09, the third round (the figure of all chats, the room bar, the time strip, the bubble room, links with any scheme, the first-paint fix; see the end of this file). Before that: 2026-12-09, the second chat round: the long-press fan, the time slider window, composer keys, grouped view, every member follows every chat, the phone chat and bubble, the observatory joystick and the Tree view (see the end of this file). Before that: 2026-12-09, the chat dock round. Before that: 2026-12-07, the Observatory, XenoLab and Releases round. Before that: 2026-12-04, the playlist track order. Before that: 2026-12-02, the Soundbay and homepage rounds. Before that: 2026-11-30, the round of owner fixes on Soundbay, Telemetry, the homepage, the faceplate, the analyzer and album pictures (see the end of this file). Before that: 2026-11-23, the Soundbay redesign and the Telemetry Observatory. Before that: 2026-11-19, the homepage, chat, Log, zoom, Merch, album release-date and weight-based postage round. Before that: Soundbay phone buttons and the Merch front. Before that: the 2026-11-19 sync check. Before that: fix415 (merch store; homepage admin for releases and the Echo pool; open calls in Exo-Events; video persistence; album release cards in Featured and the Log; editor guide; donate origin; see the fix415 section at the end). Before that: fix414 (site round: video embeds and YouTube consent, site buttons in articles, nested inline formatting, Log drag-and-drop order and the Log beside every study, album release parent page, custom credit tags, article credit chips, homepage Crew / Ticket stubs / Sleeve wall, Probe admin-only with a Zoom menu; see the fix414 section at the end). Before that: fix411 (trash, P35: deleted rooms, corridors, prefabs, themes and pictures wait 30 days; the admin restores or purges them; sounds join with P3). Calendar backend in fix412 (collaborative calendars: the open and the password-in-link kind, events, pictures, link previews; the page follows). Before that: fix410 (room packages, P1: export a room as `.exoroom`, import a package onto a room with a preview; pictures reused by checksum). Before that: fix409 (map checks, P7: the admin map lists what is wrong and Open selects the room). Before that: fix408 (warp and draft test with milestone states, P8; the doors are rebuilt in place, the draft is never saved). Before that: fix407 (counter and switch actors, P40; the backend room document copy was out of date and is synced again). Before that: fix406 (map links: corridors that join by wall position, gated corridors, lift destination lists; P10, P11 and P12 in part, P22/P26/P27 decided). Before that: the verified Prime roadmap v2 (docs only, after fix405: the RUDE engine list, P1–P40, checked against the source archives). Before that: the lift (fix405): a pad in every room, a cabin that lists the open rooms, a ride to a platform. Before that: the scan visor on the right button, Space never scans; sealed doors gated by a milestone set in admin (fix404). Before that: the Hull as a straight hall with a door per milestone on both side walls (fix403). Before that: the Hull (fix402): a door in the Core, a ring hall, and the milestone cards. Before that: one ambience per page (fix401), inscription links (fix400), the site computer (fix399), one player per page (fix398). Before that: page terminals in the room, the Core card on the homepage, Find in room with the Hidden switch (fix397). Before that: scan key is Enter and Space always jumps, Log export zip, room presence totals on the homepage, branch chat ticker in the room (fix395, fix396). Before that: riding moving platforms (fix394). Before that: jump key and touch Jump, corridor editor at real height (fix393). elevator spiral (fix392). corridor sky and specks (fix391). editor part 2 (fix390: seasons, neon trim, room hum, decals, visitor view, saved versions). **Start with `docs/ROOM_EDITOR_STATE.md`** (architecture, decisions, queue, checklist for the rooms line). Built milestone rewards are listed in `docs/HOMEPAGE_AND_NAV.md`.

## Prime-inspired roadmap (the RUDE engine), v2 from the source code, added after fix405
Sources: the three source archives, read from the code: `metaforce-main` (Metaforce), `PrimeWorldEditor-master` (PWE), `hecl-master` (HECL). Every claim in "What the references are" and "What they nailed" names its file. v1 of this section came from the landing pages and was wrong in places; the corrections are at the end.

### What the references are
- **Metaforce** (`README.md`): a reverse-engineered reimplementation of the Metroid Prime engine, rebuilt on the PrimeDecomp matching decompilation. The README says builds are unavailable while the project stabilises. Use it as a reference, not as a tool to run. Platforms listed: Windows, macOS, Linux (Vulkan), Android, iOS.
- **Prime World Editor** (`README.md`): Qt 6.5+ desktop editor for the Prime series and Donkey Kong Country Returns. The archive does not build alone: `templates/` is an empty submodule.
- **HECL** (`README.md`): a toolkit for asset pipelines. The `DataSpec` format modules that read Prime's game files are not in the archive (`.gitmodules` lists only libSquish, athena, boo and libjpeg-turbo). So HECL's reading of Prime's own formats cannot be checked from these sources, and this plan does not depend on it.

### What the original tools focused on, and the details they nailed
Metaforce (runtime and game logic):
- 69 script object types (`src/MetroidPrime/ScriptObjects`). Twelve are logic: Relay, RandomRelay, MemoryRelay, Timer, Counter, Switch, Dock, DockAreaChange, Trigger, BallTrigger, CameraHintTrigger, DamageableTrigger. Exomusica's wires cover most of this with fewer kinds.
- Timed presentation objects, which make up the cutscenes: ActorKeyframe (timed loop), CameraWaypoint (with field of view), CameraShaker, CameraFilterKeyframe, CameraBlurKeyframe, Midi (a song with a fade time), HUDMemo (a string-table entry shown for a set time).
- 14 tweak classes in `src/MetroidPrime/Tweaks`: Player, PlayerControl, PlayerGun, PlayerRes, Ball, Game, Gui, GuiColors, GunRes, Particle, Targeting, AutoMapper, SlideShow, and the root CTweaks. Balance numbers live in one place.
- A rich-text instruction engine in `src/Kyoto/Text`. A string can carry formatting.
- Precomputed visibility: `CPVSAreaSet` and `CPVSVisOctree` (`include/WorldFormat`). The renderer does not test every object.
- Warp and load: `--warp WORLD,AREA` (with optional memory relays and layer bits) and `--load-save` (memory card slot A), in `src/Metaforce/Runtime.cpp`.
- Original-data checks: `config/<version>/config.yml` names the `object_base` (`orig/<id>`) and the main.dol hash. `sha1/*.sha1` lists the hashes of built files. `orig/` is empty in the archive. It is where the owner places their own game files. The archive ships no game data.

Prime World Editor (`src/Core`, `src/Editor`):
- Project model: packages (named groups), resources (one file each in a virtual tree), a disc folder, and a dependency tree (`CDependencyTree`). Export is a cook step: extract, cook, repack, then build or merge an ISO (`CGameExporter`, `CGameProject`).
- Deleted resources go to a trash path (`CResourceStore`, `DeletedResourcePath`), so a delete can be recovered.
- Undo: about 30 command classes in `src/Editor/Undo` (32 headers, including base interfaces). Covered: create and delete resource and directory, move and rename, clone, paste, add, edit and delete links, property edits, array resize, save store.
- Editors for tweaks (`CTweakEditor`) and strings (`src/Editor/StringEditor`). String tables hold one entry per index, per language (`CStringTable`, `SLanguageData`).
- Logbook categories (`ELogbookCategory`): None, SpacePirateData, ChozoLore, Creatures, Research, Artifacts.
- Script links (`CLink`: state, message, sender, receiver) and layers (`CScriptLayer`: name, active, visible, instances).
- Quickplay (`src/Editor/NDolphinIntegration.cpp`): writes a prebuilt module and a patched copy of main.dol, hooks the loader at a fixed point, and starts Dolphin. A level can be tested without a full ISO build.
- Not present: a timeline or sequence editor. The only "keyframe" hits are resource and particle loader names.

HECL (`blender/hecl`, `driver`, `include/hecl/Blender`):
- Area export with lightmap modes NONE, ORIGINAL and CYCLES (`srea/__init__.py`).
- Adjacent areas link by position: a dock on one area and a dock on the next match when they are within 0.1 m (`swld/__init__.py`, line 28). No hand-made link is needed.
- Reads .blend files without running Blender (`SDNARead.hpp`), and can talk to a running Blender (`Connection.hpp`).
- Cook (`driver/ToolCook.hpp`): a file is skipped when its modification time has not changed since the last cook pass. `-f` forces a rebuild, `--fast` is a fast mode, and cooked data is hashed and cached.
- Shader source compiles to several targets; the sources name Metal, Vulkan/SPIR-V, HLSL, GX and GLSL.

### Exomusica now, against the references
| Area | Reference (from the code) | Exomusica now | Gap (to-do) |
|---|---|---|---|
| Structure | area tree; docks match by position (0.1 m) | branch tree, Explore map, Hull, doors, lifts (fix405) | auto-link by position (P10); map editor links (fix406) |
| Logic | 12 logic kinds: relays, timers, counters, switches, docks | wires: events, messages, delays, once; per-actor milestone gates | counter and switch actors (P40) |
| Layers | layers with name, active and visible flags | per-actor milestone gates | named layers (P13) |
| Timed presentation | keyframes, camera waypoints, shakes, filters, timed music and text | camera shots, delayed wires, text lines | timed presentation actors (P27) |
| Text | string table per language; rich text; HUD text by ID | lore, logbook, terminal pages; no keys, no languages | text table with name keys (P26) |
| Balance | 14 tweak classes in one root | constants in code | tweaks table in admin (P37) |
| Visibility | precomputed visibility per area | one room painted at a time, with budgets | visibility sets only if several rooms are drawn together (P38) |
| Logbook | six categories | logbook with completion per room | categories (P36) |
| Undo and deletes | ~30 undo commands; deletes go to a trash | `cleanDoc` on save; 10 saved versions per room (`ROOM_HISTORY`) | trash (built in fix411); history UI (P9) |
| Test and warp | warp to world and area; load save; quickplay | test play in the editor | warp and draft test (P8) |
| Import and export | cook, repack, ISO | textures and prefabs | room package (P1); prefab library (P2) |
| Models | HECL cook of meshes; Blender reading and live link | 12 fixed props, prisms | model import (P4); Blender route (P5) |
| Sound | Midi with fade time | synth sounds; drone player | track speaker (P22); sound library (P3) |
| Visors | (game) | Combat, Scan, Echo | Thermal (P15); X-ray (P16) |

### Building a complex map with no code (the workflow to aim for)
1. Models: prisms and the catalogue now; GLB import as named parts (P4); a Blender export guide (P5).
2. Pictures and sounds: libraries (textures exist; sounds in P3).
3. Text: a text table keyed by name, with CSV import (P26); logbook categories (P36).
4. Presentation: timed actors on a line now (P27); a timeline view later.
5. Map: rooms, corridors and lifts; doors link by position where they meet (P10, P11).
6. Logic: counters and switches as wire actors (P40).
7. Check and test: validation (P7); draft test without saving (P8).
8. Balance: tweaks in admin, clamped to the device tier (P37, P33).
9. Share and back up: room package (P1, built), prefabs (P2), trash (P35, built), history (P9).

### To-do (S = a day or less, M = a few days, L = a week or more; rough)
Authoring and import/export
- P1 Room package `.exoroom` (zip): room, textures, prefabs and a manifest with a format version. Import runs `cleanDoc`, dedupes textures by SHA-256 (SubtleCrypto), and refuses unknown versions and oversize files. S/M. No schema.
  Built in fix410: `frontend/src/lib/roomPackage.ts` (pure) and `roomPackageNet.ts`; the editor's Mood tab has Export and Import. The import previews first and saves the room as a new version (the old one stays in its history). The library's digests come from `GET /api/admin/room-textures/digests`, so the browser never downloads the library. Limits: the built-in sound names are not in a package (nothing to carry); library sounds come with P3.
- P2 Prefab library: list, search, export and import `.exoprefab`; usable in any branch. S. No schema.
- P3 Sound library: short clips (up to 300 kB, 20 s) like textures; attach to a speaker or a wire `play clip`. Loudness cap. M. Schema: sounds table.
- P4 Model import: GLB or OBJ, low poly (up to 12 parts, 300 triangles). Each part becomes a box or prism in the existing parts format; the model is a prop drawn with the same budget. M/L. No schema. Decided (owner): parts only, the fast option.
- P5 Blender route (the owner models in Blender): a guide and a small script that export GLB with named parts for P4. Do not parse .blend in the browser. HECL's `SDNARead` does that on desktop, and it is too heavy for weak devices. S for the guide, M for a script. Active: the owner models in Blender (decided).
- P6 Editor: multi-select, align and distribute, copy and paste across rooms and branches. S/M.
- P7 Validation panel: rooms with no walk path from the Core (doors and lifts count); sealed rooms with no gate; lifts with no destination; wires to missing actors; text keys missing in a language; actors outside their room; near the caps; doors that look linked but are not. S.
  Built in fix409: `frontend/src/lib/roomCheck.ts` (pure) and a Checks section on the admin map. It lists: rooms with no walk path from the Core (doors, corridors and lift links count); lift and corridor links to rooms that are not on the map; sealed rooms with no gate; gates that are not milestones (rooms, links and actors); wires to missing actors, and wires with an event or message the kind does not have; actors outside their room's walls; rooms near or over the actor and wire caps; walls that meet with no link (a note). Limits: text keys are not checked (P26 builds the text table first); the check reads the stored document, not the cleaned copy, because cleaning drops bad wires without a word; a room with no stored document is not checked for content.
- P8 Warp and draft test: warp to a room from admin. Test a draft in memory with milestone states as they are, all reached, or none reached. Nothing is saved and no version is written. The draft goes through the same `cleanDoc` path. This is Quickplay's idea without the build. S.
  Built in fix408: the room editor's test bar has a milestone select (as is, all reached, none reached); a Warp link on the admin map opens any room in a new tab. Switching the state rebuilds the room's doors and re-reads its gated actors; it re-runs the draft's wires only while testing. The draft is cleaned on every test start, and closing the editor puts the milestones back as they were. Limits: "all" covers the milestones the server lists; the Hull door's own visit state is unchanged by the test.
- P9 History UI: the last 10 saves, what changed, restore one, and restore from the trash (P35). S/M.
- P35 Trash for deleted rooms, prefabs, sounds and textures, kept 30 days, restorable from admin (PWE's `DeletedResourcePath`). S/M. Schema: a deleted-at column or a trash table; decide before writing.
  Built in fix411: `backend/src/lib/trashEntries.ts` (the entry format), `routes/trash.ts` (list, restore, purge; the sweep also drops entries past 30 days), and the delete routes for room documents (rooms, corridors, prefabs, themes: `room-doc`) and pictures (`room-textures`). The admin Trash page (`/admin/trash`) lists them in a second table. A restore puts a room back with its history, and a picture back under its old id; each one refuses with a sentence when the name or id is taken, or the library is full. Sounds are not in the trash: the sound library (P3) does not exist yet. Purge is permanent.
- P36 Logbook categories: lore, research, creatures, artifacts and field notes (PWE's `ELogbookCategory` is the model). A category field on each entry; the Logbook groups by it. S. Check whether the entry needs a schema field first.
- P37 Tweaks table in admin: balance values with defaults (lift ride time, lift radius, walk speed, gate counts, painter budgets per device tier) and per-branch overrides. Clamped to the device tier (P33). Metaforce's 14 tweak classes are the model; one root table, not one per feature. M. Schema: tweaks table.
- P38 Visibility sets: only if a scene draws more than one room at once. Check that first. If it does, precompute which rooms can be seen from each doorway (Metaforce's PVS). M.
- P39 Baked light: precomputed shading per room, saved with the room (HECL's lightmap modes). Only if the painter needs a lit look; measure on a weak device first. L, later.

Level structure
- P10 Map editor (built in fix406, part): stored corridors (`map_links`) join two rooms both ways; the Hull draws them, and each gets doors in the 3D rooms. Auto-link: when two walls meet within 0.1 m, the admin stores the corridor on drop (on by default; decided by the owner: it adds to the mystery and builds up discovery). Walls snap onto each other while dragging. Not yet: drawn shapes, and doors at the exact wall point (a door sits on the wall facing its neighbour, as before). Stored corridors stay when rooms are moved apart: remove them in the panel. M. Schema: `map_links` (fix406).
- P11 Editable lifts (built in fix406, part): a room's lift rows are its cabin's destinations, each with a gate. A room with no lift rows keeps "every open room" (queue item 8). Not yet: a cabin style, and the lift on the Scan map (lift rows show as dashed lines in the admin map only). M. Schema: `map_links`.
- P12 Door colours by gate (built in fix406, part): a corridor behind an unreached gate is red on the Scan map and its door in the room is red and labelled "gated" (sealed rooms stay grey). Not yet: a colour for lift pads and for plain locked doors. S. No schema.
- P13 Named layers: groups of actors (for example "after the show") toggled by a milestone or a wire. S/M.
- P14 Area name card when you enter a branch. S.
- P40 Counter and switch actors (built in fix407): a counter counts the wires that reach it ("count") and sends "reached" once when it has its number (1..99), until "reset". A switch is an invisible on/off that sends "shown"/"hidden". Both are invisible in the room and show in the plan. No schema (room document). Limit: a counter's count is set in the editor only.

Scan, discovery and discussion
- P15 Thermal visor: on the scan visor, rooms and tracks played recently glow (uses the lens in `heat.ts`). M.
- P16 X-ray visor: faint outlines of sealed rooms and hidden artifacts, names still hidden. Outlines reveal that a sealed room exists. Decided: the owner and admins see them; visitors never do. M.
- P17 Artifact threads: each scannable has a thread in the branch chat; the logbook entry links to it. M.
- P18 Field notes: visitors leave a short note on a wall spot; curators approve; approved notes become artifacts credited to the author. Needs a report button and a moderation queue first. M/L. Schema: notes table.
- P19 Credit: lore, survey and field notes show who wrote them. S. Schema: author field if missing.
- P20 Logbook hints: short hints revealed on request, from the text table (P26). S/M.
- P21 Completion percentage per branch on the Explore map, not only in the Logbook. S.

Music in the world
- P22 Track speaker: an actor that plays a track when you come near, or when a wire says so. Decided: any track from the website, or an upload. A fade time, as in Metaforce's Midi object. One player at a time, shared with the drone player. M/L. No schema.
- P23 Scan as a key: a personal gate "tracks scanned at least N" for sealed rooms and lifts. Needs per-member progress (queue item 3). M.
- P24 Multi-phase boss: phases (motif, inverted, faster), each changing lights and doors. M.
- P25 Music-reactive lights: light actors follow a track's loudness, at most two pulses a second (the strobe rule). M.

Cutscenes, text and objectives
- P26 Text table: keyed strings per language, edited in admin, CSV import and export. Keys are names (for example `core.terminal.1`), never numbers (decided). PWE's string tables are index-based, so one inserted line shifts every later text in every language. Names avoid that; P7 flags keys missing in a language. Markup: bold, line break and colour only; no scripts (Metaforce's rich-text engine is far larger than needed). Timed lines take a display time, like HUDMemo. M. Schema: texts table.
- P27 Timed presentation (decided: timed actors first): reframed. Prime's cutscenes are timed objects, not a timeline (PWE has no timeline either). Build first: timed actors (camera shot, camera shake, text line, track, light change) placed on a line, skippable, reduced motion cuts instead of moving. M. A timeline view over the same actors comes later, saved as `seq~<name>`, L. No schema for the first part.
- P28 Objectives: per visitor, in a Missions tab of the logbook: scan N tracks in a branch, visit a room, win a boss, reach a milestone. Text from P26. M. Schema: progress table.
- P29 Save station prop: restores integrity and saves your place (device storage now, account later). S/M. Schema for the account save.

Engine principles (from the references)
- P30 Versioned formats: every saved document (room, prefab, package, text table) has a version and an upgrade step. S.
- P31 Cook cache: textures and prop meshes cached by content hash; a file is re-processed only when its timestamp changes (HECL's cook rule). S/M.
- P32 One source document: the room document stays the single source for the 2D painter and any future renderer. Design rule, no task.
- P33 Device tiers: low, mid and high presets set the painter budgets explicitly. S. Feeds P37.
- P34 Import integrity: packages are checked for size, version and SHA-256 before anything is written. Metaforce's sha1 files only match known builds; they are not a security check. Part of P1.

Not in this plan
- Prime's own game files. Their formats are read by HECL's `DataSpec` modules, which are not in the archive, and the game data belongs to whoever owns the disc. Imports use GLB, OBJ, audio and images the owner made or has rights to.

### Suggested order after fix406 (the owner decides)
1. P10, P11, P12, P40: the map and the logic.
2. P8, P7, P1, P35: test, check, share, undo safety. These multiply everything after them.
3. P26, P27 (timed actors): text and presentation.
4. P22, P23: music in the world.
5. P17, P28, P15, P16, P36: discussion, objectives, visors, logbook categories.
6. P37, P38, P39: only where a weak-device measurement asks for them.
7. P4 and P5 (decided: parts only, Blender). P18 (decided: admins or approved curators) once the moderation queue exists. Done in fix406: P10, P11, P12 (part). Done in fix407: P40. Done in fix408: P8. Done in fix409: P7.
8. Done: P1 (fix410), P35 (fix411). Sounds join the trash when P3 (the sound library) lands, since the library does not exist yet. Calendar (owner request): backend fix412, page fix413; open decisions are in its section.

### Decisions
Answered by the owner:
- P4: parts only (the fast option).
- P5: yes, the owner models in Blender. P5 is active: GLB export with named parts.
- P10: auto-link on by default. Built in fix406.
- P16: the owner and admins see X-ray outlines of sealed rooms; visitors never do.
- P18: admins, or any curator the owner approves (decided). Field notes are moderated by them; the moderation queue is needed first.
- P22: any track from the website, or an upload.
- P26: keys as names, not numbers (as recommended).
- P27: timed actors first, timeline later (as recommended).

### Corrections to v1 (from the code)
- `orig/` in Metaforce is the empty slot for the owner's own game files. The hashes live in `config/` and `sha1/`.
- Metaforce builds are unavailable (README). It is a reference, not a tool to run.
- PWE has about 30 undo command classes, not 44.
- PWE has no timeline or sequence editor. P27 is reframed to match.
- "Archived April 2021" for HECL is not in the archive. Removed.
- "Script property templates from PrimeDecomp" for PWE was not verified. Removed.
- HECL's shader targets are the ones named in the sources (Metal, Vulkan/SPIR-V, HLSL, GX, GLSL).
- The auto-link by position, the trash, the logic actors, the text keys and the tweaks table are new items (P35–P40, P10, P26, P37).

## Owner's round after fix403 (fix404 and the next two rounds)
- **Scan visor on the right button, hint drawn on screen (done, fix404).** Space is jump only. On touch, the Use button is Scan on the visor.
- **Sealed doors name the milestone that opens them (done, fix404).** Admin sets it per hidden branch ("Opens with"); the door shows the milestone with progress. Owner's choice: one milestone per sealed room, not several.
- **Lift (built, fix405).** Always present in each room, a pad to walk onto. Pick any open room, step into a cabin, ride a glowing tube (Metroid Prime 3 style), arrive on a platform with the door to the new branch. Owner's choice: the list holds every open room. Built: the pad, the cabin panel, the 6 s ride, the platform and the far door. Not yet: a cabin you see around you (the panel stands in for it), and the sealed-room question below.
- **Sealed rooms: how they are found (open, owner to decide).** Today a sealed room counts as found only once you have visited its address. The owner's first answer said scanning finds it. Until that is decided, a scan does not reveal a sealed room.
- **Map layout editor (round after).** Admin map edited like the Explore page: add links (corridors, lifts), draw their shapes, and doors follow the room's shape. Needs stored links (a schema change).

## Owner's ideas (fix395–397 round): status and decisions
- **1. The website as a game terminal.** Built, first version (decisions from the owner: all pages can be a terminal; inside it the links stay in this room's branch, XenoLab and the Log). The room's logbook lists the site: this branch's page, XenoLab, the Log. Each opens in a terminal in the room: a same-origin frame (sandboxed, no top navigation) running the terminal's own shell (no header, no menus; the player bar stays). Links are kept to the branch page and its albums, `/xenolab`, `/study/*`, `/wiki`, `/news`. Anything else sends the frame back to the branch page. "Leave ↗" takes you to the whole site, at the page you were on. Rules: `frontend/src/lib/terminal.ts`. Limits: the frame loads the whole site bundle while it is open (weak phones pay for it; it unloads on close); its player is a strip that steers the page's player (fix398). Opens from the logbook and from the site computer in the room (fix399: a prop labelled SITE, on the wall spot furthest from the doors and the Talk terminal; a room with no clear spot has none, and the logbook still lists the site).
- **3. Audio across moves.** Checked by playback (`frontend/_scratch/e2e_fix398.py`, 10/10): a track keeps playing from the album page into the room and with a terminal open. One player per page: a terminal borrows the page's player (`lib/audioStore.ts`), so a track started inside a terminal plays on the same stream, and the terminal shows and steers the track (`TerminalShell.tsx`). Room ambience checked (fix401): one sound at a time with a terminal open, and the terminal's ambience is the page's. Not checked: jingles and clip players inside a terminal.
- **4. Log as a logbook.** Export built: a Log page button and a zip of Markdown plus `Exomusica Log.md`. Built (fix400): an inscription can link a Log page, XenoLab page or news post as `[label](/wiki/slug)`; in the logbook entry the link opens in the room's terminal. Any other `[text](/path)` stays as written. Write it in the lore or in the branch description.
- **5. The homepage keeps its front page; the Core room is a card with a picture.** Built: an "Enter the game" card above the branches, with `frontend/public/img/core-room.jpg`, linking to `/branch/core/room` (or the first central branch with no parent when no `core` branch exists). **The picture is a capture of the room renderer with mock data, not the live Core. Replace the file (same name) with a real screenshot whenever you like.** Built (fix402, shape changed in fix403): the Core has a door to the Hull, dark until the Hull milestone (24) is reached. The Hull is a straight hall with a door per milestone on both side walls (milestones alternate sides); each door is lit once its milestone is reached. The way back to the Core is the door at the hall's near end. Walking into a milestone door, or using it, shows its card.
- **6. Presence as weather.** Built: totals on the homepage (`GET /api/rooms/online`, no names, no rooms). **Find in room** on every profile, shown unless the member is Hidden. Hidden is the room's Visible/Hidden switch, saved to the account while signed in (the last press wins across devices). A hidden member is not found, is not shown to anyone in a room, and is not counted. Find in room names a room only while its branch is public. `GET /api/users/:username/room` is public (no sign-in). Decided by the owner: Find in room stays public.
- **8. The branch chat as radio chatter.** Built: a ticker in the corner of the room.

## Milestone rewards still labelled "reward being built"
- **Hull** (24 milestones reached): built (fix402). The Core's door to it opens at 24; inside, one door per milestone (lit once reached). Its shape is a straight hall with doors on both side walls (see idea 5, fix403). Ties to the 3D game below.
- **Emoji gate**: needs a moderation decision from the owner before building.

## Scan map (/explore) and the 3D game
- Connect every room to the rest (today: separate roots are not linked to each other; sealed rooms are linked by dashed spokes). Planned to be solved later by connecting it to the explorable 3D game.
- An explorable, **optimized** 3D sci-fi game inspired by Metroid Prime (the scan map is its seed). Must run on weak devices.
- Optional per-branch position override for the scan map (the admin's old posX/posY hints are unused there).
- Show the scan map on the homepage; the old Soundbay "Explore the map" / `/?map=full` map is still switched off (`lib/features.ts`).
- Pulses from Chart layer ("visited by others this week") are drawn off in the scan map for now (flag in `BranchExplorer.tsx`); the 2D Chart still shows them.
- Touch (pinch / two-finger move) on the scan map is written but only tested with mouse and keyboard.

## Other features
- Spectral wall: community tracks (today official tracks only).
- Commons pack: builds on request; a monthly scheduled build would remove the first-visitor wait.
- Collective jingle: real stem audio would need a per-track opt-in and a mixing job; today it is a motif read from spectral strips.
- Sound-based bosses (the mechanics in the monthly design): not built. The monthly boss is written by hand and its bar is listening plus room runs.
- Index: the "map of how pages connect" part was dropped. Item 56 dropped by the owner.
- ABX listening tests (shelved, definitely wanted).
- Instrument / exomusic maker (live recording and MIDI input may join it); processor module to chain any Airwindows plugin with preview and render; usable-offline desktop and mobile app.
- Realtime bridge bot between the forum and Discord.
- Contributor points system (donation split use undecided).

## Added in fix341 round
- Scan map: connect ALL rooms (no isolated ones) — later, via the 3D game; keep Metroid Prime exploration feel.
- Door: optional per-user door colour/style setting; sound for the door (hiss/clunk) if wanted.
- Scan map: replace `window.location.assign` on Enter with router navigation so the door plays.
- Pulses ("visited by others this week") re-enable via `SHOW_PULSES` in ExplorePage when wanted.

## fix342 notes
- Doors: stronghold (default) and hex (safe unit) both exist; pick via Settings. Door sound still open.

## fix343 notes
- Built: Crate radio, Long wave, X-ray two links, Season shift. Still open from the reward list: Monthly challenge, Signal storm, Offline cache, Twelve Artifacts, Hull, Emoji gate.
- Crate radio ignores community tracks in playlists (official tracks only); add if wanted.
- Season shift: era names and the 52° hue step are guesses; hum is optional and off by default.
- Next planned by the owner: back to the Explore map and how it connects to the 3D game.

## fix344 notes
- Door: access levels no longer change its colour (site primary or branch colour only); bring back as a thin accent if wanted. Door sound still open.

## fix345 notes
- Built: Offline cache (playlists). Still open from the reward list: Monthly challenge, Signal storm, Twelve Artifacts, Hull, Emoji gate.
- Offline: picking single tracks or a whole branch is not built; playlists and albums only.

## fix346 notes
- Built: Signal storm. Still open from the reward list: Monthly challenge, Twelve Artifacts, Hull, Emoji gate.
- **Direction change (owner, after fix346):** the Explore map's "3D game" is no longer a full game. Think of it as a **3D room that replaces a branch's page**, offered for now as an **alternate link** next to the normal branch page. Hull and "connect all rooms" are to be solved inside this idea. Design still to be discussed.
- Signal storm: goal is a constant (1000 new scans in the 48 h after the milestone, `STORM_GOAL`), the Artifact is a spoked figure + nine notes drawn from the most scanned pages; it is the first "Artifact", the Twelve Artifacts design should be consistent with it. Scans have no index on `at` (a once-per-30-seconds count); add `@@index([at])` if the table grows large.

- Built (fix347): walkable 3D branch room as alternate link `/branch/:slug/room`. Solves for now: moving between branches in map layout. Follow-ups: replace branch page with the room (owner decision), connect separate roots (rooms of different roots are not linked on the map, so no doors between them), Hull milestone as a corridor of milestone doors inside the room world, door colour per destination inside the room, sound/footsteps, pedestal album covers as textures, Scan-map Enter should open the room, test on a real phone.

- Built (fix348): people in rooms (live, opt-out, in memory), terminals for albums and chat, arrows look. Follow-ups: member colours and avatars on figures (now hashed from the name), emotes/waves, voice-chat-free "ping", wiki/news/studies/playlists as terminals, per-room guest ghosts, Tab to cycle terminals, door colour per destination, footsteps.

- Built (fix349): the drone = audio player in rooms. Follow-ups: volume and A/B on the drone screen, drone looks per branch/era, drone reacts to the music (level from an analyser), drone visible to other members in the room (position is its owner's, title optional), drone in the normal pages as a corner companion, remove-from-queue and reorder.

## Roadmap after fix349 (owner approved, in this order; bosses based on music/sound are designed AFTER these)
- fix350 DELIVERED: adaptive resolution, allocation-free painter, door prefetch, lock-on (Z / right mouse / Lock button). Next: fix351 Echo visor + Lore logbook, fix352 morph ball, fix353 member echoes, then boss design.
- fix351: Echo visor (ping rings reveal sealed doors / secret branches by sound; unlocked by a milestone) and Lore logbook (scan terminals/walls/doors; completion %, lore authored by owner).
- fix352: Waveform morph ball (roll a ball along a track's waveform; height = amplitude, colour = spectral centroid, bookmarks = save points, position = playback position).
- fix353: Echoes of members (faint replayed paths of recent visitors, asynchronous).
- Then: design write-up of **bosses built on music and sound** (mechanisms), consistent with Monthly challenge and Twelve Artifacts.


## Roadmap after fix351 (corridors)
- fix351 DELIVERED: corridors behind doors matching the map, portal view, two rooms held at a time, door opens on approach and shuts behind you, address follows, presence moves.
- Next: fix352 Echo visor + Lore logbook; fix353 Waveform morph ball; fix354 Echoes of members; then the design write-up of music/sound-based bosses.
- Corridor follow-ups: map shafts as ramps/lifts (floor is flat today), corner sliding feels sticky when pushing dead-straight into an outer corner, people visible in corridors (presence is per room), rooms hum / sound through doors (low-passed bed per room, opens as the door opens), a corridor ambience per link.


## Roadmap after fix352
- fix352 DELIVERED: Echo visor (`m-visor`, 1500 scans, keys V/X/L), Lore logbook, admin "Room lore" page, `LoreEntry` table.
- Next: fix353 Waveform morph ball (needs waveform peak data); fix354 Echoes of members (server-memory path recording); then the design write-up of music/sound-based bosses.
- Follow-ups: logbook synced to the account (today per device), lore for tracks/people scans, spectral walls, rooms hum.


## Roadmap after fix353
- fix353 DELIVERED: Morph ball (overlay from the expanded player; profile shared via `wave_profile` columns).
- Next: fix354 Echoes of members (faint replayed paths of recent visitors; server-memory path recording); then the design write-up of music/sound-based bosses.
- Morph ball follow-ups: also open it from room terminals/the drone, ball hops on transients, ghost balls of other listeners, A/B loop between two save points, make save points from the ball (needs permission model for bookmarks), spectral-flux "gates" as obstacles.

## Roadmap after fix354
- fix354 DELIVERED: Echoes of members (in-memory, per room, 48 h, forget on invisible).
- Next: the design write-up of music/sound-based bosses (consistent with Monthly challenge and Twelve Artifacts).
- Echo follow-ups: persist echoes across restarts (needs a table), echoes in corridors, "echo of the owner" in branches (author walks a tour), echoes that stop at what they scanned, a Morph-ball ghost per listener.

## fix355 notes
- Done: rooms first, terminal preview. Design write-ups written: Room editor, Bosses made of sound (artifacts in claude.ai; recommendation: call-and-response boss first).
- Next: fix356 height (Eye.y, level ramps, platforms, ceilings, jump, look up/down); fix357 admin map overrides (new table MapOverride).
- Editor (E1-E5): done. E3–E5 in fix390 (see ROOM_EDITOR_STATE.md, "fix390 additions").

## Vision (owner, fix355 round): THANATON
- Setting: everything inside a supermassive black hole, Thanaton. Members fell in; alien lifeforms and tribes adapted and built the ephemeral rooms. Solo campaign by default (players see each other until they choose a boss/puzzle, which is solo; co-op later). Opens with a scan lore, then the player is dropped into a room.
- Room editor (admin first): low-poly shapes that collide or are cosmetic, damaging or not; textures that loop painted on zones. Exovisual later (psychedelic/entoptic graphics).
- Doc: "Thanaton — 100 possibilities" (claude.ai artifact e3fb55a7-081c-4b81-9a98-482b63b18383). Also "Room editor — design" and "Bosses made of sound — design".
- Order: fix356 height (platform prisms) -> fix357 editor E1-E2 (RoomStyle table, solid/ghost prisms) -> fix358 hazards/triggers -> fix359 admin map overrides. Strobe-safe cap (<3 flashes/s) is a hard rule.

## fix356 notes (editor part 1 done)
- Done: RoomDoc table, actors (solid/ghost/trigger/light/marker), wires, plan-view editor, test play, save with version.
- Next (owner: "editors first", Retro RUDE-inspired): fix357 texture zones painted on floor/walls + prefabs ("assemblies") + more messages (play sound, set colour, teleport, show text). Then paths + camera shots, emitters, hazards (damage/push/slow), then height, then admin map overrides.
- Ideas from the Retro interviews: one universal message system, prefabs, camera shots as first-class, engine owns performance.
- Draw order: solids vs terminals/people are not depth-sorted together; fix when height lands.
- Actors in the far room (seen through a corridor) are not drawn or collided.

## fix357 notes (floor painting done) + owner's edits to the editor design doc
- Answers: no licence/credit field on uploaded textures; zones are NOT scannable; the Logbook fills from rewritten branch descriptions when a room is explored; styles apply per room AND per branch subtree (children inherit unless overridden); corridors/elevators are rooms and must be editable.
- Queue (owner's additions): black-hole debris/frames/ruins props (alien tribes' repairs, things falling through the horizon); artifacts (text, logo, small image; billboard or fixed; scan-visor-only invisible objects; can open doors when scanned; can hold a big Logbook lore entry); sky/ceiling texture swap + import `.env.zip` (compressed on import); ambient dust/fireflies as a small flock (<= ~12, may pass through walls and objects, reappear elsewhere, not drawn out of view, off on weak devices); prop catalogue; copy style; conditional swap (rooms/things appear after contributions, chats, donations...); optional pulsing light pools.
- Next: fix358 = wall bands + uploaded textures + fog/grade + light pools (E2/E3 core); then artifacts + Logbook; then particles; then corridors-as-rooms; then hazards/paths/cameras; then height; then admin map overrides.

## fix358 notes
- Done: wall strips, mood (tint + fog), light pools with slow swell.
- Next: fix359 uploaded textures + sky/ceiling + `.env.zip` import (TextureAsset table; seam preview; compressed on import); then artifacts + Logbook entries from branch descriptions; ambient flock particles; corridors/elevators as editable rooms; subtree themes + copy style; conditional swap; then hazards/paths/cameras; height; admin map overrides.


## Done in fix359
Uploaded textures + seam preview, ceiling material, .env.zip import (as zip of pictures). Not done: panorama skybox (ceiling only).
Queue next: artifacts + Logbook entries, ambient flock, corridors/elevators editable, subtree themes, conditional swap, prop catalogue, debris props, hazards.

## Done in fix360
Skies (replace ceiling, wrap-around turning, skybox zip / six faces / one wide picture). Still open: vertical flow, per-room sky tint, sky on corridors, sky seen through windows (rooms have no windows yet).

## Done in fix361
Artifacts (wall/floor/billboard, visor-only, scannable, Logbook entry, scanned wire). Open: artifact on tall walls auto-aligned to the nearest wall; animated/scrolling text; image panels from branch art; 'rewrite branch description when explored' Logbook.

## Done in fix362
Ambient flock (dust/fireflies, <=12, wall-clipping, view-culled, weak-device off).

## Done in fix363
Corridors editable (things, wires, mood). Open: corridor floor/walls/ceiling/sky/flock; elevators as a real space; layout-shift stability of corridor things.

- fix364 done: subtree themes + copy look. Next: conditional swap, prop catalogue.
- fix365 done: milestone gates on things. Next: prop catalogue + black-hole debris; hazards.
- fix367 done: 12-prop catalogue. Next: hazards (damage/push/slow zones), more props.\n
## fix369 (hazards, messages, height, paths, prefabs, Logbook notes, map overrides, corridor surfaces, first boss)
- Built: see ROOM_EDITOR_STATE.md "fix369 additions". Schema change: `MapOverride` (migrate!).
- Still open: elevators as a real editable space; corridor sky/flock; carry-you-sideways platforms; boss mic input, server contours, peer verification, monthly cycle, other four boss mechanisms (resonance cancellation next); optional older list (Monthly challenge, Twelve Artifacts, Hull, Emoji gate, ABX, instrument maker, processor module, offline app, forum↔Discord bridge, contributor points); vertical sky flow, per-room sky tint, PS1 wobble (owner never answered), scan-on-ping for flock, co-op.

## fix370
- Done: opening lore in Admin, visor HUD, wall dressing.
- Next for the Prime look: per-room dressing density/style in the editor (Surfaces tab), light shafts, bloom on emissive strips, HUD lock reticle/target readout, damage-flash vignette tied to hazards.

## fix371
- Done: per-room dressing density, light shafts, strip bloom, HUD lock readout, damage vignette, Warm industrial preset.
- Open for the look: emissive wall decals (screens/glyph panels from room text), steam/vent particles on vent greebles, per-wall dressing override, HUD scan-in animation when the visor starts.

## fix372
- Done: visor scan-in, screens on heavy dressing (animated, reduced-motion aware).
- Open: vent steam (particles from vent greebles), per-wall dressing override in the Walls tab, dressing preview in the editor (the editor shows the room without greeble today).

## fix373
- Done: player bar expands on top of the room (was hidden under the room page); painter drops its canvas context per frame; room timers cancelled on unmount.
- Open: the lag that grows with time spent walking between rooms (not reproduced here; measure frame cost per hop on a weak device with `?perf`). Also confirm whether "the player that disappears" meant the in-room drone player (it did not disappear in the repro).
- Regression (fix373): 105/107 files pass. `e2e_fix297c` flaked once in the full run (passes alone). `e2e_fix362` fails the reduced-motion repaint check ("0 px, 4-6 frames", limit < 3) both with and without the fix373 room changes, so it predates fix373 and stays open. The room still repaints under reduced motion while the hazard/movement state is active.

## fix374
- Done: one map (the radar); room editor below the button row; channel name once in chat; scan visor as a mode (X), result screen and logbook entry one level deeper (Space, B, X), purple/green outlines of what is in view; icon tiles for the room bar, scan buttons and touch Use (keys on desktop, icon-only on touch), a shorter hint.
- Open: the lag with hops still needs `?perf` numbers from a weak device. Visor canvas is at 1× (saves about 4 MB at DPR 2 with 8 cores; softer lines on high-density screens). Heap totals before and after are not measured. Outlines are not hidden by walls. Scan screen has no sprite for walls, terminals or doors (text only). Touch tiles are icon-only: check on a phone that the icons read without their names.

## Website audit delivery (52 items: security, performance, accessibility/SEO, code health)
Delivered as one delta. Schema change: `User.tokenVersion` (migrate). Re-login once after deploy.

**Security (1-17)**
- Sessions are an httpOnly cookie (`exo_session`, 30 days). The page no longer keeps a token; an old `exomusica_token` is exchanged for the cookie once, at boot, and removed.
- Sign-out and password change end every session of the account (`tokenVersion`). An account snapshot (admin flag, ghost/deleted) refreshes at boot, every 30 s, and per account on login/logout/password change.
- `JWT_SECRET` must be a real value of 32+ characters (the server refuses to start otherwise). Outreach signing no longer falls back to a placeholder.
- Sign-in rate limit: 8 per account and address, 60 per address, in 15 minutes.
- Link previews, the audio proxy, outreach page reads and community track addresses go through `lib/netGuard.ts` (http/https only, ordinary ports, no login in the address, public addresses only, checked at connect time, redirects re-checked).
- WebSockets take the cookie; `?token=` still read for one release and redacted from logs.
- CORS allowlist `CORS_ORIGINS` (default https://exomusica.com). JSON bodies capped at 4 MB; multipart keeps 105 MB.
- Log lines redact `token`, `ticket`, `password`, `key` in the query string. `/health` no longer returns database time.

**Performance (18-29)**
- Routes are lazy (88 page modules), one Suspense boundary. Main bundle 537 kB (169 kB gzip), with Outreach 171 kB and BranchRoom 153 kB outside it.
- Fonts are self-hosted (latin, `public/fonts`), so no request to a font host. Caddy: zstd/gzip for text types, `/assets` immutable for a year, `/dsp` 1 day, `/fonts` 1 week, default no-cache.
- Dial pulse answers are cached for 20 s per member (`routes/dial.ts`).
- Viewport: `dvh` fallbacks for the full-height rules. Dead `.rm-card` CSS removed.
- Already in place, no change: the service worker registers only when an album is pinned; the visor sweep freezes under reduced motion.

**Accessibility / SEO / polish (30-38)**
- Letter shortcuts can be turned off (Account settings, "Keyboard"; `exomusica_letter_shortcuts`).
- Scan screen takes focus on open and returns it on close; a focused scan button takes its own Space/Enter.
- Space-map centre node, online-count toggle and a search result's message take the keyboard.
- Pages without their own title get their section's name (after the page mounts).
- Meta description, Open Graph tags, favicon, font preload.

**Code health and docs (39-52)**
- Structured log lines (`lib/log.ts`) replace the raw `console` calls in the named server modules.
- `scripts/deps-check.sh` prints the audit and outdated packages for both projects.
- Backend `npm audit fix` (non-breaking). Dockerfile runs as `node`; `.dockerignore` for backend and root.
- DEPLOYMENT, ARCHITECTURE (security model), `.env.example`, ROOM_EDITOR_STATE (audit additions) updated.

**Deferred, with reasons**
- Prisma 7 (fixes the remaining Prisma-related high advisories): a breaking CLI/config change; needs a live database run.
- nodemailer 9 to 10 (high advisories on the top-level copy): outreach sends mail through it; needs an SMTP test.
- music-metadata 12, imapflow 2, dotenv 18, TypeScript 7: major versions; each needs its own pass.
- 20 of the 24 flagged click handlers only stop event propagation: nothing to activate from the keyboard, so no change.
- Room CSS split: not done (the room block is in `global.css`).
- Public list N+1 audit: the channel message list is fixed (see the follow-up below). The other public list routes were checked by a static search only; not verified against a live database.
- Not run in this sandbox: the backend against a live database, the Caddy and backend Docker builds (no Docker daemon here). Typecheck and build pass.
- Verified here: backend and frontend `tsc --noEmit` pass; frontend `vite build` passes (main 536.69 kB, 168.94 kB gzip); room e2e suite passes; non-room e2e suite passes. Five tests were updated for cookie auth (the `/api/auth/me` stub, and the jam socket asserts no token in the URL). Under parallel load, two tests (fix281, fix283) each showed one race failure; both pass alone and the waits are added.

**Next in the backlog**
- The sound-based boss design is already written (Claude Docs artifact, linked from ROOM_EDITOR_STATE). Not written again.
- Design write-up written: `docs/DESIGN_MILESTONE_REWARDS.md` (Twelve Artifacts, Monthly challenge). Five owner decisions are listed at its end; no build until they are answered.
- Blocked on the owner: emoji gate (moderation decision). Editor part 2 is done (fix390).

## Audit follow-up delivery (the four items left open above)
Delta ZIP: `exomusica-audit-followup-delta.zip`. No schema change. No new environment variables.

- **Uploads are checked against their content.** `lib/fileSig.ts` reads the first bytes of each upload and refuses it when they do not match the extension (PNG, JPEG, GIF, WebP, BMP, SVG, MP3, WAV, OGG/Opus, FLAC, AAC, MP4/M4A/MOV, WebM, WOFF, WOFF2, TTF, OTF). Every save path in `lib/storage.ts` calls it before the file is written, so the error reaches the uploader as a 400 with a message. Unknown extensions are not checked, as before.
- **Seed no longer creates a known password.** `seed.ts` used to create `demo_listener` with the password `changeme123` and fall back to it for the admin. Now the admin password is `ADMIN_PASSWORD` if set, otherwise a random one printed once when the admin account is created, and the demo account gets a random password nobody knows (reset it in Admin if you use it). Running the seed on a live database no longer leaves a public login.
- **Message lists resolve track embeds in one query.** Each message containing a track reference used to run its own track query, so a page of 50 embedded messages made up to 50. `toMessageDTOs` (in `lib/messageDto.ts`) fetches all referenced tracks once per list. Embeds keep the order of the references in the text.
- **Player seek strip is a keyboard slider.** It has `role="slider"` with a name, the position as text ("1:02 of 4:56") and tab focus. Left/Right step 5 s, Shift+Left/Right 15 s, Home/End jump to the ends, Up/Down behave like Right/Left. Only the visible strip is in the tab order. The global arrow shortcuts already leave sliders alone, so each key seeks once.

Verified here: backend and frontend `tsc --noEmit` pass; frontend `vite build` passes; `backend/_scratch/fileSig.test.ts` and `trackRefs.test.ts` pass; `frontend/_scratch/e2e_fix376.py` (keyboard seek, 10/10) passes. The player-related e2e files are run as a subset (see the delivery message). Not verified: the batched message list against a live database, and an upload with a wrong signature through the running server.

## Milestone rewards delivery (Twelve Artifacts and the Monthly challenge)
Delta ZIP: `exomusica-milestones-delta.zip`. **Schema change: yes**, three new tables (`artifact_slots`, `monthly_bosses`, `monthly_contributions`) and a new `User` relation. Migration: `backend/prisma/migrations/20261016120000_twelve_artifacts_monthly/migration.sql`. No new environment variables.

- **Twelve Artifacts (`m-artifacts`, live).** Twelve slots, each picked by hand in admin (kind and key of a scannable, title, text, picture, and optionally its own four notes in Hz). Slot k opens at `ceil(k/12 × target)` community scans (833 → 834 … 10000 at the default target). Only open slots show their content on the public page. Each open plate has a Hear button and a text line naming its motif, and Play all plays the open ones in order. Admin: `/admin/artifacts`. Public: `/artifacts`, `GET /api/artifacts`.
- **Monthly challenge (`m-monthly`, live).** The bar is listening minutes to the boss track plus five units per room boss beaten. Each member counts one minute per heartbeat while a signed-in browser plays the boss track (server takes at most one per 50 seconds, so at most 72 an hour). A run counts once per member per UTC day. The first month is the month the milestone was reached. Bosses are written by hand in admin (`/admin/monthly`); the first three months show a temporary brief until one is saved. Public: `/monthly`, `GET /api/monthly`, `GET /api/monthly/mine`.
- The Field Log links to both pages once their milestones are reached.
- Decisions and deviations from the design are in `docs/DESIGN_MILESTONE_REWARDS.md` (section "Built").

Owner to do: write the twelve Artifact texts and choose each slot's item (until then the temporary texts show, and the admin marks them); write the first three monthly briefs and set each boss track by its track number; set goals if the temporary ones are wrong.

Not built: a page for past bosses (the archive is in admin only); links from an Artifact to its scannable; a sound-band boss mechanic; the Artifact motif from the track's spectral centroid (motifs are derived from each key for now).

Verified here: backend `tsc --noEmit` passes; frontend `tsc --noEmit` and `vite build` pass; backend unit tests pass, including the new `artifactsCore.test.ts` and `monthlyCore.test.ts`; `frontend/_scratch/e2e_fix380.py` 29/29; existing milestone, admin nav, boss, and Field Log e2e files pass. The migration SQL was applied to a local Postgres 16 with a minimal `User` table and its statements were run. **Not verified here:** the Prisma client calls against a real database (the Prisma engine download is blocked in this sandbox), so run the site once after deploying and open `/artifacts`, `/monthly`, `/admin/artifacts` and `/admin/monthly`.

## Calendar (owner request, 2026-10-19)
- Collaborative calendars, like Outreach: several calendars. An open calendar needs no password. A protected one is opened by its link with the password after `#` (the page sends it once and keeps a token for that calendar, valid 30 days or until the password changes). Events carry a title, text, link, place, start and end (with a zone), and a preview picture. Guests add, change and remove events on any calendar they can open; the admin does everything and is the only one who makes calendars, sets a password on an open one, or deletes a calendar.
- Built in fix412 (backend; access, members and the picture cap in fix413): `backend/src/routes/calendars.ts`, `lib/calendarRules.ts` (every check, pure), `lib/calendarScope.ts` (tokens, limits), `lib/linkPreview.ts` (reads a page's title, text, site and picture). Models `Calendar`, `CalendarEvent`, `CalendarImage`; migration `20261019130000_calendars`. Pages and pictures a guest pastes are fetched only through `lib/netGuard.ts` (`safeGet`, `readBody`), with the same address checks as the audio proxy.
- Built in fix413 (frontend, with the access rules above): `/calendar` lists the open calendars (and makes one for the admin); `/calendar/<slug>` opens a calendar, and a protected one takes its password from `#<password>` (the address bar is then cleaned, the token is kept), or from the gate. Views: month, week, agenda, discover (the coming events as cards, shuffled on request), places (one place at a time), search. Filters: place, with a picture, and the search box. The event form takes a line such as "Vernissage at Le Trianon, 2 Nov 20:00" (or "X à Y", with the day and time in French or English, "demain", "lundi", 24h or am/pm) and a pasted link (its title, text and picture come from the page). Files: `lib/calendarQuickAdd.ts` (the parser, pure), `lib/calendarTime.ts` (days and zones, Monday first), `lib/calendarFilter.ts`, `lib/calendarApi.ts` (the calls and the per-calendar token), `components/calendar/*`, `pages/CalendarPage.tsx`, `pages/CalendarIndexPage.tsx`. No schema change.
- Decided by the owner (2026-10-19), built in fix413:
  - Languages: English by default; `?fr` in the link, or the button on the page, shows French (the link keeps it; `?fr` is also on the links the page makes). Dates follow the language. Server sentences are translated where they are known (`frontend/src/lib/calendarI18n.tsx`; an unknown sentence stays English).
  - Who may change events, set by the creator (the signed-in account that made it) or the admin, per calendar: `guests` (anyone who can open it, the default) or `members` (only the creator, the admin and the listed site accounts; members open a protected calendar without its password, and a guest with the password can read but not change). Only the admin changes the picture limit.
  - Pictures: 200 per calendar by default (`pictureCap`, admin only, 1 to 2000). Past the cap the picture of the oldest event goes (the event keeps its text); a picture no event uses goes first. Lowering the cap removes the oldest at once. Uploads and link pictures both count; the page says when one was removed.
  - Schema: `Calendar.editMode`, `members`, `pictureCap`, `createdBy`; migration `20261019140000_calendar_access`.
- Still open: the calendar is not linked from the site's menu yet; it is reached by its address (decide where the link goes). Any guest with the password can still rename the calendar and change any event (only members are limited in `members` mode).

## fix414 (site round, 2026-11-14)

Delivery: code written and type-checked (backend `tsc`, frontend `tsc` and `vite build`). Not run yet: Docker build, `prisma migrate deploy` on PostgreSQL 16, the browser checks below. Run the three Prisma commands from the deploy checklist (migrate deploy, generate, up -d --build).

### Built
- Door animation hidden on navigation: `DOOR_WIPE_ON = false` in `components/DoorWipe.tsx`. Set it to `true` to bring it back.
- Site controls inside articles: `{ui:donate}`, `{ui:notifications}`, `{ui:account}`, `{ui:messages}`, `{ui:log}`, `{ui:members}`, `{ui:telemetry}`. On a line of their own or inline in a sentence. Components: `components/UiEmbed.tsx`; Donate action in `lib/siteActions.ts` (shared with the header).
- Nested inline formatting: bold, italic and link text are rendered inline recursively, so a link can sit inside bold and the reverse (`lib/markdown.tsx`, `renderInline`).
- Video in articles: `@video(URL){w=60% expand}`. `w` is the width as a percentage of the column (10 to 100, default 100). `expand` shows a still that fills the screen on click, over a dimmed backdrop; a click outside or Escape takes it away. Two expanded videos can be kept (the one beneath reappears with its playback intact when the top one closes). Accepts uploaded `.mov`, `.mp4`, `.mkv`, `.webm`, `.m4v` files, `.gif` (as video, so it scales and can expand), and YouTube links (`youtube.com/watch`, `youtu.be`, `shorts`, `embed`). Component: `components/VideoEmbed.tsx`; state and parsing in `lib/videoEmbed.ts`.
- YouTube: played from youtube-nocookie.com only after a consent dialog. Consent is remembered in this browser (`localStorage`, key `exomusica_youtube_consent_v1`). `Caddyfile` CSP gained `frame-src 'self' https://www.youtube-nocookie.com` (the CSP is still report-only).
- Study editor: a dropped or picked video file or GIF becomes a `@video(...)` line (was a file card).
- Chat: a YouTube link in a message gets its player under the text (up to two per message); the link stays visible. Hook: `renderMessageContent` in `lib/formatMessage.tsx`.
- Custom credit tags: the per-track composer in the Albums admin takes free text (letters, digits, spaces and . ' & -, up to 24 characters, lower-cased). Tags are saved with the person's standard roles and shown in the album credits. Backend `cleanRoles` accepts them (8 per person).
- Album release pages can be filed under a wiki page: Wiki admin, the select "Album release pages are filed under". Stored as `SiteSettings.albumReleaseParentId`. Existing release pages move when it changes; a release page can't be the parent. New release pages are filed under it.
- Article credits: the album collaborator chip (picture, name, role on its own line). No dash.
- Log tree: admins drag a page onto another page to nest it, onto the top or bottom edge of a row to place it beside that row. Saved with `PUT /api/admin/wiki/order` (`WikiPage.position`; a move that would put a page under its own child is refused). Shared component `components/LogTree.tsx`; the same tree now sits beside every study (`LogFrame`).
- Log title: the "g" of "Log" has an overline on desktop (900px and up).
- Probe: admin only (`probeStore.setAllowed`). Non-admins get a magnifier button that opens a Zoom menu (slider, minus and plus, percentage). The zoom is kept per device (`exomusica_zoom_v1`) and drives the content scale.
- Play buttons: no glow under the orbs (`.play-hl-on`).
- Homepage: Conversations renamed Telemetry; "Featured articles" label removed; "You were here" removed from the desktop centre bar (still in the Around-here dialog).
- Homepage Members: a crew strip of round portraits. A note glyph marks performers (a linked collaborator profile), a dial marks organisers (admin). Name and role on tap.
- Homepage Exo-Events: ticket stubs in a row that scrolls sideways. Upcoming events (from six hours ago) on public calendars (no password). The stub shows the date; the tag says "Tonight", "Tomorrow" or "in N days".
- Homepage Releases: a sleeve wall of covers with an LP, EP, Single or Mix chip. On hover the cover slides out to show the record edge. Community playlists (Mix) and members' own releases move here from Exo-Events.
- Backend `/api/home` now returns `events` and `crew`; album and member-release items carry `image` and `format`.
- Site settings: `albumReleaseParent` is public (slug), like `defaultWikiPage`.

### Decisions to confirm with the owner
- "Keep it persistent up to 2 videos" is read as: up to two expanded videos are kept open at once; closing the top one reveals the one beneath.
- Format chips: Mix for community playlists; by track count, one track is a Single, 2 to 6 an EP, 7 or more an LP.
- Member releases shown on the homepage: only those without a pending submission.
- Crew: the 16 most recent members. The organiser glyph exposes admin status publicly.
- The em dash in the album release page title ("... - Album Release") is still there. Say if it should change too.
- Video scaling is typed in the article (`{w=60%}`), not dragged. A drag handle like the image one is not built.

### Not verified here
- Browser behaviour of the video overlay, consent dialog, drag-and-drop reorder, crew popover, ticket tags and sleeve hover on real devices.
- Matroska (`.mkv`) playback depends on the browser; Chrome usually plays it, Safari often does not.
- Drag-and-drop reorder uses HTML5 drag, so it works with a mouse, not by touch.
- `_scratch` unit tests (the log tree test uses extensionless imports, so it doesn't run under plain Node here).

### Open
- Keyboard reordering in the Log tree (Alt+arrows).
- A scale handle for video in the editor.
- The homepage Crew list is the 16 newest members, not a chosen set.

## fix415 (site round, 2026-11-15)

### Built
- Zoom menu for admins too. Probe button hidden: `PROBE_VISIBLE = false` in `lib/probeStore.ts`.
- Log pages (wiki and news) show the article title as a heading above the content. Album release pages don't (the album card is there). Study articles: not changed yet (see Open).
- Soundbay on phones: the share and play buttons sit at the left, clear of "Branches" (`.sb-h2-actions`).
- Share arrow icon (`ShareIcon`, `components/Icons.tsx`) replaces the "Share" text on Soundbay rows, album pages and community album pages. Album pages: "Add all to queue" is "+", "Save offline" uses the chat download icon (`OfflineButton iconOnly`).
- Video embeds: two stay running; a third reverts the oldest to its still (`lib/videoEmbed.ts`, `components/VideoEmbed.tsx`). Expanded video: close with × or Escape and it keeps playing.
- Album release: title is "Title - Album Release" (hyphen; the migration fixes stored titles). Featured news shows the album icon, the label "Album Release" and the album title (`/api/featured` returns `album: true`). In the Log: the album card (`components/AlbumReleaseCard.tsx`): cover, play button, tracks, authors below; a click goes to the album page.
- Editor guide inside the article editor: `components/EmbedGuide.tsx` (video, sizes, expand, `{ui:...}` site buttons).
- Donate: the PayPal link names the page the donation came from (`item_name`, `item_number`; `openDonate(origin)` in `lib/siteActions.ts`). Active once `DONATE_BUSINESS` is set. Homepage: a Donate button and the line under Featured articles.
- Homepage Releases: covers are lazy `<img>`s (lighter). The admin picks which releases show and in what order, branch albums included (`HomeRelease`, `GET/PUT /api/admin/home/releases`, admin page Homepage). Nothing picked = the newest albums and mixes.
- Pocket icon is a basket (label still "Pocket").
- Members without a picture: the initial in the site text colour (`.crew-portrait`).
- Exo-Events: open calls and active challenges show as "Open call" stubs (up to 4, after up to 8 calendar events).
- Echo: the admin chooses the messages it cycles through (every 15 seconds; held while hovered or focused; dots to pick). Empty pool: the old daily message. Add or remove from a chat message's ⋮ menu (admin only, `components/EchoToggle.tsx`). Admin page Homepage manages the list: reorder, edit, write one by hand, remove.
- Soundbay: with a branch open, the other branches and cards (and playlist and album cards) dim (`.sb-has-focus`).
- Log tree: "X articles".
- Logged-in avatar: the profile store refreshes the avatar on its own, so one failing count no longer drops it (`lib/profileStore.ts`). Check in the browser.
- Collaborator discography playlists: "Name - discography" (virtual, nothing to migrate). Playlists made by hand before this: edit them by hand.
- Merch store: `/merch` (categories, FAQ, shipping calculator), `/merch/:category` (designed top section, featured first, sort), `/merch/product/:slug` (pictures, designed page, add to cart), `/merch/cart` (quantities, country, discount and gift card codes, checkout). Admin: Merch (`/admin/merch`): categories and items with ordering and markdown pages, currencies with rates, shipping zones, FAQ, discount codes, gift cards, orders with status. Server-side pricing only (`lib/merchPricing.ts`, `routes/merch.ts`). Cancelling an order gives back stock, the discount use and the gift card balance. Migration `20261115110000_merch`.

### Decisions to confirm with the owner
- PayPal business: `DONATE_BUSINESS` is set to the owner's PayPal email (`lib/siteActions.ts`, 2026-11-15). Donations open PayPal's donate page with the origin note. Clearing it falls back to the plain paypal.me link, with no note about the page. PayPal documents its `donate` form as legacy and recommends Payment Links; confirm the note still arrives before relying on it, or move to a Payment Link.
- Merch payments: no provider is connected. Orders are saved as "awaiting-payment"; the owner marks them paid or shipped. Which provider?
- Merch gift cards: the admin issues them. Selling them to customers needs payment and a fulfilment step.
- "Challenged" read as the active challenges, shown as "Open call".
- Soundbay focus also dims playlist and album cards while a branch is open.
- Echo: only admins add or remove messages (chat menu and admin page).
- Merch currencies, shipping prices and FAQ are placeholders until the owner sets them in Merch > Currencies, shipping, FAQ.

### Not verified here
- Typecheck: frontend and backend clean. Vite build clean.
- Prisma `validate` and `generate` ran with stub engines (the sandbox can't download them). The migrations were not applied to PostgreSQL (no server here): `20261115100000_echo_and_home_releases` and `20261115110000_merch` are hand-written to match the schema. Run them against a copy of the database first.
- Browser behaviour: video persistence, Soundbay dimming, Echo cycling, the Merch cart and checkout, the admin editors, the Log album card.

### Open
- Study article titles above the content (wiki and news are done).
- Echo "add" from the touch hold menu (only the ⋮ menu has it).
- Merch: a link in the site menu (only the homepage button now); picture upload (pictures are links for now); payments; order e-mails to customers.
- `SampleBankPage.tsx` paypal.me link: done 2026-11-19 (see the sync check at the end).

## Sync check (2026-11-19)

Checked the repo against the handoff notes. The fix414, fix415 and calendar fix412–413 items above are in the code. Typecheck, the Vite build, `prisma validate` and `prisma generate` pass.

### Built
- Sample bank: the Donate button on paid resources linked straight to paypal.me, without the page note. It now uses `donateHref`, like the other Donate buttons. A per-item PayPal link still wins.

### Calendar: picked on 2026-10-20, no code found
- Not found by search in the calendar code: 7 (last view remembered), 12 (Android share target), 18 (Bandcamp/SoundCloud metadata), 19 (remember last choices), 24 (venue swimlanes), 29 (rhythm ruler), 33 (swipe deck on phones), 34 (event reports), 37 (roles and slots), 39 (recording attachment), 42 (date polls), 44 and 45 (embed card, embed mode), 46 (calendar chat), 47 (branch and summed calendars), 48 (chat commands).
- Approved builds 2 (sentence view), 6 (echo fade) and 9 (change tape) are in: `components/calendar/CalendarViews.tsx`, `components/calendar/ChangeTape.tsx`, `lib/calendarEcho.ts`.

### Open
- Study titles: `pages/StudyPage.tsx` already shows the study title as an `<h1>` above the body in read view. The fix415 open item may be stale; confirm before closing it.
- Not verified here: migrations on PostgreSQL, and browser behaviour of the fix414 and fix415 work.

## Round 2026-11-19: Soundbay on a phone, Merch front

- Soundbay on a phone: the "Scan map" button is hidden (`desktopPage` in `pages/SoundbayPage.tsx`). The desktop header keeps it. "Explore the map" stays off (`MAP_VIEW_ENABLED = false` in `lib/features.ts`).
- Soundbay on a phone: the Copy link and Play buttons are 5% shorter (`.sb-h2-actions .title-btn`, 30px to 28.5px).
- Merch front: every item is in one sliding row (`components/merch/MerchStrip.tsx`), with the glide, idle movement, drag and arrow keys of the homepage Featured articles. The category tiles stay below it. Backend: `GET /api/merch/products` (all active items, 60 s cache).
- Merch item pages are centred (`.merch-product`, `.merch-item-body`, `.merch-crumbs-centre`).
- Not checked in a browser: the strip on phones, and the centred item pages.
- Repo: `.env*` (except `.env.example`) and `_scratch/` are ignored and no longer tracked. `backend/.env~` stays on disk.

## Round 2026-11-19 (second): homepage, chat, Log, zoom, Merch, album release dates

Frontend `tsc --noEmit` and `vite build`, backend `tsc -p .`, `prisma validate` and `prisma generate` all pass. Not run in a browser, and the migration is not applied to a database here.

- Homepage (guests): the lede reads "Expand the horizons of music with us." then "Chat / Listen / Research / Contribute as an Exomusical community." The "Your support would mean the world to us" line is gone. Donate and "Merch 👚" are full-width buttons above the Featured articles, and their text scales with the button (`.home-support`, container units).
- Play highlight: the fireflies round a Play button are at most 45% opaque (`FLY_OPACITY` in `lib/fireflies.ts`). They still twinkle below that.
- Chat: a picture or video in a message opens the album gallery's lightbox, with arrows through all the message's pictures and videos (`MessageAttachments` in `components/AttachmentPreview.tsx`; used by chat, PMs, posts and the mini chat). `GalleryLightbox` takes videos too.
- Log, album release cards: the tracklist is removed. The cover, title, play button (plays and queues the whole album) and authors stay (`components/AlbumReleaseCard.tsx`).
- Zoom: the magnifier zooms the whole site, like Ctrl + and Ctrl -, from 80% to 200%, kept per device class (`lib/pageZoom.ts`, key `exomusica_zoom_v2`). It is CSS zoom on the root. Viewport units are divided by `--page-zoom` (`calc(100vh / var(--page-zoom, 1))`), so full-height parts still fit. The old `lib/zoomPref.ts` is removed. Watch the canvas and SVG pages (space map, branch explorer, forum map): they size from JS, so check them at 120% and above.
- Merch header: "Merch from Space" and the cart icon. The home page has no bar: its title, "∻ to support the art research ∻" and the cart icon (75% of the title's size) are centred. Other merch pages keep the bar with the category links.
- Merch categories: name and intro centred, items two to a row, no sort, no "Merch / category" crumb (item pages keep theirs).
- Merch item pages: picture left, title, price, description and add to cart right, on every width. "All items" is a sliding row under the item on a phone and a sticky column on the left on desktop (`MerchStrip` with `vertical`).
- Merch cart: each line has the item's picture (shared `loadProducts`), the text is centred, and there is one "Discount or gift card code" box. The server works out which kind it is: a discount code first, then a gift card with a balance (`priceRequest` in `backend/src/routes/merch.ts`). One code at a time.
- Homepage Releases block: member releases and community playlists are hidden (`SHOW_COMMUNITY_RELEASES = false` in `backend/src/routes/home.ts`). With no admin picks, the block shows the newest official branch albums (up to nine). Picks of hidden kinds are skipped, not deleted.
- Album release date or WIP: `Album.releasedOn` (null = WIP, the default). Migration `20261119100000_album_release_date`. The admin has a "Release date" box with "Make it WIP". The album page and the Log release card show "WIP" or "Released <date>" (`lib/albumRelease.ts`).

- Shipping by weight (option A, chosen by the owner): built. Each product has a packed weight and size. Each zone has weight bands and packaging (`bands` and `packagingG` on `MerchShippingZone`, migration `20261119110000_merch_weight_bands`). The parcel is the items' weights times quantity, plus the packaging, billed at the larger of that and its volumetric weight (mm³ ÷ 5000). Checkout names the item when its weight or size is missing. Tested with hand-worked cases (`lib/merchPricing.ts`).

### Open
- Cart country list: empty until zones are set in the Merch admin (`/api/merch/catalog` returns `zones: []` on the live shop).
- Enter in the Merch admin: every item's weight and size, and each zone's weight bands from La Poste's grid. The sources disagree on whether the 2026 or 2027 grid applies, so check La Poste's pages first. The volumetric divisor 5000 needs checking against La Poste's rule.
- The legacy `baseCents` and `perItemCents` columns are unused. Drop them in a later migration once nothing reads them.
- Calendar picks: not built (deferred by the owner).
- Next: the redesign stage on Soundbay, Telemetry (replacing the List view), and the homepage map first.
- Deploy: `docker-entrypoint.sh` runs `prisma migrate deploy` at each start. Dump the database first, as in the deploy routine.

## Round 2026-11-23: Soundbay redesign, Telemetry Observatory

Owner's sketches (Soundbay design 1, Telemetry design 2) and decisions from the chat. Frontend `tsc --noEmit` and `vite build` pass; backend `tsc -p .` passes. No migration. Not checked in a browser: every item below is unverified on screen.

- Soundbay is redesigned at `/soundbay` (`pages/SoundbayPage.tsx`). The branches run along the bottom on a desktop and across the top on a phone, as a sliding ring with the chosen branch larger and its name on its picture (`components/CyclicStrip.tsx`).
- The chosen branch's albums are numbered above the cover, as many as it has. A short row sits still; a long one slides round like the Featured articles strip.
- Cover with its play button at the corner, the album's title beneath. Tracks show as a window of about three, faded at the foot, with a small arrow to scroll on. On a phone the arrow opens the whole list.
- Release notes: the branch's name, "Discussion" and "Branch page", then the release date or WIP and the album's description. Pictures are the album's gallery, opened in the lightbox.
- Nothing is chosen until a branch is: the album parts are dimmed and blank, and the notes say "Choose a branch below…". Choosing a branch, album or track fades the old content out and the new one in (`useSwapped`, 200 ms).
- Share links: `/soundbay?open=<branch>`, `album=<slug>` and `play=1` keep working on the new page. A `view=wall` link is sent to the old page.
- The previous Soundbay is at `/soundbay-legacy` with the same code, the Spectral wall and its search and sort. Add `-legacy` after `/soundbay` in a share link to reach it.
- Chat: on a desktop, the dock (existing ChatDock). On a phone, two grab bars on the right edge (`components/BranchChatSheet.tsx`) open the branch's chat as a sheet. Pull them left or tap; swipe the title bar right, or press Escape, to close.
- The same phone chat bars are on album pages (`pages/AlbumPage.tsx`). The album detail now returns `branch.chatSlug` (`routes/albums.ts`).
- Telemetry: the Observatory is the first and default view, and List, Instrument and Map stay (`pages/ConversationsPage.tsx`). It draws the branches as points on a field of stars (`components/Observatory.tsx`). Its own map is used, not the forum map, so it stays light on a phone.
- Observatory controls: drag the field, or the arrow keys on a desktop, or the pad on a phone. Choose a point to focus it. Then the chat and the star (follow the conversation, needs an account) are live. They are dim until a point is focused.
- Observatory desktop bar: "Console Ctrl+K" opens the Master Terminal.
- Deliberately not built: the Observatory's right column (the "Instruments" grid of telemetry previews and the collapsed chat list). The owner asked to keep it as the "Conversation museum" idea.

### Open
- Verify in a browser: the ring and number rows on a phone and a desktop, the fades, the tracklist arrow, the Observatory drag and pad, and the phone chat sheet.
- Search and sort are not carried over to the new Soundbay (owner's choice). The new page has no playlist or community-album sections; they stay on `/soundbay-legacy`.
- Branches with no albums appear in the ring and show "No albums yet."
- Playing an album from the new page also queues the branch's other albums, as the old page did.
- The previous Soundbay's per-row Share and Map actions are not on the new page. The copy-link button copies the address of the view.
- Conversation museum: the Observatory's right column, when the owner wants it.

## Round 2026-11-30: owner fixes after the Soundbay redesign

Frontend `tsc --noEmit` and `vite build` pass; backend `tsc -p .` passes. One migration: `20261130100000_branch_album_art` (three nullable columns on Branch). Not checked in a browser: every item below is unverified on screen.

**Built**
- YouTube links with a start time (`?t=`, `&start=`, `#t=`, `1m30s` forms) now start the player at that time, inline and full screen (`lib/videoEmbed.ts` `youTubeStart`, `components/VideoEmbed.tsx`).
- Soundbay ring: the drag moves the branches the way the finger moves (it was inverted); `components/CyclicStrip.tsx`.
- Soundbay: the page title is gone (kept for screen readers); the cue "Tap a branch above" (phone) / "Tap a branch below" (desktop) is a dim line with a bobbing accent arrow next to the branch row, and it disappears once a branch is chosen. The notes area is blank until then.
- Soundbay: Play all is hidden (`SHOW_SHUFFLE` in `pages/SoundbayPage.tsx`); the copy-link button moved next to Discussion and Branch page, shown when a branch is chosen.
- Soundbay and the homepage branch viewer hide branches with 0 tracks.
- Telemetry: on desktop the four views replace the big title (phone keeps the title).
- Phone faceplate: the frequency readout is hidden when the page has no frequency (`.faceplate:not(.has-focus) .fp-readout`), giving the page name the room.
- Faceplate: Around here and Pocket are one button in the Pocket's place. Its sheet lists what is around the page and then the pocket. Things can be dropped on the button.
- Phone chat grab bars: two vertical bars side by side, three times the width (`.chat-edge`).
- Homepage: the Merch button has no underline; Releases are text rows like the other kinds (no artwork); "Continue your latest study" sits at the bottom of the page for members.
- Album pictures for albums with no cover: a spiral drawn from one of the album's tracks' spectrum (the same measured points the track page draws, `lib/albumArt.ts`, route `GET /api/albums/:slug/art.svg`). Public album payloads (album, branch album list, homepage, Around here) use it when there is no cover. Admin Identity panel: "Album pictures" with colour (default: the branch colour), line strength and dark or light ground (`Branch.artColor`, `artOpacity`, `artTheme`). The preview there uses unsaved values through the `c`, `o`, `t` query overrides.
- Analyzer integrated LUFS (XenoLab Research analyzer, `lib/soundReport.ts`): it averaged the channels into a mono mix, which reads about 3 dB low for stereo files (6 dB for uncorrelated channels). It now sums every channel's K-weighted energy as BS.1770 does (surround channels 1.41, LFE excluded), over the whole file (it used to stop at 10 minutes). The replay-gain code already summed channels.

**Open**
- Owner to check on screen: the spiral art on real albums (first load shows the plain spiral until the spectrum is measured), the Soundbay cue and fades, the phone grab bars, the merged Around button, the Telemetry header on desktop.
- Files over 12 MB are decoded at 22.05 kHz for the analyzer; the loudness for those is measured at that rate, so the top octave is less exact than on a normal file. Full-rate decoding would need more memory.
- Album pictures are cached by the browser for 10 minutes after the first measurement; a changed colour appears on the site within that time.
- Donate and Merch buttons: ideas were given in chat, not built.

## Round 2026-11-30 (second): Soundbay, releases, donate goal, Discord profiles, backup and import

Frontend `tsc --noEmit` and `vite build` pass; backend `tsc -p .` passes. Two migrations: `20261130110000_album_order_and_donate_goal` (Album.orderNo and numberLabel; SiteSettings donate note and goal). Docker: the backend image gains `postgresql-client` and `unzip`; compose gains a `backups` volume. Not checked in a browser: every item below is unverified on screen.

**Built**
- Soundbay: no page header (Previous Soundbay link removed; /soundbay-legacy stays by its address); the album numbers are a column beside the cover on a phone, sized to the cover's height; the play button is 150% on a phone and 250% on a desktop; the tracklist shows three rows and an arrow for four or more (desktop and phone alike, no scrolling); tracks are numbered from 1; Contribute replaces Branch page and goes to `/xenolab?tab=contribute&branch=<slug>`; the branch description sits between the title and the release line on a desktop and above the buttons on a phone (where the title is hidden); the album's release article follows its description after a small dim bar.
- Release line: `V1 - 9 September 2026`, `Findings - 7 July 2026`, `V3 - WIP`. The number is the album's place in Soundbay's order; the admin can type a label instead (Album.numberLabel). `lib/albumRelease.ts` `releaseLine`. Shown on Soundbay and the album page.
- Album order: the admin sets "Number in its branch" (Album.orderNo); albums with none come after the numbered ones, newest first.
- Branch pictures: "Generated spiral" is an option for the main and the secondary picture in the branch Identity panel (`identityImageUrl` / `identitySecondaryImageUrl` = `/api/albums/<slug>/art.svg`); it shows in Soundbay and on the homepage.
- Chat grab bar (phone): only the right-hand bar is left (the left one is removed); it is 3x its old width, so it is easy to grab.
- Donate and Merch (homepage): a line under the buttons, and a goal bar when the admin sets one (Admin → Donate and goal). The raised amount is typed by the admin, since PayPal does not report it. The donate and merch buttons take the branch's colour inside a Soundbay branch and on album pages (`.branch-tint`).
- Releases: the homepage block shows the three latest; the "Releases" heading opens `/releases`, every official release grouped by branch (`GET /api/releases`, words and dates only, each group laid out on scroll).
- Telemetry: the empty search row is gone on the observatory and the map views.
- Admin → Discord bridge → "Import all Discord profiles": for each ghost account with a Discord id, the Discord name, picture and bio (when Discord shares one) in batches of 100. Discord does not give bots most bios, so most accounts keep none.
- Admin → Backup and import: upload `database.dump` (and optionally `uploads.zip`), type `replace`, import. The current data is saved first as `backups/before-import-<time>.dump`; the database becomes the dump's; the zip is unpacked where the uploads are (same addresses); the server restarts. Not a row-by-row merge (ids would clash); see docs/BACKUP.md.
- Scripts: `scripts/backup-data.sh` (run on the server; writes `backups/<time>/database.dump` and `uploads.zip`) and `scripts/backup-data.ps1` (Windows: runs the script on the server over SSH and copies it down). The older daily cron script `scripts/backup.sh` is unchanged. Docs: `docs/BACKUP.md`.

**Open**
- Owner to check on screen: the Soundbay column, cue, fades and tracklist arrow; the release article and separator; the homepage releases and goal bar; the Releases page; the generated picture as a branch picture.
- Discord profile bios: most accounts will have none; the import takes whatever Discord shares.
- The import replaces the database; a row-level merge into a live database is not built.
- Generated pictures take about one visit to appear the first time (the spectrum is measured in the background).

## Round 2026-12-02: resources, article blocks, homepage branch block

Backend `tsc -p .` and frontend `tsc --noEmit` and `vite build` pass. One migration: `20261202100000_resource_article_donate_preview` (SampleBankItem: article, donationware, previewTrackId, previewStart, previewEnd). Not checked in a browser: every item below.

**Built**
- Homepage branch block: the camera is drawn at 24 frames a second (it was every display frame); nothing on it moves while it is off screen (no travelling, no autoplay, no glowing Play button); the Play glow's firefly loop is 24 frames a second too. Cause from the code, not a profile: the camera loop ran at the screen's refresh rate and the branch cycle and glow kept running below the fold.
- Header: Jam and Radio hidden (routes /jam and /radio still work).
- Resources, editable by their author and by admins (`PATCH /api/sample-bank/:id`, `POST …/file`, `POST …/cover`, `POST|DELETE …/gallery`, `POST|DELETE …/preview`). Replacing or removing a file deletes the old one from the server straight away; the editor asks first.
- Gallery: uploaded pictures, or a link to a picture or video file (https or an existing /uploads file with an image or video extension), up to 4 with the cover.
- Preview: an audio file, a link, or a stretch of an Exomusica track by timestamps (`previewTrackId`, `previewStart`, `previewEnd`; 1 s to 2 min). Searching tracks: `GET /api/sample-bank/search-tracks` (signed in; hidden branches never offered).
- Resource page `/resource/:id` (replaces the redirect to XenoLab): words, pictures, listen, donate line, unlock, and the article (rendered for everyone; written by its author or an admin in the article editor, with its own files as attachments).
- Donationware: a flag on a resource (free, with a donate button and line). Donate link = the resource's own link or the site's donate path.
- Articles: `@embed(url){hide=mobile}` (YouTube via the usual video embed; a picture, video or audio file plays in place; other web addresses are link cards that open in a new tab, nothing loads from another site until chosen) and `@exomusica(kind:name){hide=desktop}`. Kinds built: `album`, `branch`, `collaborator`, `discography`, `playlist` (list view), `map`. Exo objects play through the site's own player (no nested player).

**Not built / open**
- `@exomusica(playlist:…)` constellation and spacemap views (only the list view); no `@exomusica` for the constellation.
- SoundCloud and other providers inside `@embed` are link cards, not players (the page's frame policy allows only YouTube frames).
- Article files uploaded by a non-admin owner go to their attachments (counted against their storage) and are not cleaned up when the article changes.
- The homepage branch block: measured in code only; a real CPU profile on a phone is still to do.
- Owner to check on screen: the resource page, the editor, the preview by timestamps, the hide switches, the embeds and the homepage block.

## Round 2026-12-02 (second): playlist views, map, one-at-a-time players, resource editing

Frontend `tsc --noEmit` and `vite build` pass. No new migration. Not checked in a browser.

**Built**
- `@exomusica(playlist:slug){view=spacemap|constellation|list}` and `@exomusica(collaborator:slug){view=…}`: the site's own spacemap and constellation views, drawn in the article (`PlaylistSpaceMapPage` with `embedded` and `view` props; `PlaylistSourceContext` supplies the source). Their play buttons use the site's player.
- `@exomusica(map)`: the branch map drawn in place.
- `@embed`: Vimeo and SoundCloud players, behind a "Load the … player" button, with their vendor scripts loaded only then. The Caddy policy now allows those hosts (`script-src`, `frame-src`). The policy is still report-only, so nothing is blocked yet.
- One at a time: the music player, clips, native media and YouTube/Vimeo/SoundCloud players report when they start, and the account setting pauses the others. This was partly there (native media only); clips and frames were missing.
- Resource page centred. The resource editor opens across the whole list, like "Add a resource".

**Open**
- The vendor scripts (Vimeo, SoundCloud) are not version-pinned: they are the vendors' current files.
- The YouTube pause and play detection uses YouTube's embed messages (`enablejsapi=1`); verify in a browser that starting a YouTube video pauses the music.
- The embedded spacemap keeps the site's WASD keys on while it is in an article.
- Owner to check on screen: each placed view, the map, the one-at-a-time behaviour with each player, the resource centring, the editor width.

## Round 2026-12-02 (third): Soundbay layout, album credits, opening branch, homepage columns

Frontend `tsc --noEmit` and `vite build` pass; backend `tsc --noEmit` passes. Migration `20261202120000_album_credit_and_soundbay_opening` (two nullable columns). Not checked in a browser.

**Built**
- Soundbay desktop: album numbers in a column beside the cover (as on a phone); the album title above the cover, then "in", then the branch name, on one line; the branch ring pinned to the bottom of the window above the player, so it does not move when the content above changes height; branches grow on hover; nothing is dimmed when no branch is chosen.
- Soundbay tracklist: opening it makes the cover 60% of its size from its top, and the list fills the height in a window that scrolls. The article is a window too (desktop).
- Soundbay credits: the album's main credits (collaborators whose credit on this album is Artist) under the cover, album-page style, no heading. On a phone, anchored right at the title's height.
- Soundbay album: the title links to the album; streaming and download links below the description, with the copy-link icon at their end; description at 70% and a little dimmer.
- Soundbay buttons: Discussion with the legacy chat icon; 💛 Donate (header format) beside it; Contribute hidden (`SHOW_CONTRIBUTE`).
- Soundbay tracks: hovering a track shows "Title by Collaborators". On a phone, long titles wrap instead.
- Phone: Discussion and Donate centred; release line and description centred; half a line after the branch blurb.
- Album credit override: Admin, Albums, Album collaborators, "Credit here" per album (`AlbumCollaborator.role`; blank = the collaborator's default role). `GET /api/albums/:slug` gives `role` (the effective one), `defaultRole`, `creditOverride`. `PATCH /api/admin/albums/:id/collaborators/:collaboratorId`.
- Soundbay opening branch: Admin, Branches, "Soundbay opens centred on" (`SiteSettings.soundbayOpenBranchSlug`); blank = the first branch in the ring. The ring is always a ring, so the centred branch is the middle one even with few branches.
- Homepage: Members over Releases in the right column, Telemetry over Exo-Events in the left, same gap. A phone keeps the order Telemetry, Members, Exo-Events, Releases.

**Choices made (change if wrong)**
- "Main credit" = a collaborator whose credit on this album is "Artist". Set it with the per-album credit field.
- The Discussion button keeps its text beside the icon.
- The album title drops the composer name (the credits show the artists).
- The ring is about 35% of its old height; branches grow on hover.
- A phone has no hover, so long track titles wrap there instead of previewing.
- The tracklist window applies on both layouts; the article window on desktop only.

**Open**
- Not checked in a browser: the pinned ring above the player, the cover shrink, the title row alignment, the credits, the hover size, the opening branch.
- The pinned ring is `position: fixed`. A transformed ancestor would move it; none was seen in the page's tree.

## Round 2026-12-02 (fourth): homepage branch block gathers the branches with a picture

Frontend `tsc --noEmit` and `vite build` pass. No migration, no backend change. Not checked in a browser; the layout and the picker were checked with a script.

**Built**
- Homepage branch block: branches with a primary picture (`image`) gather at the middle of the grid; the others fill outward from there (`gridLayout`, the `centre` set).
- The landing pick, the auto-cycle and the shuffle button pick only among branches with a primary picture. A branch without one stays on the grid and can still be chosen by hand.
- When no branch has a primary picture, nothing is picked on landing: the grid shows, and the card appears when a tile is chosen.

**Choices made (change if wrong)**
- "Don't show one with no primary image" was read as "never picked unasked", not "removed from the grid". To hide them altogether, filter `branches` in `HomeExplore.tsx`.
- The full-screen map still shows every branch with tracks.

**Open**
- Check on screen: the middle cluster, and where the camera lands on first load.

## Round 2026-12-02 (fifth): Soundbay fits the window, the collaborator credits, the picture lightbox

Frontend `tsc --noEmit` passes. No migration, no backend change. Not checked in a browser.

**Built**
- Soundbay desktop: the page fits the window. Only the tracklist (when open) and the article scroll, each in its own window. The ring is in the page at the foot, with room above it, so a branch that grows on hover is no longer cut off (the ring's mask used to clip it).
- Soundbay desktop, right column: its top is split 72/28. The 72% holds the branch's name, blurb, buttons, release line, description and links; the 28% holds the pictures in a 2x2 grid, the fourth dimmed under "& more" when there are more than four. The article is below, in its own window.
- Soundbay desktop: the buttons, release line, description and links at 170%, 150%, 190% and 150% of their old size, the buttons, release line and links centred in their column.
- Soundbay phone: the branch's blurb centred; Discussion, Donate, the links and the copy icon at 220%; the donate button reads "Donate 💛".
- Collaborators: the main credit is a composer or an artist (the album's default credit is composer). Before, only "Artist" counted, so every album showed none.
- Picture lightbox: the arrow keys move between the pictures and Escape closes them. The arrows no longer seek the song while it is open.

**Choices made (change if wrong)**
- A long description pushes the article window smaller (the description itself does not scroll). At extreme lengths the bottom of the description can be cut by the window's edge.
- The donate button on the desktop keeps "💛 Donate" (as in the header); the phone puts the text first.

**Open**
- Check on screen: the fixed-height layout at a few window sizes, the 2x2 gallery, the hover room in the ring, the cover size.

## Round 2026-12-02 (sixth): Soundbay spacing, the ring, the first track's spectrogram border

Frontend `tsc --noEmit` and `vite build` pass. No migration, no backend change. Not checked in a browser.

**Built**
- Collaborators: anyone the album gives a custom credit (an admin override) is shown, alongside the composers and artists. The credits are one line: a phone shows two and the rest scroll sideways.
- Album title: up to three lines, then cut (desktop and phone).
- Border above the tracklist: the first track's spectrogram, painted in the branch colour with the player's own ramp (`loadStrip`, `rampFor`, `paintStrip`).
- Desktop: the page's bottom padding (2rem, from `.home-page`) is gone, so the ring sits at the foot of the window. The collapsed tracklist shrinks to the room the cover leaves, so its arrow is never under the ring.
- Desktop ring: 80% of the old pitch and size, no names. The centre branch and the one under the pointer grow back to full size with their name (a 0.25 s exponential ease).
- Desktop entry: before a branch is chosen the ring is big (12.5 rem) in the middle of the page, names on. Choosing one moves it to the foot with a 0.5 s ease.
- Buttons and links: phone at 65% of the previous size, desktop at 85% (Discussion, Donate and the streaming links, copy icon included).

**Choices made (change if wrong)**
- "Custom credit" = any album collaborator with an override, whatever its text.
- The entry ring shows every name; only the chosen-state ring hides names until hover.
- The border is the first track only (the album's first, as asked), and shows nothing when the server can't measure its spectrogram.

**Open**
- Check on screen: the entry-to-foot movement, the border's height, the phone's 65% sizes, the two-card credit row.

## Round 2026-12-02 (seventh): the spectrogram as a control, the header and text in the branch colour, the pocket takes any link, the ring

Frontend `tsc --noEmit` and `vite build` pass. No migration, no backend change. Not checked in a browser.

**Built**
- Soundbay: the spectrogram above the tracklist is a second control of the audio. It shows the playing track when that track is from the album, else the album's first track, with the player's playbar (dimmed part not yet heard, playhead). A click or drag seeks; if that track is not the one playing, it starts it from the point.
- Soundbay: the header wears the colour of the branch being viewed, or else of the playing branch. The page's text takes that colour: album title, branch name, blurb, Discussion and Donate, the copy-link icon, the play button's border, album description, collaborator names, track titles, the article. Dims are kept as tinted versions of it.
- Soundbay: collaborators drag sideways with the mouse when they overflow. A click at the end of a drag does nothing.
- Soundbay phone: album description at 170%; one collaborator sits at the right of the cover.
- Tracklist: duration moved to the left, after the number, with a thin divider. The composer keeps the right.
- Desktop: Discussion, Donate, release line, links centre on the middle of the description; a short description keeps them left.
- Desktop ring: spacing trimmed 30% (pitch 166 at entry, 80 at rest). The centre branch's name is shown in full and fades while another branch is under the pointer. Hover: all branches +20%, the hovered one 120% (the centre one from its resting size).
- Spectrograms (Soundbay and the audio player) use the branch's identity colour. The ramp reaches that exact colour at full level. Tracks with no branch keep the cover's average.
- Pocket: any web link dragged onto it is kept (type `link`) and opens in a new tab. A swipe still takes only the site's own things.

**Choices made (change if wrong)**
- Seeking a spectrogram that is not playing starts that track (the player is not otherwise started by a seek).
- The hover rules use `:has()`. Browsers without it show no boost.
- The Soundbay header and text use the lifted header colour, so they stay legible on the dark page. The spectrogram uses the raw identity colour.

**Open**
- Check on screen: the spectrogram control's seek and drag, the ring's boost and name fade, the description-centred row, the header colour.

## Round 2026-12-02 (eighth): the automatic colour in the spectrograms, the centre branch, the ring's names

Frontend `tsc --noEmit` and `vite build` pass. No migration, no backend change. Not checked in a browser.

**Built**
- Automatic branch colours (an `hsl(...)` from the name, not a hex) now reach the spectrograms in the Soundbay tracklist and in the audio player. Before, they fell back to the site's gradient.
- Spectrograms and the header use the same colour: the identity colour, lifted to the header's legibility floor. The image-derived dark colours that made the spectrograms too dark are lifted too.
- Desktop Soundbay ring: the centred selected branch is 15% larger at rest (it is still 120% under the pointer).
- Desktop ring: picture and name stand on the foot of the ring and grow upward when boosted. The names are no longer cut off at the bottom, with or without the player. The ring is 5.1 rem tall (was 5.4 rem).

**Choices made (change if wrong)**
- The lift floor is the header's (0.25 relative luminance), so the spectrogram top is the header colour.
- The centre branch's 15% applies at rest only; under the pointer it keeps its 120%.

**Open**
- Check on screen: the names at the foot with and without the player, and the spectrograms of an automatic branch and a very dark chosen one.

## Round 2026-12-04: the order of tracks in a playlist

Backend `tsc --noEmit`, frontend `tsc --noEmit` and `vite build` pass. No migration. Not checked in a browser.

**Built**
- The owner and collaborators move a playlist track up or down in My Music, under Manage tracks. Each move saves the whole order: `POST /api/playlists/:id/items/reorder` with `{ itemIds }`, every item id exactly once; 204.
- Moves regenerate the playlist's preview image, because its album layout follows the order.
- The public playlist page lists tracks in the playlist's order instead of each album's track order. Album play from the spacemap follows the same order. Playback already followed the playlist's order.
- Adding a track gets the next free position after the highest one (it used the item count, which could repeat a position after a delete). Items are read in position order, ties broken by id.

**Choices made (change if wrong)**
- Up and down buttons, not drag and drop: they work on a phone without touch-drag code and from the keyboard.
- The public page keeps its album grouping. Inside a group, tracks follow the playlist's order.

**Open**
- Check on screen: the arrows in Manage tracks, and the order on the public playlist page after a move.
- An offline copy keeps the order it was saved in until it is saved again.
- The community album reorder (`/api/community-albums/:id/tracks/reorder`) accepts a list that repeats one id and leaves another out. Not changed here.

## Round 2026-12-07: Observatory, XenoLab and Releases

Backend `tsc --noEmit` and frontend `tsc --noEmit` and `vite build` pass. One migration: `20261207100000_challenge_deadline_and_phenomenon_links` (a column on `Challenge`, two join tables). `prisma validate` and `generate` pass; the SQL is Prisma's own diff against the previous schema. Not checked in a browser.

**Built: Telemetry Observatory** (`components/Observatory.tsx`, `lib/observatoryView.ts`)
- A busier chat is a bigger point (size from the chat's level in the conversations feed). The Observatory now reads that feed and refreshes it every 15 seconds while it is on screen (`useLivePoll`).
- A chat with a newer message pulses its branch for about 2.4 seconds. The first load pulses nothing. Motion is off under reduced motion.
- A minimap on a desktop: the branches and the part of the field on screen. Click it to move there.
- Zoom: buttons (phone and desktop), the wheel (desktop), + and −. Zoom runs 0.5× to 2×. Pinch is not built.
- Tab goes round the branches busiest first. A "Go to…" list does the same with a keyboard or a screen reader.

**Built: XenoLab**
- Studies can be ordered by recent edit or A–Z (`lib/xenolab.ts`, `StudiesPanel`).
- XenoLab opens the section you left last time in this browser, when the address names none. A per-browser convenience only (localStorage).
- Open calls: a call can have a closing day (`Challenge.closesAt`, end of that day in UTC). The card says "closing · closes in N days" within a week of it. A "Closing this week" filter. Admins set or clear the day on each card and when they create a call. The server refuses submissions after the day.
- Phenomena: each card lists the studies that show it (`PhenomenonStudy`) and the XenoLab resources that let you hear it (`PhenomenonSample`). Admins enter study addresses and resource numbers in the card form.

**Built: Releases** (`pages/ReleasesPage.tsx`, `lib/releasesList.ts`)
- `GET /api/releases` now sends each release's format (Single, EP, LP, from its track count), its cover, and whether it has a release article.
- Filter by format; search titles and composers.
- Within each branch, releases are grouped by the month they came out in. Only months with a release get a heading; undated releases come last.
- A note marks releases that have an article.
- "Show covers" loads the covers (lazy) for the rows on screen.
- A play button per release: it fetches the tracks on press, plays them in order, and pauses if the release is already playing.

**Choices made (change if wrong)**
- Pulses and size come from the conversations feed, which Telemetry already uses. The Observatory polls it only while it is on screen and the visitor is active.
- The wheel zooms only on a desktop, so a phone never has its page scroll taken over.
- The closing day is the end of that day in UTC, not the admin's local time.
- A closed call (by hand or by deadline) cannot be submitted to; the server checks the same rule.
- Phenomenon links are typed in the admin form (study addresses, resource numbers), not picked from a list.

**Open**
- Check on screen: the pulse, the minimap and zoom on a phone and a desktop, the chat sizes, the month headings, the play button, the deadline wording.
- Pinch zoom on a phone is not built.


## Round 2026-12-09: the chat dock

Backend `tsc --noEmit` and frontend `tsc --noEmit` and `vite build` pass. One migration: `20261209100000_signature_and_conversation_anchors` (a `signature` column on `User`, the `ConversationAnchor` table, and an index on `Message.authorId` for the footprint count). `prisma validate` and `generate` pass; the SQL matches Prisma's diff against the previous schema. Not checked in a browser.

Built, from the owner's pick of the forum-feel ideas:
- **Chat bubble** (`components/ChatBubble.tsx`): a button in the bottom right, above the audio bar when that is showing, on a desktop and a phone. It reopens the last room, shows mentions from the dial rooms, and a dot when a room was busy in the last half hour. Hidden while the chat is open.
- **Last room and back**: the dock remembers the room it last showed and the rooms you came from (6 at most). The dock's "← room" button goes back to the most recent one.
- **Phone sheet**: on a phone the dock is a sheet over the page, opened only by a tap (never on page load). The Rooms button in its header opens the switcher.
- **Unread messages**: a rule in the list before the first message you had not seen (live view). The "First unread" button reads "Unread messages".
- **Browse by day and by time**: the archive calendar (`ArchiveCalendar`, which had no user before) and a time slider over the room's whole archive (`components/ChatTimeWheel.tsx`). The slider shows the date and time under the thumb, and jumps on release to the archive day that holds that moment, then to the first message at or after it.
- **Reply to any message**: a reply banner shows when the message was sent. The server never limited how far back a reply can reach.
- **Message menu**: a ☰ button appears on hover (hidden on touch, where the long-press fan is). Right-click opens the same menu. "Copy link" is now "Copy message URL". No post numbers.
- **Deleted messages** read "Deleted message".
- **Signatures**: one line under a member's posts, set in account settings (120 characters). Shown under the group's last post, or under each post in the standard view.
- **Footprint on the profile**: posts, rooms and "here since" (the first post's month), in the Activity block. Counted by `GET /api/users/:username/stats`.
- **Track cards** in chat (the chat's version of the `@audio` player): cover, title, album and composer, a bar that fills while it plays, and the site's own player.
- **Discussed in**: an admin picks "Pin to an album…" from a message's menu. The album page lists the pinned messages (newest first, 12 at most) with a link to the message's day, and admins can remove a pin. Messages that are deleted or sit in a hidden room are left out.

Choices made (the owner can change them):
- The track card is the compact player, not the waveform and clip tools of `AudioEvidence`. Decoding audio in every chat row is too heavy on a phone.
- The time slider is linear over the archive and steps by 15 minutes. It lands on the nearest archive day, so a gap with no messages goes to the closest day that has some.
- "Back" walks back through the rooms you came from; it does not go forward again.
- Pins go to albums only, not single tracks (the album list is what the picker searches).
- The bubble's badge counts mentions, not every unread message: a count of every unread would need a server read per room.

Open: the Telemetry direction (futuristic, but as easy as Discord or WhatsApp room lists) was discussed, not built.


## Round 2026-12-09 (second): the chat fixes, the phone, the tree

Backend `tsc --noEmit`, frontend `tsc --noEmit` and `vite build` pass. Two migrations: none with schema changes this time; `20261209120000_everyone_follows_every_chat` is data only (a `ChannelFollow` row for each member who is not a ghost and each chat). Not checked in a browser.

Built:
- **Long-press fan** (`lib/useMessageGestures.ts`, `components/RadialMenu.tsx`): the press is followed on the window, so a finger that lifts after the fan closed under it still ends the press (this was why a message stopped being holdable). A click that follows a hold is swallowed, so a release never picks what is under it. A tap outside the fan only closes it, and its click is swallowed too (it had opened links).
- **Time slider** (`components/ChatTimeWheel.tsx`, `ChannelPage.tsx`): its stops are the room's own messages, in time order (`GET /api/channels/:slug/timeline`, every nth message once a room has more than 4000). The label under the thumb is that message's time. Letting go opens the 80 messages around it (`GET /api/channels/:slug/messages?around=`); scrolling up or down loads more (`olderThan`, `newerThan`). The "Recovered" band is gone from that view, and the composer stays (it hides only in search).
- **Date browser removed**: the calendar dropdown is gone, the slider is the way in.
- **Composer keys** (`lib/composerKeys.ts`, `components/SendKeyMenu.tsx`): a phone's Enter is a line return. On a desktop Enter sends and Ctrl+Enter is a line return; right-clicking Send opens a toggle that swaps the two.
- **Grouped view** for everyone: the eye button is gone, and the standard list is removed (search keeps its rows).
- **Follow and squelch buttons** hidden. Everyone follows every chat (`lib/follows.ts`): the migration fills the gap, and a new chat, a new member or a branch chat is followed by everyone at creation. Replies in any chat now notify every member, and the weekly digest covers all chats. Owner to confirm this is wanted.
- **Track lengths** on an album: shown next to the track number. A track with no length yet is measured once from its own uploaded file when the album is read; outside links are not fetched.
- **YouTube cookies**: one accept now applies to every YouTube embed on the page (`YT_CONSENT_EVENT`). The choice is also remembered in this browser, as before.
- **Phone chat under an album**: a bar under the album opens the branch's chat in place (`components/BranchChatInline.tsx`). The branch chat sheet covers the site header on a phone.
- **Phone chat bubble** sits bottom left. It stays while you move between pages, and it hides while the sheet is open (the sheet's header closes it).
- **Observatory**: on a phone the joystick replaces the arrows. The map is shorter so the joystick and buttons fit the screen. Members and the view switch sit below the branch list. The activity line is hidden on a phone.
- **Tree view** (replaces Instrument; `?view=instrument` opens the Tree): every chat by category (branches first, then the rest A to Z), with a preview on choosing. Its button opens the chat, or its page. A tree icon in the chat dock's header opens the same tree over the page.

Choices (the owner can change them):
- The slider has one stop per message, so a quiet gap takes as much room as a busy one. The label is always a real message time.
- "Back" in the dock walks back through the rooms you came from, and does not go forward again.
- Pins go to albums only (from a message's menu, admins).
- The chat sheet on a phone is not reopened on page load; it stays open while you move between pages in the same visit.

Open: the Tree's ideas (see the round notes), and the Telemetry direction.


## Round 2026-12-09 (third): the figure, the room bar, the strip, first paint

Backend `tsc --noEmit` and frontend `tsc --noEmit` and `vite build` pass. One migration: `20261209130000_bubble_channel` (`SiteSettings.bubbleChannelSlug`). Not checked in a browser.

Built:
- **First paint**: the site's look from this device's last visit is applied in `index.html` before the page paints (`exomusica_appearance`, written in `Layout` after each settings load). A first visit has no copy: the page is held (hidden) until the settings arrive, or for four seconds at most (`data-appearance` in `global.css`).
- **Links with any scheme**: `[text](mailto:…)`, `tel:`, `sms:`, `fido:` and any other `scheme:` in brackets, in chat and articles (`lib/linkSchemes.ts`). Bare in a message: web addresses and a list of known schemes (mailto, tel, sms, fido, xmpp, geo, magnet, irc, ftp, ssh, sip, callto, webcal, matrix, bitcoin, spotify, steam), so text like `Note:x` stays text. `javascript:`, `data:`, `vbscript:`, `file:` and `blob:` never become links. Non-web links open on the device, not in a new tab.
- **Swipe right on a message (phone) answers it**; the fan keeps Pocket.
- **Room bar**: the header band is gone on the desktop dock and on the phone sheet and the Soundbay chat sheet. The room's title button (`TopicSwitcher`) opens the figure of all chats. On a phone the bar has a `←` that collapses the chat; on a desktop it has `_` and `×`.
- **Phone sheet** covers the whole screen (the site header included). Tapping a link to a page of the site collapses it.
- **Search finds rooms too**: the room you came from is first; the other matching rooms follow (`components/SearchBox.tsx`).
- **Time strip** (`components/ChatStrip.tsx`): the room's scrollbar is the time. It paints where the talk is, the lit part is the screen, hovering shows the date and time of that point, letting go opens it. The slider above the messages is gone.
- **Chat bubble room**: the bubble is always there. A visitor who has not opened a room gets the room the admin chooses (`Chat bubble room` on the admin site page). Visitors who have one keep their last room.
- **The figure of all chats** (`components/TreeMap.tsx`): branches sit where they are on the map (as in the Observatory); other chats sit in a ring round their category (studies, questions and the other categories). Shape and colour tell the kind. Search, kind filters, a hover preview (tap on a touch screen) with the last three messages and Open/Page, pan and zoom. The Tree is the first and default telemetry view.
- **Observatory**: the header band above the map is removed.

Choices (the owner can change them):
- The strip's density is the number of messages per part of the room's time, not their intensity.
- The figure's layout is computed from the chats and the branch places, not hand-placed. It has no crosshair lock like the forum spacemap: hover (or tap) gives the preview.
- A first visit waits for the site settings (up to four seconds) instead of showing the default look.

Open: the figure's layout and the strip need a look on a phone and a desktop before they are final.


## Round 2026-12-09 (fourth): the reel of all chats

Frontend `tsc --noEmit` and `vite build` pass. No migration. Not checked in a browser.

Built (`components/TreeReel.tsx`, replacing `TreeMap`; search and filters are removed from the tree view):
- Every chat as text, grouped by category (branches first), each category's chats in colour order (the branch's colour, or the chat's own, sorted by hue so neighbours are close).
- A magnifying reel: the chat in the middle is the largest and brightest; rows further away shrink and fade. Drag anywhere on the reel (not on a button) to browse; a flick carries on and settles on the nearest chat.
- A bar below the reel with a hand: pull the hand along the bar to browse, and let go to choose the chat in the middle. Tapping a row also chooses it; a row that is not in the middle comes to the middle first. Keyboard: arrow keys browse, Enter chooses.
- Each chat has an icon for its kind (branch ring, study diamond, question triangle, topic bubble), drawn in its colour; brighter for more recent talk.
- The reel fits the screen, with the audio bar taken into account (`.tr-page`, `.tr-overlay`).

Choices (the owner can change them):
- The middle chat is chosen when the hand is released, or when a row is tapped; a drag on the reel only browses.
- A chat's colour is its branch's colour; a chat that is not a branch's has its own colour from its name.

## Round 2026-12-11: resource links, the tree columns, the tree in the dock, members

- Resources: a resource can keep a link to its download (a GitHub releases page) instead of an uploaded file. The author or an admin pastes it in the file section (`POST /api/sample-bank/:id/link`), which deletes the uploaded file. Links open in a new tab; a linked audio resource is not played in the page. Migration `20261211100000_resource_download_link` (`SampleBankItem.externalUrl`, `attachmentId` nullable).
- Resources: "other" is no longer shown after the owner's name. It is the kind a file gets when its type is neither audio, text/script nor json/xml (set at upload, not editable). A linked resource shows "link".
- Study: replacing a recording searches Exomusica tracks and community tracks by title, composer or album, in two groups. A linked community track is listed and marked external (not hosted here, so it can't be used).
- Telemetry tree: two or three equal columns. An admin sets the column of each category on Fonts & Misc (`SiteSettings.reelLayout`, migration `20261211110000_tree_columns`); branches default to the first column. The font is the biggest that fits the widest name in one column. The chat in the middle is shown in brackets; the line is gone. Text does not select while dragging. Up and down stay in a column; left and right go to the neighbouring column.
- Tree from a room title on a desktop opens in the chat dock (back arrow or cross returns to the room, which stays mounted). On a phone it still opens over the page.
- Branch topics: the branch icon and frequency sit before the title. The icon and frequency link to the branch; the rest of the title opens the tree. The separate branch pill is gone.
- Telemetry: the live lamp next to the realtime counts is removed (the word stays for screen readers).
- Members: the list cards used the class name of the homepage popover (`.crew-card`, absolutely positioned), so all cards stacked at the top left. Member cards now use `sig-card member-card`.
- Open: Discord-import placeholders (ghost accounts, which cannot log in) are not listed on Members. That is the rule today; say if they should be. The XenoLab redesign is not started. The tree columns, the dock tree, the branch title and the member cards are not yet checked in a browser by the assistant (typecheck and build pass).

## Round 2026-12-11 (second): the Workshop, the Log in XenoLab, the glossary, Discord members

- Top bar: Soundbay, XenoLab, Workshop, Telemetry. The Log is XenoLab's Log tab (`components/xenolab/LogPanel.tsx`); `/wiki` and `/news` still open the pages and show XenoLab as the section.
- Workshop (`/workshop`, `pages/WorkshopPage.tsx`): Resources, Merch (the shop embedded), Submit (the contribute form). `/xenolab?tab=resources` and `?tab=contribute` move there; `/contribute` and `/sample-bank` redirect there.
- XenoLab tabs: Studies, Open calls, Log. Analyze and Effects are hidden for now (their addresses still open them; the user's menu gets them later). Phenomena is gone from the tabs (`components/xenolab/PhenomenaPanel.tsx` deleted; `/xenolab?tab=phenomena` goes to the glossary).
- Glossary: its terms are underlined in chat messages, articles, studies, wiki and news text, and album and branch descriptions. Every mention is underlined. The browser matches the words against the list (loaded once per page load, `lib/glossary.ts`). A mouse hovers a term for its definition; a tap or click keeps it open until a tap or click elsewhere, Escape, or a scroll (`components/GlossPopover.tsx`, `lib/glossPopover.ts`). Headings are not glossed.
- Migration `20261211120000_glossary_from_phenomena`: each published Phenomenon becomes a glossary term (title as term, summary as definition; the chain, example track and linked studies and resources are kept in their tables but no longer shown). It also creates the wiki page `glossary` (`/wiki/glossary`, with a {glossary list} line) so the Glossary is a page in the Log.
- Members: Discord accounts that have not claimed a site account (ghost accounts from the Discord import) are listed. They carry a "from Discord" note and have no message or DM button, since they cannot log in. Their profile pages open; their study stats show as none. Pictures: the admin Discord bridge page's "Import profiles" fetches each account's Discord name, picture and bio in batches (needs the bot connected).
- Open: the glossary matches every mention of a short word such as a common word if a term is that word (check the terms list when adding one). Phenomena links to studies and resources are not shown anywhere now. The Workshop's Merch tab sets the page title to Merch. Not yet checked in a browser by the assistant.

## Round 2026-12-12: one shop in the Workshop, the header order, members stats

- Top bar: XenoLab, Soundbay, Telemetry, Workshop (`lib/navSections.ts`, `components/Layout.tsx` NAV_SECTIONS). Submit moved into XenoLab as its last tab (`?tab=contribute`); `/contribute` redirects there.
- Workshop (`/workshop`, `pages/WorkshopPage.tsx`) is one shop: the merch first, as a slideshow per category (`ShopCategories` in `pages/merch/MerchPages.tsx`) with the category links under them; then Resources, as a slideshow per kind (Audio, Patches, Scripts, Other files: `components/workshop/ResourceShelves.tsx`). The chosen resource card shows its listen, description, and Add to cart / Download / Analyze / Open the page. The tabs are gone; `/sample-bank` redirects to `/workshop`. The Merch front (`/merch`) shows the same category slideshows.
- `MerchStrip` takes generic slides (`ShelfItem`: key, href, image, caption) and can be controlled (`value`, `onChange`).
- One cart and one checkout for both: a paid resource with a shop price (`SampleBankItem.priceCents`, set in the admin resource editor as "Shop price in USD") is added as cart line `resource:<id>` (one copy). `lib/merchPricing.ts` prices it with no postage; the quote and order routes take it alongside the items. Postage, the address and the country are asked only when the cart has a shop item.
- Each resource in an order gets its own one-use ResourceCoupon, switched off, with the note `Order EX-…`. The code is in the order's items (admin Orders tab shows it). Setting the order to paid (or shipped) switches the codes on; cancelling or awaiting payment switches them off. The codes are sent by hand, as before.
- The order confirmation has a Pay with PayPal link (`donateHref`, the order number in its note) and says which number to put in the note.
- Migration `20261212100000_resource_cart_price`: `SampleBankItem.priceCents`.
- Members: the card shows lifetime messages ("1,234 messages") and studies only when there are some, after the messages. The `MEMBER_LIST_SQL` message count is all time now (it was the last 30 days), so "Most active" sorts by all-time messages and the filter chip reads "Has posted".
- Open: none of this has been checked in a browser by the assistant. The shop's payment is still manual (no payment provider): the PayPal link carries the order number, and the codes are sent by hand after payment.

## Round 2026-12-14: the tree's lanes, the hand at the left, the collective on the front page

- Tree (`components/TreeReel.tsx`): each column is a lane, the first (branches) on top. The hand starts at the far left, where every lane shows all its chat names (grouped by category, wrapping). Pull the hand right: it has one stop per lane, the lane under it opens and its chats run as a reel (drag, the chat in the middle is in brackets; tap it to open). The other lanes shrink to a heading; tap a heading to open that lane. Pull the hand back left for the overview. Releasing the hand no longer opens a chat. The selected chat's name sits under the bar. Arrow keys move the hand (left/right) and the reel (up/down); Enter opens the bracketed chat.
- Front page: `components/CollectiveMap.tsx` replaces the guest hero's stats line. Four sections in a loop, clockwise: Soundbay (talk) Telemetry (study) XenoLab (make) Workshop (play) Soundbay. Each section shows its live count and its places as icon links. The guest hero keeps the title and Join, with a shorter lede. The tour's "stats" stop points at the map.
- Open: not checked in a browser by the assistant (typecheck and build pass). The phone sizes of the map (node width, the verbs on the arcs) and the lane overview need a look. The icons of the places are plain glyphs and may need a second pass.
