"use client";

import { useQuery } from "@tanstack/react-query";
import dynamic from "next/dynamic";
import { useState } from "react";
import { AppShell } from "@/components/layout/app-shell";
import { Badge } from "@/components/ui/badge";
import { EmptyState } from "@/components/ui/empty-state";
import { ErrorBanner } from "@/components/ui/error-banner";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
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
  const [warehouseId, setWarehouseId] = useState("");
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
        warehouse_id: warehouseId || undefined,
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
      <div className="border-b border-[var(--border-subtle)] pb-5">
        <h1 className="text-xl font-semibold tracking-tight text-[var(--text-primary)]">
          Demand Forecast & Anomaly Detection
        </h1>
        <p className="mt-1 text-sm text-[var(--text-secondary)]">
          Outflow velocity projections and Z-score spike detection powered by FastAPI analytics.
        </p>
      </div>

      <section
        aria-label="Analytics Parameters"
        className="grid grid-cols-1 gap-3 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4 sm:grid-cols-2 lg:grid-cols-4"
      >
        <div>
          <label htmlFor="lookback-days" className="block text-xs font-medium">
            Lookback Window (days)
          </label>
          <Input
            id="lookback-days"
            type="number"
            min={1}
            max={365}
            value={lookbackDays}
            onChange={(e) => setLookbackDays(Math.max(1, Math.min(365, Number(e.target.value) || 30)))}
            className="mt-1 font-mono-tabular"
          />
        </div>

        <div>
          <label htmlFor="target-days" className="block text-xs font-medium">
            Target Stock Buffer (days)
          </label>
          <Input
            id="target-days"
            type="number"
            min={1}
            max={90}
            value={targetDays}
            onChange={(e) => setTargetDays(Math.max(1, Math.min(90, Number(e.target.value) || 14)))}
            className="mt-1 font-mono-tabular"
          />
        </div>

        <div>
          <label htmlFor="analytics-wh" className="block text-xs font-medium">
            Warehouse Filter
          </label>
          <Select
            id="analytics-wh"
            value={warehouseId}
            onChange={(e) => setWarehouseId(e.target.value)}
            className="mt-1"
          >
            <option value="">All Warehouses</option>
            {warehouses.map((w) => (
              <option key={w.id} value={w.id}>
                {w.code} — {w.name}
              </option>
            ))}
          </Select>
        </div>

        <div>
          <label htmlFor="z-threshold" className="block text-xs font-medium">
            Z-Score Threshold
          </label>
          <Input
            id="z-threshold"
            type="number"
            step={0.1}
            min={1}
            max={5}
            value={zThreshold}
            onChange={(e) => setZThreshold(Math.max(1, Math.min(5, Number(e.target.value) || 2.0)))}
            className="mt-1 font-mono-tabular"
          />
        </div>
      </section>

      {forecastQuery.error ? <ErrorBanner error={forecastQuery.error} /> : null}
      {anomaliesQuery.error ? <ErrorBanner error={anomaliesQuery.error} /> : null}

      <section className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5">
        <div className="mb-4 flex items-center justify-between">
          <h2 className="text-sm font-semibold text-[var(--text-primary)]">
            Current Stock vs Recommended Reorder Quantity
          </h2>
          <span className="text-xs font-mono-tabular text-[var(--text-secondary)]">
            {forecast.length} monitored SKU-warehouse pairs
          </span>
        </div>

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
      </section>

      <section className="space-y-3">
        <h2 className="text-sm font-semibold text-[var(--text-primary)]">Demand Forecast Matrix</h2>
        {forecastQuery.isLoading ? (
          <Skeleton className="h-44 w-full" />
        ) : forecast.length > 0 ? (
          <div className="overflow-x-auto rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)]">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-[var(--border-subtle)] bg-[var(--bg-muted)] text-xs text-[var(--text-secondary)]">
                <tr>
                  <th className="px-4 py-2.5 font-medium">SKU · Hub</th>
                  <th className="px-4 py-2.5 font-medium">Urgency</th>
                  <th className="px-4 py-2.5 font-medium text-right">Current Stock</th>
                  <th className="px-4 py-2.5 font-medium text-right">Avg Daily Outflow</th>
                  <th className="px-4 py-2.5 font-medium text-right">Days Until Stockout</th>
                  <th className="px-4 py-2.5 font-medium text-right">Reorder Qty</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border-subtle)]">
                {forecast.map((item) => (
                  <tr key={`${item.warehouse_id}-${item.product_id}`}>
                    <td className="px-4 py-3">
                      <p className="font-mono-tabular font-medium">{item.sku}</p>
                      <p className="text-xs text-[var(--text-secondary)]">
                        {item.warehouse_code} · {item.product_name}
                      </p>
                    </td>
                    <td className="px-4 py-3">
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
                    </td>
                    <td className="px-4 py-3 text-right font-mono-tabular">
                      {item.current_quantity}
                    </td>
                    <td className="px-4 py-3 text-right font-mono-tabular">
                      {item.avg_daily_outflow}
                    </td>
                    <td className="px-4 py-3 text-right font-mono-tabular text-xs">
                      {item.days_until_stockout === null
                        ? "— (No outflow)"
                        : `${item.days_until_stockout} days`}
                    </td>
                    <td className="px-4 py-3 text-right font-mono-tabular font-medium">
                      {item.recommended_reorder_qty}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <EmptyState
            title="No forecast data matches filters"
            description="Try selecting All Warehouses or increasing the lookback window."
          />
        )}
      </section>

      <section className="space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-semibold text-[var(--text-primary)]">
            Detected Outflow Anomalies (Z ≥ {zThreshold})
          </h2>
          <span className="text-xs font-mono-tabular text-[var(--text-secondary)]">
            {anomalies.length} spike events
          </span>
        </div>

        {anomaliesQuery.isLoading ? (
          <Skeleton className="h-32 w-full" />
        ) : anomalies.length > 0 ? (
          <div className="overflow-x-auto rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)]">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-[var(--border-subtle)] bg-[var(--bg-muted)] text-xs text-[var(--text-secondary)]">
                <tr>
                  <th className="px-4 py-2.5 font-medium">Date</th>
                  <th className="px-4 py-2.5 font-medium">SKU · Hub</th>
                  <th className="px-4 py-2.5 font-medium text-right">Daily Outflow</th>
                  <th className="px-4 py-2.5 font-medium text-right">Baseline Mean ± SD</th>
                  <th className="px-4 py-2.5 font-medium text-right">Z-Score</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border-subtle)]">
                {anomalies.map((anom) => (
                  <tr key={`${anom.warehouse_id}-${anom.product_id}-${anom.date}`}>
                    <td className="px-4 py-3 font-mono-tabular text-xs">{anom.date}</td>
                    <td className="px-4 py-3">
                      <span className="font-mono-tabular font-medium">{anom.sku}</span>
                      <span className="ml-1.5 text-xs text-[var(--text-secondary)]">
                        ({anom.warehouse_code})
                      </span>
                    </td>
                    <td className="px-4 py-3 text-right font-mono-tabular font-medium">
                      {anom.daily_outflow}
                    </td>
                    <td className="px-4 py-3 text-right font-mono-tabular text-xs text-[var(--text-secondary)]">
                      {anom.mean} ± {anom.stddev}
                    </td>
                    <td className="px-4 py-3 text-right">
                      <Badge tone="rose" mono>
                        z = {anom.z_score}
                      </Badge>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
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
