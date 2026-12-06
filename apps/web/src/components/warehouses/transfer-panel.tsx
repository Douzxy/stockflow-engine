"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { useMutation } from "@tanstack/react-query";
import { ArrowRightLeft } from "lucide-react";
import { useEffect, useState } from "react";
import { useForm } from "react-hook-form";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { ErrorBanner } from "@/components/ui/error-banner";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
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
  warehouses: { id: string; code: string; name: string }[];
  products: { id: string; sku: string; name: string }[];
  onSuccess: () => void;
}) {
  const [apiError, setApiError] = useState<unknown>(null);
  const [lastTransfer, setLastTransfer] = useState<StockTransfer | null>(null);

  const {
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

  return (
    <section className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5">
      <div className="flex items-center gap-2 border-b border-[var(--border-subtle)] pb-3">
        <ArrowRightLeft className="h-4 w-4 text-indigo-600 dark:text-indigo-400" aria-hidden="true" />
        <h2 className="text-sm font-semibold text-[var(--text-primary)]">
          Inter-Warehouse Atomic Stock Transfer
        </h2>
      </div>
      <p className="mt-2 text-xs text-[var(--text-secondary)]">
        Executes deadlock-free sorted row locks across source & destination warehouses and writes 2
        audit entries.
      </p>

      {apiError ? (
        <div className="mt-4">
          <ErrorBanner error={apiError} />
        </div>
      ) : null}

      {lastTransfer ? (
        <div className="mt-4 rounded-md border border-emerald-300 bg-emerald-50/80 px-4 py-3 text-xs text-emerald-900 dark:border-emerald-900 dark:bg-emerald-950/40 dark:text-emerald-200">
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
        className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-5"
        noValidate
      >
        <div>
          <label htmlFor="from-wh" className="block text-xs font-medium">
            Source Warehouse
          </label>
          <Select id="from-wh" className="mt-1" {...register("from_warehouse_id")}>
            {warehouses.map((w) => (
              <option key={w.id} value={w.id}>
                {w.code} — {w.name}
              </option>
            ))}
          </Select>
          {errors.from_warehouse_id ? (
            <p className="mt-1 text-xs text-rose-600">{errors.from_warehouse_id.message}</p>
          ) : null}
        </div>

        <div>
          <label htmlFor="to-wh" className="block text-xs font-medium">
            Destination Warehouse
          </label>
          <Select id="to-wh" className="mt-1" {...register("to_warehouse_id")}>
            {warehouses.map((w) => (
              <option key={w.id} value={w.id}>
                {w.code} — {w.name}
              </option>
            ))}
          </Select>
          {errors.to_warehouse_id ? (
            <p className="mt-1 text-xs text-rose-600">{errors.to_warehouse_id.message}</p>
          ) : null}
        </div>

        <div>
          <label htmlFor="transfer-product" className="block text-xs font-medium">
            Product SKU
          </label>
          <Select id="transfer-product" className="mt-1" {...register("product_id")}>
            {products.map((p) => (
              <option key={p.id} value={p.id}>
                {p.sku} — {p.name}
              </option>
            ))}
          </Select>
        </div>

        <div>
          <label htmlFor="transfer-qty" className="block text-xs font-medium">
            Quantity
          </label>
          <Input
            id="transfer-qty"
            type="number"
            min={1}
            className="mt-1 font-mono-tabular"
            {...register("quantity")}
          />
          {errors.quantity ? (
            <p className="mt-1 text-xs text-rose-600">{errors.quantity.message}</p>
          ) : null}
        </div>

        <div>
          <label htmlFor="transfer-note" className="block text-xs font-medium">
            Transfer Note
          </label>
          <Input
            id="transfer-note"
            className="mt-1"
            placeholder="Rebalance regional hub"
            {...register("note")}
          />
          {errors.note ? <p className="mt-1 text-xs text-rose-600">{errors.note.message}</p> : null}
        </div>

        <div className="sm:col-span-2 lg:col-span-5 flex justify-end pt-1">
          <Button type="submit" loading={mutation.isPending}>
            Execute Transfer
          </Button>
        </div>
      </form>
    </section>
  );
}
