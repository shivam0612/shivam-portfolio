import { randomBytes, scrypt as scryptCallback } from 'node:crypto';
import { promisify } from 'node:util';
const scrypt = promisify(scryptCallback);
const password = process.argv[2];
if (!password || password.length < 12 || password.length > 256) {
  console.error('Usage: node server/scripts/hash-journal-password.mjs "<password>"');
  console.error('Choose a password between 12 and 256 characters.');
  process.exit(1);
}
const salt = randomBytes(16);
const derived = await scrypt(password, salt, 64);
console.log(`scrypt$${salt.toString('hex')}$${derived.toString('hex')}`);
