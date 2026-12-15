import { z } from "zod";

const email = z
  .string()
  .trim()
  .toLowerCase()
  .max(254)
  .email("Email không hợp lệ.");
const password = z
  .string()
  .min(12, "Mật khẩu cần ít nhất 12 ký tự.")
  .max(128, "Mật khẩu tối đa 128 ký tự.");
const token = z.string().regex(/^[A-Za-z0-9_-]{43}$/, "Liên kết không hợp lệ.");
export const authInput = {
  register: z.strictObject({
    fullName: z.string().trim().min(2, "Vui lòng nhập họ tên.").max(100),
    email,
    password,
  }),
  login: z.strictObject({
    email,
    password: z.string().min(1, "Vui lòng nhập mật khẩu.").max(128),
  }),
  email: z.strictObject({ email }),
  verify: z.strictObject({ token }),
  reset: z.strictObject({ token, newPassword: password }),
};
export const loginResult = z.object({
  accessToken: z.string(),
  expiresIn: z.number(),
  user: z.object({
    id: z.uuid(),
    fullName: z.string(),
    email: z.email(),
    role: z.enum(["USER", "ADMIN"]),
  }),
});
export type LoginResult = z.infer<typeof loginResult>;
