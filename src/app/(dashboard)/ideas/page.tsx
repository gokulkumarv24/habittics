"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { AnimatePresence, motion } from "framer-motion";
import { formatDistanceToNow } from "date-fns";
import {
  Lightbulb, Pin, PinOff, Trash2, CheckSquare, Target, Sprout, Flower2, Search, ListPlus, Plus, RefreshCcw, ExternalLink, Sparkles,
} from "lucide-react";
import { toast } from "sonner";
import { trpc } from "@/lib/trpc";
import { cn } from "@/lib/utils";
import { localDateKey } from "@/lib/dates";
import { haptic } from "@/lib/haptics";
import { celebrate } from "@/lib/celebrate";
import { Button } from "@/components/ui/button";
import { Sheet } from "@/components/ui/sheet";
import { Skeleton } from "@/components/ui/skeleton";
import { PromptCard } from "@/components/creative/prompt-card";
import type { inferRouterOutputs } from "@trpc/server";
import type { AppRouter } from "@/server/trpc/router";

type Idea = inferRouterOutputs<AppRouter>["idea"]["list"][number];
type Stage = Idea["stage"];

const STAGES: { id: Stage; label: string; hint: string; icon: typeof Sprout; tone: string }[] = [
  { id: "SEED", label: "Seeds", hint: "Raw captures", icon: Lightbulb, tone: "text-amber-600 bg-amber-500/10" },
  { id: "SPROUT", label: "Sprouts", hint: "Exploring", icon: Sprout, tone: "text-emerald-600 bg-emerald-500/10" },
  { id: "BLOOM", label: "Blooms", hint: "Made real", icon: Flower2, tone: "text-rose-600 bg-rose-500/10" },
];
const COLORS = ["#facc15", "#fb923c", "#f472b6", "#a78bfa", "#60a5fa", "#34d399", "#94a3b8"];
const NEXT: Record<Stage, Stage> = { SEED: "SPROUT", SPROUT: "BLOOM", BLOOM: "BLOOM" };

export default function IdeasPage() {
  const utils = trpc.useUtils();
  const { data: ideas, isLoading } = trpc.idea.list.useQuery();
  const [filter, setFilter] = useState<Stage | "ALL">("ALL");
  const [query, setQuery] = useState("");
  const [title, setTitle] = useState("");
  const [dump, setDump] = useState<string | null>(null);
  const [editing, setEditing] = useState<Idea | null>(null);
  const [revisitSeed, setRevisitSeed] = useState(0);

  const refresh = () => void utils.idea.invalidate();
  const create = trpc.idea.create.useMutation({ onSuccess: refresh });
  const createMany = trpc.idea.createMany.useMutation({ onSuccess: refresh });
  const update = trpc.idea.update.useMutation({ onSuccess: refresh });
  const del = trpc.idea.delete.useMutation({ onSuccess: refresh });
  const toTask = trpc.idea.toTask.useMutation({
    onSuccess: () => {
      refresh();
      void utils.task.invalidate();
      toast.success("Turned into a task", { action: { label: "Open tasks", onClick: () => (window.location.href = "/tasks?view=list") } });
    },
  });
  const toGoal = trpc.idea.toGoal.useMutation({
    onSuccess: (g) => {
      refresh();
      void utils.goal.invalidate();
      toast.success("Turned into a 30-day goal 🎯", { action: { label: "Open", onClick: () => (window.location.href = `/goals/${g.id}`) } });
    },
  });

  const list = useMemo(() => {
    const q = query.trim().toLowerCase().replace(/^#/, "");
    return (ideas ?? []).filter(
      (i) =>
        (filter === "ALL" || i.stage === filter) &&
        (!q || i.title.toLowerCase().includes(q) || i.body?.toLowerCase().includes(q) || i.tags.some((t) => t.includes(q)))
    );
  }, [ideas, filter, query]);

  // An old seed worth another look (untouched for 7+ days)
  const revisit = useMemo(() => {
    const old = (ideas ?? []).filter((i) => i.stage === "SEED" && Date.now() - new Date(i.updatedAt).getTime() > 7 * 86_400_000);
    return old.length ? old[(revisitSeed + old.length) % old.length] : null;
  }, [ideas, revisitSeed]);

  const capture = () => {
    const t = title.trim();
    if (!t) return;
    const tags = [...t.matchAll(/#([\p{L}\p{N}_-]{1,24})/gu)].map((m) => m[1].toLowerCase());
    const clean = t.replace(/#[\p{L}\p{N}_-]{1,24}/gu, "").replace(/\s+/g, " ").trim() || t;
    create.mutate({ title: clean.slice(0, 200), tags, color: COLORS[Math.floor(Math.random() * COLORS.length)] });
    haptic("tap");
    setTitle("");
  };

  const advance = (i: Idea) => {
    const next = NEXT[i.stage];
    if (next === i.stage) return;
    update.mutate({ id: i.id, stage: next });
    haptic("success");
    if (next === "BLOOM") {
      void celebrate("small");
      toast.success(`“${i.title}” bloomed 🌸`);
    }
  };

  const counts = Object.fromEntries(STAGES.map((s) => [s.id, (ideas ?? []).filter((i) => i.stage === s.id).length])) as Record<Stage, number>;

  return (
    <div className="max-w-6xl mx-auto space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight flex items-center gap-2">
            <Lightbulb className="w-6 h-6 text-amber-500" /> Idea Garden
          </h1>
          <p className="text-muted-foreground text-sm">Catch every spark. Grow the good ones from seed to bloom.</p>
        </div>
        <div className="flex gap-2 text-xs">
          {STAGES.map((s) => (
            <span key={s.id} className={cn("px-2.5 py-1 rounded-full font-medium flex items-center gap-1", s.tone)}>
              <s.icon className="w-3 h-3" /> {counts[s.id]} {s.label.toLowerCase()}
            </span>
          ))}
        </div>
      </div>

      <div className="grid lg:grid-cols-5 gap-4">
        <div className="lg:col-span-3 space-y-3">
          {/* Capture */}
          <div className="rounded-2xl border bg-card p-3 shadow-sm">
            {dump === null ? (
              <div className="flex items-center gap-2">
                <Lightbulb className="w-5 h-5 text-amber-500 shrink-0 ml-1" />
                <input
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  onKeyDown={(e) => e.key === "Enter" && (e.preventDefault(), capture())}
                  placeholder="An idea just popped up… (add #tags)"
                  maxLength={220}
                  className="flex-1 min-w-0 h-10 bg-transparent outline-none text-sm"
                  aria-label="Capture an idea"
                />
                <Button size="sm" className="rounded-lg" disabled={!title.trim()} onClick={capture}>
                  <Plus className="w-4 h-4" />
                </Button>
                <Button size="sm" variant="ghost" className="rounded-lg" onClick={() => setDump("")} title="Brain dump: many ideas at once">
                  <ListPlus className="w-4 h-4" />
                </Button>
              </div>
            ) : (
              <div className="space-y-2">
                <p className="text-sm font-medium flex items-center gap-1.5"><ListPlus className="w-4 h-4 text-primary" /> Brain dump — one idea per line</p>
                <textarea
                  value={dump}
                  onChange={(e) => setDump(e.target.value)}
                  rows={6}
                  autoFocus
                  placeholder={"Podcast about local history\nRedesign my desk setup\nWeekend pottery class"}
                  className="w-full rounded-xl border bg-background px-3 py-2 text-sm resize-y focus:outline-none focus:ring-2 focus:ring-primary/30"
                />
                <div className="flex gap-2 justify-end">
                  <Button size="sm" variant="ghost" onClick={() => setDump(null)}>Cancel</Button>
                  <Button
                    size="sm"
                    disabled={!dump.trim() || createMany.isPending}
                    onClick={async () => {
                      const lines = dump.split("\n").map((l) => l.replace(/^[-*•\d.)\s]+/, "").trim()).filter(Boolean).slice(0, 100);
                      const r = await createMany.mutateAsync({ lines: lines.map((l) => l.slice(0, 200)) });
                      toast.success(`Planted ${r.created} seeds 🌱`);
                      setDump(null);
                    }}
                  >
                    Plant {dump.split("\n").filter((l) => l.trim()).length || ""} seeds
                  </Button>
                </div>
              </div>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {(["ALL", ...STAGES.map((s) => s.id)] as const).map((f) => (
              <button
                key={f}
                type="button"
                onClick={() => setFilter(f)}
                className={cn(
                  "relative px-3 py-1.5 rounded-lg text-sm font-medium",
                  filter === f ? "text-foreground" : "text-muted-foreground hover:text-foreground"
                )}
              >
                {filter === f && <motion.span layoutId="idea-filter" className="absolute inset-0 rounded-lg bg-muted" transition={{ type: "spring", stiffness: 500, damping: 35 }} />}
                <span className="relative">{f === "ALL" ? "All" : STAGES.find((s) => s.id === f)!.label}</span>
              </button>
            ))}
            <div className="ml-auto flex items-center gap-2 h-9 px-3 rounded-lg border bg-background/70 w-full sm:w-52">
              <Search className="w-4 h-4 text-muted-foreground" />
              <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search or #tag" className="bg-transparent outline-none text-sm flex-1 min-w-0" aria-label="Search ideas" />
            </div>
          </div>
        </div>

        <div className="lg:col-span-2 space-y-3">
          <PromptCard />
          {revisit && (
            <div className="rounded-2xl border border-dashed p-4 bg-card/60 animate-fade-in">
              <div className="flex items-center justify-between">
                <p className="text-[10px] font-semibold uppercase tracking-widest text-muted-foreground flex items-center gap-1">
                  <Sparkles className="w-3 h-3 text-violet-500" /> Rediscover
                </p>
                <button type="button" onClick={() => setRevisitSeed((n) => n + 1)} className="p-1 text-muted-foreground hover:text-foreground" aria-label="Show another">
                  <RefreshCcw className="w-3.5 h-3.5" />
                </button>
              </div>
              <p className="font-medium mt-1">{revisit.title}</p>
              <p className="text-xs text-muted-foreground">planted {formatDistanceToNow(new Date(revisit.createdAt), { addSuffix: true })} — still worth growing?</p>
              <div className="flex gap-2 mt-2">
                <Button size="sm" variant="outline" className="rounded-lg h-8" onClick={() => advance(revisit)}><Sprout className="w-3.5 h-3.5 mr-1" /> Explore</Button>
                <Button size="sm" variant="ghost" className="rounded-lg h-8" onClick={() => del.mutate({ id: revisit.id })}>Let it go</Button>
              </div>
            </div>
          )}
        </div>
      </div>

      {isLoading ? (
        <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">{[0, 1, 2, 3, 4, 5].map((i) => <Skeleton key={i} className="h-36 rounded-2xl" />)}</div>
      ) : list.length === 0 ? (
        <div className="text-center py-16 rounded-2xl border border-dashed">
          <Lightbulb className="w-10 h-10 mx-auto text-amber-400/60 mb-3" />
          <p className="font-semibold">{ideas?.length ? "Nothing matches" : "Your Idea Garden is waiting"}</p>
          <p className="text-sm text-muted-foreground max-w-sm mx-auto">
            Capture ideas the moment they appear — here, with <kbd className="px-1 rounded border text-[10px]">Ctrl K</kbd>, or by sharing from any app on your phone.
          </p>
        </div>
      ) : (
        <div className="columns-1 sm:columns-2 lg:columns-3 gap-4 [column-fill:_balance]">
          <AnimatePresence initial={false}>
            {list.map((i) => {
              const st = STAGES.find((s) => s.id === i.stage)!;
              return (
                <motion.div
                  key={i.id}
                  layout
                  initial={{ opacity: 0, scale: 0.95, y: 8 }}
                  animate={{ opacity: 1, scale: 1, y: 0 }}
                  exit={{ opacity: 0, scale: 0.9 }}
                  className="break-inside-avoid mb-4"
                >
                  <div
                    onClick={() => setEditing(i)}
                    className="group relative rounded-2xl border bg-card p-4 cursor-pointer hover:shadow-card hover:-translate-y-0.5 transition-all overflow-hidden"
                  >
                    <div className="absolute inset-x-0 top-0 h-1" style={{ backgroundColor: i.color }} />
                    <div className="absolute -right-8 -top-8 w-20 h-20 rounded-full opacity-20 blur-xl" style={{ backgroundColor: i.color }} />
                    <div className="relative flex items-start gap-2">
                      <p className="flex-1 font-semibold leading-snug">{i.title}</p>
                      {i.pinned && <Pin className="w-3.5 h-3.5 text-amber-500 shrink-0" fill="currentColor" />}
                    </div>
                    {i.body && <p className="relative text-sm text-muted-foreground mt-1.5 line-clamp-4 whitespace-pre-wrap">{i.body}</p>}
                    {i.sourceUrl && (
                      <a href={i.sourceUrl} target="_blank" rel="noopener noreferrer" onClick={(e) => e.stopPropagation()} className="relative mt-1.5 text-xs text-primary inline-flex items-center gap-1 hover:underline max-w-full truncate">
                        <ExternalLink className="w-3 h-3 shrink-0" /> {new URL(i.sourceUrl).hostname}
                      </a>
                    )}
                    <div className="relative flex flex-wrap items-center gap-1.5 mt-3">
                      <span className={cn("text-[10px] font-semibold px-2 py-0.5 rounded-full flex items-center gap-1", st.tone)}>
                        <st.icon className="w-3 h-3" /> {st.label.slice(0, -1)}
                      </span>
                      {i.tags.map((t) => <span key={t} className="text-[10px] text-muted-foreground">#{t}</span>)}
                      {i.taskId && <Link href="/tasks?view=list" onClick={(e) => e.stopPropagation()} className="text-[10px] text-indigo-600 flex items-center gap-0.5"><CheckSquare className="w-3 h-3" /> task</Link>}
                      {i.goalId && <Link href={`/goals/${i.goalId}`} onClick={(e) => e.stopPropagation()} className="text-[10px] text-amber-600 flex items-center gap-0.5"><Target className="w-3 h-3" /> goal</Link>}
                      <span className="ml-auto text-[10px] text-muted-foreground">{formatDistanceToNow(new Date(i.createdAt))}</span>
                    </div>
                    <div className="relative flex gap-1 mt-3 pt-3 border-t md:opacity-0 md:group-hover:opacity-100 transition-opacity" onClick={(e) => e.stopPropagation()}>
                      {i.stage !== "BLOOM" && (
                        <button type="button" onClick={() => advance(i)} className="text-[11px] px-2 py-1 rounded-md bg-emerald-500/10 text-emerald-700 dark:text-emerald-400 flex items-center gap-1">
                          {i.stage === "SEED" ? <><Sprout className="w-3 h-3" /> Explore</> : <><Flower2 className="w-3 h-3" /> Bloom</>}
                        </button>
                      )}
                      {!i.taskId && (
                        <button type="button" onClick={() => toTask.mutate({ id: i.id })} className="text-[11px] px-2 py-1 rounded-md hover:bg-muted flex items-center gap-1 text-muted-foreground" title="Turn into a task">
                          <CheckSquare className="w-3 h-3" /> Task
                        </button>
                      )}
                      {!i.goalId && (
                        <button type="button" onClick={() => toGoal.mutate({ id: i.id, todayKey: localDateKey() })} className="text-[11px] px-2 py-1 rounded-md hover:bg-muted flex items-center gap-1 text-muted-foreground" title="Turn into a goal">
                          <Target className="w-3 h-3" /> Goal
                        </button>
                      )}
                      <button type="button" onClick={() => update.mutate({ id: i.id, pinned: !i.pinned })} className="ml-auto p-1 rounded-md hover:bg-muted text-muted-foreground" aria-label={i.pinned ? "Unpin" : "Pin"}>
                        {i.pinned ? <PinOff className="w-3.5 h-3.5" /> : <Pin className="w-3.5 h-3.5" />}
                      </button>
                    </div>
                  </div>
                </motion.div>
              );
            })}
          </AnimatePresence>
        </div>
      )}

      <IdeaEditor
        idea={editing}
        onClose={() => setEditing(null)}
        onSave={(data) => editing && update.mutate({ id: editing.id, ...data }, { onSuccess: () => setEditing(null) })}
        onDelete={() => {
          if (!editing) return;
          const id = editing.id;
          const t = editing.title;
          setEditing(null);
          del.mutate({ id }, { onSuccess: () => toast(`Deleted “${t}”`) });
        }}
      />
    </div>
  );
}

function IdeaEditor({
  idea,
  onClose,
  onSave,
  onDelete,
}: {
  idea: Idea | null;
  onClose: () => void;
  onSave: (d: { title: string; body: string | null; tags: string[]; color: string; stage: Stage }) => void;
  onDelete: () => void;
}) {
  const [f, setF] = useState({ title: "", body: "", tags: "", color: COLORS[0], stage: "SEED" as Stage });
  const [loadedId, setLoadedId] = useState<string | null>(null);
  if (idea && idea.id !== loadedId) {
    setLoadedId(idea.id);
    setF({ title: idea.title, body: idea.body ?? "", tags: idea.tags.join(" "), color: idea.color, stage: idea.stage });
  }
  return (
    <Sheet open={!!idea} onOpenChange={(o) => !o && onClose()} title="Idea">
      <div className="space-y-3">
        <input value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} maxLength={200} className="w-full h-11 px-3 rounded-xl border bg-background text-base font-semibold" />
        <textarea value={f.body} onChange={(e) => setF({ ...f, body: e.target.value })} rows={6} maxLength={5000} placeholder="Flesh it out — who is it for, why now, what's the first step?" className="w-full px-3 py-2 rounded-xl border bg-background text-sm resize-y" />
        <input value={f.tags} onChange={(e) => setF({ ...f, tags: e.target.value })} placeholder="tags, space separated" className="w-full h-10 px-3 rounded-xl border bg-background text-sm" />
        <div className="flex items-center gap-2">
          {COLORS.map((c) => (
            <button key={c} type="button" onClick={() => setF({ ...f, color: c })} aria-label={`Colour ${c}`} className={cn("w-7 h-7 rounded-full transition-transform", f.color === c && "ring-2 ring-offset-2 ring-primary scale-110")} style={{ backgroundColor: c }} />
          ))}
        </div>
        <div className="flex gap-1.5 p-1 rounded-xl bg-muted/60">
          {STAGES.map((s) => (
            <button key={s.id} type="button" onClick={() => setF({ ...f, stage: s.id })} className={cn("flex-1 text-xs py-2 rounded-lg flex items-center justify-center gap-1", f.stage === s.id ? "bg-card shadow-sm" : "text-muted-foreground")}>
              <s.icon className="w-3.5 h-3.5" /> {s.label.slice(0, -1)}
            </button>
          ))}
        </div>
        <div className="flex gap-2 pt-1">
          <Button
            className="flex-1 rounded-xl"
            disabled={!f.title.trim()}
            onClick={() =>
              onSave({
                title: f.title.trim(),
                body: f.body.trim() || null,
                tags: f.tags.split(/[\s,]+/).map((t) => t.replace(/^#/, "").toLowerCase()).filter(Boolean).slice(0, 10),
                color: f.color,
                stage: f.stage,
              })
            }
          >
            Save
          </Button>
          <Button variant="outline" className="rounded-xl hover:bg-destructive/10 hover:text-destructive" onClick={onDelete} aria-label="Delete idea">
            <Trash2 className="w-4 h-4" />
          </Button>
        </div>
      </div>
    </Sheet>
  );
}
