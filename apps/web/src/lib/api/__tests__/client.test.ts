import { describe, expect, it, vi } from "vitest";
import { z } from "zod";
import { requestBlob, requestJson, setUnauthorizedListener } from "../client";
import { ApiRequestError } from "../errors";

describe("API Client & Zod Envelope Parsing", () => {
  it("parses canonical success envelope and extracts X-Cache and X-Request-ID", async () => {
    const fetchMock = vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          data: [{ id: "1", name: "Laptop" }],
          meta: { page: 1, limit: 20, total: 1, request_id: "req-abc" },
        }),
        {
          status: 200,
          headers: {
            "Content-Type": "application/json",
            "X-Cache": "HIT",
            "X-Request-ID": "req-abc",
          },
        },
      ),
    );

    const schema = z.array(z.object({ id: z.string(), name: z.string() }));
    const res = await requestJson("http://localhost:8081/api/v1/products", schema, {
      token: "jwt-123",
    });

    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(res.data).toEqual([{ id: "1", name: "Laptop" }]);
    expect(res.meta?.total).toBe(1);
    expect(res.headers.xCache).toBe("HIT");
    expect(res.headers.requestId).toBe("req-abc");
  });

  it("normalizes 409 INSUFFICIENT_STOCK and 429 RATE_LIMITED Retry-After", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          error: {
            code: "INSUFFICIENT_STOCK",
            message: "Insufficient stock",
            request_id: "req-409",
            details: { available: 2, requested: 5 },
          },
        }),
        { status: 409, headers: { "Content-Type": "application/json" } },
      ),
    );

    await expect(
      requestJson("http://localhost:8081/api/v1/orders", z.unknown(), {
        method: "POST",
        token: "jwt-123",
        idempotencyKey: "idem-1",
        body: { items: [] },
      }),
    ).rejects.toMatchObject({
      name: "ApiRequestError",
      status: 409,
      code: "INSUFFICIENT_STOCK",
      requestId: "req-409",
      details: { available: 2, requested: 5 },
    });

    vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          error: { code: "RATE_LIMITED", message: "Too many requests" },
        }),
        {
          status: 429,
          headers: { "Content-Type": "application/json", "Retry-After": "12" },
        },
      ),
    );

    await expect(
      requestJson("http://localhost:8081/api/v1/products", z.unknown(), { token: "jwt-123" }),
    ).rejects.toMatchObject({
      status: 429,
      code: "RATE_LIMITED",
      retryAfter: 12,
    });
  });

  it("handles non-JSON 502 error safely and triggers unauthorized callback on 401", async () => {
    const onUnauth = vi.fn();
    setUnauthorizedListener(onUnauth);

    vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(
      new Response("Bad Gateway", { status: 502, headers: { "X-Request-ID": "gw-1" } }),
    );

    await expect(requestJson("http://localhost:8081/readyz", z.unknown(), {}, false)).rejects.toMatchObject(
      {
        status: 502,
        code: "INTERNAL_ERROR",
        message: "Bad Gateway",
        requestId: "gw-1",
      },
    );

    vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(
      new Response(JSON.stringify({ error: { code: "UNAUTHORIZED", message: "Expired" } }), {
        status: 401,
      }),
    );

    await expect(
      requestJson("http://localhost:8081/api/v1/auth/me", z.unknown(), { token: "old-token" }),
    ).rejects.toBeInstanceOf(ApiRequestError);

    expect(onUnauth).toHaveBeenCalledTimes(1);
    setUnauthorizedListener(null);
  });

  it("parses JSON error envelope when authenticated blob download fails", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          error: { code: "FORBIDDEN", message: "Access denied", request_id: "req-pdf" },
        }),
        { status: 403, headers: { "Content-Type": "application/json" } },
      ),
    );

    await expect(
      requestBlob("http://localhost:8000/api/v1/reports/stock-summary.pdf", "jwt-123"),
    ).rejects.toMatchObject({
      status: 403,
      code: "FORBIDDEN",
      requestId: "req-pdf",
    });
  });
});
