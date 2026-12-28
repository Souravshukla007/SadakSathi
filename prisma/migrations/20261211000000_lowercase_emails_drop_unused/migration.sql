-- Emails are now stored and looked up lowercase. Rows whose email differs from another account's only
-- by case are left as they are (the unique index would refuse them); merge those by hand.
UPDATE "User" u SET "email" = lower(u."email")
WHERE u."email" <> lower(u."email")
  AND NOT EXISTS (SELECT 1 FROM "User" o WHERE o."id" <> u."id" AND lower(o."email") = lower(u."email"));

-- The login limit moved to the web server (per account and visitor), so the per-account lock is gone.
ALTER TABLE "User" DROP COLUMN "failedLogins",
DROP COLUMN "lockedUntil";

-- Never written by the app.
ALTER TABLE "Feedback" DROP CONSTRAINT "Feedback_complaintId_fkey";
ALTER TABLE "Feedback" DROP CONSTRAINT "Feedback_userId_fkey";
ALTER TABLE "DetectionResult" DROP CONSTRAINT "DetectionResult_complaintId_fkey";
DROP TABLE "Feedback";
DROP TABLE "DetectionResult";
