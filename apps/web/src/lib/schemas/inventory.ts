import { z } from "zod";

export const UserRoleSchema = z.enum(["admin", "staff"]);
export type UserRole = z.infer<typeof UserRoleSchema>;

export const UserSchema = z.object({
  id: z.string(),
  email: z.string().email(),
  full_name: z.string(),
  role: UserRoleSchema,
  created_at: z.string(),
});
export type User = z.infer<typeof UserSchema>;

export const AuthResponseSchema = z.object({
  access_token: z.string(),
  token_type: z.string(),
  expires_in: z.number(),
  user: UserSchema,
});
export type AuthResponse = z.infer<typeof AuthResponseSchema>;

export const LoginInputSchema = z.object({
  email: z.string().email("Enter a valid email address"),
  password: z.string().min(6, "Password must be at least 6 characters"),
});
export type LoginInput = z.infer<typeof LoginInputSchema>;

export const RegisterInputSchema = z.object({
  full_name: z.string().min(2, "Full name must be at least 2 characters"),
  email: z.string().email("Enter a valid email address"),
  password: z.string().min(8, "Password must be at least 8 characters"),
});
export type RegisterInput = z.infer<typeof RegisterInputSchema>;

export const WarehouseSchema = z.object({
  id: z.string(),
  code: z.string(),
  name: z.string(),
  city: z.string(),
  is_active: z.boolean(),
  created_at: z.string(),
});
export type Warehouse = z.infer<typeof WarehouseSchema>;

export const CreateWarehouseInputSchema = z.object({
  code: z.string().min(2, "Warehouse code is required").max(20),
  name: z.string().min(2, "Warehouse name is required"),
  city: z.string().min(2, "City is required"),
});
export type CreateWarehouseInput = z.infer<typeof CreateWarehouseInputSchema>;

export const ProductSchema = z.object({
  id: z.string(),
  sku: z.string(),
  name: z.string(),
  category: z.string(),
  unit_price: z.number().int(),
  is_active: z.boolean(),
  created_at: z.string(),
  updated_at: z.string(),
});
export type Product = z.infer<typeof ProductSchema>;

export const WarehouseStockItemSchema = z.object({
  warehouse_id: z.string(),
  warehouse_code: z.string(),
  warehouse_name: z.string(),
  quantity: z.number().int(),
  min_threshold: z.number().int(),
  updated_at: z.string(),
});
export type WarehouseStockItem = z.infer<typeof WarehouseStockItemSchema>;

export const ProductDetailSchema = ProductSchema.extend({
  stocks: z.array(WarehouseStockItemSchema),
});
export type ProductDetail = z.infer<typeof ProductDetailSchema>;

export const CreateProductInputSchema = z.object({
  sku: z.string().min(2, "SKU is required"),
  name: z.string().min(2, "Product name is required"),
  category: z.string().min(2, "Category is required"),
  unit_price: z.coerce.number().int().min(0, "Unit price must be 0 or greater"),
});
export type CreateProductInput = z.infer<typeof CreateProductInputSchema>;

export const UpdateProductInputSchema = z.object({
  name: z.string().min(2, "Product name is required"),
  category: z.string().min(2, "Category is required"),
  unit_price: z.coerce.number().int().min(0, "Unit price must be 0 or greater"),
  is_active: z.boolean(),
});
export type UpdateProductInput = z.infer<typeof UpdateProductInputSchema>;

export const AdjustStockInputSchema = z.object({
  warehouse_id: z.string().min(1, "Select a warehouse"),
  product_id: z.string().min(1, "Select a product"),
  delta: z.coerce
    .number()
    .int()
    .refine((val) => val !== 0, "Delta cannot be zero"),
  min_threshold: z.coerce.number().int().min(0).optional(),
  note: z.string().min(2, "Audit note is required"),
});
export type AdjustStockInput = z.infer<typeof AdjustStockInputSchema>;

export const AdjustStockResultSchema = z.object({
  warehouse_id: z.string(),
  product_id: z.string(),
  quantity: z.number().int(),
  min_threshold: z.number().int(),
  mutation_id: z.string(),
  updated_at: z.string(),
});
export type AdjustStockResult = z.infer<typeof AdjustStockResultSchema>;

export const CreateTransferInputSchema = z
  .object({
    from_warehouse_id: z.string().min(1, "Select source warehouse"),
    to_warehouse_id: z.string().min(1, "Select destination warehouse"),
    product_id: z.string().min(1, "Select product"),
    quantity: z.coerce.number().int().min(1, "Quantity must be at least 1"),
    note: z.string().min(2, "Transfer note is required"),
  })
  .refine((val) => val.from_warehouse_id !== val.to_warehouse_id, {
    message: "Destination warehouse must differ from source warehouse",
    path: ["to_warehouse_id"],
  });
export type CreateTransferInput = z.infer<typeof CreateTransferInputSchema>;

export const StockTransferSchema = z.object({
  id: z.string(),
  from_warehouse_id: z.string(),
  to_warehouse_id: z.string(),
  product_id: z.string(),
  quantity: z.number().int(),
  initiated_by: z.string(),
  note: z.string().optional(),
  created_at: z.string(),
});
export type StockTransfer = z.infer<typeof StockTransferSchema>;

export const OrderItemInputSchema = z.object({
  warehouse_id: z.string().min(1, "Select a warehouse"),
  product_id: z.string().min(1, "Select a product"),
  quantity: z.coerce.number().int().min(1, "Quantity must be at least 1"),
});

export const CreateOrderInputSchema = z.object({
  items: z.array(OrderItemInputSchema).min(1, "Add at least one line item"),
});
export type CreateOrderInput = z.infer<typeof CreateOrderInputSchema>;

export const OrderItemSchema = z.object({
  id: z.string(),
  order_id: z.string(),
  warehouse_id: z.string(),
  product_id: z.string(),
  quantity: z.number().int(),
  unit_price: z.number().int(),
});
export type OrderItem = z.infer<typeof OrderItemSchema>;

export const OrderSchema = z.object({
  id: z.string(),
  order_number: z.string(),
  user_id: z.string(),
  status: z.string(),
  total_amount: z.number().int(),
  idempotency_key: z.string().nullable().optional(),
  created_at: z.string(),
  items: z.array(OrderItemSchema).nullable().optional(),
});
export type Order = z.infer<typeof OrderSchema>;
