import { z } from "zod";
export * from "./auth";
export * from "./admin";
export * from "./property";
export * from "./unit";
export * from "./assets";
export * from "./resident";
export * from "./contract";
export * from "./lease";
export * from "./service";
export * from "./meter";
export * from "./reading";
export * from "./usage";
export * from "./billing";
export * from "./banks";
export * from "./payments";
export * from "./debts";
export * from "./deposits";
export * from "./checkout";
export * from "./settlement";
export * from "./maintenance";
export * from "./listings";
export * from "./market";
export * from "./detail";
export * from "./favorites";
export * from "./appointment";
export * from "./review";
export * from "./notifications";
export * from "./dashboard";
export * from "./finance";
export * from "./repair-cost";
export const health = z.object({
  data: z.object({ status: z.literal("ok"), service: z.literal("rental-api") }),
});
export type HealthResponse = z.infer<typeof health>;
export const roles = z.enum(["USER", "ADMIN"]);
export const modes = z.enum(["TENANT", "LANDLORD"]);
export type UserMode = z.infer<typeof modes>;
export type ApiError = {
  error: {
    code: number;
    reason?: string;
    message: string | string[];
    path: string;
  };
};
export * from "./universities";
const name = z.string().trim().min(2, "Họ tên cần ít nhất 2 ký tự.").max(100);
const phone = z
  .string()
  .trim()
  .regex(/^\+?[0-9]{8,15}$/, "Số điện thoại cần 8 đến 15 chữ số.");
export const profileUpdate = z
  .strictObject({
    fullName: name.optional(),
    phone: phone.nullable().optional(),
  })
  .refine((v) => Object.keys(v).length > 0);
export const modeUpdate = z.strictObject({ mode: modes });
export const myProfile = z.object({
  id: z.uuid(),
  fullName: z.string(),
  email: z.string(),
  phone: z.string().nullable(),
  preferredMode: modes.nullable(),
  role: roles,
  emailVerifiedAt: z.string().nullable(),
  phoneVerifiedAt: z.string().nullable(),
});
export type MyProfile = z.infer<typeof myProfile>;
export const devices = z.array(
  z.object({
    id: z.uuid(),
    deviceName: z.string(),
    current: z.boolean(),
    createdAt: z.string(),
    lastUsedAt: z.string().nullable(),
    expiresAt: z.string(),
  }),
);
