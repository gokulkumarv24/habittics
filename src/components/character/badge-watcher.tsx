"use client";

import { useEffect } from "react";
import { useSession } from "next-auth/react";
import { toast } from "sonner";
import { trpc } from "@/lib/trpc";
import { celebrate } from "@/lib/celebrate";
import { earnedKeys } from "@/lib/badges";

/** Celebrates newly earned badge tiers and character stage-ups, once per device. */
export function BadgeWatcher() {
  const { data: session } = useSession();
  const { data: badges } = trpc.character.badges.useQuery(undefined, { staleTime: 60_000 });
  const { data: chars } = trpc.character.overview.useQuery(undefined, { staleTime: 60_000 });

  useEffect(() => {
    const uid = session?.user?.id;
    if (!badges || !uid) return;
    const key = `habitflow:badges:${uid}`;
    const now = earnedKeys(badges);
    const raw = localStorage.getItem(key);
    if (raw === null) {
      localStorage.setItem(key, JSON.stringify(now)); // first run: no retroactive confetti
      return;
    }
    const seen = new Set<string>(JSON.parse(raw));
    const fresh = now.filter((k) => !seen.has(k));
    if (fresh.length) {
      localStorage.setItem(key, JSON.stringify(now));
      const [id, tier] = fresh[fresh.length - 1].split(":");
      const b = badges.find((x) => x.id === id);
      if (b) {
        void celebrate(Number(tier) === 3 ? "big" : "small");
        toast.success(`${b.icon} Badge earned: ${b.name} · ${["", "Bronze", "Silver", "Gold"][Number(tier)]}`, {
          description: fresh.length > 1 ? `+${fresh.length - 1} more — see your collection` : "See your collection on the Character page",
          action: { label: "View", onClick: () => (window.location.href = "/character") },
        });
      }
    }
  }, [badges, session?.user?.id]);

  useEffect(() => {
    const uid = session?.user?.id;
    if (!chars || !uid) return;
    const key = `habitflow:char-stages:${uid}`;
    const stages: Record<string, number> = JSON.parse(localStorage.getItem(key) ?? "{}");
    let evolved: string | null = null;
    for (const c of chars.active) {
      if (stages[c.id] !== undefined && c.stage.index > stages[c.id]) evolved = `${c.name || "Your character"} evolved into ${c.stage.name}!`;
      stages[c.id] = c.stage.index;
    }
    localStorage.setItem(key, JSON.stringify(stages));
    if (evolved) {
      void celebrate("levelup");
      toast.success(`✨ ${evolved}`, { action: { label: "See", onClick: () => (window.location.href = "/character") } });
    }
  }, [chars, session?.user?.id]);

  return null;
}
