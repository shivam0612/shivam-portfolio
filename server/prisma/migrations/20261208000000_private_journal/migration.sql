CREATE TABLE "journal_sessions" (
    "id" UUID NOT NULL,
    "tokenHash" VARCHAR(64) NOT NULL,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "journal_sessions_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "journal_sessions_tokenHash_key" ON "journal_sessions"("tokenHash");
CREATE INDEX "journal_sessions_expiresAt_idx" ON "journal_sessions"("expiresAt");
CREATE TABLE "journal_entries" (
    "id" UUID NOT NULL,
    "title" VARCHAR(160) NOT NULL,
    "content" TEXT NOT NULL,
    "category" VARCHAR(64) NOT NULL,
    "entryDate" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "journal_entries_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "journal_entries_entryDate_idx" ON "journal_entries"("entryDate");
CREATE INDEX "journal_entries_category_entryDate_idx" ON "journal_entries"("category", "entryDate");
