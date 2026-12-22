-- Keep object identities, keys, indexes, defaults and foreign keys intact.
BEGIN;
SET LOCAL lock_timeout = '10s';
CREATE SCHEMA archive;
REVOKE ALL ON SCHEMA archive FROM PUBLIC;
LOCK TABLE public."Favorite", public."Review", public."ReviewRevision", public."Report" IN ACCESS EXCLUSIVE MODE;

CREATE TEMP TABLE "before_Favorite" ON COMMIT DROP AS TABLE public."Favorite";
CREATE TEMP TABLE "before_Review" ON COMMIT DROP AS TABLE public."Review";
CREATE TEMP TABLE "before_ReviewRevision" ON COMMIT DROP AS TABLE public."ReviewRevision";
CREATE TEMP TABLE "before_Report" ON COMMIT DROP AS TABLE public."Report";

ALTER TYPE public."ReviewStatus" SET SCHEMA archive;
ALTER TYPE public."ReportReason" SET SCHEMA archive;
ALTER TYPE public."ReportStatus" SET SCHEMA archive;
ALTER TABLE public."Favorite" SET SCHEMA archive;
ALTER TABLE public."Review" SET SCHEMA archive;
ALTER TABLE public."ReviewRevision" SET SCHEMA archive;
ALTER TABLE public."Report" SET SCHEMA archive;

-- Compare every column, including nullable fields and the JSONB revision history.
DO $verify$
BEGIN
  IF EXISTS (
    (TABLE pg_temp."before_Favorite" EXCEPT ALL TABLE archive."Favorite")
    UNION ALL
    (TABLE archive."Favorite" EXCEPT ALL TABLE pg_temp."before_Favorite")
  ) THEN
    RAISE EXCEPTION 'Favorite row mismatch';
  END IF;
  IF EXISTS (
    (TABLE pg_temp."before_Review" EXCEPT ALL TABLE archive."Review")
    UNION ALL
    (TABLE archive."Review" EXCEPT ALL TABLE pg_temp."before_Review")
  ) THEN
    RAISE EXCEPTION 'Review row mismatch';
  END IF;
  IF EXISTS (
    (TABLE pg_temp."before_ReviewRevision" EXCEPT ALL TABLE archive."ReviewRevision")
    UNION ALL
    (TABLE archive."ReviewRevision" EXCEPT ALL TABLE pg_temp."before_ReviewRevision")
  ) THEN
    RAISE EXCEPTION 'ReviewRevision row mismatch';
  END IF;
  IF EXISTS (
    (TABLE pg_temp."before_Report" EXCEPT ALL TABLE archive."Report")
    UNION ALL
    (TABLE archive."Report" EXCEPT ALL TABLE pg_temp."before_Report")
  ) THEN
    RAISE EXCEPTION 'Report row mismatch';
  END IF;
END
$verify$;
COMMIT;
