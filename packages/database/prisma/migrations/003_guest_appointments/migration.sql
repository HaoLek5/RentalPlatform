ALTER TABLE "Appointment"
  ALTER COLUMN "requesterId" DROP NOT NULL,
  ADD COLUMN "guestName" TEXT,
  ADD COLUMN "guestPhone" TEXT,
  ADD CONSTRAINT "Appointment_identity" CHECK (
    ("requesterId" IS NOT NULL AND "guestName" IS NULL AND "guestPhone" IS NULL)
    OR ("requesterId" IS NULL AND "guestName" IS NOT NULL AND length(trim("guestName")) BETWEEN 2 AND 100
        AND "guestPhone" IS NOT NULL AND "guestPhone" ~ '^0[0-9]{9}$')
  );
CREATE UNIQUE INDEX "Appointment_guest_active" ON "Appointment" ("listingId","guestPhone")
  WHERE "guestPhone" IS NOT NULL AND status IN ('PENDING','CONFIRMED');
ALTER TABLE "Appointment" ADD CONSTRAINT "Appointment_guest_no_overlap"
  EXCLUDE USING gist ("guestPhone" WITH =, tstzrange("startAt","endAt",'[)') WITH &&)
  WHERE (status='CONFIRMED' AND "guestPhone" IS NOT NULL);
