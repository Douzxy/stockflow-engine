"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  createColumnHelper,
  flexRender,
  getCoreRowModel,
  getSortedRowModel,
  useReactTable,
  type SortingState,
} from "@tanstack/react-table";
import {
  ArrowUpDown,
  Boxes,
  MoreHorizontal,
  Pencil,
  Plus,
  RefreshCw,
  SlidersHorizontal,
} from "lucide-react";
import { useEffect, useState } from "react";
import { Controller, useForm } from "react-hook-form";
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
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { EmptyState } from "@/components/ui/empty-state";
import { ErrorBanner } from "@/components/ui/error-banner";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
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
import { SearchableCombobox } from "@/components/wms/searchable-combobox";
import { StockHealthBar } from "@/components/wms/stock-health-bar";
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
  type Warehouse,
} from "@/lib/schemas/inventory";

const columnHelper = createColumnHelper<Product>();

function InventoryContent() {
  const { token, isAdmin } = useAuth();
  const queryClient = useQueryClient();

  const [searchInput, setSearchInput] = useState("");
  const [debouncedSearch, setDebouncedSearch] = useState("");
  const [categoryFilter, setCategoryFilter] = useState("all");
  const [page, setPage] = useState(1);
  const [sorting, setSorting] = useState<SortingState>([]);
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
        category: categoryFilter === "all" ? undefined : categoryFilter,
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
      header: ({ column }) => (
        <button
          type="button"
          onClick={() => column.toggleSorting(column.getIsSorted() === "asc")}
          className="inline-flex items-center gap-1 hover:text-foreground cursor-pointer"
        >
          <span>SKU</span>
          <ArrowUpDown className="h-3 w-3" />
        </button>
      ),
      cell: (info) => <span className="font-mono-tabular font-medium">{info.getValue()}</span>,
    }),
    columnHelper.accessor("name", {
      header: ({ column }) => (
        <button
          type="button"
          onClick={() => column.toggleSorting(column.getIsSorted() === "asc")}
          className="inline-flex items-center gap-1 hover:text-foreground cursor-pointer"
        >
          <span>Product Name</span>
          <ArrowUpDown className="h-3 w-3" />
        </button>
      ),
      cell: (info) => <span className="font-medium text-foreground">{info.getValue()}</span>,
    }),
    columnHelper.accessor("category", {
      header: "Category",
      cell: (info) => <Badge tone="neutral">{info.getValue()}</Badge>,
    }),
    columnHelper.accessor("unit_price", {
      header: ({ column }) => (
        <button
          type="button"
          onClick={() => column.toggleSorting(column.getIsSorted() === "asc")}
          className="inline-flex items-center gap-1 hover:text-foreground cursor-pointer"
        >
          <span>Unit Price</span>
          <ArrowUpDown className="h-3 w-3" />
        </button>
      ),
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
      header: () => <span className="sr-only">Actions</span>,
      cell: ({ row }) => (
        <div className="flex items-center justify-end gap-1.5">
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => setSelectedProductId(row.original.id)}
          >
            <Boxes className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Stocks</span>
          </Button>
          {isAdmin ? (
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  className="h-8 w-8"
                  aria-label={`Actions for ${row.original.sku}`}
                >
                  <MoreHorizontal className="h-4 w-4" />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end">
                <DropdownMenuItem onClick={() => setSelectedProductId(row.original.id)}>
                  <Boxes className="h-3.5 w-3.5" />
                  <span>Inspect Warehouse Stocks</span>
                </DropdownMenuItem>
                <DropdownMenuSeparator />
                <DropdownMenuItem onClick={() => setAdjustProduct(row.original)}>
                  <SlidersHorizontal className="h-3.5 w-3.5" />
                  <span>Adjust Stock</span>
                </DropdownMenuItem>
                <DropdownMenuItem onClick={() => setEditingProduct(row.original)}>
                  <Pencil className="h-3.5 w-3.5" />
                  <span>Edit Product</span>
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          ) : null}
        </div>
      ),
    }),
  ];

  const table = useReactTable({
    data: products,
    columns,
    state: { sorting },
    onSortingChange: setSorting,
    getCoreRowModel: getCoreRowModel(),
    getSortedRowModel: getSortedRowModel(),
  });

  const detail = productDetailQuery.data?.data;
  const detailCache = productDetailQuery.data?.headers.xCache;

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 border-b border-border pb-5 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-xl font-semibold tracking-tight text-foreground">
            Inventory Catalog
          </h1>
          <p className="mt-1 text-sm text-muted-foreground">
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

      <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
        <div className="flex flex-1 flex-wrap items-center gap-2.5">
          <Input
            type="search"
            value={searchInput}
            onChange={(e) => setSearchInput(e.target.value)}
            placeholder="Search SKU or product name..."
            aria-label="Search SKU or product name"
            className="max-w-xs"
          />
          <div
            className="flex flex-wrap items-center gap-1 rounded-md border border-border bg-muted p-0.5"
            role="group"
            aria-label="Category quick filter"
          >
            {[
              { value: "all", label: "All" },
              { value: "Electronics", label: "Electronics" },
              { value: "Peripherals", label: "Peripherals" },
              { value: "Warehouse Gear", label: "Warehouse Gear" },
              { value: "Networking", label: "Networking" },
            ].map((cat) => (
              <button
                key={cat.value}
                type="button"
                onClick={() => {
                  setCategoryFilter(cat.value);
                  setPage(1);
                }}
                className={`rounded px-2.5 py-1 text-xs font-medium transition-colors cursor-pointer ${
                  categoryFilter === cat.value
                    ? "bg-card text-foreground shadow-xs"
                    : "text-muted-foreground hover:text-foreground"
                }`}
              >
                {cat.label}
              </button>
            ))}
          </div>
        </div>
        <p className="text-xs font-mono-tabular text-muted-foreground">
          Showing {products.length} of {total} SKUs
        </p>
      </div>

      {productsQuery.isLoading ? (
        <Card className="space-y-2 p-4">
          <Skeleton className="h-9 w-full" />
          <Skeleton className="h-10 w-full" />
          <Skeleton className="h-10 w-full" />
        </Card>
      ) : products.length > 0 ? (
        <Card className="overflow-hidden">
          <Table>
            <TableHeader>
              {table.getHeaderGroups().map((hg) => (
                <TableRow key={hg.id} className="hover:bg-transparent">
                  {hg.headers.map((header) => (
                    <TableHead
                      key={header.id}
                      className={header.id === "actions" ? "text-right" : ""}
                    >
                      {flexRender(header.column.columnDef.header, header.getContext())}
                    </TableHead>
                  ))}
                </TableRow>
              ))}
            </TableHeader>
            <TableBody>
              {table.getRowModel().rows.map((row) => (
                <TableRow key={row.id}>
                  {row.getVisibleCells().map((cell) => (
                    <TableCell key={cell.id}>
                      {flexRender(cell.column.columnDef.cell, cell.getContext())}
                    </TableCell>
                  ))}
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </Card>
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
          <span className="text-xs font-mono-tabular text-muted-foreground">Page {page}</span>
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
        onOpenChange={(open) => {
          if (!open) setSelectedProductId(null);
        }}
      >
        <SheetContent>
          <SheetHeader>
            <SheetTitle>{detail ? detail.name : "Product Stock Breakdown"}</SheetTitle>
            {detail ? (
              <SheetDescription>
                {detail.sku} · {formatIDR(detail.unit_price)}
              </SheetDescription>
            ) : null}
          </SheetHeader>

          <div className="flex-1 overflow-y-auto px-5 py-4">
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
                  <span className="text-xs text-muted-foreground">Detail Cache Header</span>
                  <Badge tone={detailCache === "HIT" ? "emerald" : "amber"} mono>
                    X-Cache: {detailCache ?? "—"}
                  </Badge>
                </div>

                {detail.stocks.length > 0 ? (
                  <div className="divide-y divide-border rounded-lg border border-border">
                    {detail.stocks.map((st) => (
                      <div key={st.warehouse_id} className="space-y-2 px-4 py-3 text-sm">
                        <div className="flex items-center justify-between gap-2">
                          <p className="font-medium font-mono-tabular">
                            {st.warehouse_code} · {st.warehouse_name}
                          </p>
                          <Badge
                            tone={
                              st.quantity === 0
                                ? "rose"
                                : st.quantity <= st.min_threshold
                                  ? "amber"
                                  : "emerald"
                            }
                            mono
                          >
                            {st.quantity === 0
                              ? "out of stock"
                              : st.quantity <= st.min_threshold
                                ? "low stock"
                                : "healthy"}
                          </Badge>
                        </div>
                        <StockHealthBar quantity={st.quantity} minThreshold={st.min_threshold} />
                        <p className="text-[11px] font-mono-tabular text-muted-foreground">
                          Updated {formatDateTime(st.updated_at)}
                        </p>
                      </div>
                    ))}
                  </div>
                ) : (
                  <EmptyState
                    title="No warehouse stock entries yet"
                    description="Use Adjust Stock (admin) to seed or top up stock for a specific warehouse."
                  />
                )}

                {isAdmin ? (
                  <Button
                    type="button"
                    className="w-full"
                    variant="outline"
                    onClick={() => {
                      setAdjustProduct(detail);
                    }}
                  >
                    <SlidersHorizontal className="h-3.5 w-3.5" />
                    <span>Adjust Stock for {detail.sku}</span>
                  </Button>
                ) : null}
              </div>
            ) : null}
          </div>
        </SheetContent>
      </Sheet>

      <CreateProductDialog
        open={createOpen}
        token={token ?? ""}
        onOpenChange={setCreateOpen}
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
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Create Product SKU</DialogTitle>
          <DialogDescription>
            Creates a new active SKU in PostgreSQL and invalidates Redis catalog cache.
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
            <Label htmlFor="create-sku">SKU</Label>
            <Input
              id="create-sku"
              className="font-mono-tabular"
              placeholder="SKU-SSD-009"
              {...register("sku")}
            />
            {errors.sku ? <p className="text-xs text-rose-600">{errors.sku.message}</p> : null}
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="create-name">Product Name</Label>
            <Input
              id="create-name"
              placeholder="NVMe Gen4 Enterprise SSD 2TB"
              {...register("name")}
            />
            {errors.name ? <p className="text-xs text-rose-600">{errors.name.message}</p> : null}
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <Label htmlFor="create-cat">Category</Label>
              <Input id="create-cat" {...register("category")} />
              {errors.category ? (
                <p className="text-xs text-rose-600">{errors.category.message}</p>
              ) : null}
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="create-price">Unit Price (IDR)</Label>
              <Input
                id="create-price"
                type="number"
                className="font-mono-tabular"
                {...register("unit_price")}
              />
              {errors.unit_price ? (
                <p className="text-xs text-rose-600">{errors.unit_price.message}</p>
              ) : null}
            </div>
          </div>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
              Cancel
            </Button>
            <Button type="submit" loading={mutation.isPending}>
              Create Product
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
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
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
    >
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{product ? `Edit ${product.sku}` : "Edit Product"}</DialogTitle>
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
            <Label htmlFor="edit-name">Product Name</Label>
            <Input id="edit-name" {...register("name")} />
            {errors.name ? <p className="text-xs text-rose-600">{errors.name.message}</p> : null}
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <Label htmlFor="edit-cat">Category</Label>
              <Input id="edit-cat" {...register("category")} />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="edit-price">Unit Price (IDR)</Label>
              <Input
                id="edit-price"
                type="number"
                className="font-mono-tabular"
                {...register("unit_price")}
              />
            </div>
          </div>
          <label className="flex items-center gap-2 text-xs font-medium">
            <input type="checkbox" className="rounded" {...register("is_active")} />
            <span>Active SKU</span>
          </label>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={onClose}>
              Cancel
            </Button>
            <Button type="submit" loading={mutation.isPending}>
              Save Changes
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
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
  warehouses: Warehouse[];
  token: string;
  onClose: () => void;
  onSuccess: (productId: string) => void;
}) {
  const [apiError, setApiError] = useState<unknown>(null);
  const {
    control,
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

  const warehouseOptions = warehouses.map((w) => ({
    value: w.id,
    label: w.code,
    sublabel: w.name,
    meta: w.city,
  }));

  return (
    <Dialog
      open={Boolean(product)}
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
    >
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{product ? `Adjust Stock — ${product.sku}` : "Adjust Stock"}</DialogTitle>
          <DialogDescription>
            Writes an immutable entry to stock_mutations and publishes stock.mutated to Redis
            Streams.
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
          <input type="hidden" {...register("product_id")} />
          <div className="space-y-1.5">
            <Label htmlFor="adjust-warehouse">Warehouse</Label>
            <Controller
              control={control}
              name="warehouse_id"
              render={({ field }) => (
                <SearchableCombobox
                  id="adjust-warehouse"
                  ariaLabel="Warehouse"
                  value={field.value}
                  onChange={field.onChange}
                  options={warehouseOptions}
                  placeholder="Select warehouse..."
                  searchPlaceholder="Search warehouse code or city..."
                />
              )}
            />
            {errors.warehouse_id ? (
              <p className="text-xs text-rose-600">{errors.warehouse_id.message}</p>
            ) : null}
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <Label htmlFor="adjust-delta">Delta (+ restock / - deduct)</Label>
              <Input
                id="adjust-delta"
                type="number"
                className="font-mono-tabular"
                {...register("delta")}
              />
              {errors.delta ? <p className="text-xs text-rose-600">{errors.delta.message}</p> : null}
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="adjust-min">Min Threshold (optional)</Label>
              <Input
                id="adjust-min"
                type="number"
                className="font-mono-tabular"
                {...register("min_threshold", {
                  setValueAs: (v) => (v === "" || v === undefined ? undefined : Number(v)),
                })}
              />
            </div>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="adjust-note">Audit Note</Label>
            <Input
              id="adjust-note"
              placeholder="Inbound vendor restock batch #42"
              {...register("note")}
            />
            {errors.note ? <p className="text-xs text-rose-600">{errors.note.message}</p> : null}
          </div>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={onClose}>
              Cancel
            </Button>
            <Button type="submit" loading={mutation.isPending}>
              Apply Adjustment
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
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
