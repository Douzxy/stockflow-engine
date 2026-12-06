import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import WarehousesPage from "../page";
import { TransferPanel } from "@/components/warehouses/transfer-panel";
import { AuthProvider } from "@/contexts/auth-context";
import { analyticsApi } from "@/lib/api/analytics-api";
import { ApiRequestError } from "@/lib/api/errors";
import { orderApi } from "@/lib/api/order-api";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn() }),
  usePathname: () => "/warehouses",
}));

const WAREHOUSES = [
  { id: "w-1", code: "WH-JKT", name: "Jakarta Hub" },
  { id: "w-2", code: "WH-SBY", name: "Surabaya Hub" },
];
const PRODUCTS = [{ id: "p-1", sku: "SKU-LAP-001", name: "ThinkPad Pro 14" }];

describe("Warehouses & Stock Transfers", () => {
  it("blocks same source and destination warehouse and renders 409 INSUFFICIENT_STOCK", async () => {
    const user = userEvent.setup();
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });

    render(
      <QueryClientProvider client={qc}>
        <TransferPanel
          token="admin-jwt"
          warehouses={WAREHOUSES}
          products={PRODUCTS}
          onSuccess={vi.fn()}
        />
      </QueryClientProvider>,
    );

    await user.click(screen.getByRole("combobox", { name: /Destination Warehouse/i }));
    await user.click(await screen.findByRole("option", { name: /WH-JKT/i }));
    await user.type(screen.getByLabelText(/Transfer Note/i), "Same hub check");
    await user.click(screen.getByRole("button", { name: /Execute Transfer/i }));

    expect(
      await screen.findByText(/Destination warehouse must differ from source warehouse/i),
    ).toBeInTheDocument();

    vi.spyOn(orderApi, "createTransfer").mockRejectedValueOnce(
      new ApiRequestError({
        status: 409,
        code: "INSUFFICIENT_STOCK",
        message: "Insufficient stock in WH-JKT",
        requestId: "req-xfer-409",
        details: { available: 1, requested: 5 },
      }),
    );

    await user.click(screen.getByRole("combobox", { name: /Destination Warehouse/i }));
    await user.click(await screen.findByRole("option", { name: /WH-SBY/i }));
    await user.click(screen.getByRole("button", { name: /Execute Transfer/i }));

    await waitFor(() => {
      expect(screen.getByRole("alert")).toHaveTextContent("INSUFFICIENT_STOCK");
      expect(screen.getByRole("alert")).toHaveTextContent("req-xfer-409");
      expect(screen.getByRole("alert")).toHaveTextContent("Available: 1");
    });
  });

  it("hides admin warehouse creation and transfer controls for staff role", async () => {
    window.localStorage.setItem(
      "stockflow.session.v1",
      JSON.stringify({
        token: "staff-jwt",
        user: {
          id: "u-2",
          email: "staff@stockflow.dev",
          full_name: "Staff",
          role: "staff",
          created_at: "2026-01-01T00:00:00Z",
        },
      }),
    );

    vi.spyOn(orderApi, "me").mockResolvedValueOnce({
      data: {
        id: "u-2",
        email: "staff@stockflow.dev",
        full_name: "Staff",
        role: "staff",
        created_at: "2026-01-01T00:00:00Z",
      },
      headers: {},
    });
    vi.spyOn(orderApi, "readyz").mockResolvedValue({ data: { status: "ready" }, headers: {} });
    vi.spyOn(analyticsApi, "readyz").mockResolvedValue({ data: { status: "ready" }, headers: {} });
    vi.spyOn(orderApi, "listWarehouses").mockResolvedValue({
      data: WAREHOUSES.map((w) => ({
        ...w,
        city: "Jakarta",
        is_active: true,
        created_at: "2026-01-01T00:00:00Z",
      })),
      headers: {},
    });

    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
      <QueryClientProvider client={qc}>
        <AuthProvider>
          <WarehousesPage />
        </AuthProvider>
      </QueryClientProvider>,
    );

    await waitFor(() => {
      expect(screen.getByText("WH-JKT")).toBeInTheDocument();
    });

    expect(screen.queryByRole("button", { name: /New Warehouse/i })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Execute Transfer/i })).not.toBeInTheDocument();
    window.localStorage.clear();
  });
});
