import http from "k6/http";
import { check, fail } from "k6";
import { Counter, Trend } from "k6/metrics";

const BASE_URL = __ENV.BASE_URL || "http://127.0.0.1:8081";
const ADMIN_EMAIL = __ENV.ADMIN_EMAIL || "admin@stockflow.dev";
const ADMIN_PASSWORD = __ENV.ADMIN_PASSWORD || "admin123456";

const ordersCreated = new Counter("orders_created_201");
const ordersRejected = new Counter("orders_rejected_409");
const serverErrors = new Counter("server_errors_5xx");
const catalogCachedLatency = new Trend("catalog_cached_ms", true);

export const options = {
  scenarios: {
    concurrent_checkout_race: {
      executor: "shared-iterations",
      vus: 50,
      iterations: 50,
      maxDuration: "30s",
    },
  },
  thresholds: {
    orders_created_201: ["count==10"],
    orders_rejected_409: ["count==40"],
    server_errors_5xx: ["count==0"],
    catalog_cached_ms: ["p(95)<50"],
  },
};

export function setup() {
  const loginRes = http.post(
    `${BASE_URL}/api/v1/auth/login`,
    JSON.stringify({ email: ADMIN_EMAIL, password: ADMIN_PASSWORD }),
    { headers: { "Content-Type": "application/json" } },
  );
  if (loginRes.status !== 200) {
    fail(`Admin login failed: ${loginRes.status} ${loginRes.body}`);
  }
  const token = loginRes.json("data.access_token");
  const authHeaders = {
    "Content-Type": "application/json",
    Authorization: `Bearer ${token}`,
  };

  const suffix = `${Date.now()}-${Math.floor(Math.random() * 10000)}`;
  const whRes = http.post(
    `${BASE_URL}/api/v1/warehouses`,
    JSON.stringify({
      code: `WH-K6-${suffix}`,
      name: "k6 Concurrency Hub",
      city: "Jakarta",
    }),
    { headers: authHeaders },
  );
  if (whRes.status !== 201) {
    fail(`Warehouse setup failed: ${whRes.status} ${whRes.body}`);
  }
  const warehouseId = whRes.json("data.id");

  const prodRes = http.post(
    `${BASE_URL}/api/v1/products`,
    JSON.stringify({
      sku: `SKU-K6-${suffix}`,
      name: "k6 Load Test SKU",
      category: "Benchmark",
      unit_price: 100000,
    }),
    { headers: authHeaders },
  );
  if (prodRes.status !== 201) {
    fail(`Product setup failed: ${prodRes.status} ${prodRes.body}`);
  }
  const productId = prodRes.json("data.id");

  // Seed exact 10 units for the 50-VU overselling race
  const adjRes = http.post(
    `${BASE_URL}/api/v1/stocks/adjust`,
    JSON.stringify({
      warehouse_id: warehouseId,
      product_id: productId,
      delta: 10,
      min_threshold: 2,
      note: "k6 benchmark seed",
    }),
    { headers: authHeaders },
  );
  if (adjRes.status !== 200) {
    fail(`Stock seed failed: ${adjRes.status} ${adjRes.body}`);
  }

  // Warm catalog detail cache and measure cached read p95 latency
  http.get(`${BASE_URL}/api/v1/products/${productId}`, { headers: authHeaders });
  for (let i = 0; i < 5; i++) {
    const cached = http.get(`${BASE_URL}/api/v1/products/${productId}`, {
      headers: authHeaders,
    });
    catalogCachedLatency.add(cached.timings.duration);
  }

  return { token, warehouseId, productId, suffix };
}

export default function (data) {
  const idemKey = `k6-${data.suffix}-vu-${__VU}-iter-${__ITER}`;
  const res = http.post(
    `${BASE_URL}/api/v1/orders`,
    JSON.stringify({
      items: [
        {
          warehouse_id: data.warehouseId,
          product_id: data.productId,
          quantity: 1,
        },
      ],
    }),
    {
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${data.token}`,
        "Idempotency-Key": idemKey,
      },
    },
  );

  if (res.status === 201) {
    ordersCreated.add(1);
  } else if (res.status === 409) {
    ordersRejected.add(1);
  } else if (res.status >= 500) {
    serverErrors.add(1);
  }

  check(res, {
    "status is 201 or 409": (r) => r.status === 201 || r.status === 409,
  });
}

export function teardown(data) {
  const detail = http.get(`${BASE_URL}/api/v1/products/${data.productId}`, {
    headers: { Authorization: `Bearer ${data.token}` },
  });
  check(detail, {
    "final warehouse stock is strictly 0": (r) => {
      const stocks = r.json("data.stocks") || [];
      const row = stocks.find((s) => s.warehouse_id === data.warehouseId);
      return row && row.quantity === 0;
    },
  });
}
