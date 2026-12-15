import { z } from "zod";
export * from "./auth";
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
export const universities = [
  {
    name: "Đại học Bách khoa TP.HCM · Cơ sở Lý Thường Kiệt",
    latitude: 10.7734,
    longitude: 106.6608,
  },
  {
    name: "Đại học Khoa học Tự nhiên TP.HCM · Cơ sở Nguyễn Văn Cừ",
    latitude: 10.7629,
    longitude: 106.6822,
  },
] as const;
