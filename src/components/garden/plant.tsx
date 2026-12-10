"use client";

import { useEffect, useRef, useState } from "react";
import { cn } from "@/lib/utils";
import type { SpeciesId } from "@/lib/garden";

interface PlantProps {
  streak: number;
  wilted?: boolean;
  className?: string;
  animated?: boolean;
  phaseOffset?: number;
  perkAnimation?: boolean;
  shakeAnimation?: boolean;
  species?: SpeciesId | string;
  /** Explicit colours — used where CSS variables can't resolve (share images). */
  colors?: { leaf: string; bloom: string; soil: string };
  /** Shared-element page transition name (View Transitions API). */
  transitionName?: string;
  /** Force a growth stage (0–5) — used for greenhouse previews. */
  stageOverride?: number;
}

export function getStage(streak: number): number {
  if (streak <= 0) return 0;
  if (streak <= 3) return 1;
  if (streak <= 7) return 2;
  if (streak <= 14) return 3;
  if (streak <= 29) return 4;
  return 5;
}

const SPECIES_BLOOM: Record<string, string> = {
  tulip: "#f43f5e",
  sunflower: "#f59e0b",
  cactus: "#ec4899",
  lotus: "#f472b6",
  cherry: "#f9a8d4",
};

export function Plant({
  streak,
  wilted = false,
  className,
  animated = true,
  phaseOffset = 0,
  perkAnimation = false,
  shakeAnimation = false,
  species = "sprout",
  colors,
  transitionName,
  stageOverride,
}: PlantProps) {
  const stage = stageOverride ?? getStage(streak);

  // Visible "growth spurt" when the plant reaches a new stage.
  const prevStage = useRef(stage);
  const [grew, setGrew] = useState(false);
  useEffect(() => {
    if (stage > prevStage.current) {
      setGrew(true);
      const t = setTimeout(() => setGrew(false), 900);
      prevStage.current = stage;
      return () => clearTimeout(t);
    }
    prevStage.current = stage;
  }, [stage]);

  const green = colors?.leaf ?? (wilted ? "hsl(var(--drought))" : "hsl(var(--primary))");
  const soil = colors?.soil ?? "hsl(var(--muted-foreground) / 0.2)";
  const bloom = colors?.bloom ?? (wilted ? "hsl(var(--drought))" : SPECIES_BLOOM[species] ?? "hsl(var(--bloom))");

  return (
    <div
      className={cn(
        "relative inline-flex",
        animated && !wilted && stage > 0 && "animate-sway",
        wilted && "plant-wilted",
        perkAnimation && "plant-perk",
        shakeAnimation && "plant-shake",
        grew && "plant-grow-pop",
        className
      )}
      style={{
        ...(animated && phaseOffset ? { animationDelay: `${phaseOffset}s` } : {}),
        ...(transitionName ? { viewTransitionName: transitionName } : {}),
      }}
    >
      <svg viewBox="0 0 64 80" fill="none" xmlns="http://www.w3.org/2000/svg" className="w-full h-full" aria-hidden="true">
        <ellipse cx="32" cy="74" rx="20" ry="4" fill={soil} />
        {stage === 0 && <circle cx="32" cy="72" r="2.5" fill={green} opacity={0.4} />}
        {species === "cactus" ? (
          <Cactus stage={stage} green={green} bloom={bloom} animated={animated} />
        ) : (
          <LeafyPlant stage={stage} green={green} bloom={bloom} animated={animated} species={species} />
        )}
      </svg>

      {stage >= 5 && animated && !wilted && (
        <div className="absolute top-0 left-1/2 -translate-x-1/2 pointer-events-none">
          <span className="absolute w-1 h-1 rounded-full bg-amber-300/60 animate-pollen" style={{ left: 0 }} />
          <span className="absolute w-1 h-1 rounded-full bg-amber-200/60 animate-pollen" style={{ left: 8, animationDelay: "0.7s" }} />
          <span className="absolute w-0.5 h-0.5 rounded-full bg-amber-300/40 animate-pollen" style={{ left: -4, animationDelay: "1.4s" }} />
        </div>
      )}
    </div>
  );
}

function LeafyPlant({
  stage,
  green,
  bloom,
  animated,
  species,
}: {
  stage: number;
  green: string;
  bloom: string;
  animated: boolean;
  species: string;
}) {
  if (stage < 1) return null;
  const stem =
    stage === 1
      ? "M 32 74 Q 31 66 32 58"
      : stage === 2
      ? "M 32 74 C 31 64 30 54 32 46"
      : stage === 3
      ? "M 32 74 C 30 62 31 48 32 36"
      : "M 32 74 C 29 60 31 44 32 28";
  const fern = species === "fern";

  return (
    <>
      <path d={stem} stroke={green} strokeWidth={stage <= 2 ? 2 : 2.5} strokeLinecap="round" />
      <path d="M 32 58 C 28 56 22 54 20 57 C 22 60 28 60 32 58" fill={green} />
      <path d="M 32 58 C 36 56 42 54 44 57 C 42 60 36 60 32 58" fill={green} />
      {stage >= 2 && (
        <>
          <path d="M 32 50 C 27 47 19 45 16 49 C 19 53 27 52 32 50" fill={green} />
          <path d="M 32 50 C 37 47 45 45 48 49 C 45 53 37 52 32 50" fill={green} />
        </>
      )}
      {stage >= 3 && (
        <>
          <path d="M 32 42 C 26 38 17 37 14 41 C 17 45 26 44 32 42" fill={green} opacity={0.9} />
          <path d="M 32 42 C 38 38 47 37 50 41 C 47 45 38 44 32 42" fill={green} opacity={0.9} />
          <path d="M 32 37 C 29 35 24 34 23 36 C 25 39 29 38 32 37" fill={green} opacity={0.85} />
          <path d="M 32 37 C 35 35 40 34 41 36 C 39 39 35 38 32 37" fill={green} opacity={0.85} />
        </>
      )}
      {stage >= 4 && (
        <>
          <path d="M 32 34 C 27 31 20 30 18 33 C 20 36 27 36 32 34" fill={green} opacity={0.9} />
          <path d="M 32 34 C 37 31 44 30 46 33 C 44 36 37 36 32 34" fill={green} opacity={0.9} />
          <path d="M 32 30 C 29 28 25 27 24 29 C 26 32 29 31 32 30" fill={green} opacity={0.8} />
          <path d="M 32 30 C 35 28 39 27 40 29 C 38 32 35 31 32 30" fill={green} opacity={0.8} />
          {stage === 4 && !fern && <ellipse cx="32" cy="24" rx="3.5" ry="5" fill={green} opacity={0.6} />}
        </>
      )}
      {stage >= 5 && (
        // Neck that carries the stem up into the flower head
        <path d={species === "fern" ? "M32 28 L32 24" : "M32 29 C 32 25 32 22 32 17"} stroke={green} strokeWidth={2.5} strokeLinecap="round" />
      )}
      {stage >= 5 && (
        <g className={animated ? "animate-bloom-open" : undefined} style={{ transformOrigin: "32px 14px" }}>
          <Bloom species={species} bloom={bloom} green={green} />
        </g>
      )}
    </>
  );
}

function Bloom({ species, bloom, green }: { species: string; bloom: string; green: string }) {
  switch (species) {
    case "fern":
      // A crown of curled fronds instead of a flower
      return (
        <>
          <path d="M32 28 C 30 20 34 14 30 9 C 27 12 28 16 31 17" stroke={green} strokeWidth="2" strokeLinecap="round" fill="none" />
          <path d="M32 28 C 24 22 20 16 14 16 C 15 20 20 21 23 20" stroke={green} strokeWidth="2" strokeLinecap="round" fill="none" />
          <path d="M32 28 C 40 22 44 16 50 16 C 49 20 44 21 41 20" stroke={green} strokeWidth="2" strokeLinecap="round" fill="none" />
        </>
      );
    case "tulip":
      return (
        <>
          <path d="M25 20 C 24 10 28 6 32 4 C 36 6 40 10 39 20 C 36 23 28 23 25 20 Z" fill={bloom} />
          <path d="M32 4 C 30 10 30 16 32 22 C 34 16 34 10 32 4 Z" fill="#000" opacity={0.12} />
          <path d="M25 20 C 22 14 23 9 26 7 C 28 12 29 17 29 22 Z" fill={bloom} opacity={0.85} />
        </>
      );
    case "sunflower":
      return (
        <>
          {Array.from({ length: 12 }).map((_, i) => (
            <ellipse key={i} cx="32" cy="6" rx="2.4" ry="5" fill={bloom} transform={`rotate(${i * 30} 32 14)`} />
          ))}
          <circle cx="32" cy="14" r="5" fill="#78350f" />
          <circle cx="32" cy="14" r="3" fill="#92400e" />
        </>
      );
    case "lotus":
      return (
        <>
          <path d="M32 20 C 22 18 18 12 18 8 C 24 9 29 13 32 20 Z" fill={bloom} opacity={0.75} />
          <path d="M32 20 C 42 18 46 12 46 8 C 40 9 35 13 32 20 Z" fill={bloom} opacity={0.75} />
          <path d="M32 20 C 26 14 26 8 32 2 C 38 8 38 14 32 20 Z" fill={bloom} />
          <path d="M32 20 C 27 16 23 12 24 6 C 29 9 31 14 32 20 Z" fill={bloom} opacity={0.9} />
          <path d="M32 20 C 37 16 41 12 40 6 C 35 9 33 14 32 20 Z" fill={bloom} opacity={0.9} />
        </>
      );
    case "cherry":
      return (
        <>
          {[0, 72, 144, 216, 288].map((r) => (
            <path key={r} d="M32 13 C 26 7 28 1 31 3 L32 4.5 L33 3 C 36 1 38 7 32 13 Z" fill={bloom} stroke="#f472b6" strokeWidth="0.6" transform={`rotate(${r} 32 13)`} />
          ))}
          <circle cx="32" cy="13" r="2.4" fill="#be185d" />
          <circle cx="19" cy="31" r="2.5" fill={bloom} opacity={0.9} />
          <circle cx="45" cy="35" r="2.2" fill={bloom} opacity={0.9} />
          <circle cx="22" cy="43" r="2" fill={bloom} opacity={0.8} />
        </>
      );
    default:
      return (
        <>
          <circle cx="32" cy="13" r="4.5" fill={bloom} opacity={0.85} />
          <circle cx="27" cy="16" r="4" fill={bloom} opacity={0.7} />
          <circle cx="37" cy="16" r="4" fill={bloom} opacity={0.7} />
          <circle cx="28" cy="10" r="3.5" fill={bloom} opacity={0.7} />
          <circle cx="36" cy="10" r="3.5" fill={bloom} opacity={0.7} />
          <circle cx="32" cy="13" r="2.5" fill={bloom} />
        </>
      );
  }
}

function Cactus({ stage, green, bloom, animated }: { stage: number; green: string; bloom: string; animated: boolean }) {
  if (stage < 1) return null;
  const heights = [0, 12, 22, 32, 42, 48];
  const h = heights[stage];
  const top = 72 - h;
  return (
    <>
      <rect x="25" y={top} width="14" height={h + 2} rx="7" fill={green} />
      <path d={`M32 ${top + 4} V 72`} stroke="#000" strokeOpacity={0.12} strokeWidth="1.5" />
      {stage >= 3 && (
        <>
          <path d={`M25 ${top + 22} H 19 a4 4 0 0 1 -4 -4 V ${top + 12}`} stroke={green} strokeWidth="7" strokeLinecap="round" fill="none" />
        </>
      )}
      {stage >= 4 && (
        <path d={`M39 ${top + 28} H 45 a4 4 0 0 0 4 -4 V ${top + 16}`} stroke={green} strokeWidth="7" strokeLinecap="round" fill="none" />
      )}
      {Array.from({ length: Math.max(1, Math.floor(h / 8)) }).map((_, i) => (
        <g key={i} stroke="#fff" strokeOpacity={0.5} strokeWidth="0.8">
          <path d={`M24 ${top + 6 + i * 8} l-2 -1`} />
          <path d={`M40 ${top + 9 + i * 8} l2 -1`} />
        </g>
      ))}
      {stage >= 5 && (
        <g className={animated ? "animate-bloom-open" : undefined} style={{ transformOrigin: `32px ${top}px` }}>
          {[0, 60, 120, 180, 240, 300].map((r) => (
            <ellipse key={r} cx="32" cy={top - 4} rx="2" ry="4" fill={bloom} transform={`rotate(${r} 32 ${top})`} />
          ))}
          <circle cx="32" cy={top} r="2" fill="#fde68a" />
        </g>
      )}
    </>
  );
}

export function getGrowthLabel(streak: number): string {
  if (streak <= 0) return "Seed";
  if (streak <= 3) return "Sprout";
  if (streak <= 7) return "Seedling";
  if (streak <= 14) return "Growing";
  if (streak <= 29) return "Mature";
  return "In Bloom";
}
