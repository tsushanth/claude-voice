// Lets a job on this Mac show a warning at the top of the phone page. It stays until the job clears it.
//   node src/notice.mjs <id> "text"      show it, or update its text
//   node src/notice.mjs <id>             clear it
import http from 'node:http';
import { readFileSync } from 'node:fs';
const [id, text = ''] = process.argv.slice(2), root = new URL('..', import.meta.url).pathname;
if (!id) { console.error('usage: node src/notice.mjs <id> ["text"]'); process.exit(2); }
const fail = (m) => { console.error('Not shown on the page:', m); process.exit(1); };
let key; try { key = readFileSync(process.env.CLAUDE_VOICE_KEY ?? root + 'state/hook.key', 'utf8'); } catch { fail('the voice service has not run here'); }
const r = http.request({ host: '127.0.0.1', port: +(process.env.CLAUDE_VOICE_PORT ?? 8791), path: '/api/notice', method: 'POST', timeout: 5000, headers: { 'content-type': 'application/json', 'x-hook-key': key } }, (res) => { res.resume(); if (res.statusCode !== 200) fail(`status ${res.statusCode}`); });
r.on('timeout', () => r.destroy(new Error('no answer'))); r.on('error', (e) => fail(e.message)); r.end(JSON.stringify({ id, text }));
