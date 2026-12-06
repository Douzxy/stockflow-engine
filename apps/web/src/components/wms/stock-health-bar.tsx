import { cn } from "@/lib/utils";

export function StockHealthBar({
  quantity,
  minThreshold,
  showRatioText = true,
}: {
  quantity: number;
  minThreshold: number;
  showRatioText?: boolean;
}) {
  const safeTarget = Math.max(minThreshold * 2, 1);
  const pct = Math.min(100, Math.max(0, Math.round((quantity / safeTarget) * 100)));

  const statusTone =
    quantity === 0
      ? "bg-rose-600 dark:bg-rose-500"
      : quantity <= minThreshold
        ? "bg-amber-500 dark:bg-amber-400"
        : "bg-emerald-600 dark:bg-emerald-500";

  const textTone =
    quantity === 0
      ? "text-rose-700 dark:text-rose-300"
      : quantity <= minThreshold
        ? "text-amber-700 dark:text-amber-300"
        : "text-foreground";

  return (
    <div className="flex items-center gap-2.5 min-w-[120px]">
      <div
        className="h-2 flex-1 overflow-hidden rounded-full bg-muted"
        role="progressbar"
        aria-valuenow={quantity}
        aria-valuemin={0}
        aria-valuemax={safeTarget}
        aria-label={`Stock ${quantity} of minimum ${minThreshold}`}
      >
        <div
          className={cn("h-full rounded-full transition-all duration-200", statusTone)}
          style={{ width: `${quantity > 0 ? Math.max(pct, 6) : 0}%` }}
        />
      </div>
      {showRatioText ? (
        <span className={cn("text-xs font-mono-tabular whitespace-nowrap", textTone)}>
          {quantity} / {minThreshold}
        </span>
      ) : null}
    </div>
  );
}
