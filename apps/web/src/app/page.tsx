"use client";

import { useQuery } from "@tanstack/react-query";
import { Download, FileSpreadsheet, FileText } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { toast } from "sonner";
import { AppShell } from "@/components/layout/app-shell";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { ErrorBanner } from "@/components/ui/error-banner";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { StockHealthBar } from "@/components/wms/stock-health-bar";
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
      <div className="flex flex-col gap-4 border-b border-border pb-5 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-xl font-semibold tracking-tight text-foreground">Command Center</h1>
          <p className="mt-1 text-sm text-muted-foreground">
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
            <Button asChild size="sm">
              <Link href="/warehouses">Transfer Stock</Link>
            </Button>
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

      <Card aria-label="Key Operational Metrics">
        <div className="grid grid-cols-2 divide-y divide-border sm:grid-cols-4 sm:divide-x sm:divide-y-0">
          <div className="p-4">
            <p className="text-xs font-medium text-muted-foreground">Active Warehouses</p>
            {warehousesQuery.isLoading ? (
              <Skeleton className="mt-2 h-7 w-14" />
            ) : (
              <p className="mt-1.5 text-2xl font-semibold font-mono-tabular">{warehousesCount}</p>
            )}
          </div>

          <div className="p-4">
            <p className="text-xs font-medium text-muted-foreground">Catalog SKUs</p>
            {productsQuery.isLoading ? (
              <Skeleton className="mt-2 h-7 w-14" />
            ) : (
              <p className="mt-1.5 text-2xl font-semibold font-mono-tabular">{productsCount}</p>
            )}
          </div>

          <div className="p-4">
            <p className="text-xs font-medium text-muted-foreground">Open Low-Stock Alerts</p>
            {openAlertsQuery.isLoading ? (
              <Skeleton className="mt-2 h-7 w-14" />
            ) : (
              <p className="mt-1.5 text-2xl font-semibold font-mono-tabular">
                {openAlertsQuery.isError ? "—" : openAlerts.length}
              </p>
            )}
          </div>

          <div className="p-4">
            <p className="text-xs font-medium text-muted-foreground">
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
        </div>
      </Card>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader className="flex-row items-center justify-between space-y-0">
            <CardTitle>Open Low-Stock Alerts</CardTitle>
            <Link href="/alerts" className="text-xs font-medium text-primary hover:underline">
              View all
            </Link>
          </CardHeader>
          <CardContent className="p-0">
            {openAlertsQuery.isLoading ? (
              <div className="space-y-2.5 p-4">
                <Skeleton className="h-10 w-full" />
                <Skeleton className="h-10 w-full" />
              </div>
            ) : openAlerts.length > 0 ? (
              <Table className="text-xs">
                <TableHeader>
                  <TableRow>
                    <TableHead>SKU · Hub</TableHead>
                    <TableHead>Stock Health</TableHead>
                    <TableHead className="text-right">Triggered</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {openAlerts.slice(0, 6).map((alert) => (
                    <TableRow key={alert.id}>
                      <TableCell>
                        <p className="font-mono-tabular font-medium">
                          {alert.sku ?? alert.product_id.slice(0, 8)}
                        </p>
                        <p className="text-[11px] font-mono-tabular text-muted-foreground">
                          {alert.warehouse_code ?? alert.warehouse_id.slice(0, 8)}
                        </p>
                      </TableCell>
                      <TableCell>
                        <StockHealthBar
                          quantity={alert.current_quantity}
                          minThreshold={alert.min_threshold}
                        />
                      </TableCell>
                      <TableCell className="text-right font-mono-tabular text-muted-foreground">
                        {formatDateTime(alert.triggered_at)}
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            ) : (
              <div className="p-4">
                <EmptyState
                  title="No open low-stock alerts"
                  description="All active warehouse stock levels are currently above their configured threshold."
                />
              </div>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex-row items-center justify-between space-y-0">
            <CardTitle>Priority Reorder Signals (14-Day Target)</CardTitle>
            <Link href="/analytics" className="text-xs font-medium text-primary hover:underline">
              Open Analytics
            </Link>
          </CardHeader>
          <CardContent className="p-0">
            {forecastQuery.isLoading ? (
              <div className="space-y-2.5 p-4">
                <Skeleton className="h-10 w-full" />
                <Skeleton className="h-10 w-full" />
              </div>
            ) : urgentReorders.length > 0 ? (
              <Table className="text-xs">
                <TableHeader>
                  <TableRow>
                    <TableHead>SKU · Hub</TableHead>
                    <TableHead>Urgency</TableHead>
                    <TableHead className="text-right">Days Left</TableHead>
                    <TableHead className="text-right">Reorder Qty</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {urgentReorders.slice(0, 6).map((item) => (
                    <TableRow key={`${item.warehouse_id}-${item.product_id}`}>
                      <TableCell>
                        <span className="font-mono-tabular font-medium">{item.sku}</span>
                        <span className="ml-1.5 text-muted-foreground">({item.warehouse_code})</span>
                      </TableCell>
                      <TableCell>
                        <Badge tone={item.urgency === "critical" ? "rose" : "amber"} mono>
                          {item.urgency}
                        </Badge>
                      </TableCell>
                      <TableCell className="text-right font-mono-tabular">
                        {item.days_until_stockout === null ? "—" : `${item.days_until_stockout}d`}
                      </TableCell>
                      <TableCell className="text-right font-mono-tabular font-medium">
                        +{item.recommended_reorder_qty}
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            ) : (
              <div className="p-4">
                <EmptyState
                  title="No urgent reorders required"
                  description="Current inventory covers the 14-day outflow projection across monitored warehouses."
                  action={
                    <Button asChild variant="outline" size="sm">
                      <Link href="/orders">
                        <Download className="h-3.5 w-3.5" />
                        Place Test Order
                      </Link>
                    </Button>
                  }
                />
              </div>
            )}
          </CardContent>
        </Card>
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
