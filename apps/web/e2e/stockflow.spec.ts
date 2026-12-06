import { expect, test } from "@playwright/test";

test.describe("StockFlow Console E2E (Live Go + Python Backends)", () => {
  test("Admin Command Center, Inventory X-Cache inspector & Staff RBAC enforcement", async ({
    page,
  }) => {
    await page.goto("/login");
    await page.getByRole("button", { name: /Fill Admin Demo/i }).click();
    await page.getByRole("button", { name: /^Sign in$/i }).click();

    await expect(page.getByRole("heading", { name: "Command Center" })).toBeVisible();
    await expect(page.getByText("Go: ready")).toBeVisible({ timeout: 10_000 });
    await expect(page.locator(".recharts-wrapper svg").first()).toBeVisible({ timeout: 10_000 });
    await page.screenshot({ path: "/tmp/stockflow-wms-overview.png", fullPage: true });

    await page.getByRole("link", { name: /Inventory & Cache/i }).click();
    await expect(page.getByRole("heading", { name: "Inventory Catalog" })).toBeVisible();
    await expect(page.getByText(/X-Cache: (HIT|MISS)/)).toBeVisible({ timeout: 10_000 });
    await expect(page.getByRole("button", { name: /New Product/i })).toBeVisible();
    await page.screenshot({ path: "/tmp/stockflow-wms-inventory.png", fullPage: true });

    // Verify staff role hides Admin mutation controls
    await page.getByRole("button", { name: /Account menu/i }).click();
    await page.getByRole("menuitem", { name: /Sign out/i }).click();
    await expect(page.getByRole("heading", { name: /Sign in to StockFlow Console/i })).toBeVisible();

    await page.getByRole("button", { name: /Fill Staff Demo/i }).click();
    await page.getByRole("button", { name: /^Sign in$/i }).click();
    await expect(page.getByRole("heading", { name: "Command Center" })).toBeVisible();

    await page.getByRole("link", { name: /Inventory & Cache/i }).click();
    await expect(page.getByRole("heading", { name: "Inventory Catalog" })).toBeVisible();
    await expect(page.getByRole("button", { name: /New Product/i })).toHaveCount(0);
  });

  test("Order checkout via SearchableCombobox and Idempotency-Key replay return identical order_number", async ({
    page,
  }) => {
    await page.goto("/login");
    await page.getByRole("button", { name: /Fill Admin Demo/i }).click();
    await page.getByRole("button", { name: /^Sign in$/i }).click();

    await page.getByRole("link", { name: /Orders & Idempotency/i }).click();
    await expect(page.getByRole("heading", { name: /Orders & Idempotent Checkout/i })).toBeVisible();

    const prodCombobox = page.locator("#item-prod-0");
    await expect(prodCombobox).toBeVisible({ timeout: 10_000 });
    await prodCombobox.click();
    await page.getByPlaceholder(/Search SKU or product name/i).fill("SKU-MON-002");
    await page.getByRole("option", { name: /SKU-MON-002/i }).click();

    await page.getByRole("button", { name: /Confirm Order Checkout/i }).click();
    const callout = page.getByTestId("order-confirmation-callout");
    await expect(callout).toBeVisible({ timeout: 10_000 });

    const calloutText = await callout.innerText();
    const orderMatch = /ORD-[A-Za-z0-9-]+/.exec(calloutText);
    expect(orderMatch).not.toBeNull();
    const firstOrderNum = orderMatch![0];

    await page.getByRole("button", { name: /Replay Same Request & Key/i }).click();
    await expect(callout).toContainText("Idempotent Replay Verified:");
    await expect(callout).toContainText(firstOrderNum);

    await page.screenshot({ path: "/tmp/stockflow-wms-orders.png", fullPage: true });
  });

  test("Analytics forecast, chart hydration, and authenticated CSV/PDF exports succeed", async ({
    page,
  }) => {
    await page.goto("/login");
    await page.getByRole("button", { name: /Fill Admin Demo/i }).click();
    await page.getByRole("button", { name: /^Sign in$/i }).click();

    await page.getByRole("link", { name: /Demand & Anomalies/i }).click();
    await expect(
      page.getByRole("heading", { name: /Demand Forecast & Anomaly Detection/i }),
    ).toBeVisible();
    await expect(page.getByText(/Demand Forecast Matrix/i)).toBeVisible();
    await expect(page.locator(".recharts-wrapper svg").first()).toBeVisible({ timeout: 10_000 });
    await page.screenshot({ path: "/tmp/stockflow-wms-analytics.png", fullPage: true });

    await page.getByRole("link", { name: /Alerts & Reports/i }).click();
    await expect(
      page.getByRole("heading", { name: /Low-Stock Alerts & Operational Reports/i }),
    ).toBeVisible();

    const csvResponsePromise = page.waitForResponse(
      (res) => res.url().includes("/api/v1/reports/stock-summary.csv") && res.status() === 200,
    );
    await page.getByRole("button", { name: /Download CSV/i }).click();
    await csvResponsePromise;

    const pdfResponsePromise = page.waitForResponse(
      (res) => res.url().includes("/api/v1/reports/stock-summary.pdf") && res.status() === 200,
    );
    await page.getByRole("button", { name: /Download PDF/i }).click();
    await pdfResponsePromise;
  });
});
