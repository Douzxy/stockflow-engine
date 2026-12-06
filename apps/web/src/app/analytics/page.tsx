"use client";

import { useQuery } from "@tanstack/react-query";
import dynamic from "next/dynamic";
import { useState } from "react";
import { AppShell } from "@/components/layout/app-shell";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { ErrorBanner } from "@/components/ui/error-banner";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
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

const ForecastChart = dynamic(
  () => import("@/components/analytics/forecast-chart").then((m) => m.ForecastChart),
  {
    ssr: false,
    loading: () => <Skeleton className="h-72 w-full" />,
  },
);

function AnalyticsContent() {
  const { token } = useAuth();
  const [lookbackDays, setLookbackDays] = useState(30);
  const [targetDays, setTargetDays] = useState(14);
  const [warehouseId, setWarehouseId] = useState("all");
  const [zThreshold, setZThreshold] = useState(2.0);

  const warehousesQuery = useQuery({
    queryKey: ["warehouses", "all"],
    queryFn: () => orderApi.listWarehouses(token!, 1, 50),
    enabled: Boolean(token),
  });

  const forecastQuery = useQuery({
    queryKey: ["forecast", lookbackDays, targetDays, warehouseId],
    queryFn: () =>
      analyticsApi.getForecast(token!, {
        lookback_days: lookbackDays,
        target_days: targetDays,
        warehouse_id: warehouseId === "all" ? undefined : warehouseId,
      }),
    enabled: Boolean(token),
  });

  const anomaliesQuery = useQuery({
    queryKey: ["anomalies", lookbackDays, zThreshold],
    queryFn: () =>
      analyticsApi.getAnomalies(token!, {
        lookback_days: lookbackDays,
        z_threshold: zThreshold,
      }),
    enabled: Boolean(token),
  });

  const warehouses = warehousesQuery.data?.data ?? [];
  const forecast = forecastQuery.data?.data ?? [];
  const anomalies = anomaliesQuery.data?.data ?? [];

  return (
    <div className="space-y-6">
      <div className="border-b border-border pb-5">
        <h1 className="text-xl font-semibold tracking-tight text-foreground">
          Demand Forecast & Anomaly Detection
        </h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Outflow velocity projections and Z-score spike detection powered by FastAPI analytics.
        </p>
      </div>

      <Card aria-label="Analytics Parameters">
        <CardContent className="grid grid-cols-1 gap-3 p-4 sm:grid-cols-2 lg:grid-cols-4">
          <div className="space-y-1.5">
            <Label htmlFor="lookback-days">Lookback Window (days)</Label>
            <Input
              id="lookback-days"
              type="number"
              min={1}
              max={365}
              value={lookbackDays}
              onChange={(e) =>
                setLookbackDays(Math.max(1, Math.min(365, Number(e.target.value) || 30)))
              }
              className="font-mono-tabular"
            />
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="target-days">Target Stock Buffer (days)</Label>
            <Input
              id="target-days"
              type="number"
              min={1}
              max={90}
              value={targetDays}
              onChange={(e) =>
                setTargetDays(Math.max(1, Math.min(90, Number(e.target.value) || 14)))
              }
              className="font-mono-tabular"
            />
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="analytics-wh">Warehouse Filter</Label>
            <Select value={warehouseId} onValueChange={setWarehouseId}>
              <SelectTrigger id="analytics-wh" aria-label="Warehouse Filter">
                <SelectValue placeholder="All Warehouses" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All Warehouses</SelectItem>
                {warehouses.map((w) => (
                  <SelectItem key={w.id} value={w.id}>
                    {w.code} — {w.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="z-threshold">Z-Score Threshold</Label>
            <Input
              id="z-threshold"
              type="number"
              step={0.1}
              min={1}
              max={5}
              value={zThreshold}
              onChange={(e) =>
                setZThreshold(Math.max(1, Math.min(5, Number(e.target.value) || 2.0)))
              }
              className="font-mono-tabular"
            />
          </div>
        </CardContent>
      </Card>

      {forecastQuery.error ? <ErrorBanner error={forecastQuery.error} /> : null}
      {anomaliesQuery.error ? <ErrorBanner error={anomaliesQuery.error} /> : null}

      <Card>
        <CardHeader className="flex-row items-center justify-between space-y-0">
          <CardTitle>Current Stock vs Recommended Reorder Quantity</CardTitle>
          <span className="text-xs font-mono-tabular text-muted-foreground">
            {forecast.length} monitored SKU-warehouse pairs
          </span>
        </CardHeader>
        <CardContent>
          {forecastQuery.isLoading ? (
            <Skeleton className="h-72 w-full" />
          ) : forecast.length > 0 ? (
            <ForecastChart items={forecast} />
          ) : (
            <EmptyState
              title="No forecast records available"
              description="Adjust your warehouse filter or create stock records in /inventory."
            />
          )}
        </CardContent>
      </Card>

      <section className="space-y-3">
        <h2 className="text-sm font-semibold text-foreground">Demand Forecast Matrix</h2>
        {forecastQuery.isLoading ? (
          <Skeleton className="h-44 w-full" />
        ) : forecast.length > 0 ? (
          <Card className="overflow-hidden">
            <Table>
              <TableHeader>
                <TableRow className="hover:bg-transparent">
                  <TableHead>SKU · Hub</TableHead>
                  <TableHead>Urgency</TableHead>
                  <TableHead>Stock / Min</TableHead>
                  <TableHead className="text-right">Avg Daily Outflow</TableHead>
                  <TableHead className="text-right">Days Until Stockout</TableHead>
                  <TableHead className="text-right">Reorder Qty</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {forecast.map((item) => (
                  <TableRow key={`${item.warehouse_id}-${item.product_id}`}>
                    <TableCell>
                      <p className="font-mono-tabular font-medium">{item.sku}</p>
                      <p className="text-xs text-muted-foreground">
                        {item.warehouse_code} · {item.product_name}
                      </p>
                    </TableCell>
                    <TableCell>
                      <Badge
                        tone={
                          item.urgency === "critical"
                            ? "rose"
                            : item.urgency === "warning"
                              ? "amber"
                              : "emerald"
                        }
                        mono
                      >
                        {item.urgency}
                      </Badge>
                    </TableCell>
                    <TableCell>
                      <StockHealthBar
                        quantity={item.current_quantity}
                        minThreshold={item.min_threshold}
                      />
                    </TableCell>
                    <TableCell className="text-right font-mono-tabular">
                      {item.avg_daily_outflow}
                    </TableCell>
                    <TableCell className="text-right font-mono-tabular text-xs">
                      {item.days_until_stockout === null
                        ? "— (No outflow)"
                        : `${item.days_until_stockout} days`}
                    </TableCell>
                    <TableCell className="text-right font-mono-tabular font-medium">
                      {item.recommended_reorder_qty}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </Card>
        ) : (
          <EmptyState
            title="No forecast data matches filters"
            description="Try selecting All Warehouses or increasing the lookback window."
          />
        )}
      </section>

      <section className="space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-semibold text-foreground">
            Detected Outflow Anomalies (Z ≥ {zThreshold})
          </h2>
          <span className="text-xs font-mono-tabular text-muted-foreground">
            {anomalies.length} spike events
          </span>
        </div>

        {anomaliesQuery.isLoading ? (
          <Skeleton className="h-32 w-full" />
        ) : anomalies.length > 0 ? (
          <Card className="overflow-hidden">
            <Table>
              <TableHeader>
                <TableRow className="hover:bg-transparent">
                  <TableHead>Date</TableHead>
                  <TableHead>SKU · Hub</TableHead>
                  <TableHead className="text-right">Daily Outflow</TableHead>
                  <TableHead className="text-right">Baseline Mean ± SD</TableHead>
                  <TableHead className="text-right">Z-Score</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {anomalies.map((anom) => (
                  <TableRow key={`${anom.warehouse_id}-${anom.product_id}-${anom.date}`}>
                    <TableCell className="font-mono-tabular text-xs">{anom.date}</TableCell>
                    <TableCell>
                      <span className="font-mono-tabular font-medium">{anom.sku}</span>
                      <span className="ml-1.5 text-xs text-muted-foreground">
                        ({anom.warehouse_code})
                      </span>
                    </TableCell>
                    <TableCell className="text-right font-mono-tabular font-medium">
                      {anom.daily_outflow}
                    </TableCell>
                    <TableCell className="text-right font-mono-tabular text-xs text-muted-foreground">
                      {anom.mean} ± {anom.stddev}
                    </TableCell>
                    <TableCell className="text-right">
                      <Badge tone="rose" mono>
                        z = {anom.z_score}
                      </Badge>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </Card>
        ) : (
          <EmptyState
            title="No outflow spikes detected"
            description={`No daily stock outflow exceeded Z-score ${zThreshold} within the past ${lookbackDays} days.`}
          />
        )}
      </section>
    </div>
  );
}

export default function AnalyticsPage() {
  return (
    <AppShell>
      <AnalyticsContent />
    </AppShell>
  );
}
