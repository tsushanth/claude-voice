// The phone holds a random secret; this machine keeps only its hash, so a session here cannot approve its own actions by reading a file.
import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
const h = (s) => createHash('sha256').update(String(s)).digest('hex');
const eq = (a, b) => a.length === b.length && timingSafeEqual(Buffer.from(a), Buffer.from(b));
export class Auth {
  constructor(file) { this.file = file; }
  load() { try { return JSON.parse(readFileSync(this.file, 'utf8')); } catch { return { devices: [] }; } }
  save(d) { writeFileSync(this.file, JSON.stringify(d, null, 1), { mode: 0o600 }); }
  newCode(now = Date.now()) { const code = randomBytes(5).toString('hex'); const d = this.load(); d.pair = { hash: h(code), exp: now + 600e3 }; this.save(d); return code; }
  pair(code, now = Date.now()) {
    const d = this.load(); if (!d.pair || now > d.pair.exp) return null;
    const ok = eq(h(String(code).trim().toLowerCase()), d.pair.hash);
    d.pair.tries = (d.pair.tries ?? 0) + 1; if (ok || d.pair.tries >= 5) delete d.pair;
    if (!ok) { this.save(d); return null; }
    const secret = randomBytes(32).toString('base64url'); d.devices.push({ hash: h(secret), at: new Date(now).toISOString() }); this.save(d); return secret;
  }
  check(secret) { if (!secret) return false; const x = h(secret); return this.load().devices.some((d) => eq(d.hash, x)); }
}
