"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { CheckCircle2, FileSpreadsheet, FileText } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { AppShell } from "@/components/layout/app-shell";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { ErrorBanner } from "@/components/ui/error-banner";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { StockHealthBar } from "@/components/wms/stock-health-bar";
import { useAuth } from "@/contexts/auth-context";
import { analyticsApi } from "@/lib/api/analytics-api";
import { orderApi } from "@/lib/api/order-api";
import { triggerAuthenticatedReportDownload } from "@/lib/download";
import { formatDateTime } from "@/lib/format";

type AlertTab = "all" | "open" | "resolved";

function AlertsContent() {
  const { token, isAdmin } = useAuth();
  const queryClient = useQueryClient();
  const [statusTab, setStatusTab] = useState<AlertTab>("all");
  const [warehouseId, setWarehouseId] = useState("all");
  const [downloading, setDownloading] = useState<"csv" | "pdf" | null>(null);
  const [exportError, setExportError] = useState<unknown>(null);

  const warehousesQuery = useQuery({
    queryKey: ["warehouses", "all"],
    queryFn: () => orderApi.listWarehouses(token!, 1, 50),
    enabled: Boolean(token),
  });

  const alertsQuery = useQuery({
    queryKey: ["alerts", statusTab, warehouseId],
    queryFn: () =>
      analyticsApi.listAlerts(token!, {
        status: statusTab === "all" ? undefined : statusTab,
        warehouse_id: warehouseId === "all" ? undefined : warehouseId,
      }),
    enabled: Boolean(token),
  });

  const resolveMutation = useMutation({
    mutationFn: (alertId: string) => analyticsApi.resolveAlert(token!, alertId),
    onSuccess: () => {
      toast.success("Low-stock alert marked resolved");
      queryClient.invalidateQueries({ queryKey: ["alerts"] });
    },
    onError: (err) => {
      toast.error(err instanceof Error ? err.message : "Failed to resolve alert");
    },
  });

  const handleDownload = async (format: "csv" | "pdf") => {
    if (!token) return;
    setExportError(null);
    setDownloading(format);
    try {
      await triggerAuthenticatedReportDownload(
        token,
        format,
        warehouseId === "all" ? undefined : warehouseId,
      );
      toast.success(`Downloaded stock-summary.${format}`);
    } catch (err) {
      setExportError(err);
    } finally {
      setDownloading(null);
    }
  };

  const warehouses = warehousesQuery.data?.data ?? [];
  const alerts = alertsQuery.data?.data ?? [];

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 border-b border-border pb-5 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-xl font-semibold tracking-tight text-foreground">
            Low-Stock Alerts & Operational Reports
          </h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Redis Streams alert inbox (<code className="font-mono-tabular">analytics-workers</code>)
            and authenticated CSV / PDF inventory exports.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button
            type="button"
            variant="outline"
            size="sm"
            loading={downloading === "csv"}
            onClick={() => handleDownload("csv")}
          >
            <FileSpreadsheet className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Download CSV</span>
          </Button>
          <Button
            type="button"
            variant="outline"
            size="sm"
            loading={downloading === "pdf"}
            onClick={() => handleDownload("pdf")}
          >
            <FileText className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Download PDF</span>
          </Button>
        </div>
      </div>

      {exportError ? <ErrorBanner error={exportError} /> : null}
      {alertsQuery.error ? <ErrorBanner error={alertsQuery.error} /> : null}

      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <Tabs
          value={statusTab}
          onValueChange={(val) => setStatusTab(val as AlertTab)}
        >
          <TabsList aria-label="Filter alerts by status">
            <TabsTrigger value="all">All</TabsTrigger>
            <TabsTrigger value="open">Open</TabsTrigger>
            <TabsTrigger value="resolved">Resolved</TabsTrigger>
          </TabsList>
        </Tabs>

        <Select value={warehouseId} onValueChange={setWarehouseId}>
          <SelectTrigger aria-label="Filter alerts and reports by warehouse" className="w-56">
            <SelectValue placeholder="All Warehouses" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All Warehouses</SelectItem>
            {warehouses.map((w) => (
              <SelectItem key={w.id} value={w.id}>
                {w.code} — {w.name}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>

      {alertsQuery.isLoading ? (
        <Card className="space-y-2 p-4">
          <Skeleton className="h-10 w-full" />
          <Skeleton className="h-10 w-full" />
        </Card>
      ) : alerts.length > 0 ? (
        <Card className="overflow-hidden">
          <Table>
            <TableHeader>
              <TableRow className="hover:bg-transparent">
                <TableHead>SKU · Hub</TableHead>
                <TableHead>Status</TableHead>
                <TableHead>Stock Health</TableHead>
                <TableHead className="text-right">Triggered</TableHead>
                {isAdmin ? <TableHead className="text-right">Action</TableHead> : null}
              </TableRow>
            </TableHeader>
            <TableBody>
              {alerts.map((alert) => (
                <TableRow key={alert.id}>
                  <TableCell>
                    <p className="font-mono-tabular font-medium">
                      {alert.sku ?? alert.product_id.slice(0, 8)}
                    </p>
                    <p className="text-xs text-muted-foreground">
                      {alert.warehouse_code ?? alert.warehouse_id.slice(0, 8)}{" "}
                      {alert.product_name ? `· ${alert.product_name}` : ""}
                    </p>
                  </TableCell>
                  <TableCell>
                    <Badge tone={alert.status === "open" ? "rose" : "emerald"} mono>
                      {alert.status}
                    </Badge>
                  </TableCell>
                  <TableCell>
                    <StockHealthBar
                      quantity={alert.current_quantity}
                      minThreshold={alert.min_threshold}
                    />
                  </TableCell>
                  <TableCell className="text-right text-xs font-mono-tabular text-muted-foreground">
                    {formatDateTime(alert.triggered_at)}
                  </TableCell>
                  {isAdmin ? (
                    <TableCell className="text-right">
                      {alert.status === "open" ? (
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          loading={resolveMutation.isPending}
                          onClick={() => resolveMutation.mutate(alert.id)}
                        >
                          <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                          <span>Resolve</span>
                        </Button>
                      ) : (
                        <span className="text-xs text-muted-foreground">Resolved</span>
                      )}
                    </TableCell>
                  ) : null}
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </Card>
      ) : (
        <EmptyState
          title="No alerts match this filter"
          description="Low-stock alerts are generated automatically by the Python worker when an order or adjustment drops quantity at or below min_threshold."
        />
      )}
    </div>
  );
}

export default function AlertsPage() {
  return (
    <AppShell>
      <AlertsContent />
    </AppShell>
  );
}
