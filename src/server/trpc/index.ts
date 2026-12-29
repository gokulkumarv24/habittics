import { initTRPC, TRPCError } from "@trpc/server";
import superjson from "superjson";
import { type Session } from "next-auth";
import { db } from "@/server/db/client";
import { remindersChanged } from "@/server/services/reminder-clock";

interface CreateContextOptions {
  session: Session | null;
}

export const createTRPCContext = (opts: CreateContextOptions) => {
  return {
    session: opts.session,
    db,
  };
};

const t = initTRPC.context<typeof createTRPCContext>().create({
  transformer: superjson,
});

export const createTRPCRouter = t.router;
export const publicProcedure = t.procedure;

const enforceUserIsAuthed = t.middleware(({ ctx, next }) => {
  if (!ctx.session || !ctx.session.user) {
    throw new TRPCError({ code: "UNAUTHORIZED" });
  }
  return next({
    ctx: {
      session: { ...ctx.session, user: ctx.session.user },
    },
  });
});

/** Any saved change may add, move or finish a reminder, so the next due time is worked out again. */
const refreshReminders = t.middleware(async ({ type, next }) => {
  const result = await next();
  if (type === "mutation" && result.ok) remindersChanged();
  return result;
});

export const protectedProcedure = t.procedure.use(enforceUserIsAuthed).use(refreshReminders);
