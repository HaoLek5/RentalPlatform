import { z } from "zod";
// https://api.vietqr.io/v2/banks · 2026-12-16 · transferSupported=1
export const bankNames: Readonly<Record<string, string>> = {
  "422589": "CIMB",
  "546034": "CAKE",
  "546035": "Ubank",
  "668888": "KBank",
  "963388": "Timo",
  "970400": "SaigonBank",
  "970403": "Sacombank",
  "970405": "Agribank",
  "970407": "Techcombank",
  "970409": "BacABank",
  "970412": "PVcomBank",
  "970414": "MBV",
  "970415": "VietinBank",
  "970416": "ACB",
  "970418": "BIDV",
  "970419": "NCB",
  "970422": "MBBank",
  "970423": "TPBank",
  "970424": "ShinhanBank",
  "970425": "ABBANK",
  "970426": "MSB",
  "970427": "VietABank",
  "970428": "NamABank",
  "970429": "SCB",
  "970430": "PGBank",
  "970431": "Eximbank",
  "970432": "VPBank",
  "970433": "VietBank",
  "970434": "IndovinaBank",
  "970436": "Vietcombank",
  "970437": "HDBank",
  "970438": "BaoVietBank",
  "970440": "SeABank",
  "970441": "VIB",
  "970443": "SHB",
  "970444": "CBBank",
  "970446": "COOPBANK",
  "970448": "OCB",
  "970449": "LPBank",
  "970452": "KienLongBank",
  "970454": "VietCapitalBank",
  "970457": "Woori",
  "970462": "KookminHN",
  "970463": "KookminHCM",
  "971022": "ViCasso",
  "971025": "MoMo",
  "971032": "MVAS",
  "971101": "ZaloPay",
  "971133": "PVcomBank Pay",
};
export const bankInput = z.strictObject({
  bankBin: z
    .string()
    .regex(/^\d{6}$/)
    .refine((v) => Object.hasOwn(bankNames, v), "Ngân hàng chưa được hỗ trợ."),
  accountNumber: z
    .string()
    .trim()
    .regex(/^\d{1,19}$/, "Số tài khoản cần từ 1 đến 19 chữ số."),
  accountHolder: z
    .string()
    .trim()
    .min(2)
    .max(100)
    .regex(/^[\p{L}\p{M}0-9 .&'-]+$/u, "Tên chủ tài khoản không hợp lệ.")
    .toUpperCase(),
});
export const bankSnapshot = z.object({
  bankBin: z.string(),
  bankName: z.string(),
  accountHolder: z.string(),
  accountNumber: z.string(),
});
export const bankSettings = z.object({
  propertyBankId: z.uuid().nullable(),
  accounts: z.array(
    bankSnapshot.extend({
      id: z.uuid(),
      isDefault: z.boolean(),
      isActive: z.boolean(),
    }),
  ),
});
export const bankAction = z.discriminatedUnion("action", [
  z.strictObject({ action: z.literal("ADD"), ...bankInput.shape }),
  z.strictObject({
    action: z.enum(["DEFAULT", "DISABLE", "ENABLE"]),
    id: z.uuid(),
  }),
  z.strictObject({ action: z.literal("PROPERTY"), id: z.uuid().nullable() }),
]);
export const issueInput = z.strictObject({
  bankAccountId: z.uuid().nullable().default(null),
});
export type BankAction = z.infer<typeof bankAction>;
export type BankSettings = z.infer<typeof bankSettings>;

function field(tag: string, value: string) {
  return tag + String(value.length).padStart(2, "0") + value;
}
export function crc16(value: string) {
  let crc = 0xffff;
  for (const char of value) {
    crc ^= char.charCodeAt(0) << 8;
    for (let n = 0; n < 8; n++)
      crc = ((crc << 1) ^ (crc & 0x8000 ? 0x1021 : 0)) & 0xffff;
  }
  return crc.toString(16).toUpperCase().padStart(4, "0");
}
// VietQR chuyển nhanh NAPAS247 đến số tài khoản. Dữ liệu chỉ dùng ASCII.
export function vietQR(
  bank: z.infer<typeof bankSnapshot>,
  amount: string,
  reference: string,
) {
  if (
    !/^\d{6}$/.test(bank.bankBin) ||
    !/^\d{1,19}$/.test(bank.accountNumber) ||
    !/^[1-9]\d{0,12}$/.test(amount) ||
    !/^[A-Z0-9]{1,25}$/.test(reference)
  )
    return null;
  const target = field("00", bank.bankBin) + field("01", bank.accountNumber);
  const service =
    field("00", "A000000727") + field("01", target) + field("02", "QRIBFTTA");
  const payload =
    "000201010212" +
    field("38", service) +
    "5303704" +
    field("54", amount) +
    "5802VN" +
    field("62", field("08", reference)) +
    "6304";
  return payload + crc16(payload);
}
