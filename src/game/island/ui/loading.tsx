import { Skeleton } from "@/components/ui/skeleton";

/**
 * Size of the island on the page. On phones it runs edge to edge, from the header
 * down to the navigation bar; on larger screens it is a card.
 */
export const ISLAND_FRAME =
  "relative -mx-4 -mt-4 w-[calc(100%+2rem)] h-[calc(100dvh-3.5rem-env(safe-area-inset-top))] -mb-32 min-h-[440px] lg:m-0 lg:w-full lg:border lg:rounded-3xl lg:h-[calc(100dvh-8rem)]";

/** Same footprint as the island, so nothing jumps when it appears. */
export function IslandLoading() {
  return <Skeleton className={`${ISLAND_FRAME} rounded-none`} />;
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
