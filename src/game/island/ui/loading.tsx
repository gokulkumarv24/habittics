import { Skeleton } from "@/components/ui/skeleton";

/** Same footprint as the island, so nothing jumps when it appears. */
export function IslandLoading() {
  return <Skeleton className="w-full rounded-3xl h-[calc(100dvh-13rem)] lg:h-[calc(100dvh-8rem)] min-h-[440px]" />;
}

export function IslandError({ onRetry }: { onRetry: () => void }) {
  return (
    <div className="rounded-3xl border p-10 text-center" role="alert">
      <h1 className="text-lg font-semibold">Your island couldn&apos;t load</h1>
      <p className="text-sm text-muted-foreground mt-1">Check your connection and try again. Your habits are safe.</p>
      <button type="button" onClick={onRetry} className="mt-4 h-10 px-4 rounded-xl bg-primary text-primary-foreground text-sm font-semibold">Try again</button>
    </div>
  );
}
