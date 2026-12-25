import { Skeleton } from "@/components/ui/skeleton";

/** Same footprint as the island, so nothing jumps when it appears. */
export function IslandLoading() {
  return <Skeleton className="w-full rounded-3xl h-[calc(100dvh-13rem)] lg:h-[calc(100dvh-8rem)] min-h-[440px]" />;
}
