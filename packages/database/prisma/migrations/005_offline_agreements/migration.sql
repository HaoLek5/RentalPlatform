-- CreateTable
CREATE TABLE "OfflineAgreement" (
    "id" UUID NOT NULL,
    "contractId" UUID NOT NULL,
    "maintenanceId" UUID,
    "settlementId" UUID,
    "recordedById" UUID NOT NULL,
    "kind" TEXT NOT NULL,
    "version" TEXT NOT NULL,
    "agreedOn" DATE NOT NULL,
    "outcome" TEXT NOT NULL,
    "evidence" TEXT NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "OfflineAgreement_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "OfflineAgreement_contractId_createdAt_idx" ON "OfflineAgreement"("contractId", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "OfflineAgreement_contractId_kind_version_key" ON "OfflineAgreement"("contractId", "kind", "version");

-- AddForeignKey
ALTER TABLE "OfflineAgreement" ADD CONSTRAINT "OfflineAgreement_contractId_fkey" FOREIGN KEY ("contractId") REFERENCES "Contract"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "OfflineAgreement" ADD CONSTRAINT "OfflineAgreement_maintenanceId_fkey" FOREIGN KEY ("maintenanceId") REFERENCES "MaintenanceRequest"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "OfflineAgreement" ADD CONSTRAINT "OfflineAgreement_settlementId_fkey" FOREIGN KEY ("settlementId") REFERENCES "ContractSettlement"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "OfflineAgreement" ADD CONSTRAINT "OfflineAgreement_recordedById_fkey" FOREIGN KEY ("recordedById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "OfflineAgreement" ADD CONSTRAINT "OfflineAgreement_valid" CHECK (
  outcome IN ('AGREED','DISPUTED') AND length(trim(evidence)) BETWEEN 1 AND 500 AND
  ((kind='REPAIR' AND "maintenanceId" IS NOT NULL AND "settlementId" IS NULL)
  OR (kind IN ('HANDOVER','SETTLEMENT') AND "maintenanceId" IS NULL AND "settlementId" IS NOT NULL))
);
