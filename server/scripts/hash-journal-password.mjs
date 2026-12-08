import { randomBytes, scrypt as scryptCallback } from 'node:crypto';
import { promisify } from 'node:util';

const scrypt = promisify(scryptCallback);
const chunks = [];

for await (const chunk of process.stdin) {
  chunks.push(chunk);
}

const password = Buffer.concat(chunks)
  .toString('utf8')
  .replace(/[\r\n]+$/, '');

if (password.length < 12 || password.length > 256) {
  console.error('Provide a password between 12 and 256 characters through standard input.');
  process.exit(1);
}

const salt = randomBytes(16);
const derived = await scrypt(password, salt, 64);
console.log(`scrypt$${salt.toString('hex')}$${derived.toString('hex')}`);
