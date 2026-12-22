import test from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { PrismaClient } from "../packages/database/dist/index.js";

const check = (title, pattern, action) =>
  test(title, { skip: !process.env.TEST_DATABASE_URL }, async () => {
    const client = new PrismaClient({
      datasourceUrl: process.env.TEST_DATABASE_URL,
    });
    const id = randomUUID();
    try {
      await assert.rejects(
        client.$transaction(async (tx) => {
          await tx.user.create({
            data: {
              id,
              email: id + "@example.invalid",
              fullName: "Test",
              passwordHash: "none",
            },
          });
          const property = await tx.property.create({
            data: {
              ownerId: id,
              name: "Test",
              type: "BOARDING_HOUSE",
              provinceCode: "X",
              wardCode: "Y",
              addressLine: "Test",
              defaultRentTiming: "POSTPAID",
            },
          });
          const unit = await tx.unit.create({
            data: {
              propertyId: property.id,
              area: 20,
              code: "A",
              maxOccupants: 2,
              suggestedRent: 100,
            },
          });
          await action(tx, unit.id, id);
          throw Error("Missing expected constraint");
        }),
        pattern,
      );
    } finally {
      await client.$disconnect();
    }
  });
check(
  "Reject overlapping leases but accept adjacent dates",
  /no_overlap|23P01/,
  async (tx, unitId, createdById) => {
    const add = (start, end) =>
      tx.contract.create({
        data: {
          code: randomUUID(),
          unitId,
          createdById,
          status: "SCHEDULED",
          startDate: new Date(start),
          endDate: new Date(end),
          depositRequired: 0,
          rentProration: "ACTUAL_DAYS",
          rentTiming: "POSTPAID",
          paymentDueDay: 1,
          unitSnapshot: {},
          landlordSnapshot: {},
        },
      });
    await add("2030-01-01", "2030-02-01");
    await add("2030-02-01", "2030-03-01");
    await add("2030-01-15", "2030-02-15");
  },
);
check(
  "Reject duplicate published listings",
  /Unique constraint/,
  async (tx, unitId, createdById) => {
    for (let i = 0; i < 2; i++)
      await tx.roomShare.create({
        data: {
          slug: randomUUID(),
          unitId,
          createdById,
          title: "Test",
          description: "Test",
          askingRent: 100,
          status: "PUBLISHED",
          availableFrom: new Date(),
        },
      });
  },
);
check("Reject invalid area", /Unit_valid|23514/, async (tx, id) =>
  tx.unit.update({ where: { id }, data: { area: 0 } }),
);
