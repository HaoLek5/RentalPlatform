import test from "node:test";
import { randomUUID } from "node:crypto";
import { mkdtemp, rm } from "node:fs/promises";
import { join } from "node:path";
import { tmpdir } from "node:os";
import sharp from "sharp";
import assert from "node:assert/strict";
import { createServer } from "node:net";
import { once } from "node:events";
import { adminFixture } from "./admin-fixture.mjs";
test("Phase 8A · billing preview", { timeout: 90000 }, async (t) => {
  const server = createServer().listen(0, "127.0.0.1");
  await once(server, "listening");
  const port = server.address().port;
  server.close();
  const mediaDir = await mkdtemp(join(tmpdir(), "billing-"));
  t.after(() => rm(mediaDir, { recursive: true, force: true }));
  const { db, api, origin, bootstrap, password, owner, user, pending } =
    await adminFixture(t, port, { mediaDir });
  const call = (path, token, method = "GET", data) =>
    fetch(api + path, {
      method,
      headers: {
        origin,
        ...(data instanceof FormData
          ? {}
          : { "Content-Type": "application/json" }),
        "X-Rental-Client": "web",
        ...(token ? { Authorization: "Bearer " + token } : {}),
      },
      body: data instanceof FormData ? data : JSON.stringify(data),
    });
  const read = async (response, status = 200) => {
    const r = await response,
      body = await r.json();
    assert.equal(r.status, status, body.error?.message);
    return body.data;
  };
  const login = async ({ email }) =>
    (await read(call("/auth/login", null, "POST", { email, password })))
      .accessToken;
  await db.user.update({
    where: { id: pending.id },
    data: { emailVerifiedAt: new Date() },
  });
  bootstrap(pending.email);
  const mine = await login(owner),
    other = await login(user),
    admin = await login(pending);
  const property = await db.property.create({
    data: {
      ownerId: owner.id,
      name: "Vườn Xanh",
      type: "BOARDING_HOUSE",
      addressLine: "Test",
      provinceCode: "01",
      wardCode: "00004",
      defaultRentTiming: "PREPAID",
    },
  });
  const unit = await db.unit.create({
    data: {
      propertyId: property.id,
      code: "A01",
      area: 20,
      maxOccupants: 2,
      suggestedRent: 3000000,
      suggestedDeposit: 1000000,
    },
  });

  const first = new Date("2024-04-01"),
    mid = new Date("2024-04-16"),
    may = new Date("2024-05-01");
  const c = await db.contract.create({
    data: {
      code: "DEMO-8A",
      unitId: unit.id,
      status: "ACTIVE",
      startDate: first,
      actualMoveInDate: mid,
      rentTiming: "PREPAID",
      rentProration: "ACTUAL_DAYS",
      depositRequired: 3000000,
      paymentDueDay: 31,
      unitSnapshot: {},
      landlordSnapshot: {},
      createdById: owner.id,
    },
  });
  const rate = await db.contractRentPeriod.create({
    data: {
      contractId: c.id,
      effectiveFrom: first,
      monthlyRent: "3000000",
      confirmedAt: new Date(),
    },
  });
  const a = await db.resident.create({
    data: { ownerId: owner.id, fullName: "A" },
  });
  const b = await db.resident.create({
    data: { ownerId: owner.id, fullName: "B" },
  });
  await db.contractMember.createMany({
    data: [
      {
        contractId: c.id,
        residentId: a.id,
        role: "PRIMARY",
        moveInDate: first,
        moveOutDate: new Date("2024-04-21"),
      },
      {
        contractId: c.id,
        residentId: a.id,
        moveInDate: new Date("2024-04-21"),
      },
      {
        contractId: c.id,
        residentId: b.id,
        role: "PRIMARY",
        moveInDate: new Date("2024-04-21"),
      },
    ],
  });
  const fee = (name, unitPrice, extra = {}) =>
    db.contractService.create({
      data: {
        contractId: c.id,
        name,
        unitPrice,
        effectiveFrom: first,
        billingTiming: "PREPAID",
        prorationPolicy: "ACTUAL_DAYS",
        category: "OTHER",
        unitLabel: "phòng",
        billingMethod: "FIXED",
        ...extra,
      },
    });
  const water = await fee("Nước", "100000", {
    category: "WATER",
    billingMethod: "PER_PERSON",
    unitLabel: "người",
  });
  await fee("Xe", "80000.5", {
    billingMethod: "PER_QUANTITY",
    quantity: "2",
    unitLabel: "xe",
  });
  await fee("Internet", "0", {
    billingMethod: "INCLUDED",
    prorationPolicy: "NOT_APPLICABLE",
  });
  const manual = await fee("Vệ sinh", "0", {
    billingMethod: "MANUAL",
    prorationPolicy: "NOT_APPLICABLE",
    billingTiming: "POSTPAID",
  });
  await fee("Điện", "3500", {
    billingMethod: "METERED",
    unitLabel: "kWh",
    category: "ELECTRICITY",
    prorationPolicy: "NOT_APPLICABLE",
    billingTiming: "POSTPAID",
  });
  const meter = await db.meter.create({
    data: {
      unitId: unit.id,
      type: "ELECTRICITY",
      installedAt: first,
      initialValue: "0",
    },
  });
  const reading = (readingType, value, at, billingPeriod) =>
    db.meterReading.create({
      data: {
        meterId: meter.id,
        contractId: c.id,
        readingType,
        readingAt: at,
        billingPeriod,
        submittedValue: value,
        approvedValue: value,
        submittedById: owner.id,
        approvedById: owner.id,
        approvedAt: new Date(),
        status: "APPROVED",
        source: "LANDLORD",
      },
    });
  await reading("MOVE_IN", "100", mid);
  const end = await reading(
    "PERIODIC",
    "225",
    new Date("2024-04-30T16:00:00Z"),
    first,
  );
  const path = "/contracts/" + c.id + "/billing-preview";
  const preview = (period, options = {}, token = mine) =>
    call(path, token, "POST", { period, ...options });
  const line = (bill, name) => bill.lines.find((l) => l.name === name);
  const input = {
    manual: [{ feeId: manual.id, amount: "15000" }],
    extras: [
      { type: "SURCHARGE", name: "Thẻ", amount: "5000" },
      { type: "DISCOUNT", name: "Ưu đãi", amount: "100000" },
    ],
  };
  await t.test("Scope and immutable server terms", async () => {
    const list = "/properties/" + property.id + "/billing?period=2024-04";
    assert.equal((await read(call(list, mine)))[0].id, c.id);
    await read(call(list, other), 404);
    await read(preview("2024-04", {}, null), 401);
    await read(preview("2024-04", {}, other), 404);
    await read(preview("2024-04", {}, admin), 403);
    await read(preview("2024-04", { totalAmount: "1" }), 400);
    await read(preview("2024-04", input), 400);
    await read(
      preview("2024-05", { manual: [...input.manual, ...input.manual] }),
      400,
    );
  });
  await t.test(
    "Real day fractions, distinct stays, half-up per line, month-end due date",
    async () => {
      const bill = await read(preview("2024-04"));
      assert.deepEqual(bill.problems, []);
      assert.equal(bill.dueDate, "2024-04-30");
      assert.equal(line(bill, "Tiền phòng").amount, "1500000");
      assert.equal(line(bill, "Nước").calculationSnapshot.personDays, 25);
      assert.equal(line(bill, "Nước").amount, "83333");
      assert.equal(line(bill, "Xe").amount, "80001");
      assert.equal(line(bill, "Internet").amount, "0");
      assert.equal(bill.totalAmount, "1663334");
    },
  );
  await t.test(
    "Mixed billing periods, manual fees, adjustments and no writes",
    async () => {
      const pending = await read(preview("2024-05"));
      assert.equal(pending.totalAmount, null);
      assert.equal(pending.manualFees[0].feeId, manual.id);
      const bill = await read(preview("2024-05", input));
      assert.deepEqual(bill.problems, []);
      assert.equal(line(bill, "Tiền phòng").periodStart, "2024-05-01");
      assert.equal(line(bill, "Điện").periodStart, "2024-04-16");
      assert.equal(line(bill, "Điện").amount, "437500");
      assert.equal(line(bill, "Điện").endReadingId, end.id);
      assert.equal(bill.subtotal, "3817501");
      assert.equal(bill.totalAmount, "3717501");
      assert.equal(bill.discountTotal, "100000");
      assert.equal(await db.invoice.count(), 0);
      assert.equal(await db.invoiceItem.count(), 0);
      const excessive = await read(
        preview("2024-04", {
          extras: [{ type: "DISCOUNT", name: "X", amount: "9999999" }],
        }),
      );
      assert.equal(excessive.totalAmount, null);
    },
  );
  await t.test(
    "Missing readings and rate gaps block final amount",
    async () => {
      const june = await read(preview("2024-06", input));
      assert.equal(june.totalAmount, null);
      assert.ok(june.problems.some((p) => p.includes("Điện")));
      await db.contractRentPeriod.update({
        where: { id: rate.id },
        data: { effectiveTo: new Date("2024-04-25") },
      });
      assert.equal((await read(preview("2024-04"))).totalAmount, null);
      await db.contractRentPeriod.update({
        where: { id: rate.id },
        data: { effectiveTo: null },
      });
    },
  );
  await t.test(
    "Full-period split on rent change, no double charge at role handover",
    async () => {
      await db.contract.update({
        where: { id: c.id },
        data: { rentProration: "FULL_PERIOD" },
      });
      await db.contractService.update({
        where: { id: water.id },
        data: { prorationPolicy: "FULL_PERIOD" },
      });
      const change = new Date("2024-04-21");
      await db.contractRentPeriod.update({
        where: { id: rate.id },
        data: { effectiveTo: change },
      });
      await db.contractRentPeriod.create({
        data: {
          contractId: c.id,
          effectiveFrom: change,
          monthlyRent: "3300000",
          confirmedAt: new Date(),
        },
      });
      const bill = await read(preview("2024-04"));
      assert.equal(line(bill, "Nước").amount, "200000");
      assert.deepEqual(
        bill.lines.filter((r) => r.type === "RENT").map((r) => r.amount),
        ["1000000", "2200000"],
      );
    },
  );
  await t.test(
    "Actual move-out is exclusive, last postpaid month still included",
    async () => {
      await db.contract.update({
        where: { id: c.id },
        data: { status: "TERMINATED", actualMoveOutDate: may },
      });
      const missing = await read(preview("2024-05", input));
      assert.equal(missing.totalAmount, null);
      assert.ok(missing.problems.some((p) => p.includes("chỉ số trả phòng")));
      await reading("MOVE_OUT", "225", may, null);
      const bill = await read(preview("2024-05", input));
      assert.equal(bill.totalAmount, "357500");
      assert.equal(line(bill, "Tiền phòng"), undefined);
      await read(preview("2024-06"), 404);
    },
  );
  const invoices = "/properties/" + property.id + "/invoices";
  const batch = (rows) =>
    call(invoices + "/drafts", mine, "POST", { period: "2024-05", rows });
  const row = { contractId: c.id, ...input };
  const list = () => read(call(invoices + "?period=2024-05", mine));
  const action = (id, name, body, token = mine) =>
    call("/invoices/" + id + "/" + name, token, "POST", body);
  await t.test(
    "8B independent drafts, owner scope, unique period, stale data",
    async () => {
      await read(call(invoices + "?period=2024-05", other), 404);
      await read(batch([row, row]), 400);
      const results = await read(batch([{ contractId: property.id }, row]));
      assert.ok(results[0].error);
      assert.ok(results[1].code);
      assert.ok((await read(batch([row])))[0].error);
      const [draft] = await list();
      assert.equal(draft.totalAmount, "357500");
      await read(action(draft.id, "issue", {}, other), 404);
      await db.contract.update({
        where: { id: c.id },
        data: { paymentDueDay: 12 },
      });
      await read(action(draft.id, "issue", {}), 409);
      await read(action(draft.id, "void", { reason: " " }), 400);
      await read(action(draft.id, "void", { reason: "Đổi hạn" }));
      await read(action(draft.id, "issue", {}), 409);
    },
  );
  await t.test(
    "8B concurrent requests, issue snapshot, void and audit",
    async () => {
      const attempts = await Promise.all([
        read(batch([row])),
        read(batch([row])),
      ]);
      assert.equal(attempts.flat().filter((r) => r.code).length, 1);
      const [draft] = await list();
      const results = await Promise.all([
        action(draft.id, "issue", {}),
        action(draft.id, "issue", {}),
      ]);
      assert.deepEqual(results.map((r) => r.status).sort(), [200, 409]);
      const [issued] = await list();
      assert.equal(issued.status, "ISSUED");
      assert.equal(issued.payer, "B");
      assert.deepEqual(issued.lines, draft.lines);
      await read(action(draft.id, "void", { reason: "Lập lại" }));
      assert.equal((await list())[0].status, "VOID");
      assert.equal(
        await db.auditLog.count({ where: { entityId: draft.id } }),
        3,
      );
    },
  );
  await t.test(
    "10D · confirmed repair is reserved, billed once and released on void",
    async () => {
      const repair = await db.maintenanceRequest.create({
        data: {
          contractId: c.id,
          reportedById: user.id,
          title: "Vòi nước",
          description: "Bếp",
          category: "PLUMBING",
          location: "UNIT",
          status: "RESOLVED",
          costStatus: "DISPUTED",
          tenantCost: 120000,
          totalCost: 200000,
        },
      });
      const withRepair = { ...row, repairIds: [repair.id] };
      assert.ok((await read(batch([withRepair])))[0].error);
      await db.maintenanceRequest.update({
        where: { id: repair.id },
        data: {
          costStatus: "CONFIRMED",
          costConfirmedById: user.id,
          costConfirmedAt: new Date(),
        },
      });
      assert.ok(
        (await read(batch([{ ...row, repairIds: [repair.id, repair.id] }])))[0]
          .error,
      );
      const [created] = await read(batch([withRepair]));
      assert.ok(created.code, created.error);
      const draft = (await list()).find((i) => i.code === created.code);
      assert.equal(draft.totalAmount, "477500");
      assert.equal(
        draft.lines.find((l) => l.type === "MAINTENANCE").maintenanceRequestId,
        repair.id,
      );
      const available = async () =>
        (await read(preview("2024-05", input))).repairs.length;
      assert.equal(await available(), 0);
      await read(action(draft.id, "issue", {}));
      const state = async () =>
        (
          await db.maintenanceRequest.findUniqueOrThrow({
            where: { id: repair.id },
          })
        ).costStatus;
      assert.equal(await state(), "BILLED");
      assert.equal(await available(), 0);
      await read(action(draft.id, "void", { reason: "Lập lại" }));
      assert.equal(await state(), "CONFIRMED");
      assert.equal(await available(), 1);
    },
  );
  await t.test(
    "8C bank scope, override, stale choice, immutable QR and cancellation",
    async () => {
      const path = "/properties/" + property.id + "/banks";
      const edit = (data, status = 200) =>
        read(call(path, mine, "POST", data), status);
      const bank = {
        action: "ADD",
        bankBin: "970436",
        accountHolder: "NGUYEN VAN A",
        accountNumber: "00123456789",
      };
      await read(call(path, other), 404);
      await edit({ ...bank, bankBin: "000000" }, 400);
      await edit({ ...bank, accountNumber: "123X" }, 400);
      const a = await edit(bank);
      await edit(bank, 409);
      const b = await edit({ ...bank, bankBin: "970415" });
      const foreign = await db.bankAccount.create({
        data: {
          ownerId: user.id,
          bankBin: "970436",
          bankName: "Vietcombank",
          accountNumber: "999999",
          accountHolder: "OTHER",
        },
      });
      await edit({ action: "PROPERTY", id: foreign.id }, 404);
      await edit({ action: "DEFAULT", id: b.id });
      await edit({ action: "PROPERTY", id: a.id });
      assert.ok((await read(batch([row])))[0].code);
      const [draft] = await list();
      assert.equal(draft.bank, null);
      await read(action(draft.id, "issue", { bankAccountId: b.id }), 409);
      await read(action(draft.id, "issue", { bankAccountId: a.id }));
      await edit({ action: "DISABLE", id: a.id });
      const settings = await read(call(path, mine));
      assert.equal(settings.propertyBankId, null);
      assert.equal(settings.accounts.find((x) => x.isDefault).id, b.id);
      const [issued] = await list();
      assert.equal(issued.bank.accountNumber, bank.accountNumber);
      assert.equal(issued.bank.bankBin, "970436");
      assert.equal(issued.paymentReference, issued.code.replaceAll("-", ""));
      const { crc16, vietQR } = await import("@rent/shared").then(
        (m) => m.default ?? m,
      );
      assert.equal(crc16("123456789"), "29B1");
      const qr = vietQR(
        issued.bank,
        issued.totalAmount,
        issued.paymentReference,
      );
      assert.ok(
        qr.includes(
          "00069704360111001234567890208QRIBFTTA530370454063575005802VN",
        ),
      );
      assert.ok(
        qr.endsWith(issued.paymentReference + "6304" + crc16(qr.slice(0, -4))),
      );
      assert.equal(vietQR(issued.bank, "0", issued.paymentReference), null);
      await read(action(draft.id, "void", { reason: "Hủy thử" }));
      assert.equal((await list())[0].bank, null);
      assert.equal((await list())[0].paymentReference, null);
    },
  );
  await t.test(
    "8D claims, proof, idempotency, partial and concurrent payments",
    async () => {
      const bank = await db.bankAccount.findFirstOrThrow({
        where: { ownerId: owner.id, isDefault: true },
      });
      assert.ok((await read(batch([row])))[0].code);
      const [draft] = await list();
      const send = (body, token = mine) =>
        action(draft.id, "receipts", body, token);
      const cash = { amount: "50000", method: "CASH", key: randomUUID() };
      await read(send(cash), 404);
      await read(action(draft.id, "issue", { bankAccountId: bank.id }));
      await read(send(cash, other), 404);
      await read(send({ ...cash, amount: "0" }), 400);
      const tenant = () => read(call("/tenancy/" + c.id + "/invoices", other));
      assert.deepEqual(await tenant(), []);
      await db.contract.update({
        where: { id: c.id },
        data: { status: "ACTIVE", actualMoveOutDate: null },
      });
      await db.resident.update({
        where: { id: b.id },
        data: { userId: user.id },
      });
      await db.contractMember.updateMany({
        where: { residentId: b.id },
        data: {
          confirmedById: user.id,
          confirmedAt: new Date(),
          confirmationStatus: "CONFIRMED",
        },
      });
      const report = (data) => action(draft.id, "claims", data, other);
      const decide = (id, body) =>
        action(draft.id, "claims/" + id + "/review", body);
      const first = await read(report({ amount: "100000" }));
      const debt = await read(call("/debts", mine));
      const dashboard = await read(call("/owner/dashboard", mine));
      assert.deepEqual(dashboard.debt, {
        remaining: debt.totals.remaining,
        overdue: debt.totals.overdue,
        pending: debt.totals.pending,
      });
      assert.equal(debt.rows.length, 1);
      assert.equal(debt.rows[0].status, "OVERDUE");
      assert.deepEqual(debt.totals, {
        total: "357500",
        paid: "0",
        remaining: "357500",
        overdue: "357500",
        pending: "100000",
      });
      assert.deepEqual((await read(call("/debts", other))).rows, []);
      await read(call("/debts", admin), 403);
      await read(call("/debts", null), 401);
      await read(report({ amount: "100000" }), 409);
      await read(send(cash), 409);
      assert.equal((await tenant())[0].payments.remaining, "357500");
      await read(decide(first.id, { action: "REJECT", reason: "Chưa nhận" }));
      const form = new FormData();
      form.set("amount", "100000");
      form.set(
        "file",
        new Blob([
          await sharp({
            create: {
              width: 100,
              height: 100,
              channels: 3,
              background: "white",
            },
          })
            .png()
            .toBuffer(),
        ]),
        "proof.png",
      );
      const claim = await read(report(form));
      const path = "/claims/" + claim.id + "/proof";
      assert.equal(
        (await call(path, mine)).headers.get("content-type"),
        "image/webp",
      );
      await read(call(path, other), 404);
      const approve = { action: "APPROVE", reference: "txn123" };
      const responses = await Promise.all([
        decide(claim.id, approve),
        decide(claim.id, approve),
      ]);
      assert.deepEqual(responses.map((r) => r.status).sort(), [200, 409]);
      assert.equal(await db.payment.count(), 1);
      const linked = await db.payment.findFirstOrThrow({
        where: { paymentClaimId: claim.id },
      });
      await read(
        call("/payments/" + linked.id + "/reverse", mine, "POST", {
          reason: "Sai",
        }),
        409,
      );
      const next = await read(report({ amount: "10000" }));
      await read(decide(next.id, approve), 409);
      assert.equal(
        (await db.paymentClaim.findUnique({ where: { id: next.id } })).status,
        "PENDING",
      );
      await read(decide(next.id, { action: "REJECT", reason: "Trùng" }));
      const paid = await read(send(cash));
      assert.deepEqual((await read(call("/debts", mine))).totals, {
        total: "357500",
        paid: "150000",
        remaining: "207500",
        overdue: "207500",
        pending: "0",
      });
      assert.equal((await read(send(cash))).code, paid.code);
      await read(send({ ...cash, amount: "100" }), 409);
      await read(send({ ...cash, key: randomUUID(), amount: "207501" }), 409);
      const final = () =>
        send({ ...cash, key: randomUUID(), amount: "207500" });
      assert.deepEqual(
        (await Promise.all([final(), final()])).map((r) => r.status).sort(),
        [200, 409],
      );
      const [invoice] = await tenant();
      assert.equal(invoice.payments.remaining, "0");
      assert.equal(invoice.payments.paid, "357500");
      assert.ok(invoice.payments.receipts.every((p) => p.reference === null));
      await read(action(draft.id, "void", { reason: "Không cho hủy" }), 409);
    },
  );
  await t.test(
    "8E due boundary, settlement, owner scope and read-only former payer",
    async () => {
      const { debtStatus, debtTotals } = await import("@rent/shared").then(
        (m) => m.default ?? m,
      );
      assert.equal(debtStatus("1", "2026-12-17", "2026-12-17"), "OPEN");
      assert.equal(debtStatus("1", "2026-12-17", "2026-12-18"), "OVERDUE");
      assert.equal(debtStatus("0", "2026-12-17", "2026-12-18"), "PAID");
      const history = () => read(call("/tenancy/invoice-history", other));
      assert.deepEqual(await history(), []);
      await db.contract.update({
        where: { id: c.id },
        data: { status: "TERMINATED", actualMoveOutDate: may },
      });
      const { rows, totals } = await read(call("/debts", mine));
      assert.equal(rows.length, 1);
      assert.equal(rows[0].status, "PAID");
      assert.equal(totals.overdue, "0");
      assert.equal(totals.paid, "357500");
      assert.equal(rows[0].payments.receipts.length, 3);
      const large = { ...rows[0], totalAmount: "999999999999999999" };
      assert.equal(debtTotals([large, large]).total, "1999999999999999998");
      const past = await history();
      assert.equal(past.length, 1);
      assert.equal(past[0].id, rows[0].id);
      assert.equal(past[0].bank, null);
      assert.ok(past[0].payments.receipts.every((r) => r.reference === null));
      await read(action(past[0].id, "claims", { amount: "1" }, other), 404);
      await db.resident.update({ where: { id: b.id }, data: { userId: null } });
      assert.deepEqual(await history(), []);
    },
  );
});
