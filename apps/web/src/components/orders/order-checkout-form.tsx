"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { useMutation } from "@tanstack/react-query";
import { KeyRound, Plus, RotateCcw, Trash2 } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { Controller, useFieldArray, useForm, useWatch } from "react-hook-form";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { ErrorBanner } from "@/components/ui/error-banner";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { SearchableCombobox } from "@/components/wms/searchable-combobox";
import { ApiRequestError } from "@/lib/api/errors";
import { orderApi } from "@/lib/api/order-api";
import { formatIDR } from "@/lib/format";
import {
  CreateOrderInputSchema,
  type CreateOrderInput,
  type Order,
  type Product,
  type Warehouse,
} from "@/lib/schemas/inventory";

function generateKey(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }
  return `idem-${Date.now()}-${Math.random().toString(16).slice(2)}`;
}

export function OrderCheckoutForm({
  token,
  warehouses,
  products,
  onOrderConfirmed,
}: {
  token: string;
  warehouses: Warehouse[];
  products: Product[];
  onOrderConfirmed: () => void;
}) {
  const [idempotencyKey, setIdempotencyKey] = useState<string>(() => generateKey());
  const [apiError, setApiError] = useState<unknown>(null);
  const [lastOrder, setLastOrder] = useState<{
    order: Order;
    payload: CreateOrderInput;
    key: string;
    replayed: boolean;
  } | null>(null);

  const defaultWhId = warehouses[0]?.id ?? "";
  const defaultProdId = products[0]?.id ?? "";

  const {
    control,
    register,
    handleSubmit,
    reset,
    formState: { errors },
  } = useForm<CreateOrderInput>({
    resolver: zodResolver(CreateOrderInputSchema),
    defaultValues: {
      items:
        defaultWhId && defaultProdId
          ? [{ warehouse_id: defaultWhId, product_id: defaultProdId, quantity: 1 }]
          : [],
    },
  });

  const { fields, append, remove } = useFieldArray({ control, name: "items" });
  const watchedItems = useWatch({ control, name: "items" }) ?? [];
  const seededDefaultRow = useRef(Boolean(defaultWhId && defaultProdId));

  useEffect(() => {
    if (!seededDefaultRow.current && warehouses[0]?.id && products[0]?.id) {
      seededDefaultRow.current = true;
      reset({
        items: [{ warehouse_id: warehouses[0].id, product_id: products[0].id, quantity: 1 }],
      });
    }
  }, [warehouses, products, reset]);

  const productPriceMap = new Map(products.map((p) => [p.id, p.unit_price]));
  const estimatedSubtotal = watchedItems.reduce((sum, item) => {
    const price = item?.product_id ? (productPriceMap.get(item.product_id) ?? 0) : 0;
    const qty = Number(item?.quantity) || 0;
    return sum + price * Math.max(0, qty);
  }, 0);

  const checkoutMutation = useMutation({
    mutationFn: async (vars: { payload: CreateOrderInput; key: string; replayed: boolean }) => {
      const res = await orderApi.createOrder(token, vars.payload, vars.key);
      return { order: res.data, payload: vars.payload, key: vars.key, replayed: vars.replayed };
    },
    onSuccess: (result) => {
      setApiError(null);
      setLastOrder(result);
      toast.success(
        result.replayed
          ? `Idempotent replay returned existing order ${result.order.order_number}`
          : `Order ${result.order.order_number} confirmed`,
      );
      onOrderConfirmed();
    },
    onError: (err) => setApiError(err),
  });

  const rotateKey = () => {
    setIdempotencyKey(generateKey());
    setApiError(null);
  };

  const isIdempotencyConflict =
    apiError instanceof ApiRequestError && apiError.code === "IDEMPOTENCY_CONFLICT";

  const warehouseOptions = warehouses.map((w) => ({
    value: w.id,
    label: w.code,
    sublabel: w.name,
    meta: w.city,
  }));

  const productOptions = products.map((p) => ({
    value: p.id,
    label: p.sku,
    sublabel: p.name,
    meta: formatIDR(p.unit_price),
  }));

  return (
    <Card>
      <CardHeader className="flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="space-y-1">
          <CardTitle>Multi-Warehouse Order Checkout</CardTitle>
          <CardDescription>
            Sends deterministic <code className="font-mono-tabular">Idempotency-Key</code> header to
            prevent double stock deduction on retries.
          </CardDescription>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex items-center gap-1.5 rounded-md border border-border bg-background px-2.5 py-1.5 text-xs font-mono-tabular">
            <KeyRound className="h-3.5 w-3.5 text-primary" aria-hidden="true" />
            <span data-testid="active-idempotency-key">{idempotencyKey}</span>
          </div>
          <Button type="button" variant="outline" size="sm" onClick={rotateKey}>
            <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Generate New Key</span>
          </Button>
        </div>
      </CardHeader>

      <CardContent className="space-y-4">
        {apiError ? (
          <ErrorBanner
            error={apiError}
            action={
              isIdempotencyConflict ? (
                <Button type="button" size="sm" variant="outline" onClick={rotateKey}>
                  Generate Fresh Key
                </Button>
              ) : undefined
            }
          />
        ) : null}

        {lastOrder ? (
          <div
            data-testid="order-confirmation-callout"
            className="flex flex-col gap-3 rounded-md border border-emerald-300 bg-emerald-50/80 px-4 py-3 text-xs text-emerald-950 dark:border-emerald-900 dark:bg-emerald-950/40 dark:text-emerald-200 sm:flex-row sm:items-center sm:justify-between"
          >
            <div>
              <p className="font-medium">
                {lastOrder.replayed ? "Idempotent Replay Verified:" : "Order Confirmed:"}{" "}
                <span className="font-mono-tabular">{lastOrder.order.order_number}</span> ·{" "}
                <span className="font-mono-tabular">{formatIDR(lastOrder.order.total_amount)}</span>
              </p>
              <p className="mt-0.5 font-mono-tabular text-[11px] opacity-85">
                Key: {lastOrder.key}
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <Button
                type="button"
                size="sm"
                variant="outline"
                loading={checkoutMutation.isPending}
                onClick={() =>
                  checkoutMutation.mutate({
                    payload: lastOrder.payload,
                    key: lastOrder.key,
                    replayed: true,
                  })
                }
              >
                Replay Same Request & Key
              </Button>
              <Button type="button" size="sm" onClick={rotateKey}>
                New Key for Next Order
              </Button>
            </div>
          </div>
        ) : null}

        <form
          onSubmit={handleSubmit((payload) => {
            setApiError(null);
            checkoutMutation.mutate({ payload, key: idempotencyKey, replayed: false });
          })}
          className="space-y-3"
          noValidate
        >
          {fields.map((field, index) => (
            <div
              key={field.id}
              className="grid grid-cols-1 gap-3 rounded-md border border-border bg-background p-3 sm:grid-cols-[1fr_1.5fr_104px_auto] sm:items-end"
            >
              <div className="space-y-1.5">
                <Label htmlFor={`item-wh-${index}`}>Warehouse</Label>
                <Controller
                  control={control}
                  name={`items.${index}.warehouse_id`}
                  render={({ field: whField }) => (
                    <SearchableCombobox
                      id={`item-wh-${index}`}
                      ariaLabel={`Warehouse row ${index + 1}`}
                      value={whField.value}
                      onChange={whField.onChange}
                      options={warehouseOptions}
                      searchPlaceholder="Search warehouse code or city..."
                    />
                  )}
                />
              </div>

              <div className="space-y-1.5">
                <Label htmlFor={`item-prod-${index}`}>Product SKU</Label>
                <Controller
                  control={control}
                  name={`items.${index}.product_id`}
                  render={({ field: prodField }) => (
                    <SearchableCombobox
                      id={`item-prod-${index}`}
                      ariaLabel={`Product SKU row ${index + 1}`}
                      value={prodField.value}
                      onChange={prodField.onChange}
                      options={productOptions}
                      searchPlaceholder="Search SKU or product name..."
                    />
                  )}
                />
              </div>

              <div className="space-y-1.5">
                <Label htmlFor={`item-qty-${index}`}>Qty</Label>
                <Input
                  id={`item-qty-${index}`}
                  type="number"
                  min={1}
                  className="font-mono-tabular"
                  {...register(`items.${index}.quantity`)}
                />
              </div>

              <Button
                type="button"
                variant="ghost"
                size="icon"
                aria-label={`Remove line item ${index + 1}`}
                onClick={() => remove(index)}
              >
                <Trash2 className="h-4 w-4 text-rose-600" />
              </Button>
            </div>
          ))}

          {errors.items?.message ? (
            <p className="text-xs text-rose-600 dark:text-rose-400">{errors.items.message}</p>
          ) : null}
          {errors.items?.root?.message ? (
            <p className="text-xs text-rose-600 dark:text-rose-400">{errors.items.root.message}</p>
          ) : null}

          <div className="flex flex-col gap-3 border-t border-border pt-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-center gap-3">
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={warehouses.length === 0 || products.length === 0}
                onClick={() =>
                  append({
                    warehouse_id: defaultWhId,
                    product_id: defaultProdId,
                    quantity: 1,
                  })
                }
              >
                <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Add Line Item</span>
              </Button>
              <Badge tone="neutral" mono>
                Est. Subtotal: {formatIDR(estimatedSubtotal)}
              </Badge>
            </div>

            <Button type="submit" loading={checkoutMutation.isPending}>
              Confirm Order Checkout
            </Button>
          </div>
        </form>
      </CardContent>
    </Card>
  );
}
