"use client";

import * as Dialog from "@radix-ui/react-dialog";
import { X } from "lucide-react";
import { cn } from "@/lib/utils";

/** Bottom sheet on mobile, centered dialog on desktop. */
export function Sheet({
  open,
  onOpenChange,
  title,
  description,
  children,
  className,
}: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  title: string;
  description?: string;
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <Dialog.Root open={open} onOpenChange={onOpenChange}>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-[80] bg-black/40 backdrop-blur-sm animate-fade-in" />
        <Dialog.Content
          className={cn(
            "fixed z-[81] bg-card border shadow-float outline-none",
            "inset-x-0 bottom-0 rounded-t-3xl max-h-[88vh] overflow-y-auto pb-[max(1rem,env(safe-area-inset-bottom))] animate-slide-up",
            "sm:inset-auto sm:left-1/2 sm:top-[10vh] sm:-translate-x-1/2 sm:w-[calc(100%-2rem)] sm:max-w-lg sm:rounded-2xl sm:pb-0 sm:animate-scale-in",
            className
          )}
        >
          <div className="sm:hidden mx-auto mt-2.5 w-10 h-1 rounded-full bg-muted" />
          <div className="flex items-start justify-between gap-3 px-5 pt-4 pb-2">
            <div>
              <Dialog.Title className="text-base font-semibold">{title}</Dialog.Title>
              {description ? (
                <Dialog.Description className="text-xs text-muted-foreground mt-0.5">{description}</Dialog.Description>
              ) : (
                <Dialog.Description className="sr-only">{title}</Dialog.Description>
              )}
            </div>
            <Dialog.Close className="p-1.5 rounded-lg text-muted-foreground hover:bg-accent" aria-label="Close">
              <X className="w-4 h-4" />
            </Dialog.Close>
          </div>
          <div className="px-5 pb-5">{children}</div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
