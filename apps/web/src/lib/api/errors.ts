export class ApiRequestError extends Error {
  readonly status: number;
  readonly code: string;
  readonly requestId?: string;
  readonly details?: unknown;
  readonly retryAfter?: number;

  constructor(params: {
    status: number;
    code: string;
    message: string;
    requestId?: string;
    details?: unknown;
    retryAfter?: number;
  }) {
    super(params.message);
    this.name = "ApiRequestError";
    this.status = params.status;
    this.code = params.code;
    this.requestId = params.requestId;
    this.details = params.details;
    this.retryAfter = params.retryAfter;
  }
}

export function formatApiErrorHint(err: ApiRequestError): string {
  switch (err.code) {
    case "INSUFFICIENT_STOCK":
      return "Stock balance is lower than requested quantity.";
    case "IDEMPOTENCY_IN_FLIGHT":
      return "Order request with this Idempotency-Key is still processing. Wait briefly before retrying.";
    case "IDEMPOTENCY_CONFLICT":
      return "This Idempotency-Key was already used with different order items. Generate a fresh key before submitting modified items.";
    case "FORBIDDEN":
      return "Admin role is required to perform this action.";
    case "RATE_LIMITED":
      return err.retryAfter
        ? `Rate limit exceeded. Retry after ${err.retryAfter}s.`
        : "Rate limit exceeded. Slow down and retry shortly.";
    default:
      return err.message;
  }
}
