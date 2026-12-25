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
| Sound | Generated sea, wind, birds and crickets; off until switched on |

Design rules: completing something can only help, nothing is lost for being
away, and there is nothing to grind inside the game.

## Visiting a partner

`/island?partner=<partnership id>` shows a partner's island with a cheer button.
Only accepted partners can open it. `partner.island` returns level, the week's
rate and unnamed plants. It never returns habit names, quit habits, goals,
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

## Performance techniques

| Technique | Where | Why |
|---|---|---|
| Instancing | `vegetation.tsx` | About 1,800 grass blades in one draw call |
| GPU animation | sea and grass shaders | No per-blade work on the CPU |
| Shared assets | `assets.ts` | Plants reuse a few geometries |
| Object pool | `splash-pool.tsx` | Splash particles are recycled, never re-created |
| Frozen shadows | `lighting.tsx` | Redrawn only when the scene changes; moving things use blob shadows |
| Fixed step + interpolation | `loop.ts`, `player.tsx` | Same speed on 60 Hz and 144 Hz screens |
| Spatial grid | `colliders.ts` | The player only checks nearby objects |
| Quality tiers | `quality.ts` | Phones start low; any device drops if frames slow down |
| Pause when hidden | `island-game.tsx` | No battery use in a background tab |

## Deliberately not used

- **Rapier physics**: circle collisions are enough; it would add a large download.
- **Blender / GLB / KTX2**: everything is generated in code, so no model files
  and it keeps working offline. Revisit if we want hand-made art.
- **Combat, enemies**: they compete with the habits instead of supporting them.
