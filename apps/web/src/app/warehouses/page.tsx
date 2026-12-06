"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Plus } from "lucide-react";
import { useState } from "react";
import { useForm } from "react-hook-form";
import { toast } from "sonner";
import { AppShell } from "@/components/layout/app-shell";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { EmptyState } from "@/components/ui/empty-state";
import { ErrorBanner } from "@/components/ui/error-banner";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { TransferPanel } from "@/components/warehouses/transfer-panel";
import { useAuth } from "@/contexts/auth-context";
import { orderApi } from "@/lib/api/order-api";
import { formatDateTime } from "@/lib/format";
import {
  CreateWarehouseInputSchema,
  type CreateWarehouseInput,
} from "@/lib/schemas/inventory";

function WarehousesContent() {
  const { token, isAdmin } = useAuth();
  const queryClient = useQueryClient();
  const [createOpen, setCreateOpen] = useState(false);

  const warehousesQuery = useQuery({
    queryKey: ["warehouses", "all"],
    queryFn: () => orderApi.listWarehouses(token!, 1, 50),
    enabled: Boolean(token),
  });

  const productsQuery = useQuery({
    queryKey: ["products", "for-transfer"],
    queryFn: () => orderApi.listProducts(token!, { page: 1, limit: 100 }),
    enabled: Boolean(token && isAdmin),
  });

  const warehouses = warehousesQuery.data?.data ?? [];
  const products = productsQuery.data?.data ?? [];

  const handleRefreshAll = () => {
    queryClient.invalidateQueries({ queryKey: ["warehouses"] });
    queryClient.invalidateQueries({ queryKey: ["products"] });
    queryClient.invalidateQueries({ queryKey: ["product"] });
    queryClient.invalidateQueries({ queryKey: ["alerts"] });
    queryClient.invalidateQueries({ queryKey: ["forecast"] });
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 border-b border-[var(--border-subtle)] pb-5 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-xl font-semibold tracking-tight text-[var(--text-primary)]">
            Warehouses & Transfers
          </h1>
          <p className="mt-1 text-sm text-[var(--text-secondary)]">
            Active fulfillment hubs and atomic inter-warehouse stock rebalancing.
          </p>
        </div>

        {isAdmin ? (
          <Button type="button" size="sm" onClick={() => setCreateOpen(true)}>
            <Plus className="h-3.5 w-3.5" aria-hidden="true" />
            <span>New Warehouse</span>
          </Button>
        ) : null}
      </div>

      {warehousesQuery.error ? <ErrorBanner error={warehousesQuery.error} /> : null}

      {warehousesQuery.isLoading ? (
        <div className="space-y-2 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4">
          <Skeleton className="h-10 w-full" />
          <Skeleton className="h-10 w-full" />
        </div>
      ) : warehouses.length > 0 ? (
        <div className="overflow-x-auto rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)]">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-[var(--border-subtle)] bg-[var(--bg-muted)] text-xs text-[var(--text-secondary)]">
              <tr>
                <th className="px-4 py-2.5 font-medium">Code</th>
                <th className="px-4 py-2.5 font-medium">Hub Name</th>
                <th className="px-4 py-2.5 font-medium">City</th>
                <th className="px-4 py-2.5 font-medium">Status</th>
                <th className="px-4 py-2.5 font-medium text-right">Created</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--border-subtle)]">
              {warehouses.map((w) => (
                <tr key={w.id}>
                  <td className="px-4 py-3 font-mono-tabular font-medium">{w.code}</td>
                  <td className="px-4 py-3 font-medium">{w.name}</td>
                  <td className="px-4 py-3 text-[var(--text-secondary)]">{w.city}</td>
                  <td className="px-4 py-3">
                    <Badge tone={w.is_active ? "emerald" : "neutral"} mono>
                      {w.is_active ? "active" : "inactive"}
                    </Badge>
                  </td>
                  <td className="px-4 py-3 text-right text-xs font-mono-tabular text-[var(--text-secondary)]">
                    {formatDateTime(w.created_at)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <EmptyState
          title="No active warehouses"
          description="Create at least two warehouses to enable multi-warehouse order fulfillment and transfers."
        />
      )}

      {isAdmin && warehouses.length >= 2 && products.length > 0 ? (
        <TransferPanel
          token={token!}
          warehouses={warehouses}
          products={products}
          onSuccess={handleRefreshAll}
        />
      ) : null}

      <CreateWarehouseDialog
        open={createOpen}
        token={token ?? ""}
        onClose={() => setCreateOpen(false)}
        onSuccess={() => {
          setCreateOpen(false);
          handleRefreshAll();
        }}
      />
    </div>
  );
}

function CreateWarehouseDialog({
  open,
  token,
  onClose,
  onSuccess,
}: {
  open: boolean;
  token: string;
  onClose: () => void;
  onSuccess: () => void;
}) {
  const [apiError, setApiError] = useState<unknown>(null);
  const {
    register,
    handleSubmit,
    reset,
    formState: { errors },
  } = useForm<CreateWarehouseInput>({
    resolver: zodResolver(CreateWarehouseInputSchema),
    defaultValues: { code: "", name: "", city: "" },
  });

  const mutation = useMutation({
    mutationFn: (input: CreateWarehouseInput) => orderApi.createWarehouse(token, input),
    onSuccess: (res) => {
      toast.success(`Created warehouse ${res.data.code}`);
      reset();
      setApiError(null);
      onSuccess();
    },
    onError: (err) => setApiError(err),
  });

  return (
    <Dialog open={open} onClose={onClose} title="Create Warehouse">
      {apiError ? (
        <div className="mb-3">
          <ErrorBanner error={apiError} />
        </div>
      ) : null}
      <form
        onSubmit={handleSubmit((vals) => {
          setApiError(null);
          mutation.mutate(vals);
        })}
        className="space-y-3"
      >
        <div>
          <label className="block text-xs font-medium">Hub Code</label>
          <Input className="mt-1 font-mono-tabular" placeholder="WH-BDG" {...register("code")} />
          {errors.code ? <p className="mt-1 text-xs text-rose-600">{errors.code.message}</p> : null}
        </div>
        <div>
          <label className="block text-xs font-medium">Warehouse Name</label>
          <Input className="mt-1" placeholder="Bandung Fulfillment Center" {...register("name")} />
          {errors.name ? <p className="mt-1 text-xs text-rose-600">{errors.name.message}</p> : null}
        </div>
        <div>
          <label className="block text-xs font-medium">City</label>
          <Input className="mt-1" placeholder="Bandung" {...register("city")} />
          {errors.city ? <p className="mt-1 text-xs text-rose-600">{errors.city.message}</p> : null}
        </div>
        <div className="flex justify-end gap-2 pt-2">
          <Button type="button" variant="outline" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" loading={mutation.isPending}>
            Create Warehouse
          </Button>
        </div>
      </form>
    </Dialog>
  );
}

export default function WarehousesPage() {
  return (
    <AppShell>
      <WarehousesContent />
    </AppShell>
  );
}
