"use client";

import { Check, Lock, RotateCw, Trash2, X } from "lucide-react";
import { cn } from "@/lib/utils";
import { DECOR_ITEMS, getDecor, isUnlocked, MAX_DECOR, unlockText, type DecorMetrics, type PlacedItem } from "@/lib/island-decor";
import { glass } from "./controls";

const EMOJI: Record<string, string> = { path: "🪨", flowerbed: "🌷", fence: "🪵", bench: "🪑", mailbox: "📮", campfire: "🔥", picnic: "🧺", arch: "💐", pond: "🪷", house: "🏡", fountain: "⛲", statue: "🗿" };

/** Pick something, tap the ground. Tap a placed thing to move, turn or remove it. */
export function DecorateBar({ draft, tool, selected, metrics, saving, changed, onTool, onRotate, onRemove, onCancel, onSave }: {
  draft: PlacedItem[];
  tool: string | null;
  selected: number | null;
  metrics: DecorMetrics;
  saving: boolean;
  changed: boolean;
  onTool: (id: string) => void;
  onRotate: () => void;
  onRemove: () => void;
  onCancel: () => void;
  onSave: () => void;
}) {
  const item = selected !== null ? getDecor(draft[selected]?.item) : null;
  const btn = "h-10 px-3 rounded-xl text-xs font-semibold flex items-center gap-1.5";
  return (
    <div className="pointer-events-none absolute inset-0 p-3 sm:p-4 flex flex-col justify-between pb-[calc(var(--dock)+env(safe-area-inset-bottom))] lg:pb-4">
      <div className="flex items-start justify-between gap-2">
        <div className={cn("pointer-events-auto rounded-2xl px-3.5 py-2.5", glass)}>
          <h1 className="text-sm font-bold">Decorate</h1>
          <p className="text-xs text-muted-foreground">{draft.length}/{MAX_DECOR} placed</p>
        </div>
        <div className="pointer-events-auto flex gap-1.5">
          <button type="button" onClick={onCancel} className={cn(btn, glass)}><X className="w-4 h-4" /> Cancel</button>
          <button type="button" onClick={onSave} disabled={saving || !changed} className={cn(btn, "bg-primary text-primary-foreground shadow-float disabled:opacity-60")}><Check className="w-4 h-4" /> {saving ? "Saving…" : "Save"}</button>
        </div>
      </div>

      <div className="flex flex-col items-center gap-2 min-w-0">
        <div className={cn("pointer-events-auto rounded-2xl px-3 py-2 text-xs font-medium flex items-center gap-2", glass)} role="status">
          {item ? (
            <>
              <span>{item.name}: tap the ground to move it</span>
              <button type="button" onClick={onRotate} className={cn(btn, "border bg-background hover:bg-muted")}><RotateCw className="w-4 h-4" /> Turn</button>
              <button type="button" onClick={onRemove} className={cn(btn, "border bg-background hover:bg-muted text-destructive")}><Trash2 className="w-4 h-4" /> Remove</button>
            </>
          ) : tool ? `Tap the ground to place: ${getDecor(tool)?.name}` : "Pick something below, or tap a decoration to change it"}
        </div>
        <div className={cn("pointer-events-auto max-w-full overflow-x-auto rounded-2xl p-2 flex gap-1.5", glass)}>
          {DECOR_ITEMS.map((d) => {
            const open = isUnlocked(d, metrics);
            const full = !!d.max && draft.filter((p) => p.item === d.id).length >= d.max;
            return (
              <button
                key={d.id}
                type="button"
                disabled={!open || full}
                aria-pressed={tool === d.id}
                onClick={() => onTool(d.id)}
                className={cn("shrink-0 w-[5.25rem] min-h-[5rem] rounded-xl border px-1 py-1.5 flex flex-col items-center justify-start gap-0.5 text-center", tool === d.id ? "border-primary bg-primary/15" : "bg-background/70 hover:bg-muted", (!open || full) && "opacity-60")}
              >
                <span className="text-xl leading-7" aria-hidden="true">{open ? EMOJI[d.id] : <Lock className="w-4 h-7" />}</span>
                <span className="text-[11px] font-medium leading-tight">{d.name}</span>
                {(!open || full) && <span className="text-[10px] text-muted-foreground leading-tight">{open ? "All placed" : unlockText(d)}</span>}
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}
