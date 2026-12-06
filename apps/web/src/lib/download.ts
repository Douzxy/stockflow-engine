import { analyticsApi } from "./api/analytics-api";

export async function triggerAuthenticatedReportDownload(
  token: string,
  format: "csv" | "pdf",
  warehouseId?: string,
): Promise<void> {
  const { blob, filename } = await analyticsApi.downloadReport(token, format, warehouseId);
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = filename ?? `stock-summary.${format}`;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  URL.revokeObjectURL(url);
}
