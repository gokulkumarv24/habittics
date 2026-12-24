"use client";

import dynamic from "next/dynamic";
import Link from "next/link";
import { useEffect, useState } from "react";
import { Skeleton } from "@/components/ui/skeleton";

const Loading = () => <Skeleton className="w-full rounded-3xl h-[calc(100dvh-13rem)] lg:h-[calc(100dvh-8rem)] min-h-[440px]" />;

// three.js is large and needs the browser: load it only when this page opens.
const IslandGame = dynamic(() => import("@/game/island/island-game"), { ssr: false, loading: Loading });

export default function IslandPage() {
  const [supported, setSupported] = useState<boolean | null>(null);
  useEffect(() => {
    try {
      setSupported(!!document.createElement("canvas").getContext("webgl2"));
    } catch {
      setSupported(false);
    }
  }, []);
  if (supported === null) return <Loading />;
  if (!supported) {
    return (
      <div className="rounded-3xl border p-10 text-center">
        <h1 className="text-lg font-semibold">Your browser can&apos;t show the 3D island</h1>
        <p className="text-sm text-muted-foreground mt-1">Turn on hardware acceleration, or keep tending your habits in the garden.</p>
        <Link href="/dashboard" className="inline-block mt-4 text-sm font-medium text-primary hover:underline">Open the garden</Link>
      </div>
    );
  }
  return <IslandGame />;
}
