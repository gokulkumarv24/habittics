"use client";

import { useMemo, useState } from "react";
import { format } from "date-fns";
import { motion } from "framer-motion";
import { Award, Crown, Link2, Pencil, Plus, Sparkles, Trophy, X } from "lucide-react";
import { toast } from "sonner";
import { trpc } from "@/lib/trpc";
import { cn } from "@/lib/utils";
import { ARCHETYPES, STAGES, getArchetype, suggestArchetype, type ArchetypeId } from "@/lib/characters";
import { celebrate } from "@/lib/celebrate";
import { Button } from "@/components/ui/button";
import { Sheet } from "@/components/ui/sheet";
import { Skeleton } from "@/components/ui/skeleton";
import { CharacterAvatar } from "@/components/character/character-avatar";

const TIER_STYLE = [
  "bg-muted/40 text-muted-foreground border-dashed",
  "bg-gradient-to-br from-amber-700/15 to-orange-800/10 border-amber-700/40",
  "bg-gradient-to-br from-slate-300/40 to-slate-400/20 border-slate-400/60",
  "bg-gradient-to-br from-yellow-300/40 to-amber-400/25 border-yellow-500/60",
];
const TIER_TEXT = ["", "text-amber-800 dark:text-amber-500", "text-slate-600 dark:text-slate-300", "text-yellow-700 dark:text-yellow-400"];

export default function CharacterPage() {
  const utils = trpc.useUtils();
  const { data, isLoading } = trpc.character.overview.useQuery();
  const { data: badges } = trpc.character.badges.useQuery();
  const { data: habits } = trpc.habit.getAll.useQuery({ includeArchived: false });
  const { data: goals } = trpc.goal.getAll.useQuery();
  const [starting, setStarting] = useState<ArchetypeId | null>(null);
  const [linking, setLinking] = useState<ArchetypeId | null>(null);
  const [renaming, setRenaming] = useState<{ id: string; name: string } | null>(null);

  const refresh = () => {
    void utils.character.invalidate();
    void utils.habit.invalidate();
    void utils.goal.invalidate();
  };
  const collect = trpc.character.collect.useMutation({
    onSuccess: () => {
      refresh();
      void celebrate("levelup");
      toast.success("Collected! Welcome to the Hall of Heroes 🏆");
    },
    onError: (e) => toast.error(e.message),
  });
  const abandon = trpc.character.abandon.useMutation({ onSuccess: refresh });
  const rename = trpc.character.rename.useMutation({ onSuccess: refresh });

  const earned = badges?.filter((b) => b.tier > 0).length ?? 0;
  const tiersEarned = badges?.reduce((s, b) => s + b.tier, 0) ?? 0;

  return (
    <div className="max-w-6xl mx-auto space-y-8">
      <div className="relative overflow-hidden rounded-3xl border bg-gradient-to-br from-violet-500/15 via-sky-500/10 to-amber-300/15 p-6 lg:p-8">
        <div className="absolute right-4 bottom-0 hidden sm:flex items-end gap-1 opacity-90">
          {(["athlete", "creator", "sage"] as const).map((a, i) => (
            <div key={a} className={cn("w-16 h-16", i === 1 && "w-20 h-20")}>
              <CharacterAvatar archetype={a} stage={i === 1 ? 4 : 2 + i} />
            </div>
          ))}
        </div>
        <p className="text-xs font-semibold uppercase tracking-widest text-violet-600 dark:text-violet-400 flex items-center gap-1.5">
          <Sparkles className="w-3.5 h-3.5" /> Character
        </p>
        <h1 className="text-3xl lg:text-4xl font-bold tracking-tight mt-1 font-display max-w-xl">Who are you becoming?</h1>
        <p className="text-muted-foreground mt-2 max-w-lg">
          Every habit you keep is a vote for the person you want to be. Choose a character, link the habits and goals that build it,
          and watch it evolve from <b>Novice</b> to <b>Master</b> — then collect it forever.
        </p>
      </div>

      {/* Active characters */}
      <section className="space-y-4">
        <h2 className="text-lg font-semibold">Growing now</h2>
        {isLoading ? (
          <div className="grid md:grid-cols-2 xl:grid-cols-3 gap-4">{[0, 1].map((i) => <Skeleton key={i} className="h-80 rounded-3xl" />)}</div>
        ) : data?.active.length ? (
          <div className="grid md:grid-cols-2 xl:grid-cols-3 gap-4">
            {data.active.map((c, idx) => {
              const a = getArchetype(c.archetype)!;
              return (
                <motion.div key={c.id} initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: idx * 0.06 }}>
                  <div className="relative overflow-hidden rounded-3xl border bg-card p-5 h-full flex flex-col">
                    <div className="absolute inset-x-0 top-0 h-28 opacity-25" style={{ background: `radial-gradient(circle at 50% 0%, ${a.color}, transparent 70%)` }} />
                    <div className="relative flex items-start justify-between">
                      <div>
                        <p className="text-xs font-semibold" style={{ color: a.color }}>{a.name}</p>
                        {renaming?.id === c.id ? (
                          <input
                            autoFocus
                            value={renaming.name}
                            maxLength={40}
                            onChange={(e) => setRenaming({ id: c.id, name: e.target.value })}
                            onBlur={() => {
                              rename.mutate({ id: c.id, name: renaming.name.trim() });
                              setRenaming(null);
                            }}
                            onKeyDown={(e) => {
                              if (e.key === "Enter") (e.target as HTMLInputElement).blur();
                              if (e.key === "Escape") setRenaming(null);
                            }}
                            placeholder="Name your character"
                            className="text-lg font-bold bg-transparent border-b border-primary outline-none w-40"
                          />
                        ) : (
                          <p className="text-lg font-bold leading-tight flex items-center gap-1.5">
                            {c.name || c.stage.name}
                            <button type="button" className="text-muted-foreground hover:text-foreground" aria-label="Rename" onClick={() => setRenaming({ id: c.id, name: c.name ?? "" })}>
                              <Pencil className="w-3.5 h-3.5" />
                            </button>
                          </p>
                        )}
                        <p className="text-xs text-muted-foreground">{c.stage.name} · since {format(new Date(c.startedAt), "MMM d")}</p>
                      </div>
                      {c.stage.isMaster && <Crown className="w-5 h-5 text-amber-500" />}
                    </div>
                    <div className="relative mx-auto w-36 h-36 my-2">
                      <CharacterAvatar archetype={c.archetype} stage={c.stage.index} pct={c.stage.pct} />
                    </div>
                    {/* evolution track */}
                    <div className="flex items-center justify-between gap-1 mb-3">
                      {STAGES.map((s, i) => (
                        <div key={s.name} className="flex-1 flex flex-col items-center gap-1" title={`${s.name} · ${s.xp} XP`}>
                          <div className={cn("h-1.5 w-full rounded-full", i <= c.stage.index ? "" : "bg-muted")} style={i <= c.stage.index ? { backgroundColor: a.color } : undefined} />
                          <span className={cn("text-[9px]", i === c.stage.index ? "font-bold" : "text-muted-foreground")}>{s.name}</span>
                        </div>
                      ))}
                    </div>
                    <div className="flex justify-between text-xs mb-1">
                      <span className="font-mono font-semibold">{c.xp} XP</span>
                      <span className="text-muted-foreground">{c.stage.isMaster ? "Master reached!" : `${c.stage.toNext} XP to ${c.stage.next}`}</span>
                    </div>
                    <div className="h-2 rounded-full bg-muted overflow-hidden">
                      <motion.div className="h-full rounded-full" style={{ backgroundColor: a.color }} initial={{ width: 0 }} animate={{ width: `${c.stage.pct}%` }} transition={{ duration: 1, ease: [0.16, 1, 0.3, 1] }} />
                    </div>
                    <p className="text-[11px] text-muted-foreground mt-3">
                      Fed by {c.linkedHabits} habit{c.linkedHabits === 1 ? "" : "s"}, {c.linkedGoals} goal{c.linkedGoals === 1 ? "" : "s"} · {a.feeds}
                    </p>
                    {c.linkedHabits + c.linkedGoals === 0 && !["creator", "sage", "builder", "guardian", "connector"].includes(c.archetype) && (
                      <p className="text-[11px] text-amber-600 mt-1">Link a habit or goal so this character can grow.</p>
                    )}
                    <div className="mt-auto pt-4 flex gap-2">
                      {c.stage.isMaster ? (
                        <Button className="flex-1 rounded-xl" onClick={() => collect.mutate({ id: c.id })} disabled={collect.isPending}>
                          <Trophy className="w-4 h-4 mr-1.5" /> Collect
                        </Button>
                      ) : (
                        <Button variant="outline" className="flex-1 rounded-xl" onClick={() => setLinking(c.archetype)}>
                          <Link2 className="w-4 h-4 mr-1.5" /> Link habits & goals
                        </Button>
                      )}
                      <Button
                        variant="ghost"
                        size="icon"
                        className="rounded-xl"
                        aria-label="Stop growing"
                        onClick={() => confirm(`Stop growing ${a.name}? Its progress will reset.`) && abandon.mutate({ id: c.id })}
                      >
                        <X className="w-4 h-4" />
                      </Button>
                    </div>
                  </div>
                </motion.div>
              );
            })}
          </div>
        ) : (
          <p className="text-sm text-muted-foreground">No character yet — choose one below to begin.</p>
        )}
      </section>

      {/* Choose */}
      {!!data?.available.length && (data?.active.length ?? 0) < 3 && (
        <section className="space-y-4">
          <h2 className="text-lg font-semibold">Choose a character {data?.active.length ? <span className="text-sm font-normal text-muted-foreground">(up to 3 at once)</span> : null}</h2>
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-7 gap-3">
            {ARCHETYPES.filter((a) => data.available.includes(a.id)).map((a) => {
              const collectedCount = data.collected.filter((c) => c.archetype === a.id).length;
              return (
                <button
                  key={a.id}
                  type="button"
                  onClick={() => setStarting(a.id)}
                  className="group relative rounded-2xl border bg-card p-3 text-center hover:-translate-y-1 hover:shadow-card transition-all"
                >
                  <div className="w-20 h-20 mx-auto"><CharacterAvatar archetype={a.id} stage={2} animated={false} /></div>
                  <p className="text-sm font-semibold mt-1">{a.name.replace("The ", "")}</p>
                  <p className="text-[11px] text-muted-foreground leading-snug">{a.tagline}</p>
                  {collectedCount > 0 && <span className="absolute top-2 right-2 text-[10px] font-bold text-amber-600">★{collectedCount}</span>}
                  <span className="absolute inset-x-3 bottom-2 h-0.5 rounded-full opacity-0 group-hover:opacity-100 transition-opacity" style={{ backgroundColor: a.color }} />
                </button>
              );
            })}
          </div>
        </section>
      )}

      {/* Hall of Heroes */}
      <section className="space-y-4">
        <h2 className="text-lg font-semibold flex items-center gap-2"><Trophy className="w-5 h-5 text-amber-500" /> Hall of Heroes</h2>
        {data?.collected.length ? (
          <div className="flex gap-4 overflow-x-auto pb-2 snap-x">
            {data.collected.map((c) => {
              const a = getArchetype(c.archetype)!;
              return (
                <div key={c.id} className="snap-start shrink-0 w-40 rounded-2xl border-2 border-amber-400/60 bg-gradient-to-b from-amber-100/60 to-card dark:from-amber-950/30 p-3 text-center">
                  <div className="w-24 h-24 mx-auto"><CharacterAvatar archetype={c.archetype} stage={4} /></div>
                  <p className="text-sm font-bold mt-1">{c.name || a.name}</p>
                  <p className="text-[11px] text-muted-foreground">Master · {format(new Date(c.collectedAt), "MMM yyyy")}</p>
                  <p className="text-[10px] font-mono text-amber-700 dark:text-amber-400">{c.finalXp} XP</p>
                </div>
              );
            })}
          </div>
        ) : (
          <div className="rounded-2xl border border-dashed p-6 text-center text-sm text-muted-foreground">
            Bring a character to <b>Master</b> (1,500 XP) to collect it here — collected heroes stay forever.
          </div>
        )}
      </section>

      {/* Badges */}
      <section className="space-y-4">
        <div className="flex items-end justify-between">
          <h2 className="text-lg font-semibold flex items-center gap-2"><Award className="w-5 h-5 text-primary" /> Badges</h2>
          {badges && <span className="text-xs text-muted-foreground">{earned}/{badges.length} badges · {tiersEarned}/{badges.length * 3} tiers</span>}
        </div>
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3">
          {(badges ?? []).map((b, i) => (
            <motion.div
              key={b.id}
              initial={{ opacity: 0, scale: 0.95 }}
              animate={{ opacity: 1, scale: 1 }}
              transition={{ delay: Math.min(i, 12) * 0.03 }}
              className={cn("rounded-2xl border p-3", TIER_STYLE[b.tier])}
              title={`${b.name}: ${b.value} / ${b.tiers.join(" · ")}`}
            >
              <div className="flex items-start gap-2.5">
                <span className={cn("text-2xl leading-none", b.tier === 0 && "grayscale opacity-50")}>{b.icon}</span>
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-semibold leading-tight">{b.name}</p>
                  <p className={cn("text-[10px] font-bold uppercase tracking-wider", TIER_TEXT[b.tier])}>{b.tier ? b.tierName : "Locked"}</p>
                </div>
                <div className="flex gap-0.5">
                  {[1, 2, 3].map((t) => (
                    <span key={t} className={cn("w-1.5 h-1.5 rounded-full", t <= b.tier ? "bg-current " + TIER_TEXT[t] : "bg-muted-foreground/25")} />
                  ))}
                </div>
              </div>
              <p className="text-[11px] text-muted-foreground mt-2">{b.tier === 3 ? "Maxed out — legendary!" : b.label}</p>
              {b.tier < 3 && (
                <div className="mt-1.5 flex items-center gap-2">
                  <div className="flex-1 h-1 rounded-full bg-background/70 overflow-hidden">
                    <div className="h-full bg-primary/70 rounded-full" style={{ width: `${b.progress}%` }} />
                  </div>
                  <span className="text-[10px] font-mono text-muted-foreground">{b.value}/{b.next}</span>
                </div>
              )}
            </motion.div>
          ))}
        </div>
      </section>

      <StartSheet
        archetype={starting}
        habits={habits ?? []}
        goals={goals ?? []}
        onClose={() => setStarting(null)}
        onStarted={() => {
          setStarting(null);
          refresh();
        }}
      />
      <LinkSheet archetype={linking} habits={habits ?? []} goals={goals ?? []} onClose={() => setLinking(null)} onSaved={refresh} />
    </div>
  );
}

type HabitLite = { id: string; title: string; kind: string; archetype: string | null };
type GoalLite = { id: string; title: string; status: string; archetype: string | null };

function Picker({
  archetype,
  habits,
  goals,
  selectedHabits,
  selectedGoals,
  setHabits,
  setGoals,
}: {
  archetype: ArchetypeId;
  habits: HabitLite[];
  goals: GoalLite[];
  selectedHabits: string[];
  selectedGoals: string[];
  setHabits: (v: string[]) => void;
  setGoals: (v: string[]) => void;
}) {
  const toggle = (list: string[], id: string, set: (v: string[]) => void) => set(list.includes(id) ? list.filter((x) => x !== id) : [...list, id]);
  const openGoals = goals.filter((g) => g.status === "NOT_STARTED" || g.status === "IN_PROGRESS");
  const row = (checked: boolean, label: string, hint: string | null, onClick: () => void, key: string) => (
    <label key={key} className={cn("flex items-center gap-2.5 px-3 py-2 rounded-xl cursor-pointer text-sm", checked ? "bg-primary/10" : "hover:bg-muted")}>
      <input type="checkbox" checked={checked} onChange={onClick} className="w-4 h-4 accent-[hsl(var(--primary))]" />
      <span className="flex-1">{label}</span>
      {hint && <span className="text-[10px] text-muted-foreground">{hint}</span>}
    </label>
  );
  return (
    <div className="space-y-3 max-h-[45vh] overflow-y-auto">
      <div>
        <p className="text-xs font-semibold text-muted-foreground mb-1">Habits</p>
        {habits.length === 0 && <p className="text-xs text-muted-foreground px-3">No habits yet.</p>}
        {habits.map((h) => {
          const other = h.archetype && h.archetype !== archetype ? getArchetype(h.archetype)?.name : null;
          const suggested = suggestArchetype(h.title, h.kind) === archetype;
          return row(selectedHabits.includes(h.id), h.title, other ? `now: ${other}` : suggested ? "suggested" : null, () => toggle(selectedHabits, h.id, setHabits), h.id);
        })}
      </div>
      <div>
        <p className="text-xs font-semibold text-muted-foreground mb-1">Goals (their tasks count too)</p>
        {openGoals.length === 0 && <p className="text-xs text-muted-foreground px-3">No open goals.</p>}
        {openGoals.map((g) => {
          const other = g.archetype && g.archetype !== archetype ? getArchetype(g.archetype)?.name : null;
          return row(selectedGoals.includes(g.id), g.title, other ? `now: ${other}` : suggestArchetype(g.title) === archetype ? "suggested" : null, () => toggle(selectedGoals, g.id, setGoals), g.id);
        })}
      </div>
    </div>
  );
}

function StartSheet({ archetype, habits, goals, onClose, onStarted }: { archetype: ArchetypeId | null; habits: HabitLite[]; goals: GoalLite[]; onClose: () => void; onStarted: () => void }) {
  const [name, setName] = useState("");
  const [hs, setHs] = useState<string[]>([]);
  const [gs, setGs] = useState<string[]>([]);
  const [forId, setForId] = useState<string | null>(null);
  const start = trpc.character.start.useMutation({
    onSuccess: () => {
      void celebrate("small");
      toast.success("Your journey begins 🥚", { description: "Keep your linked habits to hatch it." });
      onStarted();
    },
    onError: (e) => toast.error(e.message),
  });
  if (archetype && archetype !== forId) {
    setForId(archetype);
    setName("");
    setHs(habits.filter((h) => !h.archetype && suggestArchetype(h.title, h.kind) === archetype).map((h) => h.id));
    setGs(goals.filter((g) => !g.archetype && suggestArchetype(g.title) === archetype).map((g) => g.id));
  }
  const a = getArchetype(archetype);
  if (!a) return null;
  return (
    <Sheet open={!!archetype} onOpenChange={(o) => !o && onClose()} title={`Become ${a.name}`} description={a.tagline}>
      <div className="flex items-center gap-4 mb-4">
        <div className="w-20 h-20 shrink-0"><CharacterAvatar archetype={a.id} stage={0} pct={0} /></div>
        <div className="text-sm text-muted-foreground">
          Starts as an egg. Linked habits (+10 each), tasks of linked goals (+5), completed goals (+100) — plus <b>{a.feeds.toLowerCase()}</b> — help it hatch and grow.
        </div>
      </div>
      <input value={name} onChange={(e) => setName(e.target.value)} maxLength={40} placeholder="Give it a name (optional)" className="w-full h-10 px-3 rounded-xl border bg-background text-sm mb-3" />
      <Picker archetype={a.id} habits={habits} goals={goals} selectedHabits={hs} selectedGoals={gs} setHabits={setHs} setGoals={setGs} />
      <Button className="w-full mt-4 rounded-xl h-11" disabled={start.isPending} onClick={() => start.mutate({ archetype: a.id, name: name.trim() || undefined, habitIds: hs, goalIds: gs })}>
        <Plus className="w-4 h-4 mr-1.5" /> Start growing
      </Button>
    </Sheet>
  );
}

function LinkSheet({ archetype, habits, goals, onClose, onSaved }: { archetype: ArchetypeId | null; habits: HabitLite[]; goals: GoalLite[]; onClose: () => void; onSaved: () => void }) {
  const [hs, setHs] = useState<string[]>([]);
  const [gs, setGs] = useState<string[]>([]);
  const [forId, setForId] = useState<string | null>(null);
  const save = trpc.character.setLinks.useMutation({
    onSuccess: () => {
      toast.success("Links saved");
      onSaved();
      onClose();
    },
  });
  if (archetype && archetype !== forId) {
    setForId(archetype);
    setHs(habits.filter((h) => h.archetype === archetype).map((h) => h.id));
    setGs(goals.filter((g) => g.archetype === archetype).map((g) => g.id));
  }
  const a = useMemo(() => getArchetype(archetype), [archetype]);
  if (!a) return null;
  return (
    <Sheet open={!!archetype} onOpenChange={(o) => !o && (setForId(null), onClose())} title={`What builds ${a.name}?`} description="Each habit or goal can feed one character.">
      <Picker archetype={a.id} habits={habits} goals={goals} selectedHabits={hs} selectedGoals={gs} setHabits={setHs} setGoals={setGs} />
      <Button className="w-full mt-4 rounded-xl" disabled={save.isPending} onClick={() => save.mutate({ archetype: a.id, habitIds: hs, goalIds: gs })}>
        Save links
      </Button>
    </Sheet>
  );
}
