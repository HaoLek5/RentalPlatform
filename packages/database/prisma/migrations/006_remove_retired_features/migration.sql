BEGIN;
SET LOCAL lock_timeout = '10s';

DROP TABLE archive."Report", archive."ReviewRevision", archive."Favorite", archive."Review";
DROP TYPE archive."ReportReason", archive."ReportStatus", archive."ReviewStatus";
DROP SCHEMA archive RESTRICT;

DROP TABLE public."ResidentInvitation";
DROP TYPE public."InvitationStatus";
ALTER TABLE public."Resident" DROP COLUMN "userId", DROP COLUMN "linkedAt";
ALTER TABLE public."User" DROP COLUMN "preferredMode";
DROP TYPE public."UserMode";

ALTER TABLE public."ContractMember" DROP CONSTRAINT "ContractMember_valid";
UPDATE public."ContractMember" SET "confirmationStatus" = 'UNCONFIRMED' WHERE "confirmationStatus" = 'INVITED';
ALTER TABLE public."ContractMember" ALTER COLUMN "confirmationStatus" DROP DEFAULT;
ALTER TYPE public."MemberConfirmation" RENAME TO "OldMemberConfirmation";
CREATE TYPE public."MemberConfirmation" AS ENUM ('UNCONFIRMED', 'CONFIRMED', 'REJECTED', 'DISPUTED');
ALTER TABLE public."ContractMember" ALTER COLUMN "confirmationStatus" TYPE public."MemberConfirmation"
  USING "confirmationStatus"::text::public."MemberConfirmation";
ALTER TABLE public."ContractMember" ALTER COLUMN "confirmationStatus" SET DEFAULT 'UNCONFIRMED';
DROP TYPE public."OldMemberConfirmation";
ALTER TABLE public."ContractMember" ADD CONSTRAINT "ContractMember_valid" CHECK ("moveOutDate">"moveInDate" AND ("confirmationStatus"<>'CONFIRMED' OR ("confirmedAt" IS NOT NULL AND "confirmedById" IS NOT NULL)));

DELETE FROM public."Notification" WHERE type IN ('INVITATION', 'REVIEW', 'MODERATION');
ALTER TYPE public."NoticeType" RENAME TO "OldNoticeType";
CREATE TYPE public."NoticeType" AS ENUM ('CONTRACT_EXPIRING', 'MOVE_OUT', 'METER_REMINDER', 'METER_REJECTED', 'INVOICE_ISSUED', 'PAYMENT_DUE', 'PAYMENT_CONFIRMED', 'APPOINTMENT', 'MAINTENANCE');
ALTER TABLE public."Notification" ALTER COLUMN type TYPE public."NoticeType" USING type::text::public."NoticeType";
DROP TYPE public."OldNoticeType";
COMMIT;
