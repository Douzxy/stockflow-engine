import { z } from "zod";
import { requestJson, type ApiResponse } from "./client";
import { ReadinessSchema, type ReadinessStatus } from "@/lib/schemas/common";
import {
  AdjustStockResultSchema,
  AuthResponseSchema,
  OrderSchema,
  ProductDetailSchema,
  ProductSchema,
  StockTransferSchema,
  UserSchema,
  WarehouseSchema,
  type AdjustStockInput,
  type AdjustStockResult,
  type AuthResponse,
  type CreateOrderInput,
  type CreateProductInput,
  type CreateTransferInput,
  type CreateWarehouseInput,
  type LoginInput,
  type Order,
  type Product,
  type ProductDetail,
  type RegisterInput,
  type StockTransfer,
  type UpdateProductInput,
  type User,
  type Warehouse,
} from "@/lib/schemas/inventory";

export function getOrderApiBaseUrl(): string {
  return (process.env.NEXT_PUBLIC_ORDER_API_URL ?? "http://localhost:8081").replace(/\/$/, "");
}

function buildQuery(params: Record<string, string | number | undefined>): string {
  const search = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) {
    if (v !== undefined && v !== "") {
      search.set(k, String(v));
    }
  }
  const qs = search.toString();
  return qs ? `?${qs}` : "";
}

export const orderApi = {
  readyz(): Promise<ApiResponse<ReadinessStatus>> {
    return requestJson(`${getOrderApiBaseUrl()}/readyz`, ReadinessSchema, {}, false);
  },

  login(input: LoginInput): Promise<ApiResponse<AuthResponse>> {
    return requestJson(`${getOrderApiBaseUrl()}/api/v1/auth/login`, AuthResponseSchema, {
      method: "POST",
      body: input,
    });
  },

  register(input: RegisterInput): Promise<ApiResponse<User>> {
    return requestJson(`${getOrderApiBaseUrl()}/api/v1/auth/register`, UserSchema, {
      method: "POST",
      body: input,
    });
  },

  me(token: string): Promise<ApiResponse<User>> {
    return requestJson(`${getOrderApiBaseUrl()}/api/v1/auth/me`, UserSchema, { token });
  },

  listWarehouses(token: string, page = 1, limit = 50): Promise<ApiResponse<Warehouse[]>> {
    const qs = buildQuery({ page, limit });
    return requestJson(`${getOrderApiBaseUrl()}/api/v1/warehouses${qs}`, z.array(WarehouseSchema), {
      token,
    });
  },

  createWarehouse(token: string, input: CreateWarehouseInput): Promise<ApiResponse<Warehouse>> {
    return requestJson(`${getOrderApiBaseUrl()}/api/v1/warehouses`, WarehouseSchema, {
      method: "POST",
      token,
      body: input,
    });
  },

  listProducts(
    token: string,
    params: { search?: string; category?: string; page?: number; limit?: number } = {},
  ): Promise<ApiResponse<Product[]>> {
    const qs = buildQuery(params);
    return requestJson(`${getOrderApiBaseUrl()}/api/v1/products${qs}`, z.array(ProductSchema), {
      token,
    });
  },

  getProduct(token: string, id: string): Promise<ApiResponse<ProductDetail>> {
    return requestJson(`${getOrderApiBaseUrl()}/api/v1/products/${id}`, ProductDetailSchema, {
      token,
    });
  },

  createProduct(token: string, input: CreateProductInput): Promise<ApiResponse<Product>> {
    return requestJson(`${getOrderApiBaseUrl()}/api/v1/products`, ProductSchema, {
      method: "POST",
      token,
      body: input,
    });
  },

  updateProduct(
    token: string,
    id: string,
    input: UpdateProductInput,
  ): Promise<ApiResponse<Product>> {
    return requestJson(`${getOrderApiBaseUrl()}/api/v1/products/${id}`, ProductSchema, {
      method: "PATCH",
      token,
      body: input,
    });
  },

  adjustStock(token: string, input: AdjustStockInput): Promise<ApiResponse<AdjustStockResult>> {
    return requestJson(`${getOrderApiBaseUrl()}/api/v1/stocks/adjust`, AdjustStockResultSchema, {
      method: "POST",
      token,
      body: input,
    });
  },

  createTransfer(token: string, input: CreateTransferInput): Promise<ApiResponse<StockTransfer>> {
    return requestJson(`${getOrderApiBaseUrl()}/api/v1/transfers`, StockTransferSchema, {
      method: "POST",
      token,
      body: input,
    });
  },

  listOrders(token: string, page = 1, limit = 20): Promise<ApiResponse<Order[]>> {
    const qs = buildQuery({ page, limit });
    return requestJson(`${getOrderApiBaseUrl()}/api/v1/orders${qs}`, z.array(OrderSchema), {
      token,
    });
  },

  getOrder(token: string, id: string): Promise<ApiResponse<Order>> {
    return requestJson(`${getOrderApiBaseUrl()}/api/v1/orders/${id}`, OrderSchema, { token });
  },

  createOrder(
    token: string,
    input: CreateOrderInput,
    idempotencyKey: string,
  ): Promise<ApiResponse<Order>> {
    return requestJson(`${getOrderApiBaseUrl()}/api/v1/orders`, OrderSchema, {
      method: "POST",
      token,
      body: input,
      idempotencyKey,
    });
  },
};
