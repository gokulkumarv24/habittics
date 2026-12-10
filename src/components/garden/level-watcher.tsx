"use client";

import { useEffect } from "react";
import { useSession } from "next-auth/react";
import { toast } from "sonner";
import { trpc } from "@/lib/trpc";
import { celebrate } from "@/lib/celebrate";
import { SPECIES } from "@/lib/garden";

/** Celebrates level-ups (and new plant unlocks) the first time they're seen on this device. */
export function LevelWatcher() {
  const { data: session } = useSession();
  const { data } = trpc.garden.stats.useQuery(undefined, { staleTime: 30_000 });

  useEffect(() => {
    const uid = session?.user?.id;
    if (!data || !uid) return;
    const key = `habitflow:seen-level:${uid}`;
    const seen = Number(localStorage.getItem(key) || 0);
    if (seen === 0) {
      localStorage.setItem(key, String(data.level)); // first visit — no retroactive party
      return;
    }
    if (data.level > seen) {
      localStorage.setItem(key, String(data.level));
      const unlocked = SPECIES.filter((s) => s.unlockLevel > seen && s.unlockLevel <= data.level);
      void celebrate("levelup");
      toast.success(`Garden level ${data.level}! 🌿`, {
        description: unlocked.length
          ? `New species unlocked: ${unlocked.map((s) => s.name).join(", ")}. Visit the greenhouse.`
          : "Your garden keeps growing. Keep watering!",
        duration: 7000,
        action: { label: "Greenhouse", onClick: () => (window.location.href = "/greenhouse") },
      });
    }
  }, [data, session?.user?.id]);

  return null;
}
