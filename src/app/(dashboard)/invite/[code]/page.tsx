"use client";

import { useParams, useRouter } from "next/navigation";
import Link from "next/link";
import { toast } from "sonner";
import { trpc } from "@/lib/trpc";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Plant } from "@/components/garden/plant";
import { celebrate } from "@/lib/celebrate";
import { Skeleton } from "@/components/ui/skeleton";

export default function InvitePage() {
  const { code } = useParams<{ code: string }>();
  const router = useRouter();
  const { data, isLoading } = trpc.partner.preview.useQuery({ code });
  const accept = trpc.partner.accept.useMutation({
    onSuccess: () => {
      void celebrate("big");
      toast.success("You're now accountability partners 🌱");
      router.push("/partners");
    },
    onError: (e) => toast.error(e.message),
  });

  return (
    <div className="max-w-md mx-auto pt-8">
      <Card className="overflow-hidden">
        <CardContent className="p-8 text-center">
          <div className="flex justify-center -space-x-3 mb-4">
            <div className="w-14 h-16"><Plant streak={12} species="tulip" /></div>
            <div className="w-14 h-16"><Plant streak={20} species="sunflower" phaseOffset={0.6} /></div>
          </div>
          {isLoading ? (
            <Skeleton className="h-16" />
          ) : data?.status === "open" ? (
            <>
              <h1 className="text-xl font-bold">{data.inviter.name ?? "A friend"} invited you</h1>
              <p className="text-sm text-muted-foreground mt-2">
                Become accountability partners: see each other&apos;s daily progress and streaks, and send a nudge when it counts.
                Your journal, mood and notes stay private.
              </p>
              <Button className="mt-6 w-full rounded-xl h-11 btn-glow" disabled={accept.isPending} onClick={() => accept.mutate({ code })}>
                {accept.isPending ? "Joining…" : "Accept invite"}
              </Button>
            </>
          ) : (
            <>
              <h1 className="text-xl font-bold">
                {data?.status === "own" ? "That's your own invite" : data?.status === "joined" ? "You're already partners" : "Invite unavailable"}
              </h1>
              <p className="text-sm text-muted-foreground mt-2">
                {data?.status === "own"
                  ? "Share this link with a friend so they can accept it."
                  : data?.status === "joined"
                  ? "Head to your partners page to see how they're doing."
                  : "This invite link is invalid or was already used."}
              </p>
              <Link href="/partners"><Button variant="outline" className="mt-6 rounded-xl">Go to partners</Button></Link>
            </>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
