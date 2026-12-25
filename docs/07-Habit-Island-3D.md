# Habit Island: how the 3D game works

The island is a 3D view of the user's real habits. There is no separate game
economy: watering a plant calls the same `habit.setLog` action as the dashboard.

## What drives what

| In the game | Comes from |
|---|---|
| Plant size and blossoms | The habit's current streak |
| Blue drop above a plant | Habit is due today and not done |
| Crystal | A habit being quit; grows with clean days |
| Monument on the shore | A completed goal (up to 16 shown) |
| Creatures, and the one you walk as | Active characters; you play the one with most XP |
| Weather | This week's consistency (`weekConsistency`) |
| Island size, landmarks | Garden level (lanterns 2, dock 4, windmill 6, lighthouse 9, rainbow 12) |
| Day, dusk, night | The device clock |
| Pines | One per 25 focused minutes, permanent (up to 60 shown) |
| Growing tree | The focus timer running now, on `/focus` and on the island |
| Season | Calendar month (northern hemisphere), or the player's own choice |
| Decorations | Placed by hand; unlocked by streaks, focus, goals, quests and level |
| Rare flowers, visitors | Finished daily quests |
| Bridge, boat, balloon, beacon | Projects built with partners |
| Sound | Generated sea, wind, birds and crickets; off until switched on |

Design rules: completing something can only help, nothing is lost for being
away, and there is nothing to grind inside the game.

## Decorations, quests, projects, time-lapse

- **Decorations** (`src/lib/island-decor.ts`): stored as JSON in
  `user_settings.islandLayout`, as fractions of the island radius so they stay on
  land as it grows. The server checks unlocks and limits. Unlocks use permanent
  progress, and placed items are never taken away.
- **Daily quest** (`src/lib/island-quest.ts`, table `island_quests`): picked once a
  day from what is still open, never something already done. Progress is read from
  real activity. No quest on vacation, and missing one costs nothing.
- **Partner projects** (`src/lib/island-build.ts`, table `shared_builds`): each
  completed habit of either partner is a piece. The target is about 60% of both
  weekly plans. At most one project starts per week; an unfinished one carries on.
  Ending a partnership removes its projects.
- **Time-lapse** (`src/lib/island-history.ts`): up to 60 past days, rebuilt from
  dated logs and never stored. The last frame is the live island. Videos are recorded
  in the browser (`ui/time-lapse.tsx`) and never uploaded.
- **Creatures** (`entities/creature.tsx`, `src/lib/creature-lines.ts`): stroll, follow
  the player, sleep at night and speak short lines.

To add a decoration: one entry in `DECOR_ITEMS`, its shape in `DECOR_PARTS`
(`entities/parts.tsx`) and an icon in `ui/decorate-bar.tsx`.

## Visiting a partner

`/island?partner=<partnership id>` shows a partner's island with a cheer button.
Only accepted partners can open it. `partner.island` returns level, the week's
rate, unnamed plants, decorations and the project you share. It never returns habit names, quit habits, goals,
characters or focus time, and visitors cannot water anything.

## Data flow

1. `/island` loads the 3D code on demand (`next/dynamic`, no server rendering).
2. `island-game.tsx` reads habits, goals, level and characters through tRPC.
3. React Three Fiber turns that data into three.js objects.
4. Water / press E → `useHabitActions` updates the cache at once, then the server.
5. The cache change re-renders only the affected plant.

## Code map (`src/game/island`)

| Folder | Job |
|---|---|
| `engine/` | `loop` fixed 60 Hz step, `assets` shared geometry and materials, `quality` tiers |
| `world/` | Terrain, sea shader, sky, weather, instanced plants, lighting |
| `entities/` | Plants, crystals, creatures, landmarks |
| `systems/` | Input, player, collisions, camera, splash pool, soundscape |
| `ui/` | HUD and joystick (normal HTML over the canvas) |
| `island-stage.tsx` | The shared 3D scene; `island-game.tsx` (yours) and `partner-island.tsx` feed it |
| `store.ts` | Mode and selection, plus fast values that never re-render React |

World rules without any 3D code live in `src/lib/island.ts` and are unit-tested.

## Phones

The island runs edge to edge behind the navigation bar (`ISLAND_FRAME`). One menu
button opens a sheet with every action, graphics and season. One finger turns, two
fingers zoom towards that spot and move, a double tap flies there, and `ZoomPad` has
buttons for the same, plus one for the Sky view. iPhones have no fullscreen for web pages, so the
`island-full` class hides the header and bar instead. Anything with `data-no-pull`
is ignored by pull-to-refresh.

## The sky and the solar system

- `src/lib/ephemeris.ts` works out where the Sun, Moon and planets are for any date
  and time (orbital elements, tested against real events such as eclipses and
  conjunctions). `useSky` turns that into bodies, light direction, sea glitter,
  Moon phase and season. Day and night follow today's sunrise and sunset.
- **What is not to scale:** `throughLens` squeezes the 180° sky into a view a screen
  can show and lowers what stands high; order, rising and setting stay true. Discs
  are enlarged. The place is guessed from the time zone, at 20° north. The Milky
  Way and the single stars are placed for looks, not from a catalogue.
- `world/heavens.tsx` draws it: high feathered cloud and cumulus on the horizon
  (each looks once towards the Sun, so it is lit and shaded like the land), planets
  with relief, belts and rings, and a galaxy painted once by the graphics chip.
- **Sky view** (telescope button, `ui/sky-panel.tsx`): names, and sliders for hour and day.
- `systems/warm-up.tsx` prepares all shaders in the background before the first
  picture. Without it the page freezes for several seconds on a first visit.
  A loop count the compiler can't know (`uCount`) keeps Windows from unrolling the
  galaxy shader, which alone took 3.5 seconds.

## What a new island has

`world/scenery.tsx`: palms on the beach, boulders in the shallows and neighbouring
islands on the horizon, for everyone from day one. A camp (tent and fire) stays until
there are three habits. None of it is a reward or stands for a habit. The camera
distance follows the island's size. Test every change with an empty account too, and
zoomed all the way out.

## Graphics quality

`engine/quality.ts` has three tiers (resolution, shadows, grass, small details, glow).
Players choose one in the island settings, or leave it on Automatic: `Governor`
measures the typical frame time every 3 seconds, steps down when it stays slow and
up after a steady stretch, and remembers for 14 days if High was too heavy. Phones
start on Medium. Strong ones may climb to High, in a version sized for phones
(`PHONE_HIGH`), and stay only if it is smooth. A device that can't draw the HDR
picture falls back to Low.

| | Low | Medium | High |
|---|---|---|---|
| Film stage | Tone mapping only | FXAA, edge blur, bloom, grade | Multisampling, focus by real distance |
| Clouds | Painted in the sky | Painted, plus raymarched (7 steps) | 20 steps |
| Stars | 4,000 | 8,000 | 12,000 |
| Softbox | Cheap wrap light | Cheap wrap light | Real reflections |
| Shadows | Filtered | Filtered | PCSS: sharp at contact, soft further away |
| GTAO, planar reflection | No | No | Yes |
| Sunbeams, mist | No | Yes | More |

| Look | Where |
|---|---|
| Light and sky colours by hour and season | `src/lib/island-mood.ts` |
| Sea: depth, foam, glitter | `world/sea.tsx` |
| Ground, worn paths | `world/terrain.tsx` |
| Grass, flowers, seasonal litter | `world/vegetation.tsx` |
| Plant shapes per species and stage | `entities/plant-models.ts` |
| Butterflies, fish, footprints, fireflies | `world/life.tsx` |
| Bloom, miniature focus, colour grade, ACES tone mapping, grain | `systems/film.tsx` |
| Softbox lighting | `world/studio.tsx` |
| Practical lights, chimneys and steam sources | `entities/lamps.ts` |
| Raymarched clouds | `world/clouds.tsx` |
| Fractal trees, leaf mask (alpha test) | `entities/fractal.ts` |
| Sunbeams, lit air around lamps | `world/shafts.tsx` |
| PCSS / planar reflection / GTAO | `engine/soft-shadows.ts` / `systems/mirror.tsx` / `systems/film.tsx` |
| Flow map, displacement, caustics, absorption | `world/sea.tsx` |
| Splat map, ground displacement, normal mapping | `world/terrain.tsx` |
| Splash and dust particles | `systems/splash-pool.tsx` |
| Steam, smoke, embers, mist | `world/vapour.tsx` |
| Bumps, uneven roughness, lamp light, cloud shadows on every material | `engine/surface.ts` |
| Baked noise (2D detail, 3D clouds) | `engine/textures.ts` |

Two rules learned the hard way:
- Use `useShader` (`engine/shader.ts`), never `<shaderMaterial uniforms>`. React Three
  Fiber copies the uniforms, so shared ones (the clock!) freeze.
- Compare speed with the previous version in turns, on the same machine, and use the
  GPU timer (`EXT_disjoint_timer_query_webgl2`). Single runs drift too much.

Never put `backdrop-blur` over the canvas: the browser redoes it every frame, which
cost more than drawing the island (38 against 54 fps).

Measured on a basic laptop chip (Intel UHD), frame rate unlocked: about 100 fps on
Medium with 35 draw calls. It was 103 draw calls before models were merged.

| Even, natural scattering | `src/lib/poisson.ts`: Poisson disk sampling |
| Ferns, needles, weeds | `entities/masks.ts`: fractal shapes drawn once, used as alpha masks |
| Bounced light and grounding | `world/gi.ts`: a 64×64 map baked when the island changes |
| Light through leaves, worn edges, rock veins | `Surface` options in `engine/surface.ts` |
| Steam and fire that curl | `turbulenceTexture`, `world/vapour.tsx` |

## Performance techniques

| Technique | Where | Why |
|---|---|---|
| Prop batching | `entities/parts.tsx` | All decorations share about 30 draw calls |
| Adaptive resolution | `quality.ts`, `film.tsx` | The 3D picture starts at 85% on Medium and shrinks before a tier is dropped; buttons stay sharp |
| Baked noise | `engine/textures.ts` | One lookup instead of computing noise per pixel |
| Mip-level blur | `systems/film.tsx` | Bloom and focus read the picture's own small copies, not long blur chains |
| 32-bit HDR picture | `systems/film.tsx` | Half the memory traffic of 64-bit |
| Analytic lamps | `engine/surface.ts` | 14 lights worked out per corner, not per pixel, with no extra light objects or shadows |
| Calculated sea floor | `world/sea.tsx` | Refraction without drawing the scene twice |
| Merged models | `engine/merge.ts` | A detailed plant or creature is one draw call, colours baked in |
| Instancing | `vegetation.tsx` | About 1,800 grass blades in one draw call |
| GPU animation | sea, wind, snow, rain and leaves | No per-blade work on the CPU |
| Shared assets | `assets.ts` | Plants reuse a few geometries |
| Object pool | `splash-pool.tsx` | Splash particles are recycled, never re-created |
| Frozen shadows | `lighting.tsx` | Redrawn only when the scene changes; moving things use blob shadows |
| Fixed step + interpolation | `loop.ts`, `player.tsx` | Same speed on 60 Hz and 144 Hz screens |
| Spatial grid | `colliders.ts` | The player only checks nearby objects |
| Quality tiers | `quality.ts` | Three tiers that follow the measured frame rate |
| Pause when hidden | `island-game.tsx` | No battery use in a background tab |

## Deliberately not used

- **Rapier physics**: circle collisions are enough; it would add a large download.
- **Blender / GLB / KTX2**: everything is generated in code, so no model files
  and it keeps working offline. Revisit if we want hand-made art.
- **Combat, enemies**: they compete with the habits instead of supporting them.
