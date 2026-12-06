import { z } from "zod";
import { requestBlob, requestJson, type ApiResponse } from "./client";
import { ReadinessSchema, type ReadinessStatus } from "@/lib/schemas/common";
import {
  AnomalyItemSchema,
  ForecastItemSchema,
  LowStockAlertSchema,
  type AnomalyItem,
  type ForecastItem,
  type LowStockAlert,
} from "@/lib/schemas/analytics";

export function getAnalyticsApiBaseUrl(): string {
  return (process.env.NEXT_PUBLIC_ANALYTICS_API_URL ?? "http://localhost:8000").replace(/\/$/, "");
}

function buildQuery(params: Record<string, string | number | undefined>): string {
  const search = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) {
    if (v !== undefined && v !== "") {
      search.set(k, String(v));
    }
  }
  const qs = search.toString();
  return qs ? `?${qs}` : "";
}

export const analyticsApi = {
  readyz(): Promise<ApiResponse<ReadinessStatus>> {
    return requestJson(`${getAnalyticsApiBaseUrl()}/readyz`, ReadinessSchema, {}, false);
  },

  listAlerts(
    token: string,
    params: { status?: "open" | "resolved"; warehouse_id?: string } = {},
  ): Promise<ApiResponse<LowStockAlert[]>> {
    const qs = buildQuery(params);
    return requestJson(
      `${getAnalyticsApiBaseUrl()}/api/v1/alerts${qs}`,
      z.array(LowStockAlertSchema),
      { token },
    );
  },

  resolveAlert(token: string, alertId: string): Promise<ApiResponse<LowStockAlert>> {
    return requestJson(
      `${getAnalyticsApiBaseUrl()}/api/v1/alerts/${alertId}/resolve`,
      LowStockAlertSchema,
      { method: "PATCH", token },
    );
  },

  getForecast(
    token: string,
    params: { lookback_days?: number; target_days?: number; warehouse_id?: string } = {},
  ): Promise<ApiResponse<ForecastItem[]>> {
    const qs = buildQuery(params);
    return requestJson(
      `${getAnalyticsApiBaseUrl()}/api/v1/analytics/forecast${qs}`,
      z.array(ForecastItemSchema),
      { token },
    );
  },

  getAnomalies(
    token: string,
    params: { lookback_days?: number; z_threshold?: number } = {},
  ): Promise<ApiResponse<AnomalyItem[]>> {
    const qs = buildQuery(params);
    return requestJson(
      `${getAnalyticsApiBaseUrl()}/api/v1/analytics/anomalies${qs}`,
      z.array(AnomalyItemSchema),
      { token },
    );
  },

  downloadReport(
    token: string,
    format: "csv" | "pdf",
    warehouseId?: string,
  ): Promise<{ blob: Blob; filename?: string }> {
    const qs = buildQuery({ warehouse_id: warehouseId });
    return requestBlob(
      `${getAnalyticsApiBaseUrl()}/api/v1/reports/stock-summary.${format}${qs}`,
      token,
    );
  },
};
