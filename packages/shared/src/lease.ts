import { z } from "zod";
import { draftInput, feeInput } from "./contract";

export const leaseVersion = z.strictObject({ updatedAt: z.iso.datetime() });
export const renewalInput = leaseVersion.extend({
  endDate: z.iso.date().nullable(),
});
export const carryInput = z.strictObject({
  balance: z.string().regex(/^\d+$/),
  missing: z.string().regex(/^\d+$/),
  surplus: z.enum(["KEEP", "CASH", "BANK_TRANSFER"]).optional(),
  agreement: z.string().trim().min(1).max(500).optional(),
});
export type CarryInput = z.infer<typeof carryInput>;
export const handoverInput = leaseVersion.extend({
  carry: carryInput.optional(),
  actualMoveInDate: z.iso.date(),
});
export const invitationInput = z.strictObject({
  token: z.string().regex(/^[A-Za-z0-9_-]{43}$/),
});
export const inviteRecipient = z.strictObject({
  email: z.email().toLowerCase(),
});
export const leaseTerms = draftInput
  .omit({ unitId: true, members: true })
  .extend({
    id: z.uuid(),
    code: z.string(),
    propertyName: z.string(),
    unitCode: z.string(),
    address: z.string(),
    landlord: z.string(),
    status: z.enum(["ACTIVE", "SCHEDULED"]),
    updatedAt: z.iso.datetime(),
    actualMoveInDate: z.iso.date().nullable(),
    checkout: z
      .object({ date: z.iso.date(), confirmed: z.boolean() })
      .nullable()
      .optional(),
    fees: z.array(
      feeInput.extend({
        id: z.uuid(),
        effectiveFrom: z.iso.date(),
        effectiveTo: z.iso.date().nullable(),
      }),
    ),
  });
export const stay = z.object({
  fullName: z.string(),
  moveInDate: z.iso.date(),
  moveOutDate: z.iso.date().nullable(),
  role: z.enum(["PRIMARY", "MEMBER"]),
});
export const ownerLease = leaseTerms.extend({
  previousContractId: z.uuid().nullable(),
  members: z.array(
    stay.extend({
      id: z.uuid(),
      email: z.string().nullable(),
      confirmationStatus: z.string(),
      expiresAt: z.iso.datetime().nullable(),
    }),
  ),
});
export const tenantLease = leaseTerms.extend({
  self: stay,
  housemates: z.array(stay),
});
export type LeaseTerms = z.infer<typeof leaseTerms>;
export type OwnerLease = z.infer<typeof ownerLease>;
export type TenantLease = z.infer<typeof tenantLease>;
export function localDay() {
  return new Intl.DateTimeFormat("sv-SE", {
    timeZone: "Asia/Ho_Chi_Minh",
  }).format(new Date());
}
