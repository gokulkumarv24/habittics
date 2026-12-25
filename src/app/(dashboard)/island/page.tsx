"use client";

import dynamic from "next/dynamic";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Suspense, useEffect, useState } from "react";
import { IslandLoading as Loading } from "@/game/island/ui/loading";

// three.js is large and needs the browser: load it only when this page opens.
const IslandGame = dynamic(() => import("@/game/island/island-game"), { ssr: false, loading: Loading });

const PartnerIsland = dynamic(() => import("@/game/island/partner-island"), { ssr: false, loading: Loading });

export default function IslandPage() {
  return (
    <Suspense fallback={<Loading />}>
      <Island />
    </Suspense>
  );
}

function Island() {
  const partner = useSearchParams().get("partner");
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
  return partner ? <PartnerIsland key={partner} id={partner} /> : <IslandGame />;
}
