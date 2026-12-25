"use client";

import { useEffect, useRef, useState } from "react";
import { addAfterEffect } from "@react-three/fiber";
import { Clapperboard, Download, RotateCcw, Share2, X } from "lucide-react";
import { toast } from "sonner";
import { cn } from "@/lib/utils";
import { glass } from "./controls";

const STEP_MS = 220;
const HOLD_MS = 2200;

const pretty = (key: string) => new Date(`${key}T00:00:00Z`).toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });

/** Copies each rendered frame plus a caption onto a 2D canvas and records that. */
function startRecording(source: HTMLCanvasElement, caption: () => string): { stop: (keep: boolean) => Promise<File | null> } | null {
  const type = ["video/mp4", "video/webm;codecs=vp9", "video/webm"].find((t) => typeof MediaRecorder !== "undefined" && MediaRecorder.isTypeSupported(t));
  const out = document.createElement("canvas");
  const pen = out.getContext("2d");
  if (!type || !pen || !out.captureStream) return null;
  const k = Math.min(1, 1280 / Math.max(source.width, source.height));
  out.width = Math.round((source.width * k) / 2) * 2; // encoders need even sizes
  out.height = Math.round((source.height * k) / 2) * 2;
  const size = Math.round(Math.min(out.width, out.height) * 0.045);
  // Runs right after the 3D frame is drawn, while its pixels are still readable
  const detach = addAfterEffect(() => {
    pen.drawImage(source, 0, 0, out.width, out.height);
    pen.font = `600 ${size}px system-ui, sans-serif`;
    pen.textAlign = "center";
    pen.shadowColor = "rgba(0,0,0,.55)";
    pen.shadowBlur = size / 3;
    pen.fillStyle = "#fff";
    pen.fillText(caption(), out.width / 2, out.height - size * 1.6);
    pen.shadowBlur = 0;
  });
  const stream = out.captureStream(30);
  const recorder = new MediaRecorder(stream, { mimeType: type, videoBitsPerSecond: 6_000_000 });
  const chunks: Blob[] = [];
  recorder.ondataavailable = (e) => e.data.size && chunks.push(e.data);
  recorder.start(500);
  return {
    stop: (keep) =>
      new Promise((resolve) => {
        detach();
        recorder.onstop = () => {
          stream.getTracks().forEach((t) => t.stop());
          const mime = type.split(";")[0];
          resolve(keep && chunks.length ? new File(chunks, `habit-island.${mime === "video/mp4" ? "mp4" : "webm"}`, { type: mime }) : null);
        };
        if (recorder.state === "inactive") recorder.onstop(new Event("stop"));
        else recorder.stop();
      }),
  };
}

/** Plays the island's days in order; can record the run as a short video. */
export function TimeLapse({ keys, index, onIndex, getCanvas, onClose }: { keys: string[]; index: number; onIndex: (i: number) => void; getCanvas: () => HTMLCanvasElement | null; onClose: () => void }) {
  const last = keys.length - 1;
  const [run, setRun] = useState({ id: 0, record: false });
  const [video, setVideo] = useState<File | null>(null);
  const [recording, setRecording] = useState(false);
  const now = useRef(index);
  now.current = index;
  const step = useRef(onIndex);
  step.current = onIndex;

  useEffect(() => {
    let i = 0, over = false;
    step.current(0);
    const canvas = getCanvas();
    const label = () => (now.current >= last ? "Today" : pretty(keys[now.current]));
    const rec = run.record && canvas ? startRecording(canvas, label) : null;
    if (run.record && !rec) toast.error("This browser can't record video");
    setRecording(!!rec);
    let end: ReturnType<typeof setTimeout> | undefined;
    const id = setInterval(() => {
      if (i < last) return step.current(++i);
      clearInterval(id);
      end = setTimeout(async () => {
        over = true;
        const file = await rec?.stop(true);
        setRecording(false);
        if (file) setVideo(file);
      }, HOLD_MS);
    }, STEP_MS);
    return () => {
      clearInterval(id);
      clearTimeout(end);
      if (!over) void rec?.stop(false);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [run, last]);

  const canShare = !!video && !!navigator.canShare?.({ files: [video] });
  const deliver = async () => {
    if (!video) return;
    if (canShare) return void navigator.share({ files: [video], title: "My Habit Island" }).catch(() => {});
    const url = URL.createObjectURL(video);
    const a = Object.assign(document.createElement("a"), { href: url, download: video.name });
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 10_000);
  };
  const btn = "h-10 px-3 rounded-xl text-xs font-semibold flex items-center gap-1.5 border bg-background hover:bg-muted disabled:opacity-60";
  return (
    <div className="pointer-events-none absolute inset-0 p-3 sm:p-4 flex flex-col justify-between pb-[calc(var(--dock)+env(safe-area-inset-bottom))] lg:pb-4">
      <button type="button" onClick={onClose} className={cn("pointer-events-auto self-end h-10 px-3 rounded-xl text-xs font-semibold flex items-center gap-1.5", glass)}><X className="w-4 h-4" /> Close</button>
      <div className={cn("pointer-events-auto self-center w-full max-w-md rounded-2xl p-4", glass)}>
        <div className="flex items-baseline justify-between gap-2">
          <p className="font-semibold" data-testid="lapse-day">{index >= last ? "Today" : pretty(keys[index])}</p>
          <p className="text-xs text-muted-foreground">{recording ? "Recording…" : `Since ${pretty(keys[0])}`}</p>
        </div>
        <div className="mt-2 h-1.5 rounded-full bg-muted overflow-hidden"><div className="h-full bg-primary" style={{ width: `${last ? (index / last) * 100 : 100}%` }} /></div>
        <div className="mt-3 flex flex-wrap gap-2">
          <button type="button" className={btn} disabled={recording} onClick={() => setRun((r) => ({ id: r.id + 1, record: false }))}><RotateCcw className="w-4 h-4" /> Replay</button>
          {video ? (
            <button type="button" className={cn(btn, "bg-primary text-primary-foreground hover:bg-primary/90")} onClick={deliver}>{canShare ? <><Share2 className="w-4 h-4" /> Share video</> : <><Download className="w-4 h-4" /> Download video</>}</button>
          ) : (
            <button type="button" className={btn} disabled={recording} onClick={() => setRun((r) => ({ id: r.id + 1, record: true }))}><Clapperboard className="w-4 h-4" /> Make a video</button>
          )}
        </div>
      </div>
    </div>
  );
}
