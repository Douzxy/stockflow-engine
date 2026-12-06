import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import AlertsPage from "@/app/alerts/page";
import AnalyticsPage from "@/app/analytics/page";
import { AuthProvider } from "@/contexts/auth-context";
import { analyticsApi } from "@/lib/api/analytics-api";
import { orderApi } from "@/lib/api/order-api";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn() }),
  usePathname: () => "/analytics",
}));

vi.mock("next/dynamic", () => ({
  default: () => function MockForecastChart() {
    return <div data-testid="forecast-chart-mock" />;
  },
}));

function seedSession(role: "admin" | "staff") {
  const user = {
    id: role === "admin" ? "u-1" : "u-2",
    email: `${role}@stockflow.dev`,
    full_name: role === "admin" ? "StockFlow Admin" : "Warehouse Staff",
    role,
    created_at: "2026-01-01T00:00:00Z",
  };
  window.localStorage.setItem(
    "stockflow.session.v1",
    JSON.stringify({ token: `${role}-jwt`, user }),
  );
  vi.spyOn(orderApi, "me").mockResolvedValueOnce({ data: user, headers: {} });
  vi.spyOn(orderApi, "readyz").mockResolvedValue({ data: { status: "ready" }, headers: {} });
  vi.spyOn(analyticsApi, "readyz").mockResolvedValue({ data: { status: "ready" }, headers: {} });
  vi.spyOn(orderApi, "listWarehouses").mockResolvedValue({ data: [], headers: {} });
}

describe("Analytics & Alerts Views", () => {
  it("renders '— (No outflow)' when days_until_stockout is null", async () => {
    seedSession("admin");
    vi.spyOn(analyticsApi, "getForecast").mockResolvedValue({
      data: [
        {
          warehouse_id: "w-1",
          warehouse_code: "WH-JKT",
          warehouse_name: "Jakarta Hub",
          product_id: "p-1",
          sku: "SKU-RTR-005",
          product_name: "Dual-WAN Router",
          current_quantity: 30,
          min_threshold: 10,
          total_outflow: 0,
          avg_daily_outflow: 0,
          days_until_stockout: null,
          recommended_reorder_qty: 0,
          urgency: "healthy",
        },
      ],
      headers: {},
    });
    vi.spyOn(analyticsApi, "getAnomalies").mockResolvedValue({ data: [], headers: {} });

    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
      <QueryClientProvider client={qc}>
        <AuthProvider>
          <AnalyticsPage />
        </AuthProvider>
      </QueryClientProvider>,
    );

    expect(await screen.findByText(/— \(No outflow\)/i)).toBeInTheDocument();
    expect(screen.getByText(/No outflow spikes detected/i)).toBeInTheDocument();
    window.localStorage.clear();
  });

  it("hides Resolve button for staff and exports CSV with Bearer header instead of query token", async () => {
    const user = userEvent.setup();
    seedSession("staff");
    vi.spyOn(analyticsApi, "listAlerts").mockResolvedValue({
      data: [
        {
          id: "alert-1",
          warehouse_id: "w-1",
          warehouse_code: "WH-JKT",
          product_id: "p-1",
          sku: "SKU-KEY-003",
          product_name: "Keyboard",
          current_quantity: 5,
          min_threshold: 10,
          status: "open",
          triggered_at: "2026-12-06T00:00:00Z",
        },
      ],
      headers: {},
    });

    const createObjUrl = vi.fn(() => "blob:http://localhost/report");
    const revokeObjUrl = vi.fn();
    Object.defineProperty(URL, "createObjectURL", { value: createObjUrl, configurable: true });
    Object.defineProperty(URL, "revokeObjectURL", { value: revokeObjUrl, configurable: true });

    const fetchSpy = vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(
      new Response("sku,quantity\nSKU-KEY-003,5\n", {
        status: 200,
        headers: {
          "Content-Type": "text/csv",
          "Content-Disposition": 'attachment; filename="stock-summary.csv"',
        },
      }),
    );

    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
      <QueryClientProvider client={qc}>
        <AuthProvider>
          <AlertsPage />
        </AuthProvider>
      </QueryClientProvider>,
    );

    expect(await screen.findByText("SKU-KEY-003")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Resolve/i })).not.toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: /Download CSV/i }));
    await waitFor(() => {
      expect(fetchSpy).toHaveBeenCalledTimes(1);
    });

    const [url, init] = fetchSpy.mock.calls[0]!;
    expect(String(url)).toContain("/api/v1/reports/stock-summary.csv");
    expect(String(url)).not.toContain("token=");
    expect((init?.headers as Record<string, string>)?.Authorization).toBe("Bearer staff-jwt");
    expect(revokeObjUrl).toHaveBeenCalledWith("blob:http://localhost/report");
    window.localStorage.clear();
  });
});
