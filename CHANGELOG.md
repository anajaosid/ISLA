# Changelog / Milestone Log

Honest record of what was actually built and tested. Dates use the project
build day (26 Dec 2026).

## Fix round 3 — pull-start makina, swinging timon, spinning prop, new arms & legs — 2026-12-27

- **Pull-start before throttle**: the makina is dead until you yank the
  recoil starter cord (side-mounted housing with vent slots, marker, cord
  and T-handle on the engine block). **R**, the HUD *Pull-start engine*
  button, the touch **HATAK** button, or the E prompt all do the yank: the
  cord flies out, the housing spins, the helmsman twists and rips back with
  his right arm, and only then does the engine catch. W/S do nothing while
  off; R again stops it; stepping off the banca kills it. Fuel only burns
  while running. Old saves caught underway keep their warm engine.
- **Timon & propeller visibly work**: the bamboo tiller + rudder post/by
  blade now swing a full ±0.5 rad with A/D (the throttle lever on the
  tiller moves too), and the 3-blade propeller spins with engine rpm and
  is dragged by the water while coasting — it turns whenever the bangka
  moves, in either direction of travel.
- **Arms & legs rebuilt** (player + every NPC): shoulder/hip balls, tapered
  sleeves and trouser thighs, elbow/knee joints with hem cuffs, forearm and
  calf muscle bellies, shaped hands (palm, finger block, thumb) and real
  shoes/boots (toe cap + sole). Rubber boots now bend at the knee with the
  shaft on the shin instead of a rigid leg. Arms ride on the torso group so
  body bob/roll carries the shoulders.
- Verified in-browser: throttle stays 0 with a cold engine; R pull animates
  (cord out, housing spin) and the engine catches; fast-forwarded steering
  shows rudder ±0.5 rad and ~74 rad of prop rotation underway; mobile
  HATAK→engine-on→GAS+ flow passes with no console errors.

## Fix round 2 — motorbanca rebuild, helm seat, livelier people, Mang Dario, mobile boat controls — 2026-12-27

- **Bituin rebuilt as a Philippine motorbanca** (from photo references): long
  narrow shallow hull with pointed bow and pinched, upturned stern; double
  katig outriggers — full-width bamboo crossbeams braced diagonally and
  lashed to tapered log floats; the engine now sits on a wooden block just
  aft of amidships (not a transom outboard) with a long exposed propeller
  shaft angling down astern to a spinning 3-blade prop, and a small rudder
  whose bamboo tiller pole reaches forward to the helmsman. The prop,
  rudder/tiller and engine vibration animate with throttle and steering.
  The moored neighbour bancas got the same engine/shaft layout.
- **Sit/stand aboard**: a **V** key, the HUD seat button under the boat
  gauges, and the touch **UPO** button toggle between the helm perch
  (forward of the engine, right hand back on the tiller, knees bent) and
  standing amidships, with a smooth blended transition. Persisted in save.
- **People no longer glide/glitch**: NPCs used to slide stiff-legged in a
  straight line through buildings. They now steer around colliders (with
  hard de-penetration), stand on the pier deck when on it, turn smoothly,
  and walk with swinging legs/arms. The player and NPCs share a new
  two-joint limb rig (real knee/elbow groups): proper stride frequency,
  knees folding through the swing, counter-swinging arms with bent elbows,
  body bob/roll/lean and head counter-bob. Fishers holding a rod/bucket
  keep those arms posed.
- **Mang Dario**: a visiting fisher from Puerto Maharlika now fishes the
  pier (salakot, rod, bait bucket). Talk to him: **ask for bait** (2 pain,
  once a day) and on days he has run short he **asks you for bait**
  (option appears, +friendship when you give). Gift prefs and tips added.
- **Mobile controls**: touch UI now appears immediately on coarse-pointer
  devices; aboard, a dedicated cluster adds hold-to-press **GAS+/GAS−**
  throttle, **A/D** steer and **UPO** sit/stand alongside the joystick.
  Verified in a mobile viewport: buttons show/hide with boarding, throttle
  builds under GAS+ hold, seat toggles, zero page errors.

## Fix round — collisions, boat handling & name, seated boarding, fonts/UI, voice cast — 2026-12-26

- **No more glitching through things**: player-vs-object collisions are now
  always resolved (two passes, ejection to the surface) with a soft bump
  thud on impact; verified by teleporting into a collider centre and being
  pushed cleanly out. A static audit of all 96 world colliders found one
  deep overlap — Bantay the dog standing inside the sari-sari store — now
  fixed: his home spot moved to the store's front corner and his collider
  follows him as he trots.
- **Boat**: the hull now rests on the seabed at low tide instead of sinking
  into the sand (wave motion damped when beached), freeboard raised so she
  no longer looks swamped, and **D steers to starboard** (sign fixed;
  verified underway with a real key hold: throttle → speed → displacement
  along the heading). "BITUIN" is painted flush on both hull sides and
  across the stern in Fredoka (redrawn once fonts load) — the engine and
  shaft were rearranged so nothing crosses the stern name.
- **Boarding**: idling aboard you sit on the motor box at the stern (standing
  when you walk the deck), and an orange **"Baba sa bangka"** button under
  the boat gauges disembarks by mouse/touch as well as **E**.
- **Look & type**: blur removed (chunky-pixel mode off by default, backdrop
  blurs gone; gentle distance fog kept). The whole UI — HUD, inventory,
  buttons — now uses the menu's Fredoka-first stack (Chewy/Fredoka/
  Quicksand/Caveat, all self-hosted).
- **Voices**: a narrator-voice picker (Settings → *Boses ng tagapagsalaysay*).
  The new cast — narrator, a feminine voice and a second masculine voice —
  records the Filipino narration complete (13/13), all seven NPCs' first-talk
  greetings in Filipino and English (subtitle shown, once per NPC per
  session), and the English intro. Ten English narrator lines still fall
  back to the classic Edge-TTS pack automatically until the next recording
  batch. Boat horn on **B** while aboard.
- **Coded intro cinematic**: the picture slides are gone — the intro is now
  filmed live in the game world (dawn walk to the pier, village morning,
  Bituin sailing out, sunset run home) with choreographed camera moves,
  the player character walking/sailing via the normal controllers,
  narration-synced cuts, and exact save-state restore on skip/end. (An
  earlier overlay pass overpainted the old slides; replaced at request.)
- **Animated intro (first pass)**: the four story paintings now play as a little film —
  slow Ken Burns camera moves (dawn brightening, village push-in, Verde
  pull-back, sunset drift), crossfade transitions, living details placed
  per painting (rising sun and mist at the pier, drifting clouds and
  cooking smoke in the village, cloud shadows + breathing foam rings
  around Verde, gulls, rolling waves and a little banca sailing the foreground on the sail home), subtitles
  that rise per line, progress dots, and a fade-out into the game.
  Scenes advance with the narration clip (or every 7 s when narration is
  off); click / tap / **SPACE** / **ENTER** advance, **ESC** skips. (First pass was
  too subtle to read as moving; strengthened and verified with timed
  frame captures — camera moves, flapping gulls, waves, boats, smoke.)
- Localization 383 keys EN/FIL parity; tests 24/24; build clean.

## Phase 2 — story intro + narration, faces & fonts, fishing trio, daily life, bagyo — 2026-12-26

- **Pre-game story intro**: four full-screen slides (dawn pier, village,
  Isla Verde aerial, sunset sail home) with Edge-TTS Filipino/English
  narration (Angelo/James, fil-PH/en-PH), click-to-advance, skip button,
  and a menu replay. In-game narration subtitles + voice clips at story
  moments (dog adoption, squid run, legendary marlin, wreck, fiesta,
  bagyo warnings, completed photo album). Settings: narrator on/off,
  voice volume.
- **Design fonts** (self-hosted): Chewy logo, Fredoka headings/UI,
  Quicksand body, Caveat signage/subtitles — replacing plain defaults.
- **Character faces v7**: painter redrawn — centred iris/pupil/catchlight,
  arched brows, soft nose/cheeks, gentle smile; verified at gameplay
  distance on player and NPCs.
- **Fishing trio**: night pusit jigging at the upgraded lamp (F), pukot
  throw-net (H, needs a school within 11 m; species gained `net` method),
  and the legendary malasugi that breaches off Isla Verde at dusk and
  sells ×10. Beach drying rack turns small fish into tuyo, big into daing.
- **Daily life**: hammock sleep to dawn, friendship + gift-giving with
  hearts and character perks (Rosa/Lito/Mila/Tonyo/Elias/Ising/Nico),
  sari-sari utang notebook credit with a growing limit, and Bantay the
  village dog you can feed, adopt, pet and have follow you.
- **Weather & sound**: full-day bagyo (storm surge, no sailing, NPCs hurry
  home, beach wash-up loot next morning), 18:00 Angelus bell and 05:30
  rooster, patintero kids at dusk, photo mode (P) with a persistent
  gallery, touch dive button, gamepad support.
- **World**: NW river with stepping stones, woodland, bigger Isla Verde
  with sitio/stall/rice terraces/fishponds, glowing squid in the lamp
  light. Localization 372 keys EN/FIL parity; tests 24/24.

## Wooden-sign HUD, daily jobs, boat upgrades, buoy race, photo stamps — 2026-12-26

- **Notifications (N2 wooden sign boards)**: toasts are now nailed wooden
  planks with plank seams, corner nail dots and a slight handmade tilt;
  at most 2 on screen, duplicates merge instead of stacking. The Caveat
  brush font (self-hosted, latin + latin-ext) now sets signage, panel
  heads, dialogue names and toasts — the hand-lettered feel of the
  painted village signs, replacing the generic template look.
- **Daily systems (Q1/Q2/B1/B2)**: Rosa craves one species a day (×2 price,
  announced at the market and in a morning toast); 3 seeded daily mini-jobs
  with ₱100–260 rewards and market-board claiming; Sunday mini-fiesta with
  banderitas + food stall at the plaza; rainy-day fish migration toward
  mangroves/shallows with tideboard and radio warnings, plus a post-rain
  rainbow opposite the sun.
- **World reactions (Q3/Q5)**: birds dive-bomb cast/spear splashes, shallows
  fish breach, dolphin follows while trolling, mangrove fireflies at night,
  glowing plankton trail behind the upgraded lamp; **G** throws bread bait
  to draw the nearest school in.
- **Catch variety (Q4)**: ~7% junk on line casts (tsinelas ₱8, sako ₱12 —
  sellable stacks); 2% shiny variants with a golden trophy emissive and
  5× sell price. Stack items (junk, taklobo, perlas) are now sellable.
- **Boat upgrades (M1)**: bigger 38 L tank ₱900 (fuel capacity is now
  upgrade-aware everywhere), stronger engine ₱1,400 (×1.18 accel, ×1.25 top
  speed), bow night lamp ₱650 (warm PointLight scaled by night factor).
- **Dive content (M2)**: sunken banca + loot chest on the reef (₱700 and a
  ₱800 pearl, once), 3 taklobo clam spots (₱350 each) respawning daily.
- **Buoy race (M3)**: 6-buoy course from the home dock; Tonyo races beside
  you in a ghost banca; golden beam marks your next buoy; ₱500 win /
  ₱150 consolation, once a day.
- **Photo stamps (M4)**: 5 journal photos (pier dawn, turtle surfacing,
  keepsake islet, wreck, Isla Verde) with a camera-flash toast.
- **New Philippine species**: dangit, kitang, apahap, malasugi (26 catchable
  species total) with visuals and prices.
- Localization 286/286 keys EN/FIL. Tests 24/24; browser-verified market
  jobs/craving, repair upgrades, fiesta, chum, wreck loot, race start,
  rainbow, lamp, photo stamp — zero console errors.

## Swimming, spearfishing, rideable tricycle, bigger map, calmer type — 2026-12-26

- **Swimming & diving**: past chest depth the old depth-block is gone — the
  player floats with buoyancy and a crawl-stroke animation, and holding
  SPACE dives (porpoise pitch, breath meter in the HUD). Air drains only
  with the head under (16 s breath-hold, 42 s with the tank) and running
  out forces a surface — cozy rules, never drowns. Stepping off the banca
  in deep water now starts a swim instead of refusing.
- **Back-gear swap**: entering the water sets the woven basket aside (too
  heavy to swim with); owning the air tank puts the tank on his back
  instead (visible swap, toast both ways) and the basket returns on land.
- **Spearfishing**: buy the sibat at the sari-sari store, select with 3/Tab,
  swim up to a school, aim with the camera, F to thrust. Catches reuse the
  rod's species/habitat/depth/time rules via rollCatch with the spear
  method (dangerous species excluded); the struck fish leaves its school
  and returns after a while. The spear arm stays cocked while swimming.
- **Tricycle purpose**: press E beside it to ride anywhere on dry land
  (seated pose, saddle-aligned follow, stops at deep water) and it waits
  parked wherever you leave it.
- **Bigger map**: island shelf, tidal flat, reef, mangrove edge and the
  rocky islet pushed outward; terrain mesh 340→520 with higher segment
  counts; Isla Verde and Puerto Maharlika are now landed terrain.
- **Fonts/HUD de-AI pass**: Baloo 2 + Nunito self-hosted from /fonts
  (10 woff2 files, no Google CDN, works offline); HUD flattened by hand —
  square corners via --radius, flat gauge fills, tabular numerals, no
  gloss gradients or pill buttons — plus the new air meter.

Verified in Chromium (Playwright): surface swim with the basket off, tank
swap onto the back, dive with draining air, spear strike landing a bangus
(catch counter + inventory), tricycle ride with the mesh following,
deep-water disembark into a swim, wide dock vista. Zero console errors.
Unit tests 24/24, build green.

## Soft pixel people, real tricycle, travelling birds, new type — 2026-12-26

The user rejected the angular voxel-style rebuild as *more* blocky, and
listed everything else that still looked AI: the tricycle prop, birds
circling one spot, the fonts, and the sea. This pass addresses each:

- **People (third rebuild)**: the voxel/prism models were replaced with
  soft faceted low-poly characters — rounded forms at low segment counts
  with flat shading (faceted like a hand-made low-poly indie model, neither
  smooth clay nor voxel boxes). Modelled bead eyes/sphere nose/cheeks are
  gone: faces are a painted 16×16 pixel texture (square eyes, block
  pupils, stepped brows, pixel cheeks/nose, smile or the restored modelled
  beard) on a spherical shell over the skull. Original beard/hair/hat/
  vest/apron silhouettes and the full animation contract are kept.
- **Tricycle rebuilt from photo reference** (online reference photos of
  Filipino tricycles studied; modelled new, no assets copied): motorcycle
  front with spoked wheels, segmented fenders, chrome forks, tank, engine,
  saddle, handlebar grips, mirror, headlamp and exhaust, towing an enclosed
  sidecar cab with bench seat, windshield, window frames, cream roof,
  roof sign board ('ISLA'), painted body number ('T-0980') and rear entry
  step. Replaces the stacked-boxes prop that read as a cooler cart.
- **Birds travel**: each bird now follows a large closed Catmull-Rom route
  over the village, pier and open sea (banking, glide-flap variation, tail
  fan and head added) instead of circling a fixed point.
- **Type**: Baloo 2 (display) + Nunito (body) via Google Fonts with rounded
  system fallbacks; logo/panel/dialogue headings use the display face.
- **Sea**: sharper thresholded sun glints (distinct pixel sparkles on the
  glitter path) and a large slow swell noise octave under the existing
  chop/sparkle layers.
- **Verification**: player/Tonyo/Rosa close-ups, dedicated tricycle
  captures from three angles, and dawn/noon mood shots re-shot with zero
  console errors; unit tests 24/24, build green, screenshots refreshed
  (including a new `tricycle.png`).

## Pixel-sprite characters — 2026-12-26 (people rebuilt angular, faces painted)

The user reviewed the pixel-mode captures and still rejected the people:
too round and smooth (sphere heads, bead eyes, tube limbs) plus blocky —
the models themselves, not the render. `People.js` was rebuilt around
angular pixel-sprite shapes, keeping the exact animation contract
(`{group, legL, legR, armL, armR, head, torso, body}` pivots, so walking,
fishing and trophy poses are unchanged):

- **Bodies**: smooth cylinders/spheres replaced with flat-shaded square
  prisms (4-sided cylinders turned 45°) for limbs/torso/pelvis/shoulders,
  box hands/feet, prism boot shafts with cuff bands, a flat-panel prism
  vest and a flat bib apron — no smooth tubes anywhere.
- **Faces**: 3D sphere eyes/noses/cheeks removed. Faces are now a
  hand-drawn 16×16 pixel texture (square white eyes with block pupils,
  stepped brows, pixel nose/cheeks, smile or speckled pixel beard,
  drawn glasses when the character wears them) on a flat plane over an
  angular box head with a stepped jaw block.
- **Hair/hats**: low-segment faceted shapes; hair is angular top/back/side
  slabs following the head block (a sphere cap bulged through the box head
  as a dark oval in the first capture round — replaced). Salakot/cap/
  helmet silhouettes kept, flattened.
- **Basket**: the player's woven back basket is now faceted (8-segment,
  flat-shaded) to match.
- **Verification**: close-up captures (player front/back, Tonyo with rod
  and fish, Rosa at the palengke, Elias/Mila/Lola Ising variants) and
  dawn/noon mood shots re-shot with zero console errors; unit tests
  24/24, build green, `screenshots/` refreshed.

## Pixel-art presentation (Cast n Chill) — 2026-12-26 (default look rebuilt)

The user reviewed the smooth-3D painterly pass and rejected it as looking
AI-made — smooth-shaded characters/NPCs especially — and asked for the
actual *Cast n Chill* look (researched again: painterly pixel-art postcard
scenes, tiny silhouetted fisher + boat, huge soft clouds, glassy reflective
water, pink/purple dawns, mist). This pass makes that the default
presentation; the smooth look remains available in Settings.

- **Pixel pipeline**: pixel-art mode is now the default. Rendering targets
  fixed internal widths (Low 420 / Medium 560 / High 760 px) upscaled with
  nearest-neighbour, through an `EffectComposer` grade pass (saturation
  1.07, warm tint, 18-level posterize). The first attempt used 8-level
  white-noise (interleaved-gradient) dithering, which turned skies/sea into
  confetti speckle at chunky scale — rejected from test captures and
  replaced with proper 8×8 **Bayer ordered dithering** (amplitude 0.2):
  clean painted bands with a faint checker ripple only at transitions.
- **Sky & sea**: wider, softer sun halo in the sky-dome shader; stronger
  fresnel sky-mix and clearer shallows in the water shader; peach-pink dawn
  horizon (`#ffb9a3`) and stronger dawn mist for the postcard sunrise.
- **Clouds**: solid sphere-cluster clouds (which read as flat grey
  pancakes, especially at night) replaced with soft painted **sprite
  clouds** (`cloudTexture()` alpha puffs with dissolved bases), tinted by
  time of day like before — big Cast n Chill sky masses at dawn/dusk.
- **Characters/NPCs/boats**: nothing remodelled — at the pixel render
  target the existing models (Tonyo with rod and bangus, Rosa's apron,
  the player's woven basket) read as chunky pixel sprites, verified in
  close-up captures. Smooth mode (Settings toggle off) is unchanged.
- **Verification**: mood captures (dawn village/sea, noon pier, night
  village), character close-ups and fish/trophy captures all re-shot in
  pixel mode with zero console errors; `screenshots/` refreshed;
  unit tests 24/24 and production build green.

## Painterly Cast-n-Chill overhaul — 2026-12-26 (saturated sky & sea, living bay, boats everywhere)

The user asked for graphics in the style of the cozy fishing game
*Cast n Chill* and rejected the first attempt as "boring" — pale, flat and
empty. Researched the reference (Wombat Brawler, 2025): lush painterly
pixel landscapes, saturated teal-and-gold light, sun glitter paths on the
water, rolling morning mist, and ambient wildlife everywhere. This pass
rebuilds ISLA's look around that richness (still cozy 3D, not pixel art —
the user previously rejected pixelated graphics):

- **Sky**: deepened time-of-day palettes in `_updateSky` (saturated azure
  noon zenith, deeper cyan horizon, violet-and-ember dusk, pink-gold dawn),
  a wider sun halo in the sky-dome shader, bigger/lower clouds that ignore
  fog so they stay visible against the sky, and **dawn mist** (fog density
  now swells around 06:40 on calm mornings, Cast n Chill's signature).
- **Sea**: the sine-product detail layer (which read as corduroy stripes)
  replaced with scrolling value-noise normals — broad chop plus distance-
  faded sparkle grain — noise-broken sun glitter, finer foam breakup at
  lower coverage, and deeper teal water colours. Vertex displacement is
  unchanged, so boat bobbing still matches the surface.
- **Life**: bird silhouettes enlarged, darkened, lowered and biased over
  the village/pier so they read in normal play; **shadow-fish schools**
  glide just under the surface in the shallows by the pier and mudflat,
  visible through the clear water; night clouds dimmed.
- **Boats**: three neighbours' bancas (rust, green, ochre) now ride at
  anchor around the bay with plank-strake hulls, gunwale rails, benches,
  engines, katig outriggers with bamboo poles/log floats and hanging buoys,
  bobbing with the tide (and beaching logic on sand). The player's own
  Bituin hull switched from generic wood grain to the new painted-plank
  texture (`plankTexture()` in `textures.js`, also used by the moored fleet).
- **Pier & shore dressing**: tire fenders, buoy cluster at the cleat,
  stacked crates and a rope coil on the deck; a sagging fishing-net drying
  rack (`netTexture()` alpha mesh) on the shore path; crates and banded
  barrels by the carinderia. The SE sandbar islet gained palms, rocks and
  bushes so the horizon reads as an island, not a pancake.
- **Vegetation**: palm crowns fuller (13 wider, longer, droopier fronds in
  deeper greens, stouter ringed trunks, 5 coconuts); tree/bush canopies in
  deeper greens with more, smaller clusters; grass tint deepened.
- **Colour grade**: gentle `saturate(1.14) contrast(1.05)` on the canvas
  plus a slightly stronger vignette/warm wash overlay.
- Verified with a new time-of-day capture script (`e2e_mood.py`: dawn
  village, dawn-east glitter test, noon pier, morning wide, starry night —
  baseline vs after compared, zero console/page errors) plus full
  cozy/close/fish suites. Screenshots refreshed incl. the dressed-islet
  pier view. `npm test` 24/24, production build OK.

## Realistic 3D graphics pass — 2026-12-26 (cozy-realism: textures, sea, fish, nature)

Requested after the character pass: "make graphics better but still cozy but
3D realistic, especially the fish, the nature, the sea and everything."

- **Procedural canvas textures** (`src/world/textures.js`, seeded): near-white
  mottled ground detail (map+bump, repeat 70) on the terrain; light wood
  planks with grain streaks/knots on the pier deck, hut floors and the banca
  (hull + deck); warm plaster mottling on house walls.
- **Sea shader upgrade**: fine detail-ripple normal layer scrolling over the
  surface, Schlick fresnel sky reflection, sharper multi-lobe sun glitter,
  sun-through-wave translucency glow, and broken-up foam breakup near shore.
  The water stays depth-tinted and semi-transparent in the shallows, so
  seagrass, coral and fish silhouettes show through crystal-clear inshore
  water (see boat/pier-noon screenshots).
- **Real fish models** (`src/world/FishVisuals.js`): lathed bodies with
  vertex-colour countershading (dark back, pale belly, lateral stripe) keyed
  to `fish.json` species colours (bangus, galunggong, lapu-lapu, maya-maya,
  tambakol…), forked tails, dorsal/pectoral/anal fins, glossy eyes with
  highlights. Lionfish get venomous dorsal spines, stonefish warty bumps,
  pufferfish a spined balloon body with beak, alimango a domed shell with
  pincers/eye stalks/walking legs, pusit a translucent mantle with trailing
  tentacles. The swimming schools now use this geometry (tail-wiggle in the
  update loop) instead of plain cones, and Mang Tonyo now holds a proper
  bangus model.
- **Catch trophy**: on a successful catch or trap haul the player holds the
  actual catch up in the right hand for a few seconds (new trophy pose in
  `PlayerController`), sized from the caught species and weight.
- **Lusher nature**: `jitterGeo()` organic displacement on bush/tree/
  mangrove canopies, rocks and corals; seagrass rebuilt as bent blade tufts;
  denser grass (1350 instanced tufts) with patch-based tint variation;
  detailed pawikan (scuted shell, eyes, tapered flippers) and dolpin
  (lathed body, beak, dorsal fin, flukes) replacing the primitive models.
- **Lighting**: PMREM image-based lighting from a tiny gradient sky/sun/sea
  sphere (`scene.environment`, intensity 0.38) so wet fish, hull paint and
  varnished wood gain realistic sheen; sun shadows raised to 2048px at all
  quality tiers.
- Everything above is cozy-preserving: warm palette, soft fog and the
  cartoon fisherman characters are untouched. Verified with the full
  Playwright capture suite (menu → village → reef shallows → trophy
  close-ups for bangus/lapu-lapu/crab/squid/lionfish/puffer, boat at dock)
  with zero console/page errors; `npm test` 24/24, production build OK.
  Screenshots in `screenshots/` refreshed (now incl. `trophy.png`,
  `boat.png`).

## Vector-cartoon character pass — 2026-12-26 (flat fisherfolk illustration style)

Requested after the cozy pass: characters were still not matching the bold
flat-vector fisherfolk illustration style. `People.js` gained three new
outfit systems (all original geometry, inspired by — not copied from — the
reference stock illustration):

- **Beards & mustaches** — bushy main mass + chin + sideburns in a chosen
  colour (hair-brown, grey for elders), with the smile sitting inside the
  beard. Worn by the player, Mang Tonyo (grey), Lito and Kapitan Elias.
- **Fishing vests** — full wrap panel over the shirt in beige/khaki with a
  centre zipper, four bellows pockets with flaps, collar and hem band.
  Worn by the player, Tonyo, Nico and Lito.
- **Tall rubber boots** — wide shaft + rolled cuff over the shin in
  blue-grey (or dark workwear colours), worn by all the fishers.
- **Bigger cartoon faces for everyone** — white sclera eyes with brown
  iris and highlight (previously plain black beads), bushier brows, a
  slightly larger nose and a slightly oversized head. Cap wearers now show
  hair only peeking under a raised baseball cap instead of a full hair ball.
- **The player is now the reference fisherman**: red cap, brown beard,
  blue long-sleeve shirt, beige fishing vest, green trousers, blue boots
  (plus the woven back basket). Mang Tonyo matches him in faded red/grey,
  and additionally carries a fishing rod (handle, reel, line guides) in his
  right hand and a silvery catch hanging from his left — both parented to
  the arm pivots so they sway with his idle animation.
- Verified in headless Chromium (zero console/page errors): player front
  close-up (cap/beard/eyes/vest/boots), player back (basket + boots),
  Tonyo at the pier with rod and fish, Nico in vest and yellow cap, Rosa
  and Mila with the new cartoon eyes, village walk with the new outfits.
  `npm test` still passes 24/24 and the production build succeeds.
  New README screenshots: `player.png`, `tonyo.png` (plus refreshed
  `village.png` / `npc-rosa.png`).

## Cozy art pass — 2026-12-26 (smooth 3D character & world remake, coded SVG icons)

The pixelated look below was playtested and **rejected for being ugly
(especially the grass)** — this pass supersedes it as the default style
while keeping every gameplay system intact. The chunky pixel mode remains
available in Settings as an option.

- **Characters rebuilt (`People.js`)** — rounded tapered limbs with
  sleeves/hands/shoes, shaped torsos with collar/buttons/pocket, heads with
  jaw, ears, nose, eyes with highlights, brows, cheeks and a smile; hair
  styles (short/long/bun), salakot/cap/helmet hats, glasses, necklaces,
  satchels, and aprons that **wrap** the torso (open-cylinder cloth panel
  with waistband/hem/pocket) instead of flat bibs. Every NPC is now
  individually dressed (Rosa/Mila aprons, Elias/Lola glasses, Tonyo/Lito
  bags, distinct colours/heights). The player's back basket is a smooth
  tapered weave with rim, bands, base and fish tails peeking out.
  Animation contract (`legL/legR/armL/armR/head` pivots) unchanged.
- **Grass & flora** — the old cone grass is gone: 750 instanced tufts of 9
  bent blades each with a base→tip colour gradient and per-instance tint,
  plus 240 wildflowers nestled low in the tufts. Palm fronds are now curved,
  mid-ribbed leaf strips that rise then droop (with per-frond lift/twist
  variation and younger upright fronds), plus segmented trees with fruit,
  blossom bushes, sandy paths, fences and house dressing (foundations,
  corner posts, framed windows/shutters, flower boxes).
- **Light & colour** — softer pastel sky/fog/water palette riding the same
  sun/weather model, gentler exposure, `PCFSoftShadowMap`, puffier clouds
  (overlapping spheres with raised tops), deeper noon water (reduced
  fresnel wash), smaller NPC name labels, and a gentler CSS colour grade.
  Smooth (non-flat) materials and linear-filtered canvas textures.
- **Icons — no emojis anywhere in the UI.** All button/HUD/panel/dialogue
  icons are hand-coded inline stroke SVGs (`src/ui/icons.js`, 42 icons,
  `currentColor`-based), and every emoji was removed from game strings.
  `stripEmoji()` in `UI.js` remains as a safety net that sanitizes any
  view-model text before display. The save-failure indicator detects
  failures from the (now emoji-free) localized text in both languages.
- **Pixel mode is now opt-in** — `Chunky pixel mode` defaults to off
  (full-resolution cozy rendering); turning it on still applies the
  ×0.42/×0.55/×0.72 nearest-neighbour upscale immediately.

### Tests actually run

- `npm test` — **24/24 passing**; `npm run build` — succeeds
  (JS 712.43 kB / gzip 200.18 kB, CSS 15.82 kB / gzip 4.26 kB).
- Localization parity re-verified: **228 keys in EN and FIL**, no missing
  keys either way; all 29 icon names used in code exist in `icons.js`.
- Headless-Chromium (Playwright + SwiftShader) captures with **zero console
  or page errors**: main menu, Settings panel, village morning, pier at
  noon, Aling Rosa close-up (apron), player front close-up (face/salakot),
  player back close-up (basket), palm crowns up close, rainy dusk pier into
  the sun, and a touch-emulated mobile HUD. New README screenshots come
  from these captures (`menu`, `village`, `player`, `npc-rosa`,
  `pier-noon`, `dusk-pier`, `mobile-hud`).
- Smoke playthrough after the pass: new game → walk (WASD moves the
  player) → inventory/quests/pause panels open → Settings pixel toggle
  on/off toggles the canvas class live (default off) → save via the pause
  panel ("Na-save (IndexedDB)") → reload → Continue restores the game
  (₱350 intact). Zero errors.
- Honest note: a first emoji-strip edit also nibbled spaces before quotes
  in `game.js`; the file was rebuilt from the last known-good copy plus
  only the cozy hunks, re-verified with a normalized diff (content-identical
  except whitespace), so no gameplay code changed in the cleanup.

## Graphics pass — 2026-12-26 (pixelated 3D, dramatic light)

Visual upgrade over the MVP renderer; gameplay systems untouched.

- **Pixelated 3D render mode (default on, toggleable in Settings):** the
  WebGL backing store is rendered at ×0.42/×0.55/×0.72 (Low/Medium/High)
  and upscaled with `image-rendering: pixelated` nearest-neighbour for
  chunky crisp pixels — and a real performance win on small GPUs. Turning
  it off restores full-resolution smooth rendering. Applies immediately;
  terrain/water tessellation still applies on reload.
- **Sky dome shader:** vertical gradient (zenith → horizon → below-horizon)
  with a sun disc + warm halo and procedural night stars; colours ride the
  same sun elevation/weather as the lights, with ember-orange golden hour.
- **Water shader:** seabed-depth tinting (turquoise shallows → deep teal),
  procedural ripple normals driving fresnel sky reflection and a sun-glitter
  path, animated lapping foam at the live tide line, and matching fog.
  Vertex waves still come from the shared `waveHeightAt` field, so boat
  motion and the surface stay in sync; CPU normal recomputation removed.
- **Terrain painting:** deterministic value-noise fbm + slope estimation —
  patchy lush/dry grass, wet-sand band at the waterline, mudflat patches,
  seagrass-tinted shallows, exposed-rock steep/islet faces — with flat
  shading for chunky facets. Shared prop materials are flat-shaded too and
  sign/label textures use nearest filtering.
- **Lighting & grade:** ACES exposure now varies with time of day/weather,
  warm low-sun colour with long shadows, a smooth sun→moonlight crossfade
  (no shadow snapping at dusk), hemisphere sky/ground colours that follow
  the mood, a shadowless sky-bounce fill light, dusk-tinted clouds, stars
  that only fade in once the sky is properly dark, shadow-map resizing on
  preset change, and a subtle CSS vignette/warm-grade overlay.
- Localization: one new key (`pixelated_3d`) in EN + FIL (228 keys each).
- Bug fix found while verifying the new toggle: the main-menu **Settings**
  button called a missing `openSettings()` method and silently did nothing
  (in-game Pause → Settings worked). Added the method; the menu button now
  opens Settings, where the pixelated toggle was verified live
  (pixel ratio 0.55 ↔ 1.0, canvas class toggles, zero console errors).

### Tests actually run

- `npm test` — **24/24 passing** (logic untouched by the render changes).
- `npm run build` — succeeds.
- Headless-Chromium (Playwright + SwiftShader) captures with **zero console
  or page errors**: menu backdrop, village morning, pier at noon, a live
  fishing bite, rainy golden-hour pier, night village with lamps, pixelated
  OFF smooth comparison (backing buffer verified 704×440 → 1280×800 at
  1280×800 viewport), and a touch-emulated mobile HUD. New README
  screenshots (`village.png`, `dusk-pier.png`, `fishing-bite.png`,
  `mobile-hud.png`) come from these captures.

## MVP v0.1 — 2026-12-26

First playable release: one coastal village and a complete core loop
("Milestone 1–7 foundation + MVP content" in the master prompt's terms,
scoped to a small complete experience rather than the full archipelago).

### Implemented

- Project scaffold: Vite + Three.js (r170), ES modules, GitHub-Pages-safe
  relative base path, no runtime backend/APIs/accounts.
- Data-first content in JSON: 22 species (15 catchable, 7 observation/
  dangerous), 18 items, 6 recipes, 6 quests, 6 map locations, 227-key
  EN/FIL localization (parity checked at startup and in tests).
- Pure logic modules with unit tests: semi-diurnal tide (shared by visuals,
  grounding, depth and traps), gentle weather, data-driven fishing
  (habitat/depth/time/method/bait/weather), cooking quality zones, market
  pricing with daily demand, bubo placement/timer/result rules, docking
  predicates, save validation/migration and inventory anti-duplication
  invariants (unique UIDs, no negative counts, protected species stripped).
- 3D world: analytic terrain + vegetation/coral/seagrass instancing,
  village (palengke, carinderia, talyer, sari-sari, houses, pier, tide
  board, props), tidal flat, reef, mangroves, rocky islet with keepsake,
  distant Verde/Puerto silhouettes, wildlife (birds, fish schools, turtle,
  dolphin), clouds/stars, day-night lighting and foam shorelines.
- Player: third-person camera with terrain clamp, walk/jog/wade limits,
  pier-deck walking, circle colliders, keyboard/mouse + touch controls.
- Banca "Bituin": throttle/steering physics, cargo effects, fuel burn,
  hull condition, shallow-water grounding/scrape damage, wave motion,
  outriggers, name plate, lantern, repainting — and full tie/untie mooring
  with a cleat-to-post rope, persisted in the save.
- Fishing: handline, rod (shop), trolling with lure; cast→bite→reel timing
  game; dangerous-catch release flow; discovery/encyclopedia/journal.
- Bubo traps: habitat/tide/slope validation with reasons, bait, persistent
  placed-trap timers and once-rolled results, retrieval without duplication
  (a headless test caught and led to a fix for a post-catch crash that left
  traps in place — now regression-tested).
- Cooking (6 recipes, timing mini-game, freshness rules), market (raw +
  cooked selling, recipe cards, rare-item confirmation), shop, repair
  (hull, refuel, ice box, paint, tow), radio/forecast panel.
- Quests (6, chained tutorial → trap → economy → turtle → keepsake),
  NPC dialogue in FIL/EN, simple schedules, sustainability reputation.
- Persistence: IndexedDB save (temp-key atomic write, schema version,
  validation/migration) with LocalStorage fallback; settings in
  LocalStorage; autosave + manual save + confirmed delete.
- Accessibility/settings: language toggle, graphics presets, text/UI scale,
  camera sensitivity, separate audio volumes, day-speed, reduced shake,
  debug overlay.
- Audio: fully procedural WebAudio (ocean/wind, engine, sizzle, splashes,
  jingles, sparse original pentatonic plucks, daytime birds). No audio files.

### Tests actually run

- `npm test` — **24/24 passing** (`node --test tests/`): tide smoothness &
  semi-diurnal behaviour, next-transition correctness, species eligibility
  (protected never catchable), recipe/item data integrity, pricing rules
  (protected/dangerous = ₱0), cooking zones, trap validation/timer/results,
  save validation (dupe UIDs, corrupted saves, mooring + trap round-trips),
  docking predicates.
- `npm run build` — succeeds (Vite production build, relative assets).
- Headless-Chromium (Playwright + SwiftShader) playthroughs, zero console
  errors after fixes:
  - Menu → New Game → HUD; walk with WASD; talk to Mang Tonyo; board banca;
    untie (progress UI); throttle and sail (position/fuel/speed verified);
    `Space` stop; save → reload → Continue restores boat position, fuel,
    mooring and aboard state.
  - Fishing: cast from pier → forced bite → reel in-zone → caught
    *bangus* 1.21 kg Grade A, encyclopedia discovery recorded.
  - Bubo: placed on exposed mudflat at low tide → advanced 3 in-game hours →
    retrieved *pusit*; trap removed, bubu returned to bag, second interact
    does not duplicate.
  - Cooking: Inihaw started with consumed ingredients → stopped at 0.68 →
    *Perfect* dish created.
  - Market: sold fish (repeatable pricing verified in unit tests), money
    updated once (₱350 → ₱563 in the full-run test).
  - Shop: bought bubo (₱350 → ₱170, exactly one in bag).
  - Language: FIL → EN via Settings; HUD/objective re-render in English.
  - Mobile (390×844, touch): menu, joystick + buttons visible and usable,
    sailing/shop/settings flows all function.
  - Note: SwiftShader software rendering runs at a few FPS, so real-time
    waits in tests were sometimes replaced by advancing the game's own
    timers/clock; delta-time clamping keeps gameplay consistent meanwhile.

### Not yet implemented (honest list)

Net fishing, gamepad support, swimming/underwater camera, visitable
Amihan/Malaya/Silangan/Puerto Maharlika content, engine/cargo boat upgrades,
recorded music, seeded procedural expansion. See KNOWN_ISSUES.md.
