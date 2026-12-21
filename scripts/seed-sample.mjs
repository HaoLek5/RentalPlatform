// Standalone fixtures for the dedicated sample cluster only.
import { readFileSync, writeFileSync, existsSync } from "node:fs";
import { randomBytes } from "node:crypto";
import { PrismaClient } from "@prisma/client";
import { argon2id } from "hash-wasm";
import { localDay } from "@rent/shared";
import { samplePhotos } from "./sample-photos.mjs";

if (process.env.NODE_ENV !== "development") throw Error("Local sample only");
const root = ".local/sample/";
const url =
  "postgresql://review:" +
  readFileSync(root + "password", "utf8").trim() +
  "@127.0.0.1:55877/postgres";
if (process.env.DATABASE_URL !== url) throw Error("Use pnpm review:sample");
const db = new PrismaClient({ datasourceUrl: url });
const file = root + "accounts.json";

const marker = "SAMPLE_INITIALIZED";
const now = new Date(),
  day = new Date(localDay());
const month = (offset) =>
  new Date(Date.UTC(day.getUTCFullYear(), day.getUTCMonth() + offset, 1));
const rent = 3200000;
async function seed() {
  if (await db.auditLog.findFirst({ where: { action: marker } })) {
    if (!existsSync(file)) throw Error("Sample account file missing");
    return;
  }
  if (await db.user.count())
    throw Error("Refusing to seed a non-empty user database");
  const roles = ["admin", "landlord", "tenant"];
  if (!existsSync(file))
    writeFileSync(
      file,
      JSON.stringify(
        Object.fromEntries(
          roles.map((role) => [
            role,
            {
              email: role + "@sample.test",
              password: randomBytes(18).toString("base64url") + "!9Aa",
            },
          ]),
        ),
        null,
        2,
      ),
      { flag: "wx", mode: 0o600 },
    );
  const accounts = JSON.parse(readFileSync(file, "utf8"));
  const users = await Promise.all(
    roles.map(async (role, i) => ({
      email: accounts[role].email,
      fullName: ["Quản trị mẫu", "Minh An", "Thu Hà"][i],
      role: i === 0 ? "ADMIN" : "USER",
      preferredMode: [null, "LANDLORD", "TENANT"][i],
      emailVerifiedAt: now,
      passwordHash: await argon2id({
        password: accounts[role].password,
        salt: randomBytes(16),
        memorySize: 19456,
        iterations: 2,
        parallelism: 1,
        hashLength: 32,
        outputType: "encoded",
      }),
    })),
  );
  await db.$transaction(
    async (tx) => {
      const [admin, owner, tenant] = await Promise.all(
        users.map((data) => tx.user.create({ data })),
      );
      const property = await tx.property.create({
        data: {
          ownerId: owner.id,
          name: "Nhà mẫu Vườn Xanh",
          type: "BOARDING_HOUSE",
          addressLine: "12 ngõ Minh Họa",
          provinceCode: "01",
          wardCode: "00004",
          defaultRentTiming: "PREPAID",
        },
      });
      const [occupied, free] = await Promise.all(
        ["A01", "A02"].map((code) =>
          tx.unit.create({
            data: {
              code,
              propertyId: property.id,
              area: 24,
              maxOccupants: 2,
              suggestedRent: rent,
              suggestedDeposit: rent,
            },
          }),
        ),
      );
      await tx.listing.create({
        data: {
          createdById: owner.id,
          unitId: free.id,
          status: "PUBLISHED",
          title: "Phòng mẫu A02 có cửa sổ và chỗ để xe",
          slug: "phong-mau-vuon-xanh-a02",
          description:
            "Phòng mẫu diện tích 24 m², có cửa sổ, chỗ để xe và lối đi riêng. Dữ liệu chỉ dùng để nghiệm thu.",
          askingRent: rent,
          askingDeposit: rent,
          availableFrom: day,
          feeSnapshot: [],
          publishedAt: now,
          expiresAt: new Date(+now + 30 * 86400000),
        },
      });
      const resident = await tx.resident.create({
        data: {
          ownerId: owner.id,
          userId: tenant.id,
          linkedAt: month(-2),
          fullName: tenant.fullName,
          email: tenant.email,
        },
      });
      const contract = await tx.contract.create({
        data: {
          code: "HD-MAU-A01",
          unitId: occupied.id,
          status: "ACTIVE",
          createdById: owner.id,
          establishedAt: month(-2),
          startDate: month(-2),
          actualMoveInDate: month(-2),
          endDate: month(10),
          depositRequired: rent,
          rentTiming: "PREPAID",
          paymentDueDay: 5,
          rentProration: "ACTUAL_DAYS",
          unitSnapshot: {
            propertyName: property.name,
            unitCode: occupied.code,
            address: property.addressLine,
          },
          landlordSnapshot: { fullName: owner.fullName },
        },
      });
      const contractId = contract.id;
      const rate = await tx.contractRentPeriod.create({
        data: {
          contractId,
          monthlyRent: rent,
          effectiveFrom: month(-2),
          effectiveTo: month(10),
          confirmedAt: month(-2),
        },
      });
      const payer = { id: resident.id, fullName: resident.fullName };
      const member = await tx.contractMember.create({
        data: {
          contractId,
          residentId: resident.id,
          moveInDate: month(-2),
          role: "PRIMARY",
          confirmationStatus: "CONFIRMED",
          confirmedById: tenant.id,
          confirmedAt: month(-2),
          residentSnapshot: payer,
        },
      });
      await tx.depositTransaction.create({
        data: {
          contractId,
          recordedById: owner.id,
          type: "RECEIVED",
          method: "CASH",
          amount: rent,
          transactionDate: month(-2),
        },
      });
      for (const i of [-2, -1, 0]) {
        const start = month(i),
          end = month(i + 1),
          key = start.toISOString().slice(0, 7);
        const invoice = await tx.invoice.create({
          data: {
            contractId,
            code: "HDON-A01-" + key,
            createdById: owner.id,
            type: "PERIODIC",
            billingPeriod: start,
            issueStatus: "ISSUED",
            issuedAt: start,
            dueDate: new Date(+start + 4 * 86400000),
            subtotal: rent,
            discountTotal: 0,
            totalAmount: rent,
            payerSnapshot: payer,
            propertySnapshot: {
              name: property.name,
              addressLine: property.addressLine,
              room: occupied.code,
              contractCode: contract.code,
            },
            invoiceItemAsInvoice: {
              create: {
                type: "RENT",
                rentPeriodId: rate.id,
                name: "Tiền phòng",
                quantity: 1,
                unitLabel: "tháng",
                unitPrice: rent,
                amount: rent,
                periodStart: start,
                periodEnd: end,
                calculationSnapshot: { basis: "RENT", timing: "PREPAID" },
              },
            },
          },
        });
        if (i < 0)
          await tx.payment.create({
            data: {
              contractId,
              code: "PT-A01-" + key,
              idempotencyKey: "sample-" + key,
              paidAt: start,
              confirmedById: owner.id,
              type: "RECEIPT",
              amount: rent,
              method: "CASH",
              paymentAllocationAsPayment: {
                create: {
                  invoiceId: invoice.id,
                  amount: rent,
                  allocatedAt: start,
                  allocatedById: owner.id,
                },
              },
            },
          });
      }
      const review = await tx.review.create({
        data: {
          authorId: tenant.id,
          propertyId: property.id,
          contractMemberId: member.id,
          status: "PUBLISHED",
          verifiedAt: now,
          verifiedStayDays: Math.floor((day - month(-2)) / 86400000),
          content:
            "Phòng thoáng, có chỗ để xe. Wi-Fi đôi lúc chậm vào buổi tối.",
          overallRating: 4,
          landlordRating: 5,
          securityRating: 4,
          wifiRating: 3,
          utilityTransparencyRating: 5,
        },
      });
      await tx.report.create({
        data: {
          reporterId: owner.id,
          reviewId: review.id,
          reason: "OTHER",
          description: "Báo cáo mẫu để thử luồng kiểm duyệt đánh giá.",
        },
      });
      await tx.maintenanceRequest.create({
        data: {
          reportedById: tenant.id,
          contractId,
          title: "Sửa vòi nước",
          description: "Vòi nước trong phòng bị rò.",
          category: "PLUMBING",
          location: "UNIT",
        },
      });
      await tx.auditLog.createMany({
        data: [
          {
            action: "ADMIN_BOOTSTRAP",
            entityType: "User",
            entityId: admin.id,
            reason: "Khởi tạo quản trị viên mẫu",
          },
          { action: marker, entityType: "Sample" },
        ],
      });
    },
    { timeout: 20000 },
  );
}
try {
  await seed();
  // Backfill the original 14E sample only when it has no media of its own.
  const ad = await db.listing.findFirst({
    where: {
      slug: "phong-mau-vuon-xanh-a02",
      createdBy: { email: "landlord@sample.test" },
      listingMediaAsListing: { none: {} },
      unit: { unitMediaAsUnit: { none: {} } },
    },
  });
  if (ad)
    await db.$transaction(async (tx) => {
      const ids = await samplePhotos(
        tx,
        ad.unitId,
        ad.createdById,
        root + "media",
      );
      await tx.listingMedia.createMany({
        data: ids.map((mediaId, sortOrder) => ({
          listingId: ad.id,
          mediaId,
          sortOrder,
          isCover: sortOrder === 0,
        })),
      });
    });
  console.log("Sample accounts: .local/sample/accounts.json");
} finally {
  await db.$disconnect();
}
