-- A share is also the durable in-app notification; read_at tracks acknowledgement.
CREATE TABLE "journal_shares" (
    "id" UUID NOT NULL,
    "entry_id" UUID NOT NULL,
    "sender_id" UUID NOT NULL,
    "recipient_id" UUID NOT NULL,
    "sender_note" VARCHAR(500),
    "shared_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "read_at" TIMESTAMP(3),
    "revoked_at" TIMESTAMP(3),
    CONSTRAINT "journal_shares_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "journal_shares_recipient_id_revoked_at_shared_at_idx"
ON "journal_shares"("recipient_id", "revoked_at", "shared_at");
CREATE INDEX "journal_shares_sender_id_shared_at_idx"
ON "journal_shares"("sender_id", "shared_at");

ALTER TABLE "journal_shares"
ADD CONSTRAINT "journal_shares_entry_id_fkey"
FOREIGN KEY ("entry_id") REFERENCES "journal_entries"("id")
ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "journal_shares"
ADD CONSTRAINT "journal_shares_sender_id_fkey"
FOREIGN KEY ("sender_id") REFERENCES "journal_users"("id")
ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "journal_shares"
ADD CONSTRAINT "journal_shares_recipient_id_fkey"
FOREIGN KEY ("recipient_id") REFERENCES "journal_users"("id")
ON DELETE CASCADE ON UPDATE CASCADE;

CREATE TABLE "journal_saved_shares" (
    "id" UUID NOT NULL,
    "share_id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "saved_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "journal_saved_shares_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "journal_saved_shares_share_id_user_id_key"
ON "journal_saved_shares"("share_id", "user_id");
CREATE INDEX "journal_saved_shares_user_id_saved_at_idx"
ON "journal_saved_shares"("user_id", "saved_at");

ALTER TABLE "journal_saved_shares"
ADD CONSTRAINT "journal_saved_shares_share_id_fkey"
FOREIGN KEY ("share_id") REFERENCES "journal_shares"("id")
ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "journal_saved_shares"
ADD CONSTRAINT "journal_saved_shares_user_id_fkey"
FOREIGN KEY ("user_id") REFERENCES "journal_users"("id")
ON DELETE CASCADE ON UPDATE CASCADE;
