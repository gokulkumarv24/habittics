import { createTRPCRouter } from "@/server/trpc";
import { habitRouter } from "@/server/routers/habit.router";
import { goalRouter } from "@/server/routers/goal.router";
import { analyticsRouter } from "@/server/routers/analytics.router";
import { categoryRouter } from "@/server/routers/category.router";
import { userRouter } from "@/server/routers/user.router";
import { dayPlanRouter } from "@/server/routers/dayplan.router";
import { notificationRouter } from "@/server/routers/notification.router";
import { checkInRouter, focusRouter, gardenRouter, reviewRouter } from "@/server/routers/wellbeing.router";
import { taskRouter } from "@/server/routers/task.router";
import { ideaRouter } from "@/server/routers/idea.router";
import { characterRouter } from "@/server/routers/character.router";
import { islandRouter } from "@/server/routers/island.router";
import { importRouter, partnerRouter, pushRouter } from "@/server/routers/social.router";

export const appRouter = createTRPCRouter({
  habit: habitRouter,
  goal: goalRouter,
  analytics: analyticsRouter,
  category: categoryRouter,
  user: userRouter,
  dayPlan: dayPlanRouter,
  notification: notificationRouter,
  checkIn: checkInRouter,
  review: reviewRouter,
  focus: focusRouter,
  garden: gardenRouter,
  partner: partnerRouter,
  push: pushRouter,
  importer: importRouter,
  task: taskRouter,
  idea: ideaRouter,
  character: characterRouter,
  island: islandRouter,
});

export type AppRouter = typeof appRouter;
