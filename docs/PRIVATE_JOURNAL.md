# Private Journal setup

The journal is a single-owner feature. It has no registration endpoint, is not included in public navigation, and every journal data endpoint requires a valid server-side session.

## Configure the owner account

1. Generate a password hash from the repository root. In PowerShell, use a hidden prompt so the password is not placed in command history:

   ```powershell
   $secure = Read-Host "Journal password" -AsSecureString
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

   Choose a password of at least 12 characters. The command prints a scrypt hash. Do not put the plain password in an environment file or commit it.

2. Add these values to `server/.env` (keep them private):

   ```dotenv
   JOURNAL_ADMIN_USERNAME=your-private-username
   JOURNAL_ADMIN_PASSWORD_HASH=scrypt$<salt-hex>$<hash-hex>
   JOURNAL_SESSION_SECRET=<at-least-32-random-characters>
   ```

   Generate the session secret with `node -e "console.log(require('node:crypto').randomBytes(48).toString('hex'))"`.

3. Apply the database migration and start the app:

   ```bash
   npm run db:migrate:deploy
   npm run dev
   ```

   Open `http://localhost:5173/journal`.

All three journal variables are required together. If they are blank, the journal API is disabled and returns 404. Production uses an HTTP-only, Secure, SameSite=Strict cookie. Local development uses HTTP-only and SameSite=Strict without Secure so localhost works.

## Privacy notes

- Entries are stored in the existing PostgreSQL database, not in the contact email system.
- Session cookies contain random opaque tokens; only a keyed SHA-256 digest is stored in PostgreSQL. Password verification uses Node's scrypt and constant-time comparison.
- Sessions expire after 12 hours. Logout invalidates the server-side session.
- Login is rate-limited; journal API responses and the journal page are marked no-store/noindex.
- The editor stores plain text with Markdown shortcuts, not executable HTML.
- Back up PostgreSQL using the same secure backup process as the rest of the application.
