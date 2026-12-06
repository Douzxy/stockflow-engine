"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { CheckCircle2, FileSpreadsheet, FileText } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { AppShell } from "@/components/layout/app-shell";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { ErrorBanner } from "@/components/ui/error-banner";
import { Select } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { useAuth } from "@/contexts/auth-context";
import { analyticsApi } from "@/lib/api/analytics-api";
import { orderApi } from "@/lib/api/order-api";
import { triggerAuthenticatedReportDownload } from "@/lib/download";
import { cn, formatDateTime } from "@/lib/format";

type AlertTab = "all" | "open" | "resolved";

function AlertsContent() {
  const { token, isAdmin } = useAuth();
  const queryClient = useQueryClient();
  const [statusTab, setStatusTab] = useState<AlertTab>("all");
  const [warehouseId, setWarehouseId] = useState("");
  const [downloading, setDownloading] = useState<"csv" | "pdf" | null>(null);
  const [exportError, setExportError] = useState<unknown>(null);

  const warehousesQuery = useQuery({
    queryKey: ["warehouses", "all"],
    queryFn: () => orderApi.listWarehouses(token!, 1, 50),
    enabled: Boolean(token),
  });

  const alertsQuery = useQuery({
    queryKey: ["alerts", statusTab, warehouseId],
    queryFn: () =>
      analyticsApi.listAlerts(token!, {
        status: statusTab === "all" ? undefined : statusTab,
        warehouse_id: warehouseId || undefined,
      }),
    enabled: Boolean(token),
  });

  const resolveMutation = useMutation({
    mutationFn: (alertId: string) => analyticsApi.resolveAlert(token!, alertId),
    onSuccess: () => {
      toast.success("Low-stock alert marked resolved");
      queryClient.invalidateQueries({ queryKey: ["alerts"] });
    },
    onError: (err) => {
      toast.error(err instanceof Error ? err.message : "Failed to resolve alert");
    },
  });

  const handleDownload = async (format: "csv" | "pdf") => {
    if (!token) return;
    setExportError(null);
    setDownloading(format);
    try {
      await triggerAuthenticatedReportDownload(token, format, warehouseId || undefined);
      toast.success(`Downloaded stock-summary.${format}`);
    } catch (err) {
      setExportError(err);
    } finally {
      setDownloading(null);
    }
  };

  const warehouses = warehousesQuery.data?.data ?? [];
  const alerts = alertsQuery.data?.data ?? [];

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 border-b border-[var(--border-subtle)] pb-5 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-xl font-semibold tracking-tight text-[var(--text-primary)]">
            Low-Stock Alerts & Operational Reports
          </h1>
          <p className="mt-1 text-sm text-[var(--text-secondary)]">
            Redis Streams alert inbox (`analytics-workers`) and authenticated CSV / PDF inventory
            exports.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button
            type="button"
            variant="outline"
            size="sm"
            loading={downloading === "csv"}
            onClick={() => handleDownload("csv")}
          >
            <FileSpreadsheet className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Download CSV</span>
          </Button>
          <Button
            type="button"
            variant="outline"
            size="sm"
            loading={downloading === "pdf"}
            onClick={() => handleDownload("pdf")}
          >
            <FileText className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Download PDF</span>
          </Button>
        </div>
      </div>

      {exportError ? <ErrorBanner error={exportError} /> : null}
      {alertsQuery.error ? <ErrorBanner error={alertsQuery.error} /> : null}

      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div
          className="inline-flex rounded-md border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-0.5"
          role="tablist"
          aria-label="Filter alerts by status"
        >
          {(["all", "open", "resolved"] as const).map((tab) => (
            <button
              key={tab}
              type="button"
              role="tab"
              aria-selected={statusTab === tab}
              onClick={() => setStatusTab(tab)}
              className={cn(
                "rounded px-3 py-1.5 text-xs font-medium capitalize transition-colors cursor-pointer",
                statusTab === tab
                  ? "bg-indigo-600 text-white"
                  : "text-[var(--text-secondary)] hover:text-[var(--text-primary)]",
              )}
            >
              {tab}
            </button>
          ))}
        </div>

        <Select
          aria-label="Filter alerts and reports by warehouse"
          value={warehouseId}
          onChange={(e) => setWarehouseId(e.target.value)}
          className="w-56"
        >
          <option value="">All Warehouses</option>
          {warehouses.map((w) => (
            <option key={w.id} value={w.id}>
              {w.code} — {w.name}
            </option>
          ))}
        </Select>
      </div>

      {alertsQuery.isLoading ? (
        <div className="space-y-2 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4">
          <Skeleton className="h-10 w-full" />
          <Skeleton className="h-10 w-full" />
        </div>
      ) : alerts.length > 0 ? (
        <div className="overflow-x-auto rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)]">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-[var(--border-subtle)] bg-[var(--bg-muted)] text-xs text-[var(--text-secondary)]">
              <tr>
                <th className="px-4 py-2.5 font-medium">SKU · Hub</th>
                <th className="px-4 py-2.5 font-medium">Status</th>
                <th className="px-4 py-2.5 font-medium text-right">Stock / Threshold</th>
                <th className="px-4 py-2.5 font-medium text-right">Triggered</th>
                {isAdmin ? <th className="px-4 py-2.5 font-medium text-right">Action</th> : null}
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--border-subtle)]">
              {alerts.map((alert) => (
                <tr key={alert.id}>
                  <td className="px-4 py-3">
                    <p className="font-mono-tabular font-medium">
                      {alert.sku ?? alert.product_id.slice(0, 8)}
                    </p>
                    <p className="text-xs text-[var(--text-secondary)]">
                      {alert.warehouse_code ?? alert.warehouse_id.slice(0, 8)}{" "}
                      {alert.product_name ? `· ${alert.product_name}` : ""}
                    </p>
                  </td>
                  <td className="px-4 py-3">
                    <Badge tone={alert.status === "open" ? "rose" : "emerald"} mono>
                      {alert.status}
                    </Badge>
                  </td>
                  <td className="px-4 py-3 text-right font-mono-tabular">
                    {alert.current_quantity} / {alert.min_threshold}
                  </td>
                  <td className="px-4 py-3 text-right text-xs font-mono-tabular text-[var(--text-secondary)]">
                    {formatDateTime(alert.triggered_at)}
                  </td>
                  {isAdmin ? (
                    <td className="px-4 py-3 text-right">
                      {alert.status === "open" ? (
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          loading={resolveMutation.isPending}
                          onClick={() => resolveMutation.mutate(alert.id)}
                        >
                          <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                          <span>Resolve</span>
                        </Button>
                      ) : (
                        <span className="text-xs text-[var(--text-secondary)]">Resolved</span>
                      )}
                    </td>
                  ) : null}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <EmptyState
          title="No alerts match this filter"
          description="Low-stock alerts are generated automatically by the Python worker when an order or adjustment drops quantity at or below min_threshold."
        />
      )}
    </div>
  );
}

export default function AlertsPage() {
  return (
    <AppShell>
      <AlertsContent />
    </AppShell>
  );
}
