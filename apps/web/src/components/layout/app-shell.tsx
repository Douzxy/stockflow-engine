"use client";

import { useQuery } from "@tanstack/react-query";
import {
  Activity,
  AlertTriangle,
  Boxes,
  LayoutDashboard,
  LogOut,
  Menu,
  Moon,
  ShoppingCart,
  Sun,
  Warehouse as WarehouseIcon,
  X,
} from "lucide-react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useState, type ReactNode } from "react";
import { useTheme } from "@/app/providers";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { useAuth } from "@/contexts/auth-context";
import { analyticsApi } from "@/lib/api/analytics-api";
import { orderApi } from "@/lib/api/order-api";
import { cn } from "@/lib/format";

const NAV_ITEMS = [
  { href: "/", label: "Command Center", icon: LayoutDashboard },
  { href: "/inventory", label: "Inventory & Cache", icon: Boxes },
  { href: "/warehouses", label: "Warehouses & Transfers", icon: WarehouseIcon },
  { href: "/orders", label: "Orders & Idempotency", icon: ShoppingCart },
  { href: "/analytics", label: "Demand & Anomalies", icon: Activity },
  { href: "/alerts", label: "Alerts & Reports", icon: AlertTriangle },
] as const;

export function AppShell({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const { user, token, isLoading, logout } = useAuth();
  const { theme, toggleTheme } = useTheme();
  const [mobileOpen, setMobileOpen] = useState(false);

  useEffect(() => {
    if (!isLoading && !token) {
      router.replace("/login");
    }
  }, [isLoading, token, router]);

  const goReady = useQuery({
    queryKey: ["readyz", "go"],
    queryFn: () => orderApi.readyz(),
    enabled: Boolean(token),
    refetchInterval: 30_000,
    retry: false,
  });

  const pyReady = useQuery({
    queryKey: ["readyz", "py"],
    queryFn: () => analyticsApi.readyz(),
    enabled: Boolean(token),
    refetchInterval: 30_000,
    retry: false,
  });

  if (isLoading || (!token && !user)) {
    return (
      <div className="min-h-screen bg-[var(--bg-canvas)] p-6">
        <div className="mx-auto max-w-6xl space-y-4">
          <Skeleton className="h-10 w-56" />
          <div className="grid grid-cols-1 gap-4 md:grid-cols-4">
            <Skeleton className="h-24" />
            <Skeleton className="h-24" />
            <Skeleton className="h-24" />
            <Skeleton className="h-24" />
          </div>
          <Skeleton className="h-64 w-full" />
        </div>
      </div>
    );
  }

  const sidebarContent = (
    <div className="flex h-full flex-col justify-between">
      <div>
        <div className="flex h-14 items-center justify-between border-b border-[var(--border-subtle)] px-4">
          <Link href="/" className="flex items-center gap-2 font-semibold text-sm tracking-tight">
            <span className="inline-flex h-6 w-6 items-center justify-center rounded bg-indigo-600 text-xs font-mono-tabular text-white">
              SF
            </span>
            <span>StockFlow Console</span>
          </Link>
          <button
            type="button"
            onClick={() => setMobileOpen(false)}
            aria-label="Close navigation menu"
            className="rounded p-1 text-[var(--text-secondary)] hover:bg-[var(--bg-muted)] lg:hidden cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <nav className="space-y-0.5 p-3" aria-label="Main navigation">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = pathname === item.href;
            return (
              <Link
                key={item.href}
                href={item.href}
                onClick={() => setMobileOpen(false)}
                className={cn(
                  "flex items-center gap-2.5 rounded-md px-3 py-2 text-sm font-medium transition-colors duration-150",
                  active
                    ? "bg-indigo-50 text-indigo-700 dark:bg-indigo-950/60 dark:text-indigo-300"
                    : "text-[var(--text-secondary)] hover:bg-[var(--bg-muted)] hover:text-[var(--text-primary)]",
                )}
              >
                <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span>{item.label}</span>
              </Link>
            );
          })}
        </nav>
      </div>

      <div className="space-y-3 border-t border-[var(--border-subtle)] p-4">
        <div className="space-y-1.5 text-xs">
          <div className="flex items-center justify-between">
            <span className="text-[var(--text-secondary)]">Go Core API</span>
            <Badge tone={goReady.isSuccess ? "emerald" : "rose"} mono>
              {goReady.isSuccess ? "ready" : "offline"}
            </Badge>
          </div>
          <div className="flex items-center justify-between">
            <span className="text-[var(--text-secondary)]">Python Analytics</span>
            <Badge tone={pyReady.isSuccess ? "emerald" : "amber"} mono>
              {pyReady.isSuccess ? "ready" : "unavailable"}
            </Badge>
          </div>
        </div>

        {user ? (
          <div className="rounded-md border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-2.5">
            <div className="flex items-center justify-between gap-2">
              <p className="truncate text-xs font-medium text-[var(--text-primary)]">
                {user.full_name}
              </p>
              <Badge tone={user.role === "admin" ? "indigo" : "neutral"} mono>
                {user.role}
              </Badge>
            </div>
            <p className="mt-0.5 truncate text-[11px] font-mono-tabular text-[var(--text-secondary)]">
              {user.email}
            </p>
          </div>
        ) : null}

        <div className="flex items-center gap-2">
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={toggleTheme}
            aria-label="Toggle color theme"
            className="flex-1"
          >
            {theme === "dark" ? <Sun className="h-3.5 w-3.5" /> : <Moon className="h-3.5 w-3.5" />}
            <span>{theme === "dark" ? "Light" : "Dark"}</span>
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={logout}
            aria-label="Sign out"
            className="flex-1"
          >
            <LogOut className="h-3.5 w-3.5" />
            <span>Sign out</span>
          </Button>
        </div>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen bg-[var(--bg-canvas)] lg:grid lg:grid-cols-[248px_1fr]">
      <aside className="hidden border-r border-[var(--border-subtle)] bg-[var(--bg-surface)] lg:block lg:sticky lg:top-0 lg:h-screen">
        {sidebarContent}
      </aside>

      {mobileOpen ? (
        <div className="fixed inset-0 z-40 flex lg:hidden">
          <div
            className="fixed inset-0 bg-slate-950/40"
            onClick={() => setMobileOpen(false)}
            aria-hidden="true"
          />
          <aside className="relative z-10 h-full w-64 border-r border-[var(--border-subtle)] bg-[var(--bg-surface)]">
            {sidebarContent}
          </aside>
        </div>
      ) : null}

      <div className="flex min-w-0 flex-col">
        <header className="flex h-14 items-center justify-between border-b border-[var(--border-subtle)] bg-[var(--bg-surface)] px-4 lg:hidden">
          <button
            type="button"
            onClick={() => setMobileOpen(true)}
            aria-label="Open navigation menu"
            className="rounded p-1.5 text-[var(--text-secondary)] hover:bg-[var(--bg-muted)] cursor-pointer"
          >
            <Menu className="h-5 w-5" />
          </button>
          <span className="text-sm font-semibold">StockFlow Console</span>
          {user ? (
            <Badge tone={user.role === "admin" ? "indigo" : "neutral"} mono>
              {user.role}
            </Badge>
          ) : (
            <span />
          )}
        </header>

        <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-6 sm:px-6 lg:px-8">
          {children}
        </main>
      </div>
    </div>
  );
}
