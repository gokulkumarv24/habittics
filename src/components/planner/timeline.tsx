"use client";

import { useEffect, useRef, useState } from "react";
import { format } from "date-fns";
import { AnimatePresence, motion } from "framer-motion";
import { Check, CheckSquare, Coffee, Droplet, Repeat } from "lucide-react";
import { cn } from "@/lib/utils";
import { haptic } from "@/lib/haptics";
import { toHHmm } from "@/lib/plan-parse";
import { endOf, startOf } from "@/lib/plan-day";
import { statusOf } from "@/hooks/use-habit-actions";
import type { HabitBlock, PlanItem } from "@/hooks/use-day-plan";

export const START_H = 6;
export const END_H = 23;
const HOUR_PX = 60; // one pixel per minute
const SNAP = 15;
const HOLD_MS = 300;
const TOP = START_H * 60, BOTTOM = END_H * 60;

type Entry = { id: string; startTime: string; endTime: string | null; item?: PlanItem; block?: HabitBlock };

/** Side-by-side lanes for things that overlap. */
export function layoutLanes<T extends { startTime: string | null; endTime: string | null }>(entries: T[]) {
  const timed = entries.filter((i) => i.startTime).sort((a, b) => startOf(a) - startOf(b));
  const out: { entry: T; lane: number; lanes: number }[] = [];
  let group: typeof out = [];
  let groupEnd = -1;
  const flush = () => {
    const lanes = Math.max(1, ...group.map((g) => g.lane + 1));
    group.forEach((g) => out.push({ ...g, lanes }));
    group = [];
  };
  for (const entry of timed) {
    const s = startOf(entry), e = endOf(entry);
    if (s >= groupEnd) {
      flush();
      groupEnd = e;
    } else groupEnd = Math.max(groupEnd, e);
    const used = new Set(group.filter((g) => endOf(g.entry) > s).map((g) => g.lane));
    let lane = 0;
    while (used.has(lane)) lane++;
    group.push({ entry, lane, lanes: 1 });
  }
  flush();
  return out;
}

interface Drag {
  id: string;
  resize: boolean;
  s: number;
  e: number;
}

export interface TimelineProps {
  day: string;
  isToday: boolean;
  now: number;
  items: PlanItem[];
  habitBlocks: HabitBlock[];
  dropping: boolean;
  onDropTask: (hour: number) => void;
  onAdd: (text: string, hour: number) => Promise<void>;
  onOpen: (item: PlanItem) => void;
  onToggle: (item: PlanItem) => void;
  onMoveItem: (item: PlanItem, startTime: string, endTime: string) => void;
  onOpenHabit: (b: HabitBlock) => void;
  onWater: (b: HabitBlock) => void;
  onMoveHabit: (b: HabitBlock, startTime: string) => void;
}

/**
 * The day as a ruler. Drag a block with the mouse, or hold it on a touch screen;
 * pull the bottom edge to change its length. Arrow keys do the same (Shift = length).
 */
export function Timeline(p: TimelineProps) {
  const box = useRef<HTMLDivElement>(null);
  const [slot, setSlot] = useState<{ hour: number; value: string } | null>(null);
  const [drag, setDrag] = useState<Drag | null>(null);
  const live = useRef<Drag | null>(null);
  const justDragged = useRef(false);

  // Open at "now", or at 8 on other days
  useEffect(() => {
    const target = p.isToday ? Math.max(START_H, Math.floor(p.now / 60) - 1) : 8;
    box.current?.scrollTo({ top: (target - START_H) * HOUR_PX, behavior: "smooth" });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [p.day]);

  // While a block is held, a finger moves the block and not the page
  useEffect(() => {
    const el = box.current;
    const stop = (e: TouchEvent) => live.current && e.cancelable && e.preventDefault();
    el?.addEventListener("touchmove", stop, { passive: false });
    return () => el?.removeEventListener("touchmove", stop);
  }, []);

  const entries: Entry[] = [
    ...p.items.filter((i) => i.startTime).map((item) => ({ id: item.id, startTime: item.startTime!, endTime: item.endTime, item })),
    ...p.habitBlocks.filter((b) => b.startTime).map((block) => ({ id: `habit-${block.habit.id}`, startTime: block.startTime!, endTime: block.endTime, block })),
  ];

  const commit = (en: Entry, s: number, e: number) => {
    if (s === startOf(en) && e === endOf(en)) return;
    if (en.item) p.onMoveItem(en.item, toHHmm(s), toHHmm(e));
    else if (en.block) p.onMoveHabit(en.block, toHHmm(s));
  };

  const grab = (ev: React.PointerEvent, en: Entry, resize: boolean) => {
    if (ev.button !== 0 || (ev.target as HTMLElement).closest("[data-tick]")) return;
    ev.stopPropagation();
    const touch = ev.pointerType !== "mouse";
    const y0 = ev.clientY, s0 = startOf(en), e0 = endOf(en), scroll0 = box.current?.scrollTop ?? 0;
    let y = y0, frame = 0;
    const update = () => {
      const moved = y - y0 + (box.current?.scrollTop ?? 0) - scroll0;
      const snap = (v: number) => Math.round(v / SNAP) * SNAP;
      const s = resize ? s0 : Math.min(BOTTOM - (e0 - s0), Math.max(TOP, snap(s0 + moved)));
      const e = resize ? Math.min(BOTTOM, Math.max(s0 + SNAP, snap(e0 + moved))) : s + (e0 - s0);
      if (live.current && (live.current.s !== s || live.current.e !== e)) {
        if (touch) haptic("tap");
        setDrag((live.current = { ...live.current, s, e }));
      }
    };
    const begin = () => {
      if (live.current) return;
      setSlot(null);
      setDrag((live.current = { id: en.id, resize, s: s0, e: e0 }));
      if (touch) haptic("success");
      // Scroll along when the block is held near an edge
      const follow = () => {
        const el = box.current;
        if (!live.current || !el) return;
        const r = el.getBoundingClientRect();
        const pull = y < r.top + 40 ? -6 : y > Math.min(r.bottom, window.innerHeight) - 40 ? 6 : 0;
        if (pull) {
          el.scrollTop += pull;
          update();
        }
        frame = requestAnimationFrame(follow);
      };
      frame = requestAnimationFrame(follow);
    };
    const hold = touch && !resize ? setTimeout(begin, HOLD_MS) : undefined;
    const move = (e: PointerEvent) => {
      if (e.pointerId !== ev.pointerId) return;
      y = e.clientY;
      if (live.current) return update();
      const far = Math.abs(y - y0);
      if (touch && !resize) far > 8 && end(false); // a swipe scrolls
      else if (far > 4) begin();
    };
    const end = (save: boolean) => {
      clearTimeout(hold);
      cancelAnimationFrame(frame);
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
      window.removeEventListener("pointercancel", cancel);
      const d = live.current;
      live.current = null;
      setDrag(null);
      if (!d) return;
      justDragged.current = true; // the click that follows shouldn't open the editor
      setTimeout(() => (justDragged.current = false), 50);
      if (save) commit(en, d.s, d.e);
    };
    const up = (e: PointerEvent) => e.pointerId === ev.pointerId && end(true);
    const cancel = (e: PointerEvent) => e.pointerId === ev.pointerId && end(false);
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
    window.addEventListener("pointercancel", cancel);
  };

  const keys = (ev: React.KeyboardEvent, en: Entry, open: () => void) => {
    if (ev.target !== ev.currentTarget) return;
    if (ev.key === "Enter") return open();
    if (ev.key !== "ArrowUp" && ev.key !== "ArrowDown") return;
    ev.preventDefault();
    const by = ev.key === "ArrowUp" ? -SNAP : SNAP, s = startOf(en), e = endOf(en);
    if (ev.shiftKey) {
      if (en.item && e + by >= s + SNAP && e + by <= BOTTOM) commit(en, s, e + by);
    } else if (s + by >= TOP && e + by <= BOTTOM) commit(en, s + by, e + by);
  };

  const nowTop = p.now - TOP;
  return (
    <div ref={box} className="relative max-h-[640px] overflow-y-auto" data-testid="timeline" data-no-pull>
      <div className={cn("relative", drag && "select-none")} style={{ height: (END_H - START_H) * HOUR_PX }}>
        {Array.from({ length: END_H - START_H }, (_, i) => START_H + i).map((h) => (
          <div
            key={h}
            className={cn("absolute inset-x-0 border-t border-border/50 group", p.dropping && "hover:bg-primary/5")}
            style={{ top: (h - START_H) * HOUR_PX, height: HOUR_PX }}
            onDragOver={(e) => e.preventDefault()}
            onDrop={(e) => (e.preventDefault(), p.onDropTask(h))}
            onClick={() => !justDragged.current && setSlot({ hour: h, value: "" })}
          >
            <span className="absolute left-2 -top-2 text-[10px] text-muted-foreground bg-card px-1 select-none">{format(new Date(2000, 0, 1, h), "h a")}</span>
            <span className="absolute right-3 top-1/2 -translate-y-1/2 text-[10px] text-muted-foreground opacity-0 group-hover:opacity-100 pointer-events-none">+ add at {format(new Date(2000, 0, 1, h), "h a")}</span>
          </div>
        ))}

        {slot && (
          <div className="absolute left-14 right-3 z-20" style={{ top: (slot.hour - START_H) * HOUR_PX + 6 }} onClick={(e) => e.stopPropagation()}>
            <input
              autoFocus
              value={slot.value}
              onChange={(e) => setSlot({ ...slot, value: e.target.value })}
              onKeyDown={async (e) => {
                if (e.key === "Enter" && slot.value.trim()) {
                  await p.onAdd(slot.value, slot.hour);
                  setSlot(null);
                }
                if (e.key === "Escape") setSlot(null);
              }}
              onBlur={() => setTimeout(() => setSlot(null), 150)}
              placeholder={`What at ${format(new Date(2000, 0, 1, slot.hour), "h a")}? (add “30m” for a shorter block)`}
              className="w-full h-10 px-3 rounded-xl border-2 border-primary bg-card shadow-float text-sm outline-none"
            />
          </div>
        )}

        <AnimatePresence>
          {layoutLanes(entries).map(({ entry: en, lane, lanes }) => {
            const held = drag?.id === en.id ? drag : null;
            const s = held?.s ?? startOf(en), e = held?.e ?? endOf(en);
            const top = Math.min(BOTTOM - 26, Math.max(s, TOP)) - TOP;
            const height = Math.max(26, Math.min(e, BOTTOM) - Math.max(s, TOP) - 3);
            const habit = en.block?.habit;
            const status = habit && p.isToday ? statusOf(habit) : "none";
            const done = en.item ? en.item.completed : status === "done";
            const title = en.item?.title ?? habit!.title;
            const color = en.item?.color ?? habit!.color;
            const open = () => (en.item ? p.onOpen(en.item) : p.onOpenHabit(en.block!));
            const tick = () => {
              haptic(done ? "tap" : "success");
              if (en.item) p.onToggle(en.item);
              else p.onWater(en.block!);
            };
            return (
              <motion.div
                key={en.id}
                layout={!held}
                initial={{ opacity: 0, scale: 0.97 }}
                animate={{ opacity: 1, scale: held ? 1.02 : 1 }}
                exit={{ opacity: 0, scale: 0.95 }}
                role="button"
                tabIndex={0}
                aria-label={`${title}, ${toHHmm(s)} to ${toHHmm(e)}${done ? ", done" : ""}`}
                className={cn(
                  "absolute rounded-xl overflow-hidden group/item outline-none focus-visible:ring-2 focus-visible:ring-primary",
                  habit ? "border border-dashed" : "border-l-4",
                  held ? "z-30 shadow-float cursor-grabbing" : "z-10 shadow-sm cursor-grab hover:shadow-card",
                  (done || status === "skipped") && !held && "opacity-55"
                )}
                style={{
                  top: top + 1,
                  height,
                  left: `calc(3.5rem + (100% - 4.25rem) * ${lane / lanes})`,
                  width: `calc((100% - 4.25rem) * ${1 / lanes} - 4px)`,
                  borderColor: color,
                  backgroundColor: `color-mix(in srgb, ${color} 12%, hsl(var(--card)))`,
                  WebkitTouchCallout: "none",
                }}
                onContextMenu={(ev) => live.current && ev.preventDefault()}
                onPointerDown={(ev) => grab(ev, en, false)}
                onKeyDown={(ev) => keys(ev, en, open)}
                onClick={(ev) => {
                  ev.stopPropagation();
                  if (!justDragged.current) open();
                }}
              >
                <div className="flex items-start h-full select-none">
                  {(en.item || p.isToday) && (
                    <button
                      type="button"
                      data-tick
                      onClick={(ev) => (ev.stopPropagation(), tick())}
                      className="self-stretch w-8 pt-[5px] flex justify-center shrink-0"
                      aria-label={en.item ? (done ? `Reopen ${title}` : `Complete ${title}`) : done ? `Undo watering ${title}` : `Water ${title}`}
                    >
                      <span className={cn("w-4 h-4 rounded-full border-2 flex items-center justify-center", done ? "bg-primary border-primary text-primary-foreground" : habit ? "border-sky-500 text-sky-500" : "border-muted-foreground/40 hover:border-primary")}>
                        {done ? <Check className="w-2.5 h-2.5" strokeWidth={3} /> : status === "skipped" ? <Coffee className="w-2.5 h-2.5" /> : habit ? <Droplet className="w-2 h-2" fill="currentColor" /> : null}
                      </span>
                    </button>
                  )}
                  <div className={cn("min-w-0 flex-1 py-1 pr-2", !en.item && !p.isToday && "pl-2")}>
                    <p className={cn("text-xs font-semibold leading-tight truncate", done && "line-through")}>
                      {en.item?.taskId && <CheckSquare className="inline w-3 h-3 mr-1 -mt-0.5 text-indigo-500" />}
                      {en.item?.repeatId && <Repeat className="inline w-3 h-3 mr-1 -mt-0.5 text-muted-foreground" />}
                      {title}
                    </p>
                    {(height > 34 || held) && <p className="text-[10px] text-muted-foreground">{toHHmm(s)}–{toHHmm(e)}{habit ? " · habit" : en.item!.priority ? ` · ${["", "High", "Urgent"][en.item!.priority]}` : ""}</p>}
                  </div>
                </div>
                {en.item && height > 24 && (
                  <span data-testid="resize" aria-hidden="true" onPointerDown={(ev) => grab(ev, en, true)} onClick={(ev) => ev.stopPropagation()} className="absolute inset-x-8 bottom-0 h-2.5 cursor-ns-resize flex items-end justify-center pb-0.5" style={{ touchAction: "none" }}>
                    <span className="w-6 h-[3px] rounded-full bg-foreground/20 group-hover/item:bg-foreground/40" />
                  </span>
                )}
              </motion.div>
            );
          })}
        </AnimatePresence>

        {p.isToday && nowTop > 0 && nowTop < BOTTOM - TOP && (
          <div className="absolute left-12 right-0 z-20 pointer-events-none flex items-center" style={{ top: nowTop }}>
            <span className="w-2.5 h-2.5 rounded-full bg-rose-500 -ml-1 shadow" />
            <span className="flex-1 h-0.5 bg-rose-500/80" />
          </div>
        )}
      </div>
    </div>
  );
}
