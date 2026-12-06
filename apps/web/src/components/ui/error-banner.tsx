import { AlertCircle } from "lucide-react";
import type { ReactNode } from "react";
import { ApiRequestError, formatApiErrorHint } from "@/lib/api/errors";

interface ErrorBannerProps {
  error: unknown;
  action?: ReactNode;
}

export function ErrorBanner({ error, action }: ErrorBannerProps) {
  if (!error) return null;

  const isApiErr = error instanceof ApiRequestError;
  const code = isApiErr ? error.code : "ERROR";
  const message = isApiErr
    ? `${error.message}${formatApiErrorHint(error) !== error.message ? ` — ${formatApiErrorHint(error)}` : ""}`
    : error instanceof Error
      ? error.message
      : "Unexpected error occurred";

  const detailsObj =
    isApiErr && error.details && typeof error.details === "object"
      ? (error.details as Record<string, unknown>)
      : null;

  return (
    <div
      role="alert"
      className="flex flex-col gap-2 rounded-lg border border-rose-300 bg-rose-50/90 px-4 py-3 text-sm text-rose-900 dark:border-rose-900 dark:bg-rose-950/50 dark:text-rose-200"
    >
      <div className="flex items-start justify-between gap-3">
        <div className="flex items-start gap-2.5">
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-600 dark:text-rose-400" />
          <div>
            <p className="font-medium">
              <span className="mr-2 rounded border border-rose-300 bg-white/80 px-1.5 py-0.5 text-xs font-mono-tabular dark:border-rose-800 dark:bg-rose-950">
                {code}
              </span>
              {message}
            </p>
            {detailsObj && ("available" in detailsObj || "requested" in detailsObj) ? (
              <p className="mt-1 text-xs font-mono-tabular text-rose-800 dark:text-rose-300">
                Available: {String(detailsObj.available ?? "—")} · Requested:{" "}
                {String(detailsObj.requested ?? "—")}
              </p>
            ) : null}
            {isApiErr && error.requestId ? (
              <p className="mt-1 text-[11px] font-mono-tabular text-rose-700/80 dark:text-rose-300/80">
                request_id: {error.requestId}
              </p>
            ) : null}
          </div>
        </div>
        {action ? <div className="shrink-0">{action}</div> : null}
      </div>
    </div>
  );
}
