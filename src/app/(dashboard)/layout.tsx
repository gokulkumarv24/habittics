"use client";

import { useEffect, useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import { trpc } from "@/lib/trpc";
import { localDateKey } from "@/lib/dates";
import { Toaster } from "sonner";
import { Sidebar } from "@/components/layout/sidebar";
import { Header } from "@/components/layout/header";
import { BottomNav } from "@/components/layout/bottom-nav";
import { CommandPalette } from "@/components/layout/command-palette";
import { PullToRefresh } from "@/components/layout/pull-to-refresh";
import { ReminderScheduler } from "@/components/providers/reminder-scheduler";
import { PwaProvider } from "@/components/pwa/pwa-provider";
import { FocusTicker } from "@/components/focus/focus-ticker";
import { LevelWatcher } from "@/components/garden/level-watcher";
import { BadgeWatcher } from "@/components/character/badge-watcher";
import { QuickAddDialog } from "@/components/tasks/quick-add-dialog";
import { PageSkeleton } from "@/components/ui/skeleton";

export default function DashboardLayout({ children }: { children: React.ReactNode }) {
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [collapsed, setCollapsed] = useState(false);
  // The app shell renders client-only: cached data restored from the device
  // would otherwise differ from the server HTML and cause a hydration mismatch.
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);

  // First-run: brand-new accounts (no habits, no tasks, never onboarded) go to /welcome.
  const router = useRouter();
  const pathname = usePathname();
  const settingsQ = trpc.user.getSettings.useQuery();
  const habitsQ = trpc.habit.getAll.useQuery({ dateKey: localDateKey() });
  const tasksQ = trpc.task.list.useQuery();
  // Only trust data fetched after mount — the device cache may predate onboarding.
  const fresh = settingsQ.isFetchedAfterMount && habitsQ.isFetchedAfterMount && tasksQ.isFetchedAfterMount;
  useEffect(() => {
    if (pathname !== "/dashboard" || !fresh) return;
    const s = settingsQ.data, h = habitsQ.data, t = tasksQ.data;
    if (s && h && t && !s.onboardedAt && h.length === 0 && t.length === 0) router.replace("/welcome");
  }, [pathname, fresh, settingsQ.data, habitsQ.data, tasksQ.data, router]);

  // Remember the desktop rail preference; "[" toggles it.
  useEffect(() => {
    setCollapsed(localStorage.getItem("habitflow:sidebar-collapsed") === "1");
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null;
      if (t && (t.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(t.tagName))) return;
      if (e.key === "[" && !e.metaKey && !e.ctrlKey) {
        setCollapsed((c) => {
          localStorage.setItem("habitflow:sidebar-collapsed", c ? "0" : "1");
          return !c;
        });
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);
  const toggleCollapsed = () =>
    setCollapsed((c) => {
      localStorage.setItem("habitflow:sidebar-collapsed", c ? "0" : "1");
      return !c;
    });

  if (!mounted) {
    return (
      <div className="flex min-h-screen" aria-busy="true">
        <div className="hidden lg:block w-64 shrink-0 glass-sidebar" />
        <div className="flex-1 p-4 lg:p-8">
          <div className="mx-auto w-full max-w-[1440px]">
            <PageSkeleton />
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="flex min-h-screen">
      <Sidebar open={sidebarOpen} onClose={() => setSidebarOpen(false)} collapsed={collapsed} onToggleCollapsed={toggleCollapsed} />
      <div className="flex-1 flex flex-col min-w-0">
        <Header onMenuClick={() => setSidebarOpen(true)} />
        <main className="flex-1 p-4 lg:p-8 pb-32 lg:pb-10 overflow-x-hidden pl-[max(1rem,env(safe-area-inset-left))] pr-[max(1rem,env(safe-area-inset-right))] lg:pl-8 lg:pr-8">
          <div className="mx-auto w-full max-w-[1440px]">{children}</div>
        </main>
      </div>
      <BottomNav />
      <Toaster position="top-center" richColors closeButton offset="calc(env(safe-area-inset-top) + 12px)" />
      <CommandPalette />
      <QuickAddDialog />
      <PullToRefresh />
      <FocusTicker />
      <LevelWatcher />
      <BadgeWatcher />
      <ReminderScheduler />
      <PwaProvider />
    </div>
  );
}
