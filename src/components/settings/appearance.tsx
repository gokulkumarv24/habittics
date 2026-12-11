"use client";

import { useEffect, useState } from "react";
import { Check } from "lucide-react";
import { ACCENTS, ACCENT_KEY, applyAccent, type AccentId } from "@/lib/accent";
import { cn } from "@/lib/utils";
import { haptic } from "@/lib/haptics";

export function AccentPicker() {
  const [current, setCurrent] = useState<AccentId>("garden");
  useEffect(() => setCurrent((localStorage.getItem(ACCENT_KEY) as AccentId) || "garden"), []);
  return (
    <div className="space-y-2">
      <p className="text-sm font-medium">Accent colour</p>
      <div className="flex flex-wrap gap-3">
        {ACCENTS.map((a) => (
          <button
            key={a.id}
            type="button"
            onClick={() => {
              applyAccent(a.id);
              setCurrent(a.id);
              haptic("tap");
            }}
            className="flex flex-col items-center gap-1.5 group"
            aria-pressed={current === a.id}
          >
            <span
              className={cn("w-11 h-11 rounded-2xl flex items-center justify-center shadow-sm transition-transform group-hover:scale-105", current === a.id && "ring-2 ring-offset-2 ring-offset-background ring-foreground/30 scale-105")}
              style={{ background: `linear-gradient(135deg, ${a.swatch}, ${a.swatch}cc)` }}
            >
              {current === a.id && <Check className="w-5 h-5 text-white" strokeWidth={3} />}
            </span>
            <span className={cn("text-xs", current === a.id ? "font-semibold" : "text-muted-foreground")}>{a.label}</span>
          </button>
        ))}
      </div>
      <p className="text-[11px] text-muted-foreground">Saved on this device. &ldquo;Garden&rdquo; follows the time of day — fresher at dawn, calmer at dusk.</p>
    </div>
  );
}
