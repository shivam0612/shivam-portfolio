-- Re-runnable version: the first attempt created some objects before failing,
-- so every statement is guarded to work on a clean or a partly migrated database.

CREATE TABLE IF NOT EXISTS "journal_users" (
    "id" UUID NOT NULL,
    "username" VARCHAR(64) NOT NULL,
    "password_hash" VARCHAR(256) NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "journal_users_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "journal_users_username_key" ON "journal_users"("username");

ALTER TABLE "journal_entries" ADD COLUMN IF NOT EXISTS "user_id" UUID;
ALTER TABLE "journal_sessions" ADD COLUMN IF NOT EXISTS "user_id" UUID;

-- Existing columns are camelCase ("entryDate"), so the index must use that name.
CREATE INDEX IF NOT EXISTS "journal_entries_user_id_entryDate_idx" ON "journal_entries"("user_id", "entryDate");
CREATE INDEX IF NOT EXISTS "journal_sessions_user_id_idx" ON "journal_sessions"("user_id");

ALTER TABLE "journal_entries" DROP CONSTRAINT IF EXISTS "journal_entries_user_id_fkey";
ALTER TABLE "journal_entries" ADD CONSTRAINT "journal_entries_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "journal_users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "journal_sessions" DROP CONSTRAINT IF EXISTS "journal_sessions_user_id_fkey";
ALTER TABLE "journal_sessions" ADD CONSTRAINT "journal_sessions_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "journal_users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
