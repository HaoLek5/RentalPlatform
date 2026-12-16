import { z } from "zod";
import { rentTiming } from "./property";

const day = z.iso.date().refine((d) => !d.startsWith("0000"));
const money = z
  .string()
  .regex(/^(0|[1-9]\d{0,17})$/, "Nhập tiền đồng nguyên, tối đa 18 chữ số.");
const policy = z.enum(["ACTUAL_DAYS", "FULL_PERIOD"]);
const member = z.strictObject({
  residentId: z.uuid().toLowerCase(),
  role: z.enum(["PRIMARY", "MEMBER"]),
  moveInDate: day,
  moveOutDate: day.nullable(),
});
export const feeInput = z.strictObject({
  name: z.string().trim().min(1).max(100),
  category: z.enum([
    "OTHER",
    "WATER",
    "ELECTRICITY",
    "INTERNET",
    "PARKING",
    "CLEANING",
    "MANAGEMENT",
  ]),
  billingMethod: z.enum([
    "METERED",
    "PER_PERSON",
    "FIXED",
    "PER_QUANTITY",
    "INCLUDED",
    "MANUAL",
  ]),
  unitPrice: z
    .string()
    .regex(
      /^(0|[1-9]\d{0,13})(\.\d{1,4})?$/,
      "Đơn giá tối đa 14 chữ số nguyên và 4 số lẻ.",
    ),
  unitLabel: z.string().trim().min(1).max(30),
  quantity: z
    .string()
    .regex(/^(0|[1-9]\d{0,9})(\.\d{1,4})?$/)
    .refine((v) => /[1-9]/.test(v), "Số lượng phải lớn hơn 0.")
    .nullable(),
  billingTiming: rentTiming,
  prorationPolicy: z.enum(["ACTUAL_DAYS", "FULL_PERIOD", "NOT_APPLICABLE"]),
});
export const draftInput = z.strictObject({
  unitId: z.uuid().toLowerCase(),
  startDate: day,
  endDate: day.nullable(),
  monthlyRent: money,
  depositRequired: money,
  rentTiming,
  paymentDueDay: z.number().int().min(1).max(31),
  rentProration: policy,
  terms: z.string().trim().max(5000).nullable(),
  members: z.array(member).min(1).max(200),
  fees: z
    .array(feeInput.extend({ serviceId: z.uuid().toLowerCase().optional() }))
    .max(100),
});
export const draftUpdate = draftInput.extend({ updatedAt: z.iso.datetime() });
export const draftCard = z.object({
  id: z.uuid(),
  code: z.string(),
  unitCode: z.string(),
  propertyName: z.string(),
  startDate: day,
  endDate: day.nullable(),
  updatedAt: z.iso.datetime(),
});
export const draftView = draftCard.extend({
  ...draftInput.shape,
  propertyId: z.uuid(),
  residentNames: z.record(z.string(), z.string()),
});
export const draftQuery = z.strictObject({
  page: z.coerce.number().int().min(1).max(100000).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(12),
});
export type DraftInput = z.infer<typeof draftInput>;
export type DraftView = z.infer<typeof draftView>;
export type DraftFee = DraftInput["fees"][number];

export function validateDraft(
  d: DraftInput,
  capacity: number,
): string | undefined {
  const { startDate: start, endDate: end } = d;
  if (end && end <= start) return "Ngày kết thúc phải sau ngày bắt đầu.";
  const milestones = new Set([start]);
  for (const m of d.members) {
    const until = m.moveOutDate ?? end;
    if (
      m.moveInDate < start ||
      (until && until <= m.moveInDate) ||
      (end && until && until > end)
    )
      return "Ngày ở phải nằm trong kỳ thuê và ngày ra phải sau ngày vào.";
    milestones.add(m.moveInDate);
    if (until && until !== end) milestones.add(until);
  }
  for (const date of [...milestones].sort()) {
    const present = d.members.filter(
      (m) => m.moveInDate <= date && (!m.moveOutDate || date < m.moveOutDate),
    );
    if (new Set(present.map((m) => m.residentId)).size !== present.length)
      return "Trùng thời gian ở của cùng một cư dân ngày " + date + ".";
    if (present.filter((m) => m.role === "PRIMARY").length !== 1)
      return "Cần đúng một đại diện vào ngày " + date + ".";
    if (present.length > capacity)
      return "Vượt sức chứa " + capacity + " người vào ngày " + date + ".";
  }
  return validateFees(d.fees);
}
export function validateFees(fees: DraftFee[]) {
  const names = new Set<string>();
  const linked = new Set<string>();
  for (const f of fees) {
    if (f.serviceId && linked.has(f.serviceId))
      return "Dịch vụ đã có trong hợp đồng.";
    if (f.serviceId) linked.add(f.serviceId);
    const key = f.name.normalize("NFC").toLowerCase().replace(/\s+/g, " ");
    if (names.has(key)) return "Trùng tên phí " + f.name + ".";
    names.add(key);
    if ((f.billingMethod === "PER_QUANTITY") !== (f.quantity !== null))
      return "Chỉ phí theo số lượng mới cần nhập số lượng.";
    if (
      f.billingMethod === "METERED" &&
      !["WATER", "ELECTRICITY"].includes(f.category)
    )
      return "Chỉ điện, nước được tính theo đồng hồ.";
    const special = ["METERED", "INCLUDED", "MANUAL"].includes(f.billingMethod);
    if (special !== (f.prorationPolicy === "NOT_APPLICABLE"))
      return "Kiểm tra cách tính tháng lẻ của phí " + f.name + ".";
    if (
      ["INCLUDED", "MANUAL"].includes(f.billingMethod) &&
      /[1-9]/.test(f.unitPrice)
    )
      return "Phí đã bao gồm hoặc nhập thủ công cần để đơn giá 0.";
  }
}
