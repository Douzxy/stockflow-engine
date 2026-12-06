"use client";

import { useQuery } from "@tanstack/react-query";
import {
  AlertTriangle,
  ArrowUpRight,
  Boxes,
  Download,
  FileSpreadsheet,
  FileText,
  ShoppingCart,
  Wallet,
} from "lucide-react";
import dynamic from "next/dynamic";
import Link from "next/link";
import { useState } from "react";
import { toast } from "sonner";
import { AppShell } from "@/components/layout/app-shell";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { ErrorBanner } from "@/components/ui/error-banner";
import { Separator } from "@/components/ui/separator";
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
import { formatDateTime, formatIDR } from "@/lib/format";
import { cn } from "@/lib/utils";

const ForecastChart = dynamic(
  () => import("@/components/analytics/forecast-chart").then((m) => m.ForecastChart),
  {
    ssr: false,
    loading: () => <Skeleton className="h-64 w-full" />,
  },
);

function CommandCenterContent() {
  const { token, isAdmin } = useAuth();
  const [downloading, setDownloading] = useState<"csv" | "pdf" | null>(null);
  const [selectedHub, setSelectedHub] = useState<string>("all");

  const warehousesQuery = useQuery({
    queryKey: ["warehouses", "summary"],
    queryFn: () => orderApi.listWarehouses(token!, 1, 50),
    enabled: Boolean(token),
  });

  const productsQuery = useQuery({
    queryKey: ["products", "summary"],
    queryFn: () => orderApi.listProducts(token!, { page: 1, limit: 100 }),
    enabled: Boolean(token),
  });

  const ordersQuery = useQuery({
    queryKey: ["orders", "summary"],
    queryFn: () => orderApi.listOrders(token!, 1, 20),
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

  const warehouses = warehousesQuery.data?.data ?? [];
  const products = productsQuery.data?.data ?? [];
  const orders = ordersQuery.data?.data ?? [];
  const openAlerts = openAlertsQuery.data?.data ?? [];
  const forecastItems = forecastQuery.data?.data ?? [];

  const warehousesCount = warehousesQuery.data?.meta?.total ?? warehouses.length;
  const productsCount = productsQuery.data?.meta?.total ?? products.length;
  const ordersCount = ordersQuery.data?.meta?.total ?? orders.length;
  const recentRevenue = orders.reduce((sum, ord) => sum + ord.total_amount, 0);

  const productPriceMap = new Map(products.map((p) => [p.id, p.unit_price]));
  const totalUnitsInStock = forecastItems.reduce((sum, item) => sum + item.current_quantity, 0);
  const estimatedValuation = forecastItems.reduce(
    (sum, item) => sum + item.current_quantity * (productPriceMap.get(item.product_id) ?? 0),
    0,
  );
  const healthyPairs = forecastItems.filter((item) => item.urgency === "healthy").length;
  const healthyPct =
    forecastItems.length > 0 ? Math.round((healthyPairs / forecastItems.length) * 100) : 100;

  const urgentReorders = forecastItems.filter(
    (item) => item.urgency === "critical" || item.urgency === "warning",
  );

  const filteredForecast =
    selectedHub === "all"
      ? forecastItems
      : forecastItems.filter((item) => item.warehouse_id === selectedHub);

  // Compute stock share per warehouse during render
  const hubTotalsMap = new Map<string, { code: string; name: string; units: number }>();
  for (const w of warehouses) {
    hubTotalsMap.set(w.id, { code: w.code, name: w.name, units: 0 });
  }
  for (const item of forecastItems) {
    const existing = hubTotalsMap.get(item.warehouse_id) ?? {
      code: item.warehouse_code,
      name: item.warehouse_name,
      units: 0,
    };
    existing.units += item.current_quantity;
    hubTotalsMap.set(item.warehouse_id, existing);
  }
  const hubShares = Array.from(hubTotalsMap.entries()).map(([id, info]) => ({
    id,
    ...info,
    pct: totalUnitsInStock > 0 ? Math.round((info.units / totalUnitsInStock) * 100) : 0,
  }));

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
            Live multi-warehouse stock health, inventory valuation, recent orders, and reorder
            forecasts.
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

      <section
        aria-label="Key Operational Metrics"
        className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4"
      >
        <Card>
          <CardContent className="p-4">
            <div className="flex items-center justify-between text-xs text-muted-foreground">
              <span className="font-medium">Total Units in Stock</span>
              <Boxes className="h-4 w-4 text-brand" aria-hidden="true" />
            </div>
            {forecastQuery.isLoading ? (
              <Skeleton className="mt-2.5 h-8 w-24" />
            ) : (
              <div className="mt-2 flex items-baseline justify-between gap-2">
                <p className="text-2xl font-semibold font-mono-tabular">
                  {forecastQuery.isError ? "—" : totalUnitsInStock}
                </p>
                <Badge tone={healthyPct >= 75 ? "teal" : "amber"} mono>
                  {healthyPct}% healthy
                </Badge>
              </div>
            )}
            <p className="mt-2 text-xs text-muted-foreground">
              Across {warehousesCount} active hubs · {productsCount} catalog SKUs
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="p-4">
            <div className="flex items-center justify-between text-xs text-muted-foreground">
              <span className="font-medium">Est. Inventory Valuation</span>
              <Wallet className="h-4 w-4 text-brand" aria-hidden="true" />
            </div>
            {forecastQuery.isLoading || productsQuery.isLoading ? (
              <Skeleton className="mt-2.5 h-8 w-36" />
            ) : (
              <p className="mt-2 text-lg sm:text-xl font-semibold font-mono-tabular">
                {forecastQuery.isError ? "—" : formatIDR(estimatedValuation)}
              </p>
            )}
            <p className="mt-2 text-xs text-muted-foreground">
              {productsCount} active SKUs priced in IDR
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="p-4">
            <div className="flex items-center justify-between text-xs text-muted-foreground">
              <span className="font-medium">Confirmed Orders</span>
              <ShoppingCart className="h-4 w-4 text-brand" aria-hidden="true" />
            </div>
            {ordersQuery.isLoading ? (
              <Skeleton className="mt-2.5 h-8 w-20" />
            ) : (
              <div className="mt-2 flex items-baseline justify-between gap-2">
                <p className="text-2xl font-semibold font-mono-tabular">{ordersCount}</p>
                <Link
                  href="/orders"
                  className="inline-flex items-center gap-0.5 text-xs font-medium text-brand hover:underline"
                >
                  <span>Checkout</span>
                  <ArrowUpRight className="h-3 w-3" />
                </Link>
              </div>
            )}
            <p className="mt-2 text-xs font-mono-tabular text-muted-foreground">
              Recent volume: {formatIDR(recentRevenue)}
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="p-4">
            <div className="flex items-center justify-between text-xs text-muted-foreground">
              <span className="font-medium">Attention Required</span>
              <AlertTriangle
                className={cn(
                  "h-4 w-4",
                  openAlerts.length > 0 ? "text-amber-600" : "text-emerald-600",
                )}
                aria-hidden="true"
              />
            </div>
            {openAlertsQuery.isLoading || forecastQuery.isLoading ? (
              <Skeleton className="mt-2.5 h-8 w-24" />
            ) : (
              <div className="mt-2 flex items-baseline justify-between gap-2">
                <p className="text-2xl font-semibold font-mono-tabular">
                  {openAlertsQuery.isError ? "—" : openAlerts.length}
                </p>
                <Badge
                  tone={openAlerts.length > 0 ? "amber" : "emerald"}
                  mono
                >
                  {urgentReorders.length} reorders
                </Badge>
              </div>
            )}
            <p className="mt-2 text-xs text-muted-foreground">
              <Link href="/alerts" className="font-medium text-brand hover:underline">
                Review open low-stock alerts
              </Link>
            </p>
          </CardContent>
        </Card>
      </section>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <Card className="lg:col-span-8">
          <CardHeader className="flex-col gap-3 space-y-0 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <CardTitle>Inventory Health & Reorder Projection</CardTitle>
              <CardDescription className="mt-1">
                Live stock quantity vs 14-day recommended reorder buffer per SKU & hub.
              </CardDescription>
            </div>

            <div className="flex shrink-0 items-center gap-1 rounded-md border border-border bg-muted p-0.5 whitespace-nowrap">
              <button
                type="button"
                onClick={() => setSelectedHub("all")}
                className={cn(
                  "rounded px-2.5 py-1 text-xs font-medium transition-colors cursor-pointer",
                  selectedHub === "all"
                    ? "bg-card text-foreground shadow-xs"
                    : "text-muted-foreground hover:text-foreground",
                )}
              >
                All Hubs
              </button>
              {warehouses.map((w) => (
                <button
                  key={w.id}
                  type="button"
                  onClick={() => setSelectedHub(w.id)}
                  className={cn(
                    "rounded px-2.5 py-1 text-xs font-mono-tabular font-medium transition-colors cursor-pointer",
                    selectedHub === w.id
                      ? "bg-card text-foreground shadow-xs"
                      : "text-muted-foreground hover:text-foreground",
                  )}
                >
                  {w.code}
                </button>
              ))}
            </div>
          </CardHeader>
          <CardContent>
            {forecastQuery.isLoading ? (
              <Skeleton className="h-64 w-full" />
            ) : filteredForecast.length > 0 ? (
              <ForecastChart items={filteredForecast} heightClass="h-64" />
            ) : (
              <EmptyState
                title="No forecast data for selected hub"
                description="Stock records appear here once inventory or outflow history exists."
              />
            )}
          </CardContent>
        </Card>

        <Card className="lg:col-span-4 flex flex-col">
          <CardHeader className="flex-row items-center justify-between space-y-0">
            <CardTitle>Hub Capacity & Activity</CardTitle>
            <Link href="/warehouses" className="text-xs font-medium text-brand hover:underline">
              Manage hubs
            </Link>
          </CardHeader>
          <CardContent className="flex flex-1 flex-col justify-between gap-5">
            <div className="space-y-3">
              <p className="text-xs font-medium text-muted-foreground">Warehouse Stock Share</p>
              {forecastQuery.isLoading ? (
                <div className="space-y-2.5">
                  <Skeleton className="h-8 w-full" />
                  <Skeleton className="h-8 w-full" />
                </div>
              ) : hubShares.length > 0 ? (
                <div className="space-y-3">
                  {hubShares.map((hub) => (
                    <div key={hub.id} className="space-y-1">
                      <div className="flex items-center justify-between text-xs">
                        <span className="font-mono-tabular font-medium">
                          {hub.code} · {hub.name}
                        </span>
                        <span className="font-mono-tabular text-muted-foreground">
                          {hub.units} ({hub.pct}%)
                        </span>
                      </div>
                      <div className="h-2 overflow-hidden rounded-full bg-muted">
                        <div
                          className="h-full rounded-full bg-teal-700 dark:bg-teal-500 transition-all duration-200"
                          style={{ width: `${Math.max(hub.pct, hub.units > 0 ? 6 : 0)}%` }}
                        />
                      </div>
                    </div>
                  ))}
                </div>
              ) : (
                <p className="text-xs text-muted-foreground">No active warehouses found.</p>
              )}
            </div>

            <Separator />

            <div className="space-y-2.5">
              <div className="flex items-center justify-between">
                <p className="text-xs font-medium text-muted-foreground">Recent Orders</p>
                <Link href="/orders" className="text-xs font-medium text-brand hover:underline">
                  View all
                </Link>
              </div>
              {ordersQuery.isLoading ? (
                <Skeleton className="h-20 w-full" />
              ) : orders.length > 0 ? (
                <div className="divide-y divide-border rounded-md border border-border">
                  {orders.slice(0, 4).map((ord) => (
                    <div
                      key={ord.id}
                      className="flex items-center justify-between px-3 py-2 text-xs"
                    >
                      <div>
                        <p className="font-mono-tabular font-medium">{ord.order_number}</p>
                        <p className="text-[11px] font-mono-tabular text-muted-foreground">
                          {formatDateTime(ord.created_at)}
                        </p>
                      </div>
                      <div className="text-right">
                        <p className="font-mono-tabular font-medium">
                          {formatIDR(ord.total_amount)}
                        </p>
                        <Badge tone="emerald" mono className="mt-0.5">
                          {ord.status}
                        </Badge>
                      </div>
                    </div>
                  ))}
                </div>
              ) : (
                <p className="text-xs text-muted-foreground">
                  No orders recorded yet. Place one in Orders & Idempotency.
                </p>
              )}
            </div>
          </CardContent>
        </Card>
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader className="flex-row items-center justify-between space-y-0">
            <CardTitle>Open Low-Stock Alerts</CardTitle>
            <Link href="/alerts" className="text-xs font-medium text-brand hover:underline">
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
            <Link href="/analytics" className="text-xs font-medium text-brand hover:underline">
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
