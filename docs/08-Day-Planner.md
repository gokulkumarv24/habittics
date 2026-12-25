# Day planner: how it works

The planner helps people follow a plan, not only write one.

| Feature | Rule | Where |
|---|---|---|
| Now card | Current block, the next one, and missed ones | `nowAndNext`, `now-card.tsx` |
| +15 min | Pushes only blocks it runs into; gaps absorb the delay | `extendBlock` |
| Fix my day | Missed blocks go into free time; blocks still ahead never move. Top 3 and high priority choose first. A block may shrink to half (15 min at least). The rest can go to tomorrow. Nothing changes before the user agrees | `repairDay`, `fix-day-sheet.tsx` |
| Habits on the timeline | Ticks use the same action as everywhere else. A time for one day is kept in `day_plans.habitTimes`; "Every time" changes the habit | `use-day-plan.ts`, `habit-sheet.tsx` |
| Drag and stretch | Mouse drags at once; touch needs a 0.3 s hold, so swiping still scrolls. Arrow keys work too | `timeline.tsx` |
| Morning plan | Four optional steps; sets `day_plans.plannedAt` | `morning-plan.tsx` |
| Repeating blocks | `plan_repeats` holds the rule. Blocks are added when a day is opened, today or later. `repeatsApplied` remembers them, so a deleted one stays deleted | `services/planner.ts` |
| Plan and reality | Planned length against focus minutes of finished blocks, last six weeks. Advises after three rounds of the same title | `learnFrom` |
| Planning rhythm | A day counts if something was planned by hand. Five days make a week; two are free, and vacation is forgiven | `getRhythm` |

Rules without any interface live in `src/lib/plan-day.ts` and are unit-tested.
There are no points for finishing blocks: they would reward planning easy days.
