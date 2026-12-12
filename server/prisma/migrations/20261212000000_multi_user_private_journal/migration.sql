CREATE TABLE "journal_users" (
    "id" UUID NOT NULL,
    "username" VARCHAR(64) NOT NULL,
    "password_hash" VARCHAR(256) NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "journal_users_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "journal_users_username_key" ON "journal_users"("username");
ALTER TABLE "journal_entries" ADD COLUMN "user_id" UUID;
ALTER TABLE "journal_sessions" ADD COLUMN "user_id" UUID;
CREATE INDEX "journal_entries_user_id_entry_date_idx" ON "journal_entries"("user_id", "entry_date");
CREATE INDEX "journal_sessions_user_id_idx" ON "journal_sessions"("user_id");
ALTER TABLE "journal_entries" ADD CONSTRAINT "journal_entries_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "journal_users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "journal_sessions" ADD CONSTRAINT "journal_sessions_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "journal_users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
