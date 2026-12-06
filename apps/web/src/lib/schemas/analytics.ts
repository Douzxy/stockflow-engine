import { z } from "zod";

export const LowStockAlertSchema = z.object({
  id: z.string(),
  warehouse_id: z.string(),
  warehouse_code: z.string().nullable().optional(),
  product_id: z.string(),
  sku: z.string().nullable().optional(),
  product_name: z.string().nullable().optional(),
  current_quantity: z.number().int(),
  min_threshold: z.number().int(),
  status: z.string(),
  last_event_id: z.string().nullable().optional(),
  triggered_at: z.string(),
  resolved_at: z.string().nullable().optional(),
});
export type LowStockAlert = z.infer<typeof LowStockAlertSchema>;

export const ForecastUrgencySchema = z.enum(["critical", "warning", "healthy"]);
export type ForecastUrgency = z.infer<typeof ForecastUrgencySchema>;

export const ForecastItemSchema = z.object({
  warehouse_id: z.string(),
  warehouse_code: z.string(),
  warehouse_name: z.string(),
  product_id: z.string(),
  sku: z.string(),
  product_name: z.string(),
  current_quantity: z.number().int(),
  min_threshold: z.number().int(),
  total_outflow: z.number().int(),
  avg_daily_outflow: z.number(),
  days_until_stockout: z.number().nullable(),
  recommended_reorder_qty: z.number().int(),
  urgency: ForecastUrgencySchema,
});
export type ForecastItem = z.infer<typeof ForecastItemSchema>;

export const AnomalyItemSchema = z.object({
  warehouse_id: z.string(),
  warehouse_code: z.string(),
  product_id: z.string(),
  sku: z.string(),
  product_name: z.string(),
  date: z.string(),
  daily_outflow: z.number().int(),
  mean: z.number(),
  stddev: z.number(),
  z_score: z.number(),
});
export type AnomalyItem = z.infer<typeof AnomalyItemSchema>;
