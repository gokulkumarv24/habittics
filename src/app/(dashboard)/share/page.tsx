"use client";

import { Suspense, useEffect, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { Lightbulb, CheckSquare, Share2, Link2 } from "lucide-react";
import { toast } from "sonner";
import { trpc } from "@/lib/trpc";
import { localDateKey } from "@/lib/dates";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";

/** PWA share target: text or links shared from any app land here. */
function ShareInner() {
  const params = useSearchParams();
  const router = useRouter();
  const utils = trpc.useUtils();
  const rawUrl = params.get("url") ?? "";
  const rawText = params.get("text") ?? "";
  const rawTitle = params.get("title") ?? "";

  // Many apps put the link inside "text"; pull it out.
  const urlInText = rawText.match(/https?:\/\/\S+/)?.[0] ?? "";
  const url = rawUrl || urlInText;
  const text = rawText.replace(urlInText, "").trim();

  const [title, setTitle] = useState("");
  const [notes, setNotes] = useState("");
  useEffect(() => {
    setTitle((rawTitle || text.split("\n")[0] || url).slice(0, 200));
    setNotes(rawTitle && text ? text : text.split("\n").slice(1).join("\n"));
  }, [rawTitle, text, url]);

  const idea = trpc.idea.create.useMutation();
  const task = trpc.task.create.useMutation();
  let validUrl: string | null = null;
  try {
    validUrl = url ? new URL(url).toString() : null;
  } catch {
    validUrl = null;
  }

  const saveIdea = async () => {
    await idea.mutateAsync({ title: title.trim() || "Shared idea", body: notes.trim() || null, sourceUrl: validUrl, tags: ["shared"] });
    void utils.idea.invalidate();
    toast.success("Saved to your Idea Garden 💡");
    router.replace("/ideas");
  };
  const saveTask = async () => {
    await task.mutateAsync({ title: title.trim() || "Shared task", notes: [notes.trim(), validUrl].filter(Boolean).join("\n\n") || null, dueKey: localDateKey(), tags: ["shared"] });
    void utils.task.invalidate();
    toast.success("Added to today's tasks ✓");
    router.replace("/tasks?view=list");
  };

  return (
    <div className="max-w-lg mx-auto pt-4">
      <Card className="overflow-hidden">
        <CardContent className="p-6 space-y-4">
          <div className="flex items-center gap-2">
            <div className="w-10 h-10 rounded-xl bg-primary/10 text-primary flex items-center justify-center"><Share2 className="w-5 h-5" /></div>
            <div>
              <h1 className="font-semibold">Save to HabitFlow</h1>
              <p className="text-xs text-muted-foreground">Shared from another app</p>
            </div>
          </div>
          <input value={title} onChange={(e) => setTitle(e.target.value)} maxLength={200} placeholder="Title" className="w-full h-11 px-3 rounded-xl border bg-background font-medium" autoFocus />
          <textarea value={notes} onChange={(e) => setNotes(e.target.value)} rows={4} maxLength={5000} placeholder="Notes" className="w-full px-3 py-2 rounded-xl border bg-background text-sm resize-y" />
          {validUrl && (
            <p className="text-xs text-primary flex items-center gap-1.5 truncate"><Link2 className="w-3.5 h-3.5 shrink-0" /> {validUrl}</p>
          )}
          <div className="grid grid-cols-2 gap-2">
            <Button variant="outline" className="rounded-xl h-12" disabled={idea.isPending || task.isPending} onClick={saveIdea}>
              <Lightbulb className="w-4 h-4 mr-2 text-amber-500" /> As an idea
            </Button>
            <Button className="rounded-xl h-12" disabled={idea.isPending || task.isPending} onClick={saveTask}>
              <CheckSquare className="w-4 h-4 mr-2" /> As a task
            </Button>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}

export default function SharePage() {
  return (
    <Suspense>
      <ShareInner />
    </Suspense>
  );
}
