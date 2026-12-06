"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  createColumnHelper,
  flexRender,
  getCoreRowModel,
  useReactTable,
} from "@tanstack/react-table";
import { Pencil, Plus, RefreshCw, SlidersHorizontal } from "lucide-react";
import { useEffect, useState } from "react";
import { useForm } from "react-hook-form";
import { toast } from "sonner";
import { AppShell } from "@/components/layout/app-shell";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { EmptyState } from "@/components/ui/empty-state";
import { ErrorBanner } from "@/components/ui/error-banner";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { Sheet } from "@/components/ui/sheet";
import { Skeleton } from "@/components/ui/skeleton";
import { useAuth } from "@/contexts/auth-context";
import { orderApi } from "@/lib/api/order-api";
import { formatDateTime, formatIDR } from "@/lib/format";
import {
  AdjustStockInputSchema,
  CreateProductInputSchema,
  UpdateProductInputSchema,
  type AdjustStockInput,
  type CreateProductInput,
  type Product,
  type UpdateProductInput,
} from "@/lib/schemas/inventory";

const columnHelper = createColumnHelper<Product>();

function InventoryContent() {
  const { token, isAdmin } = useAuth();
  const queryClient = useQueryClient();

  const [searchInput, setSearchInput] = useState("");
  const [debouncedSearch, setDebouncedSearch] = useState("");
  const [categoryFilter, setCategoryFilter] = useState("");
  const [page, setPage] = useState(1);
  const [selectedProductId, setSelectedProductId] = useState<string | null>(null);
  const [createOpen, setCreateOpen] = useState(false);
  const [editingProduct, setEditingProduct] = useState<Product | null>(null);
  const [adjustProduct, setAdjustProduct] = useState<Product | null>(null);

  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedSearch(searchInput.trim());
      setPage(1);
    }, 250);
    return () => clearTimeout(timer);
  }, [searchInput]);

  const productsQuery = useQuery({
    queryKey: ["products", debouncedSearch, categoryFilter, page],
    queryFn: () =>
      orderApi.listProducts(token!, {
        search: debouncedSearch || undefined,
        category: categoryFilter || undefined,
        page,
        limit: 20,
      }),
    enabled: Boolean(token),
  });

  const warehousesQuery = useQuery({
    queryKey: ["warehouses", "all"],
    queryFn: () => orderApi.listWarehouses(token!, 1, 50),
    enabled: Boolean(token),
  });

  const productDetailQuery = useQuery({
    queryKey: ["product", selectedProductId],
    queryFn: () => orderApi.getProduct(token!, selectedProductId!),
    enabled: Boolean(token && selectedProductId),
  });

  const products = productsQuery.data?.data ?? [];
  const warehouses = warehousesQuery.data?.data ?? [];
  const xCache = productsQuery.data?.headers.xCache ?? "—";
  const total = productsQuery.data?.meta?.total ?? products.length;

  const invalidateInventory = (productId?: string) => {
    queryClient.invalidateQueries({ queryKey: ["products"] });
    if (productId) {
      queryClient.invalidateQueries({ queryKey: ["product", productId] });
    }
    queryClient.invalidateQueries({ queryKey: ["alerts"] });
    queryClient.invalidateQueries({ queryKey: ["forecast"] });
  };

  const columns = [
    columnHelper.accessor("sku", {
      header: "SKU",
      cell: (info) => <span className="font-mono-tabular font-medium">{info.getValue()}</span>,
    }),
    columnHelper.accessor("name", {
      header: "Product Name",
      cell: (info) => <span className="font-medium text-[var(--text-primary)]">{info.getValue()}</span>,
    }),
    columnHelper.accessor("category", {
      header: "Category",
      cell: (info) => <Badge tone="neutral">{info.getValue()}</Badge>,
    }),
    columnHelper.accessor("unit_price", {
      header: "Unit Price",
      cell: (info) => <span className="font-mono-tabular">{formatIDR(info.getValue())}</span>,
    }),
    columnHelper.accessor("is_active", {
      header: "Status",
      cell: (info) => (
        <Badge tone={info.getValue() ? "emerald" : "neutral"} mono>
          {info.getValue() ? "active" : "inactive"}
        </Badge>
      ),
    }),
    columnHelper.display({
      id: "actions",
      header: "Actions",
      cell: ({ row }) => (
        <div className="flex items-center justify-end gap-1.5">
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => setSelectedProductId(row.original.id)}
          >
            Stocks
          </Button>
          {isAdmin ? (
            <>
              <Button
                type="button"
                variant="outline"
                size="sm"
                aria-label={`Adjust stock for ${row.original.sku}`}
                onClick={() => setAdjustProduct(row.original)}
              >
                <SlidersHorizontal className="h-3.5 w-3.5" />
                <span>Adjust</span>
              </Button>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                aria-label={`Edit ${row.original.sku}`}
                onClick={() => setEditingProduct(row.original)}
              >
                <Pencil className="h-3.5 w-3.5" />
              </Button>
            </>
          ) : null}
        </div>
      ),
    }),
  ];

  const table = useReactTable({
    data: products,
    columns,
    getCoreRowModel: getCoreRowModel(),
  });

  const detail = productDetailQuery.data?.data;
  const detailCache = productDetailQuery.data?.headers.xCache;

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 border-b border-[var(--border-subtle)] pb-5 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-xl font-semibold tracking-tight text-[var(--text-primary)]">
            Inventory Catalog
          </h1>
          <p className="mt-1 text-sm text-[var(--text-secondary)]">
            Browse cached product SKUs, inspect multi-warehouse balances, and manage stock overrides.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Badge
            tone={xCache === "HIT" ? "emerald" : xCache === "MISS" ? "amber" : "neutral"}
            mono
            aria-label={`Redis cache status ${xCache}`}
          >
            X-Cache: {xCache}
          </Badge>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => productsQuery.refetch()}
            loading={productsQuery.isFetching}
          >
            <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Re-fetch</span>
          </Button>
          {isAdmin ? (
            <Button type="button" size="sm" onClick={() => setCreateOpen(true)}>
              <Plus className="h-3.5 w-3.5" aria-hidden="true" />
              <span>New Product</span>
            </Button>
          ) : null}
        </div>
      </div>

      {productsQuery.error ? <ErrorBanner error={productsQuery.error} /> : null}

      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex flex-1 flex-wrap items-center gap-2">
          <Input
            type="search"
            value={searchInput}
            onChange={(e) => setSearchInput(e.target.value)}
            placeholder="Search SKU or product name..."
            aria-label="Search SKU or product name"
            className="max-w-xs"
          />
          <Select
            value={categoryFilter}
            onChange={(e) => {
              setCategoryFilter(e.target.value);
              setPage(1);
            }}
            aria-label="Filter by category"
            className="w-48"
          >
            <option value="">All Categories</option>
            <option value="Electronics">Electronics</option>
            <option value="Peripherals">Peripherals</option>
            <option value="Warehouse Gear">Warehouse Gear</option>
            <option value="Networking">Networking</option>
          </Select>
        </div>
        <p className="text-xs font-mono-tabular text-[var(--text-secondary)]">
          Showing {products.length} of {total} SKUs
        </p>
      </div>

      {productsQuery.isLoading ? (
        <div className="space-y-2 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4">
          <Skeleton className="h-9 w-full" />
          <Skeleton className="h-10 w-full" />
          <Skeleton className="h-10 w-full" />
        </div>
      ) : products.length > 0 ? (
        <div className="overflow-x-auto rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)]">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-[var(--border-subtle)] bg-[var(--bg-muted)] text-xs text-[var(--text-secondary)]">
              {table.getHeaderGroups().map((hg) => (
                <tr key={hg.id}>
                  {hg.headers.map((header) => (
                    <th
                      key={header.id}
                      className={`px-4 py-2.5 font-medium ${header.id === "actions" ? "text-right" : ""}`}
                    >
                      {flexRender(header.column.columnDef.header, header.getContext())}
                    </th>
                  ))}
                </tr>
              ))}
            </thead>
            <tbody className="divide-y divide-[var(--border-subtle)]">
              {table.getRowModel().rows.map((row) => (
                <tr key={row.id} className="hover:bg-[var(--bg-canvas)]">
                  {row.getVisibleCells().map((cell) => (
                    <td key={cell.id} className="px-4 py-3">
                      {flexRender(cell.column.columnDef.cell, cell.getContext())}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <EmptyState
          title="No matching products"
          description="Try clearing your search or category filter, or add a new SKU if you have admin access."
        />
      )}

      {total > 20 ? (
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
          <span className="text-xs font-mono-tabular text-[var(--text-secondary)]">Page {page}</span>
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={page * 20 >= total}
            onClick={() => setPage((p) => p + 1)}
          >
            Next
          </Button>
        </div>
      ) : null}

      <Sheet
        open={Boolean(selectedProductId)}
        onClose={() => setSelectedProductId(null)}
        title={detail ? detail.name : "Product Stock Breakdown"}
        subtitle={detail ? `${detail.sku} · ${formatIDR(detail.unit_price)}` : undefined}
      >
        {productDetailQuery.isLoading ? (
          <div className="space-y-3">
            <Skeleton className="h-12 w-full" />
            <Skeleton className="h-12 w-full" />
          </div>
        ) : productDetailQuery.error ? (
          <ErrorBanner error={productDetailQuery.error} />
        ) : detail ? (
          <div className="space-y-4">
            <div className="flex items-center justify-between">
              <span className="text-xs text-[var(--text-secondary)]">Detail Cache Header</span>
              <Badge tone={detailCache === "HIT" ? "emerald" : "amber"} mono>
                X-Cache: {detailCache ?? "—"}
              </Badge>
            </div>
            {detail.stocks.length > 0 ? (
              <div className="divide-y divide-[var(--border-subtle)] rounded-lg border border-[var(--border-subtle)]">
                {detail.stocks.map((st) => {
                  const isLow = st.quantity <= st.min_threshold;
                  return (
                    <div
                      key={st.warehouse_id}
                      className="flex items-center justify-between px-4 py-3 text-sm"
                    >
                      <div>
                        <p className="font-medium font-mono-tabular">
                          {st.warehouse_code} · {st.warehouse_name}
                        </p>
                        <p className="mt-0.5 text-xs text-[var(--text-secondary)]">
                          Min threshold: {st.min_threshold} · Updated {formatDateTime(st.updated_at)}
                        </p>
                      </div>
                      <Badge tone={st.quantity === 0 ? "rose" : isLow ? "amber" : "emerald"} mono>
                        qty: {st.quantity}
                      </Badge>
                    </div>
                  );
                })}
              </div>
            ) : (
              <EmptyState
                title="No warehouse stock entries yet"
                description="Use Adjust Stock (admin) to seed or top up stock for a specific warehouse."
              />
            )}
          </div>
        ) : null}
      </Sheet>

      <CreateProductDialog
        open={createOpen}
        token={token ?? ""}
        onClose={() => setCreateOpen(false)}
        onSuccess={() => {
          setCreateOpen(false);
          invalidateInventory();
        }}
      />

      <EditProductDialog
        product={editingProduct}
        token={token ?? ""}
        onClose={() => setEditingProduct(null)}
        onSuccess={(id) => {
          setEditingProduct(null);
          invalidateInventory(id);
        }}
      />

      <AdjustStockDialog
        product={adjustProduct}
        warehouses={warehouses}
        token={token ?? ""}
        onClose={() => setAdjustProduct(null)}
        onSuccess={(id) => {
          setAdjustProduct(null);
          invalidateInventory(id);
        }}
      />
    </div>
  );
}

function CreateProductDialog({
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
  } = useForm<CreateProductInput>({
    resolver: zodResolver(CreateProductInputSchema),
    defaultValues: { sku: "", name: "", category: "Electronics", unit_price: 0 },
  });

  const mutation = useMutation({
    mutationFn: (input: CreateProductInput) => orderApi.createProduct(token, input),
    onSuccess: (res) => {
      toast.success(`Created SKU ${res.data.sku}`);
      reset();
      setApiError(null);
      onSuccess();
    },
    onError: (err) => setApiError(err),
  });

  return (
    <Dialog open={open} onClose={onClose} title="Create Product SKU">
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
          <label className="block text-xs font-medium">SKU</label>
          <Input className="mt-1 font-mono-tabular" placeholder="SKU-SSD-009" {...register("sku")} />
          {errors.sku ? <p className="mt-1 text-xs text-rose-600">{errors.sku.message}</p> : null}
        </div>
        <div>
          <label className="block text-xs font-medium">Product Name</label>
          <Input className="mt-1" placeholder="NVMe Gen4 Enterprise SSD 2TB" {...register("name")} />
          {errors.name ? <p className="mt-1 text-xs text-rose-600">{errors.name.message}</p> : null}
        </div>
        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="block text-xs font-medium">Category</label>
            <Input className="mt-1" {...register("category")} />
            {errors.category ? (
              <p className="mt-1 text-xs text-rose-600">{errors.category.message}</p>
            ) : null}
          </div>
          <div>
            <label className="block text-xs font-medium">Unit Price (IDR)</label>
            <Input type="number" className="mt-1 font-mono-tabular" {...register("unit_price")} />
            {errors.unit_price ? (
              <p className="mt-1 text-xs text-rose-600">{errors.unit_price.message}</p>
            ) : null}
          </div>
        </div>
        <div className="flex justify-end gap-2 pt-2">
          <Button type="button" variant="outline" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" loading={mutation.isPending}>
            Create Product
          </Button>
        </div>
      </form>
    </Dialog>
  );
}

function EditProductDialog({
  product,
  token,
  onClose,
  onSuccess,
}: {
  product: Product | null;
  token: string;
  onClose: () => void;
  onSuccess: (id: string) => void;
}) {
  const [apiError, setApiError] = useState<unknown>(null);
  const {
    register,
    handleSubmit,
    reset,
    formState: { errors },
  } = useForm<UpdateProductInput>({
    resolver: zodResolver(UpdateProductInputSchema),
  });

  useEffect(() => {
    if (product) {
      reset({
        name: product.name,
        category: product.category,
        unit_price: product.unit_price,
        is_active: product.is_active,
      });
      setApiError(null);
    }
  }, [product, reset]);

  const mutation = useMutation({
    mutationFn: (input: UpdateProductInput) => orderApi.updateProduct(token, product!.id, input),
    onSuccess: (res) => {
      toast.success(`Updated ${res.data.sku}`);
      onSuccess(res.data.id);
    },
    onError: (err) => setApiError(err),
  });

  return (
    <Dialog
      open={Boolean(product)}
      onClose={onClose}
      title={product ? `Edit ${product.sku}` : "Edit Product"}
    >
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
          <label className="block text-xs font-medium">Product Name</label>
          <Input className="mt-1" {...register("name")} />
          {errors.name ? <p className="mt-1 text-xs text-rose-600">{errors.name.message}</p> : null}
        </div>
        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="block text-xs font-medium">Category</label>
            <Input className="mt-1" {...register("category")} />
          </div>
          <div>
            <label className="block text-xs font-medium">Unit Price (IDR)</label>
            <Input type="number" className="mt-1 font-mono-tabular" {...register("unit_price")} />
          </div>
        </div>
        <label className="flex items-center gap-2 text-xs font-medium">
          <input type="checkbox" className="rounded" {...register("is_active")} />
          <span>Active SKU</span>
        </label>
        <div className="flex justify-end gap-2 pt-2">
          <Button type="button" variant="outline" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" loading={mutation.isPending}>
            Save Changes
          </Button>
        </div>
      </form>
    </Dialog>
  );
}

function AdjustStockDialog({
  product,
  warehouses,
  token,
  onClose,
  onSuccess,
}: {
  product: Product | null;
  warehouses: { id: string; code: string; name: string }[];
  token: string;
  onClose: () => void;
  onSuccess: (productId: string) => void;
}) {
  const [apiError, setApiError] = useState<unknown>(null);
  const {
    register,
    handleSubmit,
    reset,
    formState: { errors },
  } = useForm<AdjustStockInput>({
    resolver: zodResolver(AdjustStockInputSchema),
  });

  useEffect(() => {
    if (product) {
      reset({
        warehouse_id: warehouses[0]?.id ?? "",
        product_id: product.id,
        delta: 5,
        min_threshold: undefined,
        note: "",
      });
      setApiError(null);
    }
  }, [product, warehouses, reset]);

  const mutation = useMutation({
    mutationFn: (input: AdjustStockInput) => orderApi.adjustStock(token, input),
    onSuccess: (res) => {
      toast.success(`Stock updated to ${res.data.quantity} units`);
      onSuccess(res.data.product_id);
    },
    onError: (err) => setApiError(err),
  });

  return (
    <Dialog
      open={Boolean(product)}
      onClose={onClose}
      title={product ? `Adjust Stock — ${product.sku}` : "Adjust Stock"}
      description="Writes an immutable entry to stock_mutations and publishes stock.mutated to Redis Streams."
    >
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
        <input type="hidden" {...register("product_id")} />
        <div>
          <label htmlFor="adjust-warehouse" className="block text-xs font-medium">
            Warehouse
          </label>
          <Select id="adjust-warehouse" className="mt-1" {...register("warehouse_id")}>
            {warehouses.map((w) => (
              <option key={w.id} value={w.id}>
                {w.code} — {w.name}
              </option>
            ))}
          </Select>
          {errors.warehouse_id ? (
            <p className="mt-1 text-xs text-rose-600">{errors.warehouse_id.message}</p>
          ) : null}
        </div>
        <div className="grid grid-cols-2 gap-3">
          <div>
            <label htmlFor="adjust-delta" className="block text-xs font-medium">
              Delta (+ restock / - deduct)
            </label>
            <Input
              id="adjust-delta"
              type="number"
              className="mt-1 font-mono-tabular"
              {...register("delta")}
            />
            {errors.delta ? (
              <p className="mt-1 text-xs text-rose-600">{errors.delta.message}</p>
            ) : null}
          </div>
          <div>
            <label htmlFor="adjust-min" className="block text-xs font-medium">
              Min Threshold (optional)
            </label>
            <Input
              id="adjust-min"
              type="number"
              className="mt-1 font-mono-tabular"
              {...register("min_threshold", {
                setValueAs: (v) => (v === "" || v === undefined ? undefined : Number(v)),
              })}
            />
          </div>
        </div>
        <div>
          <label htmlFor="adjust-note" className="block text-xs font-medium">
            Audit Note
          </label>
          <Input
            id="adjust-note"
            className="mt-1"
            placeholder="Inbound vendor restock batch #42"
            {...register("note")}
          />
          {errors.note ? <p className="mt-1 text-xs text-rose-600">{errors.note.message}</p> : null}
        </div>
        <div className="flex justify-end gap-2 pt-2">
          <Button type="button" variant="outline" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" loading={mutation.isPending}>
            Apply Adjustment
          </Button>
        </div>
      </form>
    </Dialog>
  );
}

export default function InventoryPage() {
  return (
    <AppShell>
      <InventoryContent />
    </AppShell>
  );
}
