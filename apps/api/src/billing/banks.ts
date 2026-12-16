import {
  ConflictException,
  Injectable,
  NotFoundException,
} from "@nestjs/common";
import { Prisma } from "@rent/database";
import { bankNames, type BankAction } from "@rent/shared";
import { Database } from "../database";
import { property, type Tx } from "../properties/unit-store";

const details = {
  bankBin: true,
  bankName: true,
  accountNumber: true,
  accountHolder: true,
};
export async function recipient(
  tx: Tx,
  ownerId: string,
  propertyId: string,
  expected: string | null,
  code: string,
) {
  const { defaultBankAccountId } = await tx.property.findUniqueOrThrow({
    where: { id: propertyId, ownerId },
    select: { defaultBankAccountId: true },
  });
  const account = await tx.bankAccount.findFirst({
    where: {
      ownerId,
      isActive: true,
      ...(defaultBankAccountId
        ? { id: defaultBankAccountId }
        : { isDefault: true }),
    },
    select: { id: true, ...details },
  });
  if ((account?.id ?? null) !== expected || (defaultBankAccountId && !account))
    throw new ConflictException(
      "Tài khoản nhận tiền đã thay đổi. Tải lại và kiểm tra trước khi phát hành.",
    );
  if (!account) return {};
  const { id, ...bankSnapshot } = account;
  return {
    bankSnapshot,
    bankAccountId: id,
    paymentReference: code.replace(/-/g, ""),
  };
}
@Injectable()
export class Banks {
  constructor(private db: Database) {}
  async settings(ownerId: string, propertyId: string) {
    const p = await this.db.property.findFirst({
      where: { id: propertyId, ownerId },
      select: { defaultBankAccountId: true },
    });
    if (!p) throw new NotFoundException("Không tìm thấy khu trọ.");
    const accounts = await this.db.bankAccount.findMany({
      where: { ownerId },
      select: { id: true, ...details, isDefault: true, isActive: true },
      orderBy: { createdAt: "asc" },
    });
    return { propertyBankId: p.defaultBankAccountId, accounts };
  }
  async update(ownerId: string, propertyId: string, input: BankAction) {
    try {
      return await this.db.$transaction(
        async (tx) => {
          await property(tx, ownerId, propertyId, true);
          let entityId: string | null;
          if (input.action === "ADD") {
            const { action, ...data } = input;
            const created = await tx.bankAccount.create({
              data: {
                ...data,
                ownerId,
                bankName: bankNames[data.bankBin]!,
                isDefault: !(await tx.bankAccount.count({
                  where: { ownerId, isActive: true },
                })),
              },
            });
            entityId = created.id;
          } else {
            entityId = input.id;
            if (input.id) {
              const a = await tx.bankAccount.findFirst({
                where: { id: input.id, ownerId },
              });
              if (!a || (!a.isActive && input.action !== "ENABLE"))
                throw new NotFoundException("Tài khoản không khả dụng.");
              if (input.action === "DEFAULT") {
                await tx.bankAccount.updateMany({
                  where: { ownerId, isDefault: true },
                  data: { isDefault: false },
                });
                await tx.bankAccount.update({
                  where: { id: a.id },
                  data: { isDefault: true },
                });
              }
              if (input.action === "DISABLE") {
                await tx.property.updateMany({
                  where: { ownerId, defaultBankAccountId: a.id },
                  data: { defaultBankAccountId: null },
                });
                await tx.bankAccount.update({
                  where: { id: a.id },
                  data: { isDefault: false, isActive: false },
                });
              }
              if (input.action === "ENABLE")
                await tx.bankAccount.update({
                  where: { id: a.id },
                  data: { isActive: true },
                });
            }
            if (input.action === "PROPERTY")
              await tx.property.update({
                where: { id: propertyId },
                data: { defaultBankAccountId: input.id },
              });
          }
          await tx.auditLog.create({
            data: {
              actorId: ownerId,
              entityType: "BankAccount",
              entityId,
              action: "BANK_" + input.action,
              afterData: { propertyId },
            },
          });
          return { id: entityId };
        },
        { isolationLevel: "Serializable" },
      );
    } catch (e) {
      if (
        e instanceof Prisma.PrismaClientKnownRequestError &&
        ["P2002", "P2034"].includes(e.code)
      )
        throw new ConflictException(
          "Tài khoản đã tồn tại hoặc có thay đổi đồng thời. Vui lòng kiểm tra lại.",
        );
      throw e;
    }
  }
}
