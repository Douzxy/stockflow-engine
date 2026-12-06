import { z } from "zod";
import { ApiErrorEnvelopeSchema, MetaSchema, type ResponseMeta } from "@/lib/schemas/common";
import { ApiRequestError } from "./errors";

export interface ApiResponse<T> {
  data: T;
  meta?: ResponseMeta;
  headers: {
    xCache?: string;
    requestId?: string;
    rateLimitRemaining?: string;
  };
}

export interface RequestOptions {
  method?: "GET" | "POST" | "PATCH" | "PUT" | "DELETE";
  token?: string | null;
  body?: unknown;
  idempotencyKey?: string;
  signal?: AbortSignal;
}

type UnauthorizedListener = () => void;
let unauthorizedListener: UnauthorizedListener | null = null;

export function setUnauthorizedListener(listener: UnauthorizedListener | null): void {
  unauthorizedListener = listener;
}

function generateRequestId(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }
  return `req-${Date.now()}-${Math.random().toString(16).slice(2)}`;
}

function parseRetryAfter(value: string | null): number | undefined {
  if (!value) return undefined;
  const parsed = Number.parseInt(value, 10);
  return Number.isFinite(parsed) ? parsed : undefined;
}

function buildHeaders(options: RequestOptions, includeJsonContentType: boolean): Headers {
  const headers = new Headers();
  headers.set("Accept", "application/json");
  headers.set("X-Request-ID", generateRequestId());
  if (includeJsonContentType && options.body !== undefined) {
    headers.set("Content-Type", "application/json");
  }
  if (options.token) {
    headers.set("Authorization", `Bearer ${options.token}`);
  }
  if (options.idempotencyKey) {
    headers.set("Idempotency-Key", options.idempotencyKey);
  }
  return headers;
}

async function parseErrorResponse(res: Response): Promise<ApiRequestError> {
  const retryAfter = parseRetryAfter(res.headers.get("Retry-After"));
  const headerRequestId = res.headers.get("X-Request-ID") ?? undefined;
  const rawText = await res.text().catch(() => "");

  if (rawText) {
    try {
      const parsedJson: unknown = JSON.parse(rawText);
      const envelope = ApiErrorEnvelopeSchema.safeParse(parsedJson);
      if (envelope.success) {
        return new ApiRequestError({
          status: res.status,
          code: envelope.data.error.code,
          message: envelope.data.error.message,
          requestId: envelope.data.error.request_id ?? headerRequestId,
          details: envelope.data.error.details,
          retryAfter,
        });
      }
    } catch {
      // Non-JSON error body handled below
    }
  }

  return new ApiRequestError({
    status: res.status,
    code: res.status >= 500 ? "INTERNAL_ERROR" : "HTTP_ERROR",
    message: rawText.trim() || `Request failed with status ${res.status}`,
    requestId: headerRequestId,
    retryAfter,
  });
}

export async function requestJson<T>(
  url: string,
  dataSchema: z.ZodType<T>,
  options: RequestOptions = {},
  envelopeWrapped = true,
): Promise<ApiResponse<T>> {
  let res: Response;
  try {
    res = await fetch(url, {
      method: options.method ?? "GET",
      headers: buildHeaders(options, true),
      body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
      signal: options.signal,
    });
  } catch (err) {
    throw new ApiRequestError({
      status: 0,
      code: "NETWORK_ERROR",
      message: err instanceof Error ? err.message : "Network request failed",
    });
  }

  if (!res.ok) {
    if (res.status === 401 && options.token && unauthorizedListener) {
      unauthorizedListener();
    }
    throw await parseErrorResponse(res);
  }

  const json: unknown = await res.json();
  const headers = {
    xCache: res.headers.get("X-Cache") ?? undefined,
    requestId: res.headers.get("X-Request-ID") ?? undefined,
    rateLimitRemaining: res.headers.get("X-RateLimit-Remaining") ?? undefined,
  };

  if (!envelopeWrapped) {
    const direct = dataSchema.safeParse(json);
    if (!direct.success) {
      throw new ApiRequestError({
        status: res.status,
        code: "SCHEMA_VALIDATION_ERROR",
        message: `Unexpected API response format: ${direct.error.issues[0]?.message ?? "invalid payload"}`,
        requestId: headers.requestId,
      });
    }
    return { data: direct.data, headers };
  }

  const envelopeSchema = z.object({
    data: z.unknown(),
    meta: MetaSchema.optional(),
  });
  const parsedEnvelope = envelopeSchema.safeParse(json);
  if (!parsedEnvelope.success || !("data" in parsedEnvelope.data)) {
    throw new ApiRequestError({
      status: res.status,
      code: "SCHEMA_VALIDATION_ERROR",
      message: "Unexpected API envelope: missing data wrapper",
      requestId: headers.requestId,
    });
  }

  const parsedData = dataSchema.safeParse(parsedEnvelope.data.data);
  if (!parsedData.success) {
    throw new ApiRequestError({
      status: res.status,
      code: "SCHEMA_VALIDATION_ERROR",
      message: `Unexpected API payload: ${parsedData.error.issues[0]?.message ?? "invalid payload"}`,
      requestId: headers.requestId,
    });
  }

  return {
    data: parsedData.data,
    meta: parsedEnvelope.data.meta,
    headers,
  };
}

export async function requestBlob(url: string, token: string): Promise<{ blob: Blob; filename?: string }> {
  let res: Response;
  try {
    res = await fetch(url, {
      method: "GET",
      headers: {
        Authorization: `Bearer ${token}`,
        "X-Request-ID": generateRequestId(),
      },
    });
  } catch (err) {
    throw new ApiRequestError({
      status: 0,
      code: "NETWORK_ERROR",
      message: err instanceof Error ? err.message : "Download failed",
    });
  }

  if (!res.ok) {
    if (res.status === 401 && unauthorizedListener) {
      unauthorizedListener();
    }
    throw await parseErrorResponse(res);
  }

  const disposition = res.headers.get("Content-Disposition") ?? "";
  const match = /filename="?([^";]+)"?/i.exec(disposition);
  const blob = await res.blob();
  return { blob, filename: match?.[1] };
}
