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
import { Card } from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { EmptyState } from "@/components/ui/empty-state";
import { ErrorBanner } from "@/components/ui/error-banner";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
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
      <div className="flex flex-col gap-4 border-b border-border pb-5 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-xl font-semibold tracking-tight text-foreground">
            Warehouses & Transfers
          </h1>
          <p className="mt-1 text-sm text-muted-foreground">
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
        <Card className="space-y-2 p-4">
          <Skeleton className="h-10 w-full" />
          <Skeleton className="h-10 w-full" />
        </Card>
      ) : warehouses.length > 0 ? (
        <Card className="overflow-hidden">
          <Table>
            <TableHeader>
              <TableRow className="hover:bg-transparent">
                <TableHead>Code</TableHead>
                <TableHead>Hub Name</TableHead>
                <TableHead>City</TableHead>
                <TableHead>Status</TableHead>
                <TableHead className="text-right">Created</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {warehouses.map((w) => (
                <TableRow key={w.id}>
                  <TableCell className="font-mono-tabular font-medium">{w.code}</TableCell>
                  <TableCell className="font-medium">{w.name}</TableCell>
                  <TableCell className="text-muted-foreground">{w.city}</TableCell>
                  <TableCell>
                    <Badge tone={w.is_active ? "emerald" : "neutral"} mono>
                      {w.is_active ? "active" : "inactive"}
                    </Badge>
                  </TableCell>
                  <TableCell className="text-right text-xs font-mono-tabular text-muted-foreground">
                    {formatDateTime(w.created_at)}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </Card>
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
        onOpenChange={setCreateOpen}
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
  onOpenChange,
  onSuccess,
}: {
  open: boolean;
  token: string;
  onOpenChange: (open: boolean) => void;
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
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Create Warehouse</DialogTitle>
          <DialogDescription>
            Register a new regional hub for multi-warehouse inventory tracking and transfers.
          </DialogDescription>
        </DialogHeader>

        {apiError ? <ErrorBanner error={apiError} /> : null}

        <form
          onSubmit={handleSubmit((vals) => {
            setApiError(null);
            mutation.mutate(vals);
          })}
          className="space-y-3"
        >
          <div className="space-y-1.5">
            <Label htmlFor="wh-code">Hub Code</Label>
            <Input
              id="wh-code"
              className="font-mono-tabular"
              placeholder="WH-BDG"
              {...register("code")}
            />
            {errors.code ? <p className="text-xs text-rose-600">{errors.code.message}</p> : null}
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="wh-name">Warehouse Name</Label>
            <Input
              id="wh-name"
              placeholder="Bandung Fulfillment Center"
              {...register("name")}
            />
            {errors.name ? <p className="text-xs text-rose-600">{errors.name.message}</p> : null}
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="wh-city">City</Label>
            <Input id="wh-city" placeholder="Bandung" {...register("city")} />
            {errors.city ? <p className="text-xs text-rose-600">{errors.city.message}</p> : null}
          </div>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
              Cancel
            </Button>
            <Button type="submit" loading={mutation.isPending}>
              Create Warehouse
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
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
