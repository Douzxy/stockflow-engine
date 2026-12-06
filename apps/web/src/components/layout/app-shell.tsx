"use client";

import { useQuery } from "@tanstack/react-query";
import {
  Activity,
  AlertTriangle,
  Boxes,
  ChevronDown,
  ChevronRight,
  LayoutDashboard,
  LogOut,
  Menu,
  Moon,
  PanelLeftClose,
  PanelLeftOpen,
  ShoppingCart,
  Sun,
  Warehouse as WarehouseIcon,
} from "lucide-react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useState, type ReactNode } from "react";
import { useTheme } from "@/app/providers";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Separator } from "@/components/ui/separator";
import { Sheet, SheetContent, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import { useAuth } from "@/contexts/auth-context";
import { analyticsApi } from "@/lib/api/analytics-api";
import { orderApi } from "@/lib/api/order-api";
import { cn } from "@/lib/utils";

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
  const [collapsed, setCollapsed] = useState(false);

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

  const currentNav = NAV_ITEMS.find((item) => item.href === pathname) ?? NAV_ITEMS[0];

  if (isLoading || (!token && !user)) {
    return (
      <div className="min-h-screen bg-background p-6">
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

  const renderNavLinks = (isCollapsed: boolean, closeDrawer?: () => void) => (
    <nav className="space-y-1 p-2.5" aria-label="Main navigation">
      {NAV_ITEMS.map((item) => {
        const Icon = item.icon;
        const active = pathname === item.href;
        const linkEl = (
          <Link
            key={item.href}
            href={item.href}
            onClick={closeDrawer}
            className={cn(
              "flex items-center gap-2.5 rounded-md px-3 py-2 text-sm font-medium transition-all duration-150",
              isCollapsed && "justify-center px-0",
              active
                ? "border border-border bg-card text-foreground shadow-[0_1px_2px_rgba(28,25,23,0.06)]"
                : "border border-transparent text-muted-foreground hover:bg-card/60 hover:text-foreground",
            )}
          >
            <Icon
              className={cn("h-4 w-4 shrink-0", active && "text-brand")}
              aria-hidden="true"
            />
            {!isCollapsed ? <span className="truncate">{item.label}</span> : null}
          </Link>
        );

        if (isCollapsed) {
          return (
            <Tooltip key={item.href}>
              <TooltipTrigger asChild>{linkEl}</TooltipTrigger>
              <TooltipContent side="right">{item.label}</TooltipContent>
            </Tooltip>
          );
        }
        return linkEl;
      })}
    </nav>
  );

  return (
    <TooltipProvider delayDuration={200}>
      <div
        className={cn(
          "min-h-screen bg-background lg:grid transition-[grid-template-columns] duration-150",
          collapsed ? "lg:grid-cols-[68px_1fr]" : "lg:grid-cols-[248px_1fr]",
        )}
      >
        <aside className="hidden border-r border-border bg-sidebar lg:flex lg:flex-col lg:justify-between lg:sticky lg:top-0 lg:h-screen">
          <div>
            <div
              className={cn(
                "flex h-14 items-center border-b border-border px-3.5",
                collapsed ? "justify-center" : "justify-between",
              )}
            >
              <Link
                href="/"
                className="flex items-center gap-2 text-sm font-semibold tracking-tight text-foreground"
              >
                <span className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-md bg-teal-700 text-xs font-mono-tabular text-white dark:bg-teal-600">
                  SF
                </span>
                {!collapsed ? <span>StockFlow WMS</span> : null}
              </Link>
            </div>
            {renderNavLinks(collapsed)}
          </div>

          <div className="space-y-3 border-t border-border p-3">
            {!collapsed ? (
              <div className="space-y-1.5 px-1 text-xs">
                <div className="flex items-center justify-between">
                  <span className="text-muted-foreground">Go Core API</span>
                  <Badge tone={goReady.isSuccess ? "emerald" : "rose"} mono>
                    {goReady.isSuccess ? "ready" : "offline"}
                  </Badge>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-muted-foreground">Python Analytics</span>
                  <Badge tone={pyReady.isSuccess ? "emerald" : "amber"} mono>
                    {pyReady.isSuccess ? "ready" : "unavailable"}
                  </Badge>
                </div>
              </div>
            ) : null}

            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={() => setCollapsed((c) => !c)}
              aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"}
              className="w-full justify-center"
            >
              {collapsed ? (
                <PanelLeftOpen className="h-4 w-4" />
              ) : (
                <>
                  <PanelLeftClose className="h-4 w-4" />
                  <span>Collapse</span>
                </>
              )}
            </Button>
          </div>
        </aside>

        <Sheet open={mobileOpen} onOpenChange={setMobileOpen}>
          <SheetContent side="left" className="bg-sidebar p-0">
            <SheetHeader className="px-4 py-3.5">
              <SheetTitle className="flex items-center gap-2 text-sm">
                <span className="inline-flex h-6 w-6 items-center justify-center rounded bg-teal-700 text-xs font-mono-tabular text-white dark:bg-teal-600">
                  SF
                </span>
                StockFlow WMS
              </SheetTitle>
            </SheetHeader>
            {renderNavLinks(false, () => setMobileOpen(false))}
          </SheetContent>
        </Sheet>

        <div className="flex min-w-0 flex-col">
          <header className="sticky top-0 z-30 flex h-14 items-center justify-between border-b border-border bg-card/95 px-4 backdrop-blur-xs sm:px-6 lg:px-8">
            <div className="flex items-center gap-2.5">
              <Button
                type="button"
                variant="ghost"
                size="icon"
                onClick={() => setMobileOpen(true)}
                aria-label="Open navigation menu"
                className="lg:hidden"
              >
                <Menu className="h-4 w-4" />
              </Button>
              <div className="flex items-center gap-1.5 text-xs text-muted-foreground">
                <span className="hidden sm:inline font-medium text-foreground">StockFlow</span>
                <ChevronRight className="hidden h-3.5 w-3.5 sm:inline" aria-hidden="true" />
                <span className="font-medium text-foreground">{currentNav.label}</span>
              </div>
            </div>

            <div className="flex items-center gap-2">
              <div className="hidden items-center gap-1.5 sm:flex">
                <Badge tone={goReady.isSuccess ? "emerald" : "rose"} mono>
                  Go: {goReady.isSuccess ? "ready" : "offline"}
                </Badge>
                <Badge tone={pyReady.isSuccess ? "emerald" : "amber"} mono>
                  Py: {pyReady.isSuccess ? "ready" : "down"}
                </Badge>
              </div>

              <Separator orientation="vertical" className="hidden h-5 sm:block" />

              <Button
                type="button"
                variant="ghost"
                size="icon"
                onClick={toggleTheme}
                aria-label="Toggle color theme"
              >
                {theme === "dark" ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
              </Button>

              {user ? (
                <DropdownMenu>
                  <DropdownMenuTrigger asChild>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      aria-label="Account menu"
                      className="gap-2"
                    >
                      <span className="max-w-[130px] truncate text-xs font-medium">
                        {user.full_name}
                      </span>
                      <Badge tone={user.role === "admin" ? "teal" : "neutral"} mono>
                        {user.role}
                      </Badge>
                      <ChevronDown className="h-3.5 w-3.5 opacity-60" />
                    </Button>
                  </DropdownMenuTrigger>
                  <DropdownMenuContent align="end" className="w-56">
                    <DropdownMenuLabel>
                      <p className="text-xs font-medium">{user.full_name}</p>
                      <p className="mt-0.5 truncate text-[11px] font-normal font-mono-tabular text-muted-foreground">
                        {user.email}
                      </p>
                    </DropdownMenuLabel>
                    <DropdownMenuSeparator />
                    <DropdownMenuItem onClick={logout} className="text-rose-600 dark:text-rose-400">
                      <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>Sign out</span>
                    </DropdownMenuItem>
                  </DropdownMenuContent>
                </DropdownMenu>
              ) : null}
            </div>
          </header>

          <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-6 sm:px-6 lg:px-8">
            {children}
          </main>
        </div>
      </div>
    </TooltipProvider>
  );
}
