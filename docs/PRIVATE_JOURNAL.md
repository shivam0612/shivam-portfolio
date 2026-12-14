# Private Journal setup

The journal supports multiple private accounts. There is no public registration endpoint. Each signed-in account can access only its own entries, categories, statistics, and sessions.

## Existing owner account

The existing `JOURNAL_ADMIN_USERNAME` and `JOURNAL_ADMIN_PASSWORD_HASH` settings continue to bootstrap the original account. On startup, the server creates that account if it does not exist and assigns legacy entries without an owner to it. Existing account passwords are not overwritten by startup configuration. Old sessions are invalidated once so users must sign in again.

## Create another private account

Create users through a trusted server-side provisioning process only. Do not add a public registration route or store plaintext passwords. Generate a scrypt hash using the existing helper:

```powershell
$secure = Read-Host "New journal password" -AsSecureString
$ptr = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($secure)
try {
  $plain = [Runtime.InteropServices.Marshal]::PtrToStringBSTR($ptr)
  $hash = $plain | node server/scripts/hash-journal-password.mjs
  $hash
} finally {
  [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($ptr)
  Remove-Variable plain, secure -ErrorAction SilentlyContinue
}
```

Insert the new username and generated hash into `journal_users` using an authenticated database administration connection. Include `updated_at`, which is required by the schema and has no database default. For example:

```sql
INSERT INTO journal_users (id, username, password_hash, created_at, updated_at)
VALUES (gen_random_uuid(), 'wife-username', 'scrypt$<salt-hex>$<hash-hex>', CURRENT_TIMESTAMP, CURRENT_TIMESTAMP);
```

Replace the example username and hash with the chosen username and generated hash. The hash format is `scrypt$<salt-hex>$<hash-hex>`. Use a unique username and a password of at least 12 characters. Never put plaintext passwords in command arguments, source control, or environment files.

## Database migration

Apply migrations before deploying the updated application:

```bash
npm run db:migrate:deploy
```

The migration adds nullable ownership columns and does not delete journal entries. At startup, all existing unowned entries are assigned to the configured original account. New entries always receive the authenticated account ID.

## Privacy and security

- Entries are stored in PostgreSQL. Every read, update, delete, and statistics query is scoped to the authenticated user ID.
- Session cookies contain random opaque tokens; only a keyed SHA-256 digest is stored in PostgreSQL. Password verification uses Node's scrypt and constant-time comparison.
- Sessions expire after 12 hours. Logout invalidates the server-side session.
- Login is rate-limited; journal API responses and the journal page are marked no-store/noindex.
- The editor stores plain text with Markdown shortcuts, not executable HTML.
- Back up PostgreSQL using the same secure backup process as the rest of the application.


## Sharing journal entries

A signed-in account can share one of its own entries with the other configured journal account. The entry remains owned by its author; the recipient receives read-only access and cannot change the original. The sender may include an optional note of up to 500 characters when sharing.

The share record is also the durable in-app notification. Its read timestamp tracks whether the recipient has opened it. Received, Sent, and Saved sections keep the shared archive separate from each account's private entries. Saving a share adds a reference to the shared archive; it does not copy the entry into the recipient's private journal.

The sender can revoke a share at any time. Revocation removes access to the original from the recipient's received and saved views. Deleting the original entry also removes its share records. All share, save, read, and revoke operations are checked against the authenticated account on the server. Shared entries do not have comments or replies.
