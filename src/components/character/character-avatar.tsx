"use client";

import { cn } from "@/lib/utils";
import { getArchetype, type ArchetypeId } from "@/lib/characters";

interface Props {
  archetype: ArchetypeId | string;
  stage: number; // 0 Novice … 4 Master
  pct?: number; // progress within the stage (egg cracks as it nears hatching)
  className?: string;
  animated?: boolean;
  locked?: boolean;
}

/**
 * Original, parametric character art. Each archetype is a round creature whose
 * look evolves: egg → hatchling → gear → full kit → Master (cape, crown, aura).
 */
export function CharacterAvatar({ archetype, stage, pct = 0, className, animated = true, locked = false }: Props) {
  const a = getArchetype(archetype);
  const color = locked ? "#94a3b8" : a?.color ?? "#16a34a";
  const light = locked ? "#e2e8f0" : a?.accent ?? "#bbf7d0";
  const id = `${archetype}-${stage}`;

  return (
    <div className={cn("relative inline-flex", animated && stage > 0 && !locked && "animate-float", className)}>
      <svg viewBox="0 0 120 120" className="w-full h-full overflow-visible" aria-hidden="true">
        <defs>
          <radialGradient id={`body-${id}`} cx="0.35" cy="0.3" r="0.8">
            <stop offset="0" stopColor="#ffffff" stopOpacity="0.9" />
            <stop offset="0.35" stopColor={light} />
            <stop offset="1" stopColor={color} />
          </radialGradient>
          <radialGradient id={`aura-${id}`} cx="0.5" cy="0.5" r="0.5">
            <stop offset="0.55" stopColor={color} stopOpacity="0" />
            <stop offset="0.8" stopColor={color} stopOpacity="0.28" />
            <stop offset="1" stopColor={color} stopOpacity="0" />
          </radialGradient>
        </defs>

        {/* ground shadow */}
        <ellipse cx="60" cy="108" rx={stage === 0 ? 20 : 26} ry="5" fill="#000" opacity="0.1" />

        {/* Master aura + sparkles */}
        {stage >= 4 && !locked && (
          <>
            <circle cx="60" cy="62" r="58" fill={`url(#aura-${id})`} className={animated ? "animate-pulse-slow" : undefined} />
            {[[18, 30], [100, 26], [14, 78], [104, 74]].map(([x, y], i) => (
              <path key={i} d={`M${x} ${y - 5} L${x + 1.5} ${y - 1.5} L${x + 5} ${y} L${x + 1.5} ${y + 1.5} L${x} ${y + 5} L${x - 1.5} ${y + 1.5} L${x - 5} ${y} L${x - 1.5} ${y - 1.5} Z`} fill="#fbbf24" opacity="0.9" className={animated ? "animate-pulse" : undefined} style={{ animationDelay: `${i * 0.4}s` }} />
            ))}
          </>
        )}

        {stage === 0 ? (
          <Egg color={color} light={light} id={id} pct={pct} />
        ) : (
          <>
            {/* cape (Master) */}
            {stage >= 4 && <path d="M34 62 Q60 50 86 62 L96 104 Q60 96 24 104 Z" fill={color} opacity="0.85" />}
            {/* feet */}
            {stage >= 3 && (
              <>
                <ellipse cx="46" cy="104" rx="9" ry="5" fill={color} />
                <ellipse cx="74" cy="104" rx="9" ry="5" fill={color} />
              </>
            )}
            {/* body */}
            <ellipse cx="60" cy={stage === 1 ? 74 : 68} rx={stage === 1 ? 26 : 30} ry={stage === 1 ? 28 : 34} fill={`url(#body-${id})`} stroke={color} strokeWidth="2" />
            {/* belly */}
            <ellipse cx="60" cy={stage === 1 ? 82 : 78} rx={stage === 1 ? 14 : 17} ry={stage === 1 ? 12 : 15} fill="#fff" opacity="0.45" />
            {/* arms */}
            {stage >= 2 && (
              <>
                <path d="M31 70 Q22 76 26 86" stroke={color} strokeWidth="6" strokeLinecap="round" fill="none" />
                <path d="M89 70 Q98 76 94 86" stroke={color} strokeWidth="6" strokeLinecap="round" fill="none" />
              </>
            )}
            <Face archetype={a?.id} stage={stage} />
            {stage >= 2 && <Gear archetype={a?.id} stage={stage} color={color} light={light} />}
            {/* crown (Master) */}
            {stage >= 4 && (
              <g transform="translate(0 -2)">
                <path d="M46 30 L50 18 L56 26 L60 14 L64 26 L70 18 L74 30 Z" fill="#fbbf24" stroke="#d97706" strokeWidth="1.5" strokeLinejoin="round" />
                <circle cx="60" cy="24" r="2.2" fill="#ef4444" />
              </g>
            )}
          </>
        )}
        {locked && <text x="60" y="72" textAnchor="middle" fontSize="22" fill="#64748b">?</text>}
      </svg>
    </div>
  );
}

function Egg({ color, light, id, pct }: { color: string; light: string; id: string; pct: number }) {
  return (
    <g className="animate-sway" style={{ transformOrigin: "60px 106px" }}>
      <path d="M60 30 C80 30 90 60 90 78 C90 96 77 106 60 106 C43 106 30 96 30 78 C30 60 40 30 60 30 Z" fill={`url(#body-${id})`} stroke={color} strokeWidth="2" />
      {/* speckles */}
      <circle cx="50" cy="60" r="3" fill={color} opacity="0.35" />
      <circle cx="70" cy="70" r="4" fill={color} opacity="0.3" />
      <circle cx="56" cy="88" r="2.5" fill={color} opacity="0.35" />
      <circle cx="73" cy="52" r="2" fill={light} opacity="0.8" />
      {/* crack grows as it nears hatching */}
      {pct >= 35 && <path d="M44 66 L52 72 L58 64 L64 74 L72 66" stroke={color} strokeWidth="2" fill="none" strokeLinecap="round" strokeLinejoin="round" opacity={pct >= 70 ? 1 : 0.6} />}
      {pct >= 70 && <path d="M58 64 L56 56 M64 74 L66 82" stroke={color} strokeWidth="1.6" strokeLinecap="round" />}
    </g>
  );
}

function Face({ archetype, stage }: { archetype?: ArchetypeId; stage: number }) {
  const y = stage === 1 ? 66 : 58;
  const calm = archetype === "sage";
  return (
    <g>
      {calm ? (
        <>
          <path d={`M47 ${y} Q51 ${y + 3} 55 ${y}`} stroke="#1f2937" strokeWidth="2.2" fill="none" strokeLinecap="round" />
          <path d={`M65 ${y} Q69 ${y + 3} 73 ${y}`} stroke="#1f2937" strokeWidth="2.2" fill="none" strokeLinecap="round" />
        </>
      ) : (
        <>
          <ellipse cx="51" cy={y} rx="3.6" ry="4.4" fill="#1f2937" />
          <ellipse cx="69" cy={y} rx="3.6" ry="4.4" fill="#1f2937" />
          <circle cx="52.2" cy={y - 1.6} r="1.3" fill="#fff" />
          <circle cx="70.2" cy={y - 1.6} r="1.3" fill="#fff" />
        </>
      )}
      <ellipse cx="44" cy={y + 7} rx="4" ry="2.4" fill="#fb7185" opacity="0.5" />
      <ellipse cx="76" cy={y + 7} rx="4" ry="2.4" fill="#fb7185" opacity="0.5" />
      <path d={`M55 ${y + 8} Q60 ${y + 12} 65 ${y + 8}`} stroke="#1f2937" strokeWidth="2" fill="none" strokeLinecap="round" />
    </g>
  );
}

/** Signature gear per archetype; held item appears from stage 3. */
function Gear({ archetype, stage, color, light }: { archetype?: ArchetypeId; stage: number; color: string; light: string }) {
  const held = stage >= 3;
  switch (archetype) {
    case "athlete":
      return (
        <g>
          <rect x="32" y="42" width="56" height="7" rx="3.5" fill="#fff" stroke={color} strokeWidth="1.5" />
          <path d="M86 45 L96 40 M86 46 L95 50" stroke="#fff" strokeWidth="3" strokeLinecap="round" />
          {held && (
            <g transform="translate(88 82) rotate(-20)">
              <rect x="-2" y="-12" width="4" height="24" rx="2" fill="#475569" />
              <rect x="-7" y="-15" width="14" height="6" rx="2" fill="#334155" />
              <rect x="-7" y="9" width="14" height="6" rx="2" fill="#334155" />
            </g>
          )}
        </g>
      );
    case "scholar":
      return (
        <g>
          <circle cx="51" cy="58" r="8" fill="none" stroke="#334155" strokeWidth="2" />
          <circle cx="69" cy="58" r="8" fill="none" stroke="#334155" strokeWidth="2" />
          <path d="M59 58 L61 58" stroke="#334155" strokeWidth="2" />
          <path d="M40 34 L60 26 L80 34 L60 42 Z" fill="#1e293b" />
          <path d="M76 36 L80 46" stroke="#fbbf24" strokeWidth="2" />
          {held && (
            <g transform="translate(18 78) rotate(-12)">
              <rect width="18" height="14" rx="1.5" fill={color} />
              <rect x="2" y="2" width="14" height="10" fill="#fff" opacity="0.85" />
              <path d="M9 2 V12" stroke={color} strokeWidth="1.2" />
            </g>
          )}
        </g>
      );
    case "creator":
      return (
        <g>
          <path d="M38 38 Q60 20 84 36 Q74 42 60 40 Q46 40 38 38 Z" fill="#7c3aed" />
          <circle cx="62" cy="26" r="3" fill="#7c3aed" />
          {held && (
            <g transform="translate(92 70) rotate(25)">
              <rect x="-1.5" y="0" width="3" height="24" rx="1.5" fill="#92400e" />
              <path d="M-3 -6 Q0 -12 3 -6 L2 2 L-2 2 Z" fill={color} />
            </g>
          )}
          {held && <circle cx="98" cy="58" r="3" fill="#ec4899" opacity="0.8" />}
        </g>
      );
    case "sage":
      return (
        <g>
          <path d="M60 28 C54 32 54 38 60 40 C66 38 66 32 60 28 Z" fill="#a3e635" />
          <path d="M60 40 C52 36 46 38 46 38 C50 44 56 44 60 40 Z M60 40 C68 36 74 38 74 38 C70 44 64 44 60 40 Z" fill="#84cc16" />
          {held && <circle cx="96" cy="56" r="7" fill={light} stroke={color} strokeWidth="1.5" className="animate-pulse-slow" />}
        </g>
      );
    case "builder":
      return (
        <g>
          <path d="M34 42 Q34 24 60 24 Q86 24 86 42 Z" fill="#facc15" stroke="#ca8a04" strokeWidth="1.5" />
          <rect x="30" y="40" width="60" height="5" rx="2.5" fill="#eab308" />
          <rect x="57" y="24" width="6" height="16" fill="#fde047" />
          {held && (
            <g transform="translate(92 74) rotate(30)">
              <rect x="-2" y="0" width="4" height="22" rx="2" fill="#78350f" />
              <rect x="-8" y="-6" width="16" height="7" rx="1.5" fill="#64748b" />
            </g>
          )}
        </g>
      );
    case "guardian":
      return (
        <g>
          <path d="M38 40 Q38 24 60 22 Q82 24 82 40 Z" fill="#94a3b8" stroke="#475569" strokeWidth="1.5" />
          <path d="M60 22 Q64 12 72 10 Q66 18 64 24" fill={color} />
          {held && (
            <g transform="translate(14 68)">
              <path d="M0 0 L14 -4 L28 0 L28 12 Q28 24 14 30 Q0 24 0 12 Z" fill={color} stroke="#0f766e" strokeWidth="1.5" />
              <path d="M14 4 L14 24 M6 12 L22 12" stroke="#fff" strokeWidth="2.5" strokeLinecap="round" />
            </g>
          )}
        </g>
      );
    case "connector":
      return (
        <g>
          <path d="M60 34 L60 22" stroke={color} strokeWidth="2" />
          <path d="M60 22 C56 16 50 20 54 24 L60 29 L66 24 C70 20 64 16 60 22 Z" fill="#f43f5e" />
          {held && <path d="M96 70 C92 63 84 67 88 72 L96 80 L104 72 C108 67 100 63 96 70 Z" fill="#f43f5e" className="animate-pulse-slow" />}
        </g>
      );
    default:
      return null;
  }
}
