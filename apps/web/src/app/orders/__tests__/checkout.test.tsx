import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { OrderCheckoutForm } from "@/components/orders/order-checkout-form";
import { ApiRequestError } from "@/lib/api/errors";
import { orderApi } from "@/lib/api/order-api";
import type { Product, Warehouse } from "@/lib/schemas/inventory";

const WAREHOUSES: Warehouse[] = [
  {
    id: "w-1",
    code: "WH-JKT",
    name: "Jakarta Hub",
    city: "Jakarta",
    is_active: true,
    created_at: "2026-01-01T00:00:00Z",
  },
];

const PRODUCTS: Product[] = [
  {
    id: "p-1",
    sku: "SKU-LAP-001",
    name: "ThinkPad Pro 14",
    category: "Electronics",
    unit_price: 14500000,
    is_active: true,
    created_at: "2026-01-01T00:00:00Z",
    updated_at: "2026-01-01T00:00:00Z",
  },
];

describe("OrderCheckoutForm & Idempotency", () => {
  it("keeps Idempotency-Key identical on replay and blocks empty cart submission", async () => {
    const user = userEvent.setup();
    const createOrderSpy = vi.spyOn(orderApi, "createOrder").mockResolvedValue({
      data: {
        id: "ord-1",
        order_number: "ORD-20261206-0001",
        user_id: "u-1",
        status: "confirmed",
        total_amount: 14500000,
        idempotency_key: "fixed-key",
        created_at: "2026-12-06T00:00:00Z",
      },
      headers: {},
    });

    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
      <QueryClientProvider client={qc}>
        <OrderCheckoutForm
          token="jwt-1"
          warehouses={WAREHOUSES}
          products={PRODUCTS}
          onOrderConfirmed={vi.fn()}
        />
      </QueryClientProvider>,
    );

    const activeKey = screen.getByTestId("active-idempotency-key").textContent!;
    expect(activeKey.length).toBeGreaterThan(8);

    await user.click(screen.getByRole("button", { name: /Confirm Order Checkout/i }));
    await waitFor(() => {
      expect(screen.getByTestId("order-confirmation-callout")).toHaveTextContent(
        "ORD-20261206-0001",
      );
    });

    await user.click(screen.getByRole("button", { name: /Replay Same Request & Key/i }));
    await waitFor(() => {
      expect(createOrderSpy).toHaveBeenCalledTimes(2);
    });
    expect(createOrderSpy.mock.calls[0]?.[2]).toBe(activeKey);
    expect(createOrderSpy.mock.calls[1]?.[2]).toBe(activeKey);

    // Removing the only item blocks submission via Zod validation
    await user.click(screen.getByRole("button", { name: /Remove line item 1/i }));
    await user.click(screen.getByRole("button", { name: /Confirm Order Checkout/i }));
    expect(await screen.findByText(/Add at least one line item/i)).toBeInTheDocument();
  });

  it("renders one-click key recovery on 422 IDEMPOTENCY_CONFLICT", async () => {
    const user = userEvent.setup();
    vi.spyOn(orderApi, "createOrder").mockRejectedValueOnce(
      new ApiRequestError({
        status: 422,
        code: "IDEMPOTENCY_CONFLICT",
        message: "Payload does not match previous key",
        requestId: "req-idem-422",
      }),
    );

    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
      <QueryClientProvider client={qc}>
        <OrderCheckoutForm
          token="jwt-1"
          warehouses={WAREHOUSES}
          products={PRODUCTS}
          onOrderConfirmed={vi.fn()}
        />
      </QueryClientProvider>,
    );

    const initialKey = screen.getByTestId("active-idempotency-key").textContent;
    await user.click(screen.getByRole("button", { name: /Confirm Order Checkout/i }));

    const recoveryBtn = await screen.findByRole("button", { name: /Generate Fresh Key/i });
    await user.click(recoveryBtn);

    const nextKey = screen.getByTestId("active-idempotency-key").textContent;
    expect(nextKey).not.toBe(initialKey);
  });
});
