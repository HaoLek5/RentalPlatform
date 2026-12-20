import {
  requiredStayDays,
  reviewWindowDays,
  type ReviewEligibility,
} from "@rent/shared";
import type { Tx } from "../properties/unit-store";

const day = 86400000;
const vnDate = new Intl.DateTimeFormat("sv-SE", {
  timeZone: "Asia/Ho_Chi_Minh",
});
const localMidnight = (instant: Date) => Date.parse(vnDate.format(instant));
type Interval = { start: number; end: number };
type History = {
  propertyId: string;
  propertyName: string;
  stays: Interval[];
  existing: boolean;
};

// Date-only columns use UTC midnight. Convert instants to Vietnam dates before comparison.
export function summarize(history: History, today: number): ReviewEligibility {
  const { propertyId, propertyName, existing, stays } = history;
  let days = 0,
    through = -Infinity;
  for (const { start, end } of [...stays].sort((a, b) => a.start - b.start)) {
    const until = Math.min(today, end);
    days += Math.max(0, until - Math.max(start, through)) / day;
    through = Math.max(through, end);
  }
  const deadline = through <= today ? through + reviewWindowDays * day : null;
  return {
    propertyId,
    propertyName,
    verifiedStayDays: days,
    deadline:
      deadline === null ? null : new Date(deadline).toISOString().slice(0, 10),
    status: existing
      ? "EXISTING"
      : deadline !== null && today > deadline
        ? "EXPIRED"
        : days < requiredStayDays
          ? "INSUFFICIENT"
          : "ELIGIBLE",
  };
}

export async function eligibility(tx: Tx, userId: string, now = new Date()) {
  const today = localMidnight(now);
  const members = await tx.contractMember.findMany({
    where: {
      confirmationStatus: "CONFIRMED",
      confirmedById: userId,
      confirmedAt: { lte: now },
      resident: { userId },
      moveInDate: { lte: new Date(today) },
      contract: {
        status: { in: ["ACTIVE", "ENDED", "TERMINATED"] },
        actualMoveInDate: { lte: new Date(today) },
        unit: { property: { ownerId: { not: userId } } },
      },
    },
    select: {
      moveInDate: true,
      moveOutDate: true,
      confirmedAt: true,
      contract: {
        select: {
          actualMoveInDate: true,
          actualMoveOutDate: true,
          endDate: true,
          status: true,
          unit: {
            select: {
              property: {
                select: {
                  id: true,
                  name: true,
                  reviewAsProperty: {
                    where: { authorId: userId },
                    select: { id: true },
                  },
                },
              },
            },
          },
        },
      },
    },
  });
  const byProperty = new Map<string, History>();
  for (const m of members) {
    const c = m.contract;
    if (
      !m.confirmedAt ||
      !c.actualMoveInDate ||
      (c.status !== "ACTIVE" && !c.actualMoveOutDate)
    )
      continue;
    const start = Math.max(
      +m.moveInDate,
      +c.actualMoveInDate,
      localMidnight(m.confirmedAt),
    );
    const end = Math.min(
      m.moveOutDate?.getTime() ?? Infinity,
      c.actualMoveOutDate?.getTime() ?? Infinity,
      c.endDate?.getTime() ?? Infinity,
    );
    if (start >= end) continue;
    const p = c.unit.property;
    const history = byProperty.get(p.id) ?? {
      propertyId: p.id,
      propertyName: p.name,
      stays: [] as Interval[],
      existing: p.reviewAsProperty.length > 0,
    };
    history.stays.push({ start, end });
    byProperty.set(p.id, history);
  }
  return Array.from(byProperty.values(), (h) => summarize(h, today)).sort(
    (a, b) =>
      a.propertyName.localeCompare(b.propertyName, "vi") ||
      a.propertyId.localeCompare(b.propertyId),
  );
}
