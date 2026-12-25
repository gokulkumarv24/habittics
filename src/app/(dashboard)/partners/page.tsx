"use client";

import { useState } from "react";
import Link from "next/link";
import { formatDistanceToNow } from "date-fns";
import { Users, UserPlus, Copy, Share2, Megaphone, Trash2, ShieldCheck, Check, Palmtree } from "lucide-react";
import { toast } from "sonner";
import { trpc } from "@/lib/trpc";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Plant } from "@/components/garden/plant";
import { CardSkeleton } from "@/components/ui/skeleton";
import { haptic } from "@/lib/haptics";

function inviteUrl(code: string) {
  return `${window.location.origin}/invite/${code}`;
}

export default function PartnersPage() {
  const utils = trpc.useUtils();
  const { data, isLoading } = trpc.partner.list.useQuery();
  const [copied, setCopied] = useState<string | null>(null);

  const createInvite = trpc.partner.createInvite.useMutation({
    onSuccess: () => void utils.partner.list.invalidate(),
    onError: (e) => toast.error(e.message),
  });
  const remove = trpc.partner.remove.useMutation({ onSuccess: () => void utils.partner.list.invalidate() });
  const nudge = trpc.partner.nudge.useMutation({
    onSuccess: () => {
      haptic("success");
      toast.success("Nudge sent 💚");
      void utils.partner.list.invalidate();
    },
    onError: (e) => toast.error(e.message),
  });

  const share = async (code: string) => {
    const url = inviteUrl(code);
    if (navigator.share) {
      try {
        await navigator.share({ title: "Be my HabitFlow partner", text: "Let's keep each other's habits growing 🌱", url });
        return;
      } catch {
        /* fall through to copy */
      }
    }
    await navigator.clipboard.writeText(url);
    setCopied(code);
    setTimeout(() => setCopied(null), 2000);
    toast.success("Invite link copied");
  };

  return (
    <div className="max-w-3xl mx-auto space-y-6">
      <div className="flex items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight flex items-center gap-2">
            <Users className="w-6 h-6 text-sky-500" /> Accountability partners
          </h1>
          <p className="text-muted-foreground">People who check in on you are far more likely to stick with it.</p>
        </div>
        <Button className="rounded-xl shrink-0" disabled={createInvite.isPending} onClick={async () => share((await createInvite.mutateAsync()).code)}>
          <UserPlus className="w-4 h-4 mr-2" /> Invite
        </Button>
      </div>

      <Card className="bg-muted/30 border-dashed">
        <CardContent className="p-4 flex gap-3 text-sm">
          <ShieldCheck className="w-5 h-5 text-primary shrink-0 mt-0.5" />
          <p className="text-muted-foreground">
            Partners see only your <b>progress today</b>, <b>weekly rate</b>, <b>top streaks</b>, and a view of your <b>island with unnamed plants</b>, its decorations and your shared project. Never your journal, mood, notes or quit habits.
          </p>
        </CardContent>
      </Card>

      {isLoading ? (
        <CardSkeleton lines={4} />
      ) : (
        <>
          {data?.active.length ? (
            <div className="grid sm:grid-cols-2 gap-4">
              {data.active.map((p) => {
                const pct = p.todayTotal ? Math.round((p.todayDone / p.todayTotal) * 100) : 0;
                return (
                  <Card key={p.id} className="card-lift animate-scale-in">
                    <CardContent className="p-5">
                      <div className="flex items-center gap-3">
                        <div className="w-11 h-11 rounded-full overflow-hidden bg-gradient-to-br from-primary/20 to-sky-500/20 flex items-center justify-center font-semibold text-primary">
                          {p.user?.image ? <img src={p.user.image} alt="" className="w-full h-full object-cover" /> : (p.user?.name ?? "?")[0]}
                        </div>
                        <div className="flex-1 min-w-0">
                          <p className="font-semibold truncate">{p.user?.name ?? "Partner"}</p>
                          <p className="text-[11px] text-muted-foreground">partners {p.since ? formatDistanceToNow(new Date(p.since), { addSuffix: false }) : ""}</p>
                        </div>
                        <button
                          type="button"
                          className="p-1.5 rounded-lg text-muted-foreground hover:text-destructive hover:bg-destructive/10"
                          aria-label="Remove partner"
                          onClick={() => {
                            if (confirm(`Remove ${p.user?.name ?? "this partner"}?`)) remove.mutate({ id: p.id });
                          }}
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>

                      <div className="mt-4">
                        <div className="flex justify-between text-xs mb-1">
                          <span className="text-muted-foreground">Today</span>
                          <span className="font-mono">{p.todayDone}/{p.todayTotal}</span>
                        </div>
                        <div className="h-2 rounded-full bg-muted overflow-hidden">
                          <div className="h-full rounded-full bg-gradient-to-r from-emerald-500 to-lime-400 transition-all duration-700" style={{ width: `${pct}%` }} />
                        </div>
                        <p className="text-xs text-muted-foreground mt-2">Last 7 days: <b className="text-foreground">{p.weekRate}%</b></p>
                      </div>

                      {p.topStreaks.length > 0 && (
                        <div className="flex gap-3 mt-3">
                          {p.topStreaks.map((s) => (
                            <div key={s.title} className="flex flex-col items-center w-16 text-center">
                              <div className="w-8 h-10"><Plant streak={s.streak} species={s.species} animated={false} /></div>
                              <p className="text-[10px] truncate w-full">{s.title}</p>
                              <p className="text-[10px] font-mono text-primary">{s.label}</p>
                            </div>
                          ))}
                        </div>
                      )}

                      <Link href={`/island?partner=${p.id}`} className="mt-4 h-9 w-full rounded-xl border text-sm font-medium flex items-center justify-center gap-1.5 hover:bg-muted">
                        <Palmtree className="w-3.5 h-3.5" /> Visit island
                      </Link>
                      <Button
                        variant="outline"
                        size="sm"
                        className="w-full mt-2 rounded-xl"
                        disabled={!p.canNudge || nudge.isPending}
                        onClick={() => nudge.mutate({ id: p.id })}
                      >
                        <Megaphone className="w-3.5 h-3.5 mr-1.5" />
                        {p.canNudge ? "Send a nudge" : "Nudged recently"}
                      </Button>
                    </CardContent>
                  </Card>
                );
              })}
            </div>
          ) : (
            <Card>
              <CardContent className="py-12 flex flex-col items-center text-center">
                <div className="flex -space-x-2 mb-3">
                  <div className="w-12 h-14"><Plant streak={10} species="tulip" /></div>
                  <div className="w-12 h-14"><Plant streak={20} species="sunflower" phaseOffset={0.7} /></div>
                </div>
                <p className="font-semibold">Grow together</p>
                <p className="text-sm text-muted-foreground max-w-xs">Invite a friend. You&apos;ll see each other&apos;s daily progress and can send a nudge when it matters.</p>
              </CardContent>
            </Card>
          )}

          {data?.pending.length ? (
            <Card>
              <CardHeader className="pb-2">
                <CardTitle className="text-base">Open invites</CardTitle>
              </CardHeader>
              <CardContent className="space-y-2">
                {data.pending.map((inv) => (
                  <div key={inv.id} className="flex items-center gap-2 text-sm">
                    <code className="flex-1 truncate text-xs bg-muted px-2 py-1.5 rounded-lg">/invite/{inv.code}</code>
                    <Button size="sm" variant="ghost" onClick={() => share(inv.code)} aria-label="Share invite">
                      {copied === inv.code ? <Check className="w-4 h-4" /> : typeof navigator !== "undefined" && "share" in navigator ? <Share2 className="w-4 h-4" /> : <Copy className="w-4 h-4" />}
                    </Button>
                    <Button size="sm" variant="ghost" onClick={() => remove.mutate({ id: inv.id })} aria-label="Cancel invite">
                      <Trash2 className="w-4 h-4" />
                    </Button>
                  </div>
                ))}
              </CardContent>
            </Card>
          ) : null}
        </>
      )}
    </div>
  );
}
