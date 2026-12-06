"use client";

import { useQuery } from "@tanstack/react-query";
import { Download, FileSpreadsheet, FileText } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { toast } from "sonner";
import { AppShell } from "@/components/layout/app-shell";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { ErrorBanner } from "@/components/ui/error-banner";
import { Skeleton } from "@/components/ui/skeleton";
import { useAuth } from "@/contexts/auth-context";
import { analyticsApi } from "@/lib/api/analytics-api";
import { orderApi } from "@/lib/api/order-api";
import { triggerAuthenticatedReportDownload } from "@/lib/download";
import { formatDateTime } from "@/lib/format";

function CommandCenterContent() {
  const { token, isAdmin } = useAuth();
  const [downloading, setDownloading] = useState<"csv" | "pdf" | null>(null);

  const warehousesQuery = useQuery({
    queryKey: ["warehouses", "summary"],
    queryFn: () => orderApi.listWarehouses(token!, 1, 50),
    enabled: Boolean(token),
  });

  const productsQuery = useQuery({
    queryKey: ["products", "summary"],
    queryFn: () => orderApi.listProducts(token!, { page: 1, limit: 50 }),
    enabled: Boolean(token),
  });

  const openAlertsQuery = useQuery({
    queryKey: ["alerts", "open"],
    queryFn: () => analyticsApi.listAlerts(token!, { status: "open" }),
    enabled: Boolean(token),
    retry: false,
  });

  const forecastQuery = useQuery({
    queryKey: ["forecast", "overview"],
    queryFn: () => analyticsApi.getForecast(token!, { lookback_days: 30, target_days: 14 }),
    enabled: Boolean(token),
    retry: false,
  });

  const warehousesCount = warehousesQuery.data?.meta?.total ?? warehousesQuery.data?.data.length ?? 0;
  const productsCount = productsQuery.data?.meta?.total ?? productsQuery.data?.data.length ?? 0;
  const openAlerts = openAlertsQuery.data?.data ?? [];
  const forecastItems = forecastQuery.data?.data ?? [];
  const urgentReorders = forecastItems.filter(
    (item) => item.urgency === "critical" || item.urgency === "warning",
  );

  const handleExport = async (format: "csv" | "pdf") => {
    if (!token) return;
    setDownloading(format);
    try {
      await triggerAuthenticatedReportDownload(token, format);
      toast.success(`Downloaded stock-summary.${format}`);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : `Failed to download ${format.toUpperCase()}`);
    } finally {
      setDownloading(null);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 border-b border-[var(--border-subtle)] pb-5 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-xl font-semibold tracking-tight text-[var(--text-primary)]">
            Command Center
          </h1>
          <p className="mt-1 text-sm text-[var(--text-secondary)]">
            Live multi-warehouse inventory state, open stock alerts, and demand reorder signals.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button
            type="button"
            variant="outline"
            size="sm"
            loading={downloading === "csv"}
            onClick={() => handleExport("csv")}
          >
            <FileSpreadsheet className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Export CSV</span>
          </Button>
          <Button
            type="button"
            variant="outline"
            size="sm"
            loading={downloading === "pdf"}
            onClick={() => handleExport("pdf")}
          >
            <FileText className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Export PDF</span>
          </Button>
          {isAdmin ? (
            <Link
              href="/warehouses"
              className="inline-flex h-8 items-center gap-1.5 rounded-md bg-indigo-600 px-3 text-xs font-medium text-white hover:bg-indigo-700 dark:bg-indigo-500"
            >
              Transfer Stock
            </Link>
          ) : null}
        </div>
      </div>

      {warehousesQuery.error ? <ErrorBanner error={warehousesQuery.error} /> : null}
      {productsQuery.error ? <ErrorBanner error={productsQuery.error} /> : null}
      {openAlertsQuery.error || forecastQuery.error ? (
        <div className="rounded-lg border border-amber-300 bg-amber-50/80 px-4 py-3 text-xs text-amber-900 dark:border-amber-900 dark:bg-amber-950/40 dark:text-amber-200">
          Analytics service is currently unreachable. Core Go inventory and order workflows remain
          operational.
        </div>
      ) : null}

      <section
        aria-label="Key Operational Metrics"
        className="grid grid-cols-2 divide-y divide-[var(--border-subtle)] rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] sm:grid-cols-4 sm:divide-x sm:divide-y-0"
      >
        <div className="p-4">
          <p className="text-xs font-medium text-[var(--text-secondary)]">Active Warehouses</p>
          {warehousesQuery.isLoading ? (
            <Skeleton className="mt-2 h-7 w-14" />
          ) : (
            <p className="mt-1.5 text-2xl font-semibold font-mono-tabular">{warehousesCount}</p>
          )}
        </div>

        <div className="p-4">
          <p className="text-xs font-medium text-[var(--text-secondary)]">Catalog SKUs</p>
          {productsQuery.isLoading ? (
            <Skeleton className="mt-2 h-7 w-14" />
          ) : (
            <p className="mt-1.5 text-2xl font-semibold font-mono-tabular">{productsCount}</p>
          )}
        </div>

        <div className="p-4">
          <p className="text-xs font-medium text-[var(--text-secondary)]">Open Low-Stock Alerts</p>
          {openAlertsQuery.isLoading ? (
            <Skeleton className="mt-2 h-7 w-14" />
          ) : (
            <p className="mt-1.5 text-2xl font-semibold font-mono-tabular">
              {openAlertsQuery.isError ? "—" : openAlerts.length}
            </p>
          )}
        </div>

        <div className="p-4">
          <p className="text-xs font-medium text-[var(--text-secondary)]">
            Critical / Warning Reorders
          </p>
          {forecastQuery.isLoading ? (
            <Skeleton className="mt-2 h-7 w-14" />
          ) : (
            <p className="mt-1.5 text-2xl font-semibold font-mono-tabular">
              {forecastQuery.isError ? "—" : urgentReorders.length}
            </p>
          )}
        </div>
      </section>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <section className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)]">
          <div className="flex items-center justify-between border-b border-[var(--border-subtle)] px-4 py-3">
            <h2 className="text-sm font-semibold text-[var(--text-primary)]">
              Open Low-Stock Alerts
            </h2>
            <Link
              href="/alerts"
              className="text-xs font-medium text-indigo-600 hover:underline dark:text-indigo-400"
            >
              View all
            </Link>
          </div>
          <div className="p-4">
            {openAlertsQuery.isLoading ? (
              <div className="space-y-2.5">
                <Skeleton className="h-10 w-full" />
                <Skeleton className="h-10 w-full" />
              </div>
            ) : openAlerts.length > 0 ? (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead>
                    <tr className="border-b border-[var(--border-subtle)] text-[var(--text-secondary)]">
                      <th className="pb-2 font-medium">SKU</th>
                      <th className="pb-2 font-medium">Hub</th>
                      <th className="pb-2 font-medium text-right">Stock / Min</th>
                      <th className="pb-2 font-medium text-right">Triggered</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[var(--border-subtle)]">
                    {openAlerts.slice(0, 6).map((alert) => (
                      <tr key={alert.id}>
                        <td className="py-2.5 font-mono-tabular font-medium">
                          {alert.sku ?? alert.product_id.slice(0, 8)}
                        </td>
                        <td className="py-2.5 font-mono-tabular text-[var(--text-secondary)]">
                          {alert.warehouse_code ?? alert.warehouse_id.slice(0, 8)}
                        </td>
                        <td className="py-2.5 text-right font-mono-tabular">
                          <Badge tone="rose" mono>
                            {alert.current_quantity} / {alert.min_threshold}
                          </Badge>
                        </td>
                        <td className="py-2.5 text-right font-mono-tabular text-[var(--text-secondary)]">
                          {formatDateTime(alert.triggered_at)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <EmptyState
                title="No open low-stock alerts"
                description="All active warehouse stock levels are currently above their configured threshold."
              />
            )}
          </div>
        </section>

        <section className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)]">
          <div className="flex items-center justify-between border-b border-[var(--border-subtle)] px-4 py-3">
            <h2 className="text-sm font-semibold text-[var(--text-primary)]">
              Priority Reorder Signals (14-Day Target)
            </h2>
            <Link
              href="/analytics"
              className="text-xs font-medium text-indigo-600 hover:underline dark:text-indigo-400"
            >
              Open Analytics
            </Link>
          </div>
          <div className="p-4">
            {forecastQuery.isLoading ? (
              <div className="space-y-2.5">
                <Skeleton className="h-10 w-full" />
                <Skeleton className="h-10 w-full" />
              </div>
            ) : urgentReorders.length > 0 ? (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead>
                    <tr className="border-b border-[var(--border-subtle)] text-[var(--text-secondary)]">
                      <th className="pb-2 font-medium">SKU · Hub</th>
                      <th className="pb-2 font-medium">Urgency</th>
                      <th className="pb-2 font-medium text-right">Days Left</th>
                      <th className="pb-2 font-medium text-right">Reorder Qty</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[var(--border-subtle)]">
                    {urgentReorders.slice(0, 6).map((item) => (
                      <tr key={`${item.warehouse_id}-${item.product_id}`}>
                        <td className="py-2.5">
                          <span className="font-mono-tabular font-medium">{item.sku}</span>
                          <span className="ml-1.5 text-[var(--text-secondary)]">
                            ({item.warehouse_code})
                          </span>
                        </td>
                        <td className="py-2.5">
                          <Badge tone={item.urgency === "critical" ? "rose" : "amber"} mono>
                            {item.urgency}
                          </Badge>
                        </td>
                        <td className="py-2.5 text-right font-mono-tabular">
                          {item.days_until_stockout === null ? "—" : `${item.days_until_stockout}d`}
                        </td>
                        <td className="py-2.5 text-right font-mono-tabular font-medium">
                          +{item.recommended_reorder_qty}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <EmptyState
                title="No urgent reorders required"
                description="Current inventory covers the 14-day outflow projection across monitored warehouses."
                action={
                  <Link
                    href="/orders"
                    className="inline-flex h-8 items-center gap-1.5 rounded-md border border-[var(--border-subtle)] px-3 text-xs font-medium hover:bg-[var(--bg-muted)]"
                  >
                    <Download className="h-3.5 w-3.5" />
                    Place Test Order
                  </Link>
                }
              />
            )}
          </div>
        </section>
      </div>
    </div>
  );
}

export default function HomePage() {
  return (
    <AppShell>
      <CommandCenterContent />
    </AppShell>
  );
}
