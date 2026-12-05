import { z } from "zod";

export type OrgId = string & { readonly __brand: "OrgId" };
export type ProjectId = string & { readonly __brand: "ProjectId" };
export type ThreadId = string & { readonly __brand: "ThreadId" };
export type UserId = string & { readonly __brand: "UserId" };

export const VIBECLOUD_API_PORT = 4326;
export const VIBECLOUD_APP_PORT = 5174;

export const healthResponseSchema = z.object({
  ok: z.literal(true),
  service: z.literal("vibecloud-api"),
  version: z.string().min(1),
  port: z.number().int().positive(),
});

export type HealthResponse = z.infer<typeof healthResponseSchema>;
