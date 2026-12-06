import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import HomePage from "@/app/page";
import { AuthProvider } from "@/contexts/auth-context";
import { analyticsApi } from "@/lib/api/analytics-api";
import { orderApi } from "@/lib/api/order-api";

const replaceMock = vi.fn();
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), replace: replaceMock }),
  usePathname: () => "/",
}));

describe("RBAC & Command Center Visibility", () => {
  it("hides admin Transfer Stock link for staff users and shows KPI counts", async () => {
    window.localStorage.setItem(
      "stockflow.session.v1",
      JSON.stringify({
        token: "staff-jwt",
        user: {
          id: "u-2",
          email: "staff@stockflow.dev",
          full_name: "Warehouse Staff",
          role: "staff",
          created_at: "2026-01-01T00:00:00Z",
        },
      }),
    );

    vi.spyOn(orderApi, "me").mockResolvedValueOnce({
      data: {
        id: "u-2",
        email: "staff@stockflow.dev",
        full_name: "Warehouse Staff",
        role: "staff",
        created_at: "2026-01-01T00:00:00Z",
      },
      headers: {},
    });
    vi.spyOn(orderApi, "readyz").mockResolvedValue({ data: { status: "ready" }, headers: {} });
    vi.spyOn(analyticsApi, "readyz").mockResolvedValue({
      data: { status: "ready" },
      headers: {},
    });
    vi.spyOn(orderApi, "listWarehouses").mockResolvedValue({
      data: [
        {
          id: "w-1",
          code: "WH-JKT",
          name: "Jakarta Hub",
          city: "Jakarta",
          is_active: true,
          created_at: "2026-01-01T00:00:00Z",
        },
      ],
      meta: { total: 2 },
      headers: {},
    });
    vi.spyOn(orderApi, "listProducts").mockResolvedValue({
      data: [],
      meta: { total: 5 },
      headers: {},
    });
    vi.spyOn(analyticsApi, "listAlerts").mockResolvedValue({ data: [], headers: {} });
    vi.spyOn(analyticsApi, "getForecast").mockResolvedValue({ data: [], headers: {} });

    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
      <QueryClientProvider client={qc}>
        <AuthProvider>
          <HomePage />
        </AuthProvider>
      </QueryClientProvider>,
    );

    await waitFor(() => {
      expect(screen.getByRole("heading", { name: "Command Center" })).toBeInTheDocument();
      expect(screen.getByText("2")).toBeInTheDocument();
      expect(screen.getByText("5")).toBeInTheDocument();
    });

    expect(screen.queryByRole("link", { name: /Transfer Stock/i })).not.toBeInTheDocument();
    window.localStorage.clear();
  });
});
