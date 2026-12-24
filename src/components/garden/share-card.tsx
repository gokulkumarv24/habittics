"use client";

import { useRef, useState } from "react";
import { Share2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Plant, getGrowthLabel } from "@/components/garden/plant";
import { getSpecies } from "@/lib/garden";

interface ShareCardProps {
  title: string;
  streak: number;
  longest: number;
  species: string;
  kind: "BUILD" | "QUIT" | "TIMER";
  rate?: number;
  /** Streak is counted in weeks */
  weekly?: boolean;
}

const W = 1080;
const H = 1350;

function loadImage(src: string) {
  return new Promise<HTMLImageElement>((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = reject;
    img.src = src;
  });
}

function wrap(ctx: CanvasRenderingContext2D, text: string, maxWidth: number): string[] {
  const words = text.split(" ");
  const lines: string[] = [];
  let line = "";
  for (const w of words) {
    const test = line ? `${line} ${w}` : w;
    if (ctx.measureText(test).width > maxWidth && line) {
      lines.push(line);
      line = w;
    } else line = test;
  }
  if (line) lines.push(line);
  return lines.slice(0, 2);
}

/** Renders a 1080×1350 streak card (Instagram portrait) and shares or downloads it. */
export function ShareStreakButton(props: ShareCardProps) {
  const plantRef = useRef<HTMLDivElement>(null);
  const [busy, setBusy] = useState(false);
  const sp = getSpecies(props.species);
  const days = props.weekly ? props.streak * 7 : props.streak;

  const render = async (): Promise<Blob> => {
    const canvas = document.createElement("canvas");
    canvas.width = W;
    canvas.height = H;
    const ctx = canvas.getContext("2d")!;

    // Background
    const g = ctx.createLinearGradient(0, 0, W, H);
    g.addColorStop(0, "#052e16");
    g.addColorStop(0.55, "#065f46");
    g.addColorStop(1, "#0f766e");
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W, H);
    const glow = ctx.createRadialGradient(W / 2, 560, 50, W / 2, 560, 560);
    glow.addColorStop(0, "rgba(250, 204, 21, 0.25)");
    glow.addColorStop(1, "rgba(250, 204, 21, 0)");
    ctx.fillStyle = glow;
    ctx.fillRect(0, 0, W, H);

    // Plant
    const svg = plantRef.current?.querySelector("svg");
    if (svg) {
      const clone = svg.cloneNode(true) as SVGSVGElement;
      clone.setAttribute("width", "640");
      clone.setAttribute("height", "800");
      const data = new XMLSerializer().serializeToString(clone);
      const img = await loadImage(`data:image/svg+xml;charset=utf-8,${encodeURIComponent(data)}`);
      ctx.drawImage(img, W / 2 - 260, 170, 520, 650);
    }

    ctx.textAlign = "center";
    ctx.fillStyle = "rgba(255,255,255,0.7)";
    ctx.font = "600 38px system-ui, -apple-system, Segoe UI, sans-serif";
    ctx.fillText(props.kind === "QUIT" ? "DAYS FREE" : props.weekly ? "WEEK STREAK" : "DAY STREAK", W / 2, 120);

    ctx.fillStyle = "#ffffff";
    ctx.font = "800 220px system-ui, -apple-system, Segoe UI, sans-serif";
    ctx.fillText(String(props.streak), W / 2, 1010);

    ctx.font = "700 58px system-ui, -apple-system, Segoe UI, sans-serif";
    wrap(ctx, props.kind === "QUIT" ? `Free from ${props.title}` : props.title, W - 160).forEach((line, i) =>
      ctx.fillText(line, W / 2, 1100 + i * 66)
    );

    ctx.fillStyle = "rgba(255,255,255,0.65)";
    ctx.font = "500 34px system-ui, -apple-system, Segoe UI, sans-serif";
    const meta = [
      `${sp.name} · ${getGrowthLabel(days)}`,
      `Best ${props.longest}${props.weekly ? "w" : "d"}`,
      props.rate !== undefined ? `${props.rate}% last 30d` : null,
    ]
      .filter(Boolean)
      .join("  ·  ");
    ctx.fillText(meta, W / 2, 1240);

    ctx.fillStyle = "rgba(255,255,255,0.9)";
    ctx.font = "700 36px system-ui, -apple-system, Segoe UI, sans-serif";
    ctx.fillText("🌱 HabitFlow", W / 2, 1305);

    return new Promise((resolve, reject) =>
      canvas.toBlob((b) => (b ? resolve(b) : reject(new Error("render failed"))), "image/png")
    );
  };

  const share = async () => {
    setBusy(true);
    try {
      const blob = await render();
      const file = new File([blob], `habitflow-${props.streak}-${props.weekly ? "week" : "day"}-streak.png`, { type: "image/png" });
      const text =
        props.kind === "QUIT"
          ? `${props.streak} days free from ${props.title} 🌱`
          : `${props.streak}-${props.weekly ? "week" : "day"} streak on “${props.title}” 🌱`;
      if (navigator.canShare?.({ files: [file] })) {
        await navigator.share({ files: [file], title: "My HabitFlow streak", text });
      } else {
        const url = URL.createObjectURL(blob);
        const a = document.createElement("a");
        a.href = url;
        a.download = file.name;
        a.click();
        setTimeout(() => URL.revokeObjectURL(url), 1000);
        toast.success("Streak card downloaded");
      }
    } catch (err) {
      if ((err as Error).name !== "AbortError") toast.error("Couldn't create the card");
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <div ref={plantRef} className="hidden" aria-hidden="true">
        <Plant
          streak={Math.max(days, 1)}
          species={props.species}
          animated={false}
          colors={{ leaf: "#4ade80", bloom: sp.id === "sprout" ? "#facc15" : sp.bloom, soil: "rgba(255,255,255,0.18)" }}
        />
      </div>
      <Button variant="outline" size="sm" onClick={share} disabled={busy} className="rounded-xl">
        <Share2 className="w-4 h-4 mr-1.5" />
        {busy ? "Creating…" : "Share"}
      </Button>
    </>
  );
}
