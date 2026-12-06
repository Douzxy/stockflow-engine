"use client";

import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import type { ForecastItem } from "@/lib/schemas/analytics";
import { cn } from "@/lib/utils";

export function ForecastChart({
  items,
  heightClass = "h-72",
}: {
  items: ForecastItem[];
  heightClass?: string;
}) {
  const chartData = items.map((item) => ({
    label: `${item.sku} (${item.warehouse_code})`,
    current_quantity: item.current_quantity,
    recommended_reorder_qty: item.recommended_reorder_qty,
  }));

  return (
    <div className={cn("w-full", heightClass)}>
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={chartData} margin={{ top: 10, right: 16, left: 42, bottom: 18 }}>
          <CartesianGrid strokeDasharray="3 3" stroke="#e5e2da" vertical={false} />
          <XAxis
            dataKey="label"
            tick={{ fontSize: 11, fill: "#57534e" }}
            interval={0}
            angle={-15}
            textAnchor="end"
            height={60}
          />
          <YAxis tick={{ fontSize: 11, fill: "#57534e" }} allowDecimals={false} />
          <Tooltip
            contentStyle={{
              backgroundColor: "var(--card)",
              borderColor: "var(--border)",
              borderRadius: "6px",
              fontSize: "12px",
            }}
          />
          <Legend wrapperStyle={{ fontSize: "12px" }} />
          <Bar
            dataKey="current_quantity"
            name="Current Stock"
            fill="#0f766e"
            isAnimationActive={false}
            radius={[3, 3, 0, 0]}
          />
          <Bar
            dataKey="recommended_reorder_qty"
            name="Recommended Reorder"
            fill="#d97706"
            isAnimationActive={false}
            radius={[3, 3, 0, 0]}
          />
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}
