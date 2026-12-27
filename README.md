# ISLA — Buhay sa Dagat

> *Ang dagat ay tahanan, kabuhayan, at kuwento.*
> *The sea is home, livelihood, and a story.*

A relaxing, offline-first, third-person 3D Filipino coastal-life simulator built with
HTML5, CSS3, JavaScript ES modules, Three.js (WebGL) and Vite. You inherit Lolo
Berto's aging motorized banca **“Bituin”**, learn to fish and set traditional
**bubo (patibong)** traps on the tidal flats, cook Filipino dishes, sell at the
palengke, and take care of the marine world of fictional Isla San Isidro.

![Main menu](screenshots/menu.jpg)
![Intro story](screenshots/intro-story.jpg)
![Player in the village](screenshots/player-village.jpg)
![Village dog](screenshots/village-dog.jpg)
![Plaza at dusk](screenshots/plaza-dusk.jpg)
![Gift panel](screenshots/gift-panel.jpg)
![Isla Verde terraces](screenshots/isla-verde-terraces.jpg)
![Verde at dusk](screenshots/verde-dusk.jpg)
![River](screenshots/river.jpg)
![Pier at dawn](screenshots/dawn-pier.jpg)
![Bituin stern](screenshots/bituin-stern.jpg)
![Underway](screenshots/underway.jpg)
![Sunset sail](screenshots/sunset-sail.jpg)
![Squid lamp](screenshots/squid-lamp.jpg)
![Photo mode](screenshots/photo-mode.jpg)



---

## Status: MVP v0.1 — playable

This is a **complete small first release**, per the master development prompt's
“Minimum Viable Release” (§20), deliberately scoped to one polished village
rather than a huge unfinished archipelago. See [KNOWN_ISSUES.md](KNOWN_ISSUES.md)
for what is not yet included (net fishing, controller support, visitable
Puerto Maharlika, etc.) and [CHANGELOG.md](CHANGELOG.md)
for an honest milestone log.

### Implemented and working

- **World** — Isla San Isidro fishing village (market/palengke, carinderia,
  repair shed *talyer*, sari-sari store, Lolo's house, pier), western tidal
  flat, southeast reef with coral/seagrass, mangrove edge, rocky islet with
  grandfather's keepsake chest, and two distant islands (Isla Verde,
  Puerto Maharlika) across the bay — real landforms you can sail to and land on.
- **Swimming, diving & spearfishing** — wade past chest depth and you swim
  (buoyancy, crawl-stroke animation, porpoise pitch). Hold **SPACE** to dive:
  a breath meter drains underwater (16 s, or 42 s with the air tank) and you
  surface automatically when it runs out — cozy rules, never drowns. Entering
  the water sets the woven back basket aside (too heavy to swim with); owning
  the **air tank** puts it on your back in its place, and the basket returns
  when you climb out. Buy the **spear** at the sari-sari store, select it
  (key **3** / Tab), swim up to a school, aim with the camera and press **F**
  to thrust — catches use the same species/habitat/depth rules as rod fishing,
  with dangerous species excluded. Stepping off the banca in deep water now
  puts you in the swim instead of refusing.
- **Tricycle you can ride** — press **E** beside the village tricycle to drive
  it anywhere on dry land (well over walking speed, seated pose); it stops
  where the water gets deep and waits parked wherever you leave it.
- **Bigger map** — the island shelf, tidal flat, reef, mangrove edge and rocky
  islet were pushed outward (the reef and islet are now roughly double the
  sail away), the terrain mesh grew to 520 m to match, and Isla Verde /
  Puerto Maharlika are landed ground with palms rather than flat silhouettes.
- **Type & HUD, self-hosted** — Chewy (logo), Fredoka (menu + in-game UI),
  Quicksand (body) and Caveat (signage/subtitles) are bundled locally from
  `/fonts` (no Google Fonts CDN; works offline). The HUD was hand-flattened:
  squarer cards, flat gauge fills, tabular numerals for clock/money/stats, no
  gloss gradients or pill buttons.
- **Realistic 3D look (still cozy)** — procedural canvas textures (mottled
  ground detail, wood grain on pier/deck/boat, plaster walls), image-based
  lighting so wet fish and painted hulls pick up sky sheen, crisper 2048px
  shadows, and a richer sea shader (fine ripple detail layer, Schlick
  fresnel sky reflection, sun glitter and through-wave glow, breaking foam).
  Every catch is modelled from its species data — lathed countershaded
  bodies with forked tails, dorsal/pectoral/anal fins and glossy eyes —
  and held up in your hand after a successful catch or trap haul (crab,
  squid, pufferfish and lionfish get their own silhouettes). Nature gained
  jittered organic foliage/rocks/coral, blade seagrass you can see through
  the clear shallows, denser patch-tinted grass, plus detailed pawikan
  (turtle) and dolpin (dolphin) models. A later painterly pass (inspired by
  the cozy fishing game *Cast n Chill*) deepened the sky/sea palettes with a
  sun disc + halo sky dome, dawn mist, and sun-glitter water; filled the
  world with life (flapping bird silhouettes, fish-shadow schools gliding
  through the shallows, neighbours' bancas riding at anchor, a dressed pier
  with tire fenders/buoys/crates/rope coils, a net-drying rack, and a
  palm-and-rock islet on the horizon), fuller palm crowns, and painted-plank
  hulls on every banca.
- **Player** — third-person orbit camera with terrain collision, walk/jog,
  wading limits, board/disembark the banca, contextual prompts, keyboard +
  mouse and full touch controls (virtual joystick, camera drag, buttons).
- **The banca “Bituin”** — throttle/steering with inertia and cargo-weight
  effects, wave bobbing, grounding prevention in shallow water, fuel
  consumption (20 L tank, refuel / canisters / tow when stranded), hull
  condition and paid repairs, repainting, and **authentic docking**:
  approach slowly, align, stop, then hold a tying interaction that draws a
  rope from the gunwale cleat to the dock post. Mooring state persists
  through save/reload; you must untie before departing. Her name **BITUIN**
  is painted flush on the hull sides and stern; idle aboard and you sit on
  the motor box, and the orange "Baba sa bangka" button (or **E**) steps you
  ashore. **B** sounds the horn underway.
- **Ocean, tide, weather, day/night** — one shared tide model drives the
  water surface, walkable shoreline, boat depth checks and trap validity.
  Semi-diurnal tide with HUD indicator and next-turn estimate; 24-minute
  in-game day (adjustable speed) with sunrise/sunset/night, stars, moonlight
  and village lamps; gentle weather (calm/cloudy/rainy/windy) that affects
  waves, fog, rain and fishing, forecast via the dock tide board and boat radio.
- **Fishing** — handline and rod (buyable) with cast → bite → timing-bar reel
  mini-game, plus trolling from the moving banca with a lure. Catches depend
  on habitat, depth, time of day, tide phase, method, bait and weather.
  15 catchable species (bangus, galunggong, tamban, dilis, bisugo, alumahan,
  sapsap, dalagang-bukid, maya-maya, lapu-lapu, talakitok, tulingan, tambakol,
  alimango, pusit) with size/grade/freshness, plus 7 observation-only or
  dangerous species (pawikan, duyong, dolphin, stonefish, lionfish,
  pufferfish, dikya) that can never be sold or cooked.
- **Patibong (bubo)** — buy a bubo, walk the exposed tidal flat at low tide,
  place it (with optional bait) where habitat/tide/slope are valid — invalid
  spots explain why — then return hours later to retrieve. Trap timers and
  the rolled contents persist across saves and cannot be duplicated.
- **Cooking & economy** — 6 data-driven Filipino recipes (Inihaw, Sinigang,
  Paksiw, Kinilaw, Daing, Ginataang Isda) with a stop-in-the-zone timing
  mini-game and quality grades; market sells raw fish and cooked dishes at
  prices driven by species, size, freshness, grade and daily demand;
  fuel, repairs, bait, gear and ingredients cost money. No infinite-money
  duplicates: sales and consumption happen exactly once, rare sales ask for
  confirmation, protected/dangerous species are never sellable.
- **Inventory/storage** — player bag, boat cargo (35 kg, affects sailing)
  and home storage with transfers, stack handling and freshness decay
  (slowed by the ice-box upgrade and home storage).
- **Daily life systems** — Rosa craves one fish species each day (double price
  at the market); the market board lists 3 daily mini-jobs (catch / spear /
  sell / trap / dive / gather taklobo / catch in the rain) with peso rewards;
  every Sunday the plaza dresses up with banderitas and a food stall for a
  mini-fiesta. Rainy weather pushes fish from the open sea into the mangroves
  and shallows (the tideboard and radio warn you), and a post-rain rainbow
  arcs opposite the sun.
- **World reacts while you fish** — birds dive-bomb your bait splash, fish
  leap in the shallows, a dolphin follows astern while you troll, mangrove
  fireflies glow at night, and the upgraded bow lamp stirs a trail of glowing
  plankton. Throw bait any time with **G** to draw a school to you. Line casts
  occasionally bring up junk (a tsinelas, a sako) instead of a fish, and a
  rare shiny catch sparkles gold and sells for 5×.
- **Boat upgrades & dive loot** — at Lito's talyer: a bigger 38 L fuel tank
  (₱900), a stronger engine (₱1,400), and a night-fishing bow lamp (₱650).
  The sunken banca on the reef hides a chest (₱700 + a pearl) and three
  taklobo clam spots respawn daily. Challenge Tonyo to a buoy race (golden
  beam marks the next buoy; first prize ₱500, consolation ₱150).
- **Photo stamps** — five journal photos to collect: dawn at the pier, the
  pawikan surfacing, grandfather's islet, the sunken banca, and Isla Verde.
- **New Philippine species** — dangit (rabbitfish), kitang (spadefish),
  apahap (barramundi) and malasugi (blue marlin) join the catch table with
  Filipino/English/scientific names.
- **Village life** — 7 NPCs (Mang Tonyo, Aling Rosa, Ate Mila, Lito, Kapitan
  Elias, Nico, Lola Ising) with bilingual dialogue, simple day/night
  schedules, 6 quests, a fishing journal, wildlife (turtle, dolphin, fish
  schools, seabirds), and a sustainability reputation for releases and
  observation.
- **Systems** — Filipino/English toggle for all UI text, settings
  (language, graphics presets, text/UI scale, camera sensitivity, separate
  music/ambience/effects volumes, day speed, reduced shake, debug panel),
  procedural WebAudio ambience/engine/cooking sounds and an original gentle
  pluck pattern (no external audio files), pause rules (menus pause the
  simulation), autosave, and an **IndexedDB save system** (schema-versioned,
  validated/migrated on load, written atomically via a temp key so a failed
  save never destroys a good one; LocalStorage fallback).

### Controls

| Desktop | Action |
|---|---|
| WASD / Arrows | Move (on foot) · ArrowUp/Down also throttle aboard |
| Mouse drag / wheel | Camera / zoom |
| E or Enter | Interact (board, tie/untie, talk, stations, traps, ride tricycle) |
| F | Cast / reel / cancel · spear throw (spear selected) |
| W / S aboard | Throttle up / down (`Space` = throttle to zero) |
| A / D aboard | Steer the banca |
| V | Sit at the helm / stand up aboard (also the HUD & touch **UPO** button) |
| R | Pull-start the makina — yank the recoil starter cord on the engine (press again to stop the engine; throttle does nothing until started) |
| Shift | Jog |
| Space (hold) | Dive while swimming · throttle to zero aboard |
| Tab or 1/2/3 | Switch handline ↔ rod ↔ spear |
| G | Throw bait (chum) to gather the nearest school |
| I, M, Esc | Inventory, map, pause/close |
| ` (backquote) | Developer debug panel |

Mobile (controls appear automatically on touch devices): left virtual
joystick to move (push fully to jog; aboard, push up/down for throttle and
sideways to steer), drag on the right side for the camera, and on-screen
buttons for interact, cast/reel, menu and hold-to-dive (hand-coded SVG
icons — the game uses no emoji icons anywhere). Aboard, a dedicated touch
cluster adds **HATAK** pull-start, **GAS+/GAS−** throttle, **A/D** steer and **UPO** sit/stand.

---

## Run it

Prerequisites: Node.js 20+ and npm. No accounts, servers, APIs or paid
services are used at runtime; everything is bundled locally.

```bash
cd ISLA
npm install
npm run dev        # dev server with hot reload → http://localhost:5173/
```

Production build (static, GitHub-Pages-ready thanks to `base: './'`):

```bash
npm run build      # → dist/
npm run preview    # preview the production build locally
```

### Deploy to GitHub Pages

1. Push this folder to a GitHub repository.
2. Either (a) serve the committed `dist/` build from a `docs/` folder or
   `gh-pages` branch, or (b) use the “Static HTML” GitHub Actions workflow:
   run `npm install && npm run build` and publish `./dist`.
   The relative base path means it works from a project subpath such as
   `https://<user>.github.io/<repo>/` without configuration changes.

> Note: because the game is an ES-module Vite app, open it through a local
> server (`npm run dev`) or the deployed site — opening `index.html` via
> `file://` will be blocked by browser module/CORS rules.

### Tests

Pure gameplay logic (tide, fishing, economy, cooking, traps, save
validation, docking rules) is covered by Node's built-in test runner:

```bash
npm test           # 24 tests; all passing at MVP v0.1
```

Browser playthroughs were also run headlessly (Chromium + SwiftShader):
new game → walk → NPC dialogue → board → untie → sail → save/reload;
cast → bite → reel → catch; bubo place → timed retrieve (no duplication);
cook a Perfect dish; sell at market; buy at the sari-sari store;
language switch FIL→EN; mobile viewport + touch controls. See
[CHANGELOG.md](CHANGELOG.md) for details. Headless software rendering runs
far below real-GPU frame rates, so timings in those tests used the game's
own clamped delta-time.

## Project structure

```
ISLA/
├── index.html                  # shell (loads src/main.js)
├── style.css                   # all UI styling (no external fonts/assets)
├── vite.config.js              # base './' for GitHub Pages subpaths
├── src/
│   ├── main.js                 # boot + WebGL fallback screen
│   ├── game.js                 # orchestration: loop, input, interactions, quests, economy glue
│   ├── core/                   # GameState (inventory invariants), SaveManager (IndexedDB),
│   │                           # Settings, Localization, AudioManager (procedural), EventBus
│   ├── logic/                  # pure, unit-tested rules: Tide, Weather, Fishing,
│   │                           # Cooking, Economy, Trap
│   ├── world/                  # Terrain (shared height/habitat), WorldBuilder (village,
│   │                           #   wildlife, sky), People (cozy stylised 3D figures)
│   ├── player/                 # PlayerController + PlayerCamera
│   ├── boat/                   # BoatController (physics, fuel, rope) + DockingRules
│   ├── fishing/                # FishingSystem (cast/bite/reel timing), TrapVisuals
│   ├── ui/                     # UI.js — HUD, panels, map, dialogue, touch controls;
│   │                           #   icons.js — hand-coded inline SVG button icons (no emojis)
│   └── data/                   # JSON content: fish, items, recipes, quests, islands,
│                               #   localization/en.json + fil.json  ← edit content here
└── tests/                      # node:test suites for the pure logic
```

Content is data-first: add a species to `src/data/fish.json`, a recipe to
`recipes.json`, or strings to both localization files (key parity is checked
at startup and in tests) with no engine changes. At startup the game warns
in the console about duplicate IDs or dangling recipe references.

## Research & authenticity notes

- All locations, people, signage, art and music are fictional/original.
  Nothing is copied from existing games; no copyrighted audio is used.
- Species names use Filipino community names carefully: entries whose
  Filipino name covers several species are marked `covers`/`group` in the
  encyclopedia (e.g. *galunggong* → *Decapterus* spp., *maya-maya* →
  *Lutjanus* spp.) instead of asserting a false one-to-one mapping.
  *Tambakol*'s local mapping is flagged as “needs verification”. Verify
  regional names, scientific names and protected status with BFAR/local
  references before any classroom or public claim beyond this prototype.
- Venomous (injects toxin: stonefish, lionfish, jellyfish) vs
  poisonous/toxic (harmful if eaten: pufferfish) are distinguished in-game;
  the game never claims cooking makes a dangerous species safe and gives no
  real-world handling instructions — release/observe-only is the mechanic.
- The bubo is presented as a generic woven tidal-flat trap concept; trap
  forms and names vary by region in the Philippines, so local research
  should refine the model before presenting it as ethnographic fact.
- Recipes note regional variation; one household's version is not presented
  as “the” authentic recipe.
- Tide figures (20 L tank, 35 kg cargo, 0.9 m tide amplitude) are game
  balancing values, not real-world predictions. The tide is a simplified
  semi-diurnal model for gameplay, not a tide table.

## Performance notes

The default look is a **Cast n Chill-inspired pixel-art presentation**: the
soft faceted low-poly characters with painted pixel faces (hair/hats, aprons, satchels, a woven back
basket), instanced blade-by-blade grass tufts and wildflowers, curved
drooping palm fronds, trees/bushes/sandy paths/fences dressing the village,
soft PCF shadows, a pastel gradient sky-dome shader (sun disc, halo, stars),
a custom water shader (depth-tinted turquoise shallows, fresnel sky
reflection, sun glitter, animated shore foam), slope/noise-painted terrain,
and ACES tone mapping with time-varying exposure plus a subtle CSS vignette
— no post-processing passes, so it stays cheap on modest integrated-graphics
laptops (targeting a stable 30 FPS there and 60 FPS on stronger hardware).
**Pixel-art mode** is on by default (Settings → turn it off for the smooth
3D look): it renders into a small fixed-size backing store (Low/Medium/High
≈ 420/560/760 px wide) upscaled with nearest-neighbour filtering, then runs
a light post grade (gentle saturation lift, 18-level posterize with 8×8
Bayer ordered dithering) so gradients band like painted pixel art and
characters/boats read as chunky sprites — a retro pixel look that is also a
performance win on small GPUs. The graphics presets also adjust shadow-map
size (off/1024/2048) and terrain/water tessellation (detail applies on
reload; pixel style and shadows apply immediately). The world uses
shared-geometry low-poly meshes, instanced seagrass/grass, analytic terrain
(no per-island streaming in this MVP) and capped dynamic lights. A graceful
message is
shown if WebGL is unavailable. A ` (backquote) debug overlay (FPS,
position, tide, depth, fuel, traps, save source) can be enabled in Settings.

## Roadmap (next milestones)

1. Net fishing where permitted by the fictional village rules; more trap
   variants (crab-specific, mangrove) with regional research.
2. Visitable Isla Amihan / Isla Malaya / Isla Bato / Isla Silangan and
   Puerto Maharlika with their own markets and moorings.
3. Banca upgrades beyond paint/ice-box (engine, cargo, storage) earned
   through story milestones; grandfather-restoration beats.
4. Swimming/snorkeling observation, controller support, richer NPC
   schedules, radio events and weather forecasts.
5. Localization QA pass with native-speaker review; playtest balancing of
   prices, fuel burn and bite rates.

## Credits

ISLA — Buhay sa Dagat, MVP v0.1. Designed and built as an original,
student-friendly prototype: all code, low-poly art, signage and procedural
audio in this repository were created for this project. Fishing/community
knowledge should be credited to the Filipino coastal communities whose
practices inspired it — seek permission and proper attribution before any
commercial or academic reuse of culturally specific material.
