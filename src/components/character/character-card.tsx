"use client";

import Link from "next/link";
import { ArrowRight, Sparkles } from "lucide-react";
import { trpc } from "@/lib/trpc";
import { getArchetype } from "@/lib/characters";
import { CharacterAvatar } from "@/components/character/character-avatar";

/** Dashboard widget: your lead character's progress, or an invitation to pick one. */
export function CharacterCard() {
  const { data } = trpc.character.overview.useQuery(undefined, { staleTime: 60_000 });
  const { data: badges } = trpc.character.badges.useQuery(undefined, { staleTime: 60_000 });
  if (!data) return <div className="h-36 rounded-2xl shimmer" />;
  const lead = [...data.active].sort((a, b) => b.xp - a.xp)[0];
  const earned = badges?.filter((b) => b.tier > 0).length ?? 0;

  if (!lead) {
    return (
      <Link href="/character" className="group block rounded-2xl border bg-gradient-to-br from-violet-500/10 to-sky-500/5 p-4 hover:shadow-card transition-shadow">
        <div className="flex items-center gap-3">
          <div className="w-16 h-16 shrink-0"><CharacterAvatar archetype="creator" stage={0} pct={60} /></div>
          <div className="flex-1">
            <p className="text-sm font-semibold flex items-center gap-1"><Sparkles className="w-3.5 h-3.5 text-violet-500" /> Who are you becoming?</p>
            <p className="text-xs text-muted-foreground">Pick a character — your habits help it hatch and evolve.</p>
          </div>
          <ArrowRight className="w-4 h-4 text-muted-foreground group-hover:translate-x-1 transition-transform" />
        </div>
      </Link>
    );
  }
  const a = getArchetype(lead.archetype)!;
  return (
    <Link href="/character" className="group block rounded-2xl border bg-card p-4 hover:shadow-card transition-shadow relative overflow-hidden">
      <div className="absolute inset-0 opacity-15" style={{ background: `radial-gradient(circle at 15% 50%, ${a.color}, transparent 60%)` }} />
      <div className="relative flex items-center gap-3">
        <div className="w-20 h-20 shrink-0"><CharacterAvatar archetype={lead.archetype} stage={lead.stage.index} pct={lead.stage.pct} /></div>
        <div className="flex-1 min-w-0">
          <p className="text-[11px] font-semibold" style={{ color: a.color }}>{a.name}</p>
          <p className="text-sm font-bold truncate">{lead.name || lead.stage.name}</p>
          <div className="mt-1.5 h-1.5 rounded-full bg-muted overflow-hidden">
            <div className="h-full rounded-full transition-all duration-700" style={{ width: `${lead.stage.pct}%`, backgroundColor: a.color }} />
          </div>
          <p className="text-[11px] text-muted-foreground mt-1">
            {lead.stage.isMaster ? "Ready to collect 🏆" : `${lead.stage.toNext} XP to ${lead.stage.next}`} · {earned} badge{earned === 1 ? "" : "s"}
          </p>
        </div>
      </div>
    </Link>
  );
}
