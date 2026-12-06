import { cn } from "@/lib/format";

export function Skeleton({ className }: { className?: string }) {
  return (
    <div
      className={cn("animate-pulse rounded-md bg-slate-200/80 dark:bg-zinc-800", className)}
      aria-hidden="true"
    />
  );
}
