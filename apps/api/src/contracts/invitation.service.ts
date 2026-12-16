import {
  ConflictException,
  Injectable,
  NotFoundException,
  ServiceUnavailableException,
} from "@nestjs/common";
import { randomBytes, createHash } from "node:crypto";
import { Database } from "../database";
import { Mailer } from "../auth/mailer";
import { locked } from "./lease.service";
import { includeLease, tenantView, today } from "./lease-view";
import { log, type Tx } from "../properties/unit-store";

const hash = (token: string) =>
  createHash("sha256").update(token).digest("hex");
const invalid = () =>
  new NotFoundException(
    "Lời mời không còn hiệu lực hoặc không đúng tài khoản.",
  );
async function context(tx: Tx, ownerId: string, id: string, memberId: string) {
  const { c } = await locked(tx, ownerId, id);
  const day = today();
  if (
    !["ACTIVE", "SCHEDULED"].includes(c.status) ||
    (c.endDate && c.endDate <= day)
  )
    throw invalid();
  const row = await tx.contractMember.findFirst({
    where: { id: memberId, contractId: id },
  });
  if (
    !row ||
    row.confirmationStatus === "CONFIRMED" ||
    (row.moveOutDate && row.moveOutDate <= day)
  )
    throw invalid();
  await tx.$queryRaw`SELECT id FROM "Resident" WHERE id=${row.residentId}::uuid AND "ownerId"=${ownerId}::uuid FOR UPDATE`;
  const resident = await tx.resident.findFirst({
    where: { id: row.residentId, ownerId, archivedAt: null },
  });
  if (!resident) throw invalid();
  return resident;
}
@Injectable()
export class InvitationService {
  constructor(
    private db: Database,
    private mail: Mailer,
  ) {}
  async issue(ownerId: string, id: string, memberId: string, email?: string) {
    const token = randomBytes(32).toString("base64url");
    const tokenHash = hash(token);
    const result = await this.db.$transaction(async (tx) => {
      const r = await context(tx, ownerId, id, memberId);
      if (email) {
        if (
          r.email !== email ||
          (await tx.user.count({ where: { id: ownerId, email } }))
        )
          throw new ConflictException(
            "Kiểm tra lại email cư dân. Không thể tự mời mình.",
          );
        if (
          r.userId &&
          !(await tx.user.count({ where: { id: r.userId, email } }))
        )
          throw new ConflictException("Hồ sơ đã liên kết tài khoản khác.");
      }
      const now = new Date();
      await tx.residentInvitation.updateMany({
        where: { contractMemberId: memberId, status: "PENDING" },
        data: { status: "REVOKED", revokedAt: now },
      });
      const expiresAt = new Date(+now + 72 * 3600000);
      if (email)
        await tx.residentInvitation.create({
          data: {
            residentId: r.id,
            contractMemberId: memberId,
            invitedById: ownerId,
            invitedEmail: email,
            tokenHash,
            expiresAt,
          },
        });
      await tx.contractMember.update({
        where: { id: memberId },
        data: { confirmationStatus: email ? "INVITED" : "UNCONFIRMED" },
      });
      await log(
        tx,
        ownerId,
        memberId,
        email ? "INVITE_SENT" : "INVITE_REVOKED",
        { contractId: id },
        "ContractMember",
      );
      return { expiresAt: email ? expiresAt : null };
    });
    if (email) {
      try {
        await this.mail.invite(email, token);
      } catch {
        await this.db.$transaction(async (tx) => {
          await locked(tx, ownerId, id);
          const removed = await tx.residentInvitation.updateMany({
            where: { tokenHash, status: "PENDING" },
            data: { status: "REVOKED", revokedAt: new Date() },
          });
          if (removed.count)
            await tx.contractMember.update({
              where: { id: memberId },
              data: { confirmationStatus: "UNCONFIRMED" },
            });
        });
        throw new ServiceUnavailableException("Không gửi được email.");
      }
    }
    return result;
  }
  async respond(
    userId: string,
    token: string,
    action: "preview" | "accept" | "reject",
  ) {
    const tokenHash = hash(token);
    return this.db.$transaction(async (tx) => {
      const ref = await tx.residentInvitation.findUnique({
        where: { tokenHash },
        select: {
          invitedById: true,
          contractMemberId: true,
          contractMember: { select: { contractId: true } },
        },
      });
      if (!ref || ref.invitedById === userId) throw invalid();
      const { invitedById: ownerId, contractMemberId: memberId } = ref;
      const id = ref.contractMember.contractId;
      const r = await context(tx, ownerId, id, memberId);
      const now = new Date();
      if (!r.email || (r.userId && r.userId !== userId)) throw invalid();
      const invite = await tx.residentInvitation.findFirst({
        where: {
          tokenHash,
          contractMemberId: memberId,
          residentId: r.id,
          invitedEmail: r.email,
          invitedById: ownerId,
          status: "PENDING",
          expiresAt: { gt: now },
        },
      });
      if (
        !invite ||
        !(await tx.user.count({
          where: {
            id: userId,
            email: r.email,
            emailVerifiedAt: { not: null },
            role: "USER",
            status: "ACTIVE",
            deletedAt: null,
          },
        }))
      )
        throw invalid();
      const c = await tx.contract.findUniqueOrThrow({
        where: { id },
        include: includeLease,
      });
      const member = c.contractMemberAsContract.find((m) => m.id === memberId);
      if (!member || member.confirmationStatus !== "INVITED") throw invalid();
      if (action === "preview") return tenantView(c, member);
      const accept = action === "accept";
      if (accept && !r.userId) {
        if (await tx.resident.count({ where: { ownerId, userId } }))
          throw new ConflictException(
            "Tài khoản đã liên kết với hồ sơ khác của chủ trọ.",
          );
        await tx.resident.update({
          where: { id: r.id },
          data: { userId, linkedAt: now },
        });
      }
      const consumed = await tx.residentInvitation.updateMany({
        where: {
          id: invite.id,
          status: "PENDING",
          expiresAt: { gt: new Date() },
        },
        data: accept
          ? { status: "ACCEPTED", acceptedById: userId, acceptedAt: now }
          : { status: "REJECTED" },
      });
      if (!consumed.count) throw invalid();
      await tx.contractMember.update({
        where: { id: memberId },
        data: accept
          ? {
              confirmationStatus: "CONFIRMED",
              confirmedAt: now,
              confirmedById: userId,
            }
          : { confirmationStatus: "REJECTED" },
      });
      await log(
        tx,
        userId,
        memberId,
        accept ? "INVITE_ACCEPTED" : "INVITE_REJECTED",
        { contractId: id },
        "ContractMember",
      );
      return { accepted: accept };
    });
  }
}
