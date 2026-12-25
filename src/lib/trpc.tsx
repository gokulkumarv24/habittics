"use client";

import { QueryClient } from "@tanstack/react-query";
import { PersistQueryClientProvider } from "@tanstack/react-query-persist-client";
import { createSyncStoragePersister } from "@tanstack/query-sync-storage-persister";
import { httpBatchLink } from "@trpc/client";
import { createTRPCReact } from "@trpc/react-query";
import { useState } from "react";
import superjson from "superjson";
import type { AppRouter } from "@/server/trpc/router";

export const trpc = createTRPCReact<AppRouter>();

const CACHE_KEY = "habitflow:query-cache";
/** Bump when cached data shapes change so stale caches are discarded. */
const CACHE_BUSTER = "v10";

/** Call on sign-out so the next account on this device starts clean. */
export function clearPersistedCache() {
  try {
    localStorage.removeItem(CACHE_KEY);
  } catch {
    /* ignore */
  }
}

const noopStorage = {
  getItem: () => null,
  setItem: () => {},
  removeItem: () => {},
};

export function TRPCProvider({ children }: { children: React.ReactNode }) {
  const [queryClient] = useState(
    () =>
      new QueryClient({
        defaultOptions: {
          queries: {
            staleTime: 5 * 1000,
            gcTime: 24 * 60 * 60 * 1000, // keep long enough to persist & show offline
            refetchOnWindowFocus: false,
            networkMode: "offlineFirst",
            retry: (count, err) =>
              count < 2 && (err as { data?: { code?: string } })?.data?.code !== "UNAUTHORIZED",
          },
        },
      })
  );

  const [persister] = useState(() =>
    createSyncStoragePersister({
      storage: typeof window !== "undefined" ? window.localStorage : noopStorage,
      key: CACHE_KEY,
      serialize: (data) => superjson.stringify(data),
      deserialize: (data) => superjson.parse(data),
      throttleTime: 1500,
    })
  );

  const [trpcClient] = useState(() =>
    trpc.createClient({
      links: [httpBatchLink({ url: "/api/trpc", transformer: superjson })],
    })
  );

  return (
    <trpc.Provider client={trpcClient} queryClient={queryClient}>
      <PersistQueryClientProvider
        client={queryClient}
        persistOptions={{
          persister,
          maxAge: 7 * 24 * 60 * 60 * 1000,
          buster: CACHE_BUSTER,
          dehydrateOptions: {
            // Never persist the (potentially large) data export.
            shouldDehydrateQuery: (q) =>
              q.state.status === "success" && !JSON.stringify(q.queryKey).includes("exportData"),
          },
        }}
      >
        {children}
      </PersistQueryClientProvider>
    </trpc.Provider>
  );
}
