import { z } from "zod";

export const MetaSchema = z.object({
  page: z.number().int().optional(),
  limit: z.number().int().optional(),
  total: z.number().int().optional(),
  request_id: z.string().optional(),
});

export type ResponseMeta = z.infer<typeof MetaSchema>;

export const ApiErrorBodySchema = z.object({
  code: z.string(),
  message: z.string(),
  request_id: z.string().optional(),
  details: z.unknown().optional(),
});

export const ApiErrorEnvelopeSchema = z.object({
  error: ApiErrorBodySchema,
});

export function createSuccessEnvelopeSchema<T extends z.ZodTypeAny>(dataSchema: T) {
  return z.object({
    data: dataSchema,
    meta: MetaSchema.optional(),
  });
}

export const ReadinessSchema = z.object({
  status: z.string(),
  checks: z.record(z.string(), z.string()).optional(),
});

export type ReadinessStatus = z.infer<typeof ReadinessSchema>;
