"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { useMutation } from "@tanstack/react-query";
import { ArrowRightLeft } from "lucide-react";
import { useEffect, useState } from "react";
import { Controller, useForm } from "react-hook-form";
import { toast } from "sonner";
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
import { orderApi } from "@/lib/api/order-api";
import { formatDateTime } from "@/lib/format";
import {
  CreateTransferInputSchema,
  type CreateTransferInput,
  type StockTransfer,
} from "@/lib/schemas/inventory";

export function TransferPanel({
  token,
  warehouses,
  products,
  onSuccess,
}: {
  token: string;
  warehouses: { id: string; code: string; name: string; city?: string }[];
  products: { id: string; sku: string; name: string }[];
  onSuccess: () => void;
}) {
  const [apiError, setApiError] = useState<unknown>(null);
  const [lastTransfer, setLastTransfer] = useState<StockTransfer | null>(null);

  const {
    control,
    register,
    handleSubmit,
    reset,
    formState: { errors },
  } = useForm<CreateTransferInput>({
    resolver: zodResolver(CreateTransferInputSchema),
    defaultValues: {
      from_warehouse_id: warehouses[0]?.id ?? "",
      to_warehouse_id: warehouses[1]?.id ?? "",
      product_id: products[0]?.id ?? "",
      quantity: 1,
      note: "",
    },
  });

  useEffect(() => {
    if (warehouses.length > 0 && products.length > 0) {
      reset((prev) => ({
        ...prev,
        from_warehouse_id: prev.from_warehouse_id || warehouses[0]?.id || "",
        to_warehouse_id: prev.to_warehouse_id || warehouses[1]?.id || "",
        product_id: prev.product_id || products[0]?.id || "",
      }));
    }
  }, [warehouses, products, reset]);

  const mutation = useMutation({
    mutationFn: (input: CreateTransferInput) => orderApi.createTransfer(token, input),
    onSuccess: (res) => {
      setApiError(null);
      setLastTransfer(res.data);
      toast.success(`Transferred ${res.data.quantity} units cleanly`);
      onSuccess();
    },
    onError: (err) => setApiError(err),
  });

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
  }));

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <ArrowRightLeft className="h-4 w-4 text-primary" aria-hidden="true" />
          <span>Inter-Warehouse Atomic Stock Transfer</span>
        </CardTitle>
        <CardDescription>
          Executes deadlock-free sorted row locks across source & destination warehouses and writes
          2 audit entries.
        </CardDescription>
      </CardHeader>

      <CardContent className="space-y-4">
        {apiError ? <ErrorBanner error={apiError} /> : null}

        {lastTransfer ? (
          <div className="rounded-md border border-emerald-300 bg-emerald-50/80 px-4 py-3 text-xs text-emerald-900 dark:border-emerald-900 dark:bg-emerald-950/40 dark:text-emerald-200">
            Transfer recorded (<span className="font-mono-tabular">{lastTransfer.id.slice(0, 8)}</span>):{" "}
            <strong>{lastTransfer.quantity}</strong> units moved at{" "}
            <span className="font-mono-tabular">{formatDateTime(lastTransfer.created_at)}</span>.
          </div>
        ) : null}

        <form
          onSubmit={handleSubmit((vals) => {
            setApiError(null);
            mutation.mutate(vals);
          })}
          className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-5"
          noValidate
        >
          <div className="space-y-1.5">
            <Label htmlFor="from-wh">Source Warehouse</Label>
            <Controller
              control={control}
              name="from_warehouse_id"
              render={({ field }) => (
                <SearchableCombobox
                  id="from-wh"
                  ariaLabel="Source Warehouse"
                  value={field.value}
                  onChange={field.onChange}
                  options={warehouseOptions}
                  searchPlaceholder="Search source warehouse..."
                />
              )}
            />
            {errors.from_warehouse_id ? (
              <p className="text-xs text-rose-600">{errors.from_warehouse_id.message}</p>
            ) : null}
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="to-wh">Destination Warehouse</Label>
            <Controller
              control={control}
              name="to_warehouse_id"
              render={({ field }) => (
                <SearchableCombobox
                  id="to-wh"
                  ariaLabel="Destination Warehouse"
                  value={field.value}
                  onChange={field.onChange}
                  options={warehouseOptions}
                  searchPlaceholder="Search destination warehouse..."
                />
              )}
            />
            {errors.to_warehouse_id ? (
              <p className="text-xs text-rose-600">{errors.to_warehouse_id.message}</p>
            ) : null}
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="transfer-product">Product SKU</Label>
            <Controller
              control={control}
              name="product_id"
              render={({ field }) => (
                <SearchableCombobox
                  id="transfer-product"
                  ariaLabel="Product SKU"
                  value={field.value}
                  onChange={field.onChange}
                  options={productOptions}
                  searchPlaceholder="Search SKU or name..."
                />
              )}
            />
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="transfer-qty">Quantity</Label>
            <Input
              id="transfer-qty"
              type="number"
              min={1}
              className="font-mono-tabular"
              {...register("quantity")}
            />
            {errors.quantity ? (
              <p className="text-xs text-rose-600">{errors.quantity.message}</p>
            ) : null}
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="transfer-note">Transfer Note</Label>
            <Input
              id="transfer-note"
              placeholder="Rebalance regional hub"
              {...register("note")}
            />
            {errors.note ? <p className="text-xs text-rose-600">{errors.note.message}</p> : null}
          </div>

          <div className="sm:col-span-2 lg:col-span-5 flex justify-end pt-1">
            <Button type="submit" loading={mutation.isPending}>
              Execute Transfer
            </Button>
          </div>
        </form>
      </CardContent>
    </Card>
  );
}
