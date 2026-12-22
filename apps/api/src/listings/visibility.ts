import { Prisma } from "@rent/database";
import { localDay } from "@rent/shared";
const sql = Prisma.sql;
export function visible() {
  const today = localDay();
  return sql`FROM "Listing" l JOIN "Unit" u ON u.id=l."unitId"
 JOIN "Property" p ON p.id=u."propertyId"
 JOIN "User" owner ON owner.id=p."ownerId" AND owner.status='ACTIVE' AND owner."deletedAt" IS NULL AND owner.id=l."createdById"
 JOIN "ListingMedia" cover ON cover."listingId"=l.id AND cover."isCover"
 JOIN "MediaAsset" m ON m.id=cover."mediaId" AND m."deletedAt" IS NULL AND m."uploaderId"=owner.id
 WHERE l.status='PUBLISHED' AND l.slug LIKE 'share-%' AND l."expiresAt" IS NULL AND l."publishedAt"<=NOW()
 AND p.status='ACTIVE' AND u."archivedAt" IS NULL AND u."operationalStatus"='READY'
 AND NOT EXISTS (SELECT 1 FROM "Contract" c WHERE c."unitId"=u.id AND
 (c.status='SCHEDULED' OR (c.status='ACTIVE' AND
 (COALESCE(c."confirmedMoveOutDate",c."endDate") BETWEEN ${today}::date+1 AND LEAST(l."availableFrom",${today}::date+30)) IS NOT TRUE)))
 `;
}
