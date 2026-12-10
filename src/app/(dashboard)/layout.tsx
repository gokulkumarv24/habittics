"use client";

import { useState } from "react";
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

export default function DashboardLayout({ children }: { children: React.ReactNode }) {
  const [sidebarOpen, setSidebarOpen] = useState(false);

  return (
    <div className="flex min-h-screen">
      <Sidebar open={sidebarOpen} onClose={() => setSidebarOpen(false)} />
      <div className="flex-1 flex flex-col min-w-0">
        <Header onMenuClick={() => setSidebarOpen(true)} />
        <main className="flex-1 p-4 lg:p-6 pb-28 lg:pb-6 overflow-x-hidden pl-[max(1rem,env(safe-area-inset-left))] pr-[max(1rem,env(safe-area-inset-right))]">
          {children}
        </main>
      </div>
      <BottomNav />
      <Toaster position="top-center" richColors closeButton offset="calc(env(safe-area-inset-top) + 12px)" />
      <CommandPalette />
      <PullToRefresh />
      <FocusTicker />
      <LevelWatcher />
      <ReminderScheduler />
      <PwaProvider />
    </div>
  );
}
