"use client";

import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { AppShell } from "@/components/layout/app-shell";
import { OrderCheckoutForm } from "@/components/orders/order-checkout-form";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { ErrorBanner } from "@/components/ui/error-banner";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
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
      <div className="border-b border-border pb-5">
        <h1 className="text-xl font-semibold tracking-tight text-foreground">
          Orders & Idempotent Checkout
        </h1>
        <p className="mt-1 text-sm text-muted-foreground">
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
          <h2 className="text-sm font-semibold text-foreground">Order History</h2>
          <span className="text-xs font-mono-tabular text-muted-foreground">
            {totalOrders} total orders
          </span>
        </div>

        {ordersQuery.error ? <ErrorBanner error={ordersQuery.error} /> : null}

        {ordersQuery.isLoading ? (
          <Card className="space-y-2 p-4">
            <Skeleton className="h-10 w-full" />
            <Skeleton className="h-10 w-full" />
          </Card>
        ) : orders.length > 0 ? (
          <Card className="overflow-hidden">
            <Table>
              <TableHeader>
                <TableRow className="hover:bg-transparent">
                  <TableHead>Order #</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead>Idempotency Key</TableHead>
                  <TableHead className="text-right">Total</TableHead>
                  <TableHead className="text-right">Created</TableHead>
                  <TableHead className="text-right">Details</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {orders.map((ord) => (
                  <TableRow key={ord.id}>
                    <TableCell className="font-mono-tabular font-medium">
                      {ord.order_number}
                    </TableCell>
                    <TableCell>
                      <Badge tone={ord.status === "confirmed" ? "emerald" : "neutral"} mono>
                        {ord.status}
                      </Badge>
                    </TableCell>
                    <TableCell className="text-xs font-mono-tabular text-muted-foreground">
                      {ord.idempotency_key ? `${ord.idempotency_key.slice(0, 14)}…` : "—"}
                    </TableCell>
                    <TableCell className="text-right font-mono-tabular">
                      {formatIDR(ord.total_amount)}
                    </TableCell>
                    <TableCell className="text-right text-xs font-mono-tabular text-muted-foreground">
                      {formatDateTime(ord.created_at)}
                    </TableCell>
                    <TableCell className="text-right">
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={() => setSelectedOrderId(ord.id)}
                      >
                        Inspect
                      </Button>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </Card>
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
            <span className="text-xs font-mono-tabular text-muted-foreground">Page {page}</span>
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
        onOpenChange={(open) => {
          if (!open) setSelectedOrderId(null);
        }}
      >
        <SheetContent>
          <SheetHeader>
            <SheetTitle>{orderDetail ? `Order ${orderDetail.order_number}` : "Order Detail"}</SheetTitle>
            {orderDetail ? <SheetDescription>ID: {orderDetail.id}</SheetDescription> : null}
          </SheetHeader>

          <div className="flex-1 overflow-y-auto px-5 py-4">
            {orderDetailQuery.isLoading ? (
              <div className="space-y-3">
                <Skeleton className="h-10 w-full" />
                <Skeleton className="h-24 w-full" />
              </div>
            ) : orderDetailQuery.error ? (
              <ErrorBanner error={orderDetailQuery.error} />
            ) : orderDetail ? (
              <div className="space-y-4 text-sm">
                <div className="grid grid-cols-2 gap-3 rounded-lg border border-border bg-background p-3 text-xs">
                  <div>
                    <p className="text-muted-foreground">Status</p>
                    <Badge className="mt-1" tone="emerald" mono>
                      {orderDetail.status}
                    </Badge>
                  </div>
                  <div>
                    <p className="text-muted-foreground">Total Amount</p>
                    <p className="mt-1 font-mono-tabular font-semibold">
                      {formatIDR(orderDetail.total_amount)}
                    </p>
                  </div>
                  <div className="col-span-2">
                    <p className="text-muted-foreground">Idempotency-Key</p>
                    <p className="mt-1 break-all font-mono-tabular">
                      {orderDetail.idempotency_key ?? "—"}
                    </p>
                  </div>
                </div>

                <div>
                  <h3 className="mb-2 text-xs font-semibold text-muted-foreground">Line Items</h3>
                  {orderDetail.items && orderDetail.items.length > 0 ? (
                    <div className="divide-y divide-border rounded-lg border border-border">
                      {orderDetail.items.map((item) => (
                        <div
                          key={item.id}
                          className="flex items-center justify-between px-4 py-3 text-xs"
                        >
                          <div>
                            <p className="font-mono-tabular">Product: {item.product_id.slice(0, 8)}…</p>
                            <p className="mt-0.5 font-mono-tabular text-muted-foreground">
                              Warehouse: {item.warehouse_id.slice(0, 8)}…
                            </p>
                          </div>
                          <div className="text-right font-mono-tabular">
                            <p>
                              {item.quantity} × {formatIDR(item.unit_price)}
                            </p>
                            <p className="font-semibold">
                              {formatIDR(item.quantity * item.unit_price)}
                            </p>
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
          </div>
        </SheetContent>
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
