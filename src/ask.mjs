// Shows the permission dialogs and questions of open Claude Code sessions on the phone page. Claude Code runs this as a PermissionRequest hook.
// The session shows its own dialog too, and whichever is answered first counts. If the voice service is off, nothing changes.
//   node src/ask.mjs on | off     add it to, or take it out of, ~/.claude/settings.json
import http from 'node:http';
import { readFileSync, writeFileSync, copyFileSync, existsSync, renameSync } from 'node:fs';
import { homedir } from 'node:os';
import { fileURLToPath } from 'node:url';
const root = new URL('..', import.meta.url).pathname, me = fileURLToPath(import.meta.url), MARK = '/src/ask.mjs';
export function install(settings, on, command) {   // returns a changed copy; leaves every other hook alone
  const s = structuredClone(settings), hooks = (s.hooks ??= {}), rest = (hooks.PermissionRequest ?? []).map((g) => ({ ...g, hooks: (g.hooks ?? []).filter((h) => !String(h.command).includes(MARK)) })).filter((g) => g.hooks.length);
  if (on) rest.push({ hooks: [{ type: 'command', command, timeout: 43200 }] });
  if (rest.length) hooks.PermissionRequest = rest; else delete hooks.PermissionRequest;
  if (!Object.keys(hooks).length) delete s.hooks; return s;
}
function forward() {
  if (process.env.CLAUDE_VOICE_TASK) return;   // voice tasks already ask on the page
  let key; try { key = readFileSync(process.env.CLAUDE_VOICE_KEY ?? root + 'state/hook.key', 'utf8'); } catch { return; }
  const r = http.request({ host: '127.0.0.1', port: +(process.env.CLAUDE_VOICE_PORT ?? 8791), path: '/api/ask', method: 'POST', headers: { 'content-type': 'application/json', 'x-hook-key': key } }, (res) => { if (res.statusCode === 200) res.pipe(process.stdout); else res.resume(); });
  r.on('error', () => {}); process.stdin.pipe(r);
}
if (process.argv[1] === me) {
  const what = process.argv[2], file = homedir() + '/.claude/settings.json';
  if (what === 'on' || what === 'off') { const old = existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) : {};
    if (existsSync(file)) copyFileSync(file, file + '.bak-claude-voice'); writeFileSync(file + '.new', JSON.stringify(install(old, what === 'on', `"${process.execPath}" "${me}"`), null, 2) + '\n', { mode: 0o600 }); renameSync(file + '.new', file); console.log(`Dialogs on the phone page: ${what}`);
  } else forward();
}
