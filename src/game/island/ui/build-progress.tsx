import { Check, Hammer } from "lucide-react";
import { buildName } from "@/lib/island-build";

export interface BuildInfo {
  kind: string;
  target: number;
  pieces: number;
  mine: number;
  theirs: number;
  completed: boolean;
}

/** Progress of a project shared with one partner. */
export function BuildProgress({ build, partner }: { build: BuildInfo; partner: string }) {
  return (
    <div className="text-xs">
      <p className="font-semibold flex items-center gap-1.5">{build.completed ? <Check className="w-3.5 h-3.5 text-primary" /> : <Hammer className="w-3.5 h-3.5" />} {buildName(build.kind)} with {partner}</p>
      <div className="my-1.5 h-1.5 rounded-full bg-muted overflow-hidden" role="progressbar" aria-valuenow={build.pieces} aria-valuemin={0} aria-valuemax={build.target} aria-label={buildName(build.kind)}>
        <div className="h-full bg-primary" style={{ width: `${(build.pieces / build.target) * 100}%` }} />
      </div>
      <p className="text-muted-foreground">
        {build.completed ? "Finished. The next project starts on Monday." : `${build.pieces}/${build.target} pieces · you ${build.mine}, ${partner} ${build.theirs}`}
      </p>
    </div>
  );
}
