"use client";

import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { AppShell } from "@/components/layout/app-shell";
import { OrderCheckoutForm } from "@/components/orders/order-checkout-form";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { ErrorBanner } from "@/components/ui/error-banner";
import { Sheet } from "@/components/ui/sheet";
import { Skeleton } from "@/components/ui/skeleton";
import { useAuth } from "@/contexts/auth-context";
import { orderApi } from "@/lib/api/order-api";
import { formatDateTime, formatIDR } from "@/lib/format";

function OrdersContent() {
  const { token, isAdmin } = useAuth();
  const queryClient = useQueryClient();
  const [page, setPage] = useState(1);
  const [selectedOrderId, setSelectedOrderId] = useState<string | null>(null);

  const warehousesQuery = useQuery({
    queryKey: ["warehouses", "all"],
    queryFn: () => orderApi.listWarehouses(token!, 1, 50),
    enabled: Boolean(token),
  });

  const productsQuery = useQuery({
    queryKey: ["products", "for-orders"],
    queryFn: () => orderApi.listProducts(token!, { page: 1, limit: 100 }),
    enabled: Boolean(token),
  });

  const ordersQuery = useQuery({
    queryKey: ["orders", page],
    queryFn: () => orderApi.listOrders(token!, page, 20),
    enabled: Boolean(token),
  });

  const orderDetailQuery = useQuery({
    queryKey: ["order", selectedOrderId],
    queryFn: () => orderApi.getOrder(token!, selectedOrderId!),
    enabled: Boolean(token && selectedOrderId),
  });

  const warehouses = warehousesQuery.data?.data ?? [];
  const products = productsQuery.data?.data ?? [];
  const orders = ordersQuery.data?.data ?? [];
  const totalOrders = ordersQuery.data?.meta?.total ?? orders.length;
  const orderDetail = orderDetailQuery.data?.data;

  const handleOrderConfirmed = () => {
    queryClient.invalidateQueries({ queryKey: ["orders"] });
    queryClient.invalidateQueries({ queryKey: ["products"] });
    queryClient.invalidateQueries({ queryKey: ["product"] });
    queryClient.invalidateQueries({ queryKey: ["alerts"] });
    queryClient.invalidateQueries({ queryKey: ["forecast"] });
  };

  return (
    <div className="space-y-6">
      <div className="border-b border-[var(--border-subtle)] pb-5">
        <h1 className="text-xl font-semibold tracking-tight text-[var(--text-primary)]">
          Orders & Idempotent Checkout
        </h1>
        <p className="mt-1 text-sm text-[var(--text-secondary)]">
          {isAdmin
            ? "Create multi-warehouse orders, verify idempotency replays, and inspect all operator orders."
            : "Create multi-warehouse orders, verify idempotency replays, and inspect your own order history."}
        </p>
      </div>

      {warehousesQuery.error ? <ErrorBanner error={warehousesQuery.error} /> : null}
      {productsQuery.error ? <ErrorBanner error={productsQuery.error} /> : null}

      {warehouses.length > 0 && products.length > 0 && token ? (
        <OrderCheckoutForm
          token={token}
          warehouses={warehouses}
          products={products}
          onOrderConfirmed={handleOrderConfirmed}
        />
      ) : (
        <Skeleton className="h-44 w-full" />
      )}

      <section className="space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-semibold text-[var(--text-primary)]">Order History</h2>
          <span className="text-xs font-mono-tabular text-[var(--text-secondary)]">
            {totalOrders} total orders
          </span>
        </div>

        {ordersQuery.error ? <ErrorBanner error={ordersQuery.error} /> : null}

        {ordersQuery.isLoading ? (
          <div className="space-y-2 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4">
            <Skeleton className="h-10 w-full" />
            <Skeleton className="h-10 w-full" />
          </div>
        ) : orders.length > 0 ? (
          <div className="overflow-x-auto rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)]">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-[var(--border-subtle)] bg-[var(--bg-muted)] text-xs text-[var(--text-secondary)]">
                <tr>
                  <th className="px-4 py-2.5 font-medium">Order #</th>
                  <th className="px-4 py-2.5 font-medium">Status</th>
                  <th className="px-4 py-2.5 font-medium">Idempotency Key</th>
                  <th className="px-4 py-2.5 font-medium text-right">Total</th>
                  <th className="px-4 py-2.5 font-medium text-right">Created</th>
                  <th className="px-4 py-2.5 font-medium text-right">Details</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border-subtle)]">
                {orders.map((ord) => (
                  <tr key={ord.id} className="hover:bg-[var(--bg-canvas)]">
                    <td className="px-4 py-3 font-mono-tabular font-medium">{ord.order_number}</td>
                    <td className="px-4 py-3">
                      <Badge tone={ord.status === "confirmed" ? "emerald" : "neutral"} mono>
                        {ord.status}
                      </Badge>
                    </td>
                    <td className="px-4 py-3 text-xs font-mono-tabular text-[var(--text-secondary)]">
                      {ord.idempotency_key ? `${ord.idempotency_key.slice(0, 14)}…` : "—"}
                    </td>
                    <td className="px-4 py-3 text-right font-mono-tabular">
                      {formatIDR(ord.total_amount)}
                    </td>
                    <td className="px-4 py-3 text-right text-xs font-mono-tabular text-[var(--text-secondary)]">
                      {formatDateTime(ord.created_at)}
                    </td>
                    <td className="px-4 py-3 text-right">
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={() => setSelectedOrderId(ord.id)}
                      >
                        Inspect
                      </Button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <EmptyState
            title="No orders placed yet"
            description="Submit an order using the checkout builder above to observe atomic stock deduction."
          />
        )}

        {totalOrders > 20 ? (
          <div className="flex items-center justify-end gap-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={page <= 1}
              onClick={() => setPage((p) => Math.max(1, p - 1))}
            >
              Previous
            </Button>
            <span className="text-xs font-mono-tabular text-[var(--text-secondary)]">
              Page {page}
            </span>
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={page * 20 >= totalOrders}
              onClick={() => setPage((p) => p + 1)}
            >
              Next
            </Button>
          </div>
        ) : null}
      </section>

      <Sheet
        open={Boolean(selectedOrderId)}
        onClose={() => setSelectedOrderId(null)}
        title={orderDetail ? `Order ${orderDetail.order_number}` : "Order Detail"}
        subtitle={orderDetail ? `ID: ${orderDetail.id}` : undefined}
      >
        {orderDetailQuery.isLoading ? (
          <div className="space-y-3">
            <Skeleton className="h-10 w-full" />
            <Skeleton className="h-24 w-full" />
          </div>
        ) : orderDetailQuery.error ? (
          <ErrorBanner error={orderDetailQuery.error} />
        ) : orderDetail ? (
          <div className="space-y-4 text-sm">
            <div className="grid grid-cols-2 gap-3 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-3 text-xs">
              <div>
                <p className="text-[var(--text-secondary)]">Status</p>
                <Badge className="mt-1" tone="emerald" mono>
                  {orderDetail.status}
                </Badge>
              </div>
              <div>
                <p className="text-[var(--text-secondary)]">Total Amount</p>
                <p className="mt-1 font-mono-tabular font-semibold">
                  {formatIDR(orderDetail.total_amount)}
                </p>
              </div>
              <div className="col-span-2">
                <p className="text-[var(--text-secondary)]">Idempotency-Key</p>
                <p className="mt-1 break-all font-mono-tabular">
                  {orderDetail.idempotency_key ?? "—"}
                </p>
              </div>
            </div>

            <div>
              <h3 className="mb-2 text-xs font-semibold uppercase tracking-wide text-[var(--text-secondary)]">
                Line Items
              </h3>
              {orderDetail.items && orderDetail.items.length > 0 ? (
                <div className="divide-y divide-[var(--border-subtle)] rounded-lg border border-[var(--border-subtle)]">
                  {orderDetail.items.map((item) => (
                    <div key={item.id} className="flex items-center justify-between px-4 py-3 text-xs">
                      <div>
                        <p className="font-mono-tabular">Product: {item.product_id.slice(0, 8)}…</p>
                        <p className="mt-0.5 font-mono-tabular text-[var(--text-secondary)]">
                          Warehouse: {item.warehouse_id.slice(0, 8)}…
                        </p>
                      </div>
                      <div className="text-right font-mono-tabular">
                        <p>
                          {item.quantity} × {formatIDR(item.unit_price)}
                        </p>
                        <p className="font-semibold">{formatIDR(item.quantity * item.unit_price)}</p>
                      </div>
                    </div>
                  ))}
                </div>
              ) : (
                <EmptyState
                  title="No line items returned"
                  description="Line items are recorded in order_items."
                />
              )}
            </div>
          </div>
        ) : null}
      </Sheet>
    </div>
  );
}

export default function OrdersPage() {
  return (
    <AppShell>
      <OrdersContent />
    </AppShell>
  );
}
