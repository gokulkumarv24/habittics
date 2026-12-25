"use client";

import Link from "next/link";
import { ArrowLeft, Megaphone } from "lucide-react";
import { toast } from "sonner";
import { trpc } from "@/lib/trpc";
import { getArchetype } from "@/lib/characters";
import { cn } from "@/lib/utils";
import { buildsOnIsland } from "@/lib/island-build";
import { weatherFor } from "@/components/dashboard/garden-weather";
import { IslandLoading } from "./ui/loading";
import { IslandStage, WEATHER_LABEL, type IslandView } from "./island-stage";
import { BuildProgress } from "./ui/build-progress";
import { ControlBar, glass, ZoomPad } from "./ui/controls";
import { Joystick } from "./ui/joystick";
import { useGame } from "./store";

/** A visit to a partner's island: look around, cheer them on, change nothing. */
export default function PartnerIsland({ id }: { id: string }) {
  const utils = trpc.useUtils();
  const { data, error } = trpc.partner.island.useQuery({ id }, { retry: false });
  const { data: mine } = trpc.character.overview.useQuery();
  const exploring = useGame((s) => s.mode === "explore");
  const cheer = trpc.partner.nudge.useMutation({
    onSuccess: () => {
      toast.success("Cheer sent");
      void utils.partner.invalidate();
    },
    onError: (e) => toast.error(e.message),
  });

  if (error) {
    return (
      <div className="rounded-3xl border p-10 text-center">
        <h1 className="text-lg font-semibold">This island can&apos;t be visited</h1>
        <p className="text-sm text-muted-foreground mt-1">You can only visit the islands of your current partners.</p>
        <Link href="/partners" className="inline-block mt-4 text-sm font-medium text-primary hover:underline">Back to partners</Link>
      </div>
    );
  }

  if (!data) return <IslandLoading />;

  const lead = [...(mine?.active ?? [])].sort((a, b) => b.xp - a.xp)[0];
  const view: IslandView = {
    level: data.level,
    weather: weatherFor(data.weekRate, data.plants.length > 0),
    plots: data.plants.map((p, i) => ({ ...p, id: String(i), crystal: false, days: 0 })),
    goals: [],
    // You visit as your own character; theirs stay private
    cast: exploring && lead ? [{ id: lead.id, color: getArchetype(lead.archetype)?.color ?? "#16a34a", stage: lead.stage.index }] : [],
    pines: 0,
    growing: null,
    decor: data.decor,
    flowers: 0,
    visitor: null,
    builds: buildsOnIsland([{ kind: data.build.kind, fraction: data.build.pieces / data.build.target }, ...data.build.finished.map((kind) => ({ kind, fraction: 1 }))]),
  };

  return (
    <IslandStage view={view} onInteract={() => {}}>
      {(c) => (
        <div className="pointer-events-none absolute inset-0 p-3 sm:p-4 flex flex-col pb-[calc(var(--dock)+env(safe-area-inset-bottom))] lg:pb-4">
          <div className="flex items-start justify-between gap-2">
            <div className={cn("pointer-events-auto min-w-0 max-w-[13.5rem] sm:max-w-xs rounded-2xl px-3.5 py-2.5", glass)}>
              <Link href="/partners" className="text-xs text-muted-foreground hover:text-foreground inline-flex items-center gap-1"><ArrowLeft className="w-3 h-3" /> Partners</Link>
              <h1 className="text-sm font-bold">{data.name}&apos;s island</h1>
              <p className="text-xs text-muted-foreground">Lv {data.level} · {data.todayDone}/{data.todayTotal} watered · {WEATHER_LABEL[view.weather]}</p>
              <div className="mt-2 pt-2 border-t"><BuildProgress build={data.build} partner={data.name} /></div>
            </div>
            <ControlBar {...c} />
          </div>
          <ZoomPad className="self-end mt-2 sm:hidden" />
          <div className={cn("mt-auto flex gap-3", exploring && c.touch ? "items-end justify-between" : "justify-center")}>
            {exploring && c.touch && <Joystick />}
            <button
                type="button"
                disabled={!data.canNudge || cheer.isPending}
                onClick={() => cheer.mutate({ id })}
                className="pointer-events-auto h-11 px-5 rounded-xl bg-primary text-primary-foreground text-sm font-semibold shadow-float flex items-center gap-2 disabled:opacity-60"
              >
                <Megaphone className="w-4 h-4" /> {data.canNudge ? `Cheer ${data.name} on` : "Cheered recently"}
              </button>
          </div>
        </div>
      )}
    </IslandStage>
  );
}
