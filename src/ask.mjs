// Shows the permission dialogs and questions of open Claude Code sessions on the phone page. Claude Code runs this as a PermissionRequest hook.
// The session shows its own dialog too, and whichever is answered first counts. If the voice service is off, nothing changes.
//   node src/ask.mjs on | off     add it to, or take it out of, ~/.claude/settings.json
import http from 'node:http';
import { readFileSync, writeFileSync, copyFileSync, existsSync, renameSync, openSync, fstatSync, readSync, closeSync } from 'node:fs';
import { isDeepStrictEqual } from 'node:util';
import { configDir } from './ledger.mjs';
import { fileURLToPath } from 'node:url';
const root = new URL('..', import.meta.url).pathname, me = fileURLToPath(import.meta.url), MARK = '/src/ask.mjs';
export function install(settings, on, command) {   // returns a changed copy; leaves every other hook alone
  const s = structuredClone(settings), hooks = (s.hooks ??= {}), rest = (hooks.PermissionRequest ?? []).map((g) => ({ ...g, hooks: (g.hooks ?? []).filter((h) => !String(h.command).includes(MARK)) })).filter((g) => g.hooks.length);
  if (on) rest.push({ hooks: [{ type: 'command', command, timeout: 43200 }] });
  if (rest.length) hooks.PermissionRequest = rest; else delete hooks.PermissionRequest;
  if (!Object.keys(hooks).length) delete s.hooks; return s;
}
// Claude Code does not tell a hook that its dialog was answered on the Mac, so look for the call's result in the session's own record.
export function answered({ transcript_path: main = '', agent_id: agent, tool_name: name, tool_input: input }, since) {
  try { const f = openSync(agent ? main.replace(/\.jsonl$/, `/subagents/agent-${agent}.jsonl`) : main, 'r'), size = fstatSync(f).size, n = Math.min(size, 4e6), buf = Buffer.alloc(n); readSync(f, buf, 0, n, size - n); closeSync(f);
    const calls = new Set(); for (const l of buf.toString('utf8').split('\n')) { if (!/"tool_(use|result)"/.test(l)) continue; let m; try { m = JSON.parse(l); } catch { continue; } if (!Array.isArray(m.message?.content)) continue;
      for (const x of m.message.content) { if (x.type === 'tool_use' && x.name === name && isDeepStrictEqual(x.input, input)) calls.add(x.id); if (x.type === 'tool_result' && calls.has(x.tool_use_id) && Date.parse(m.timestamp) >= since) return true; } } } catch {} return false;
}
async function forward() {
  if (process.env.CLAUDE_VOICE_TASK) return;   // voice tasks already ask on the page
  let key; try { key = readFileSync(process.env.CLAUDE_VOICE_KEY ?? root + 'state/hook.key', 'utf8'); } catch { return; }
  let s = ''; for await (const d of process.stdin) s += d; const since = Date.now(), call = JSON.parse(s), parent = process.ppid;
  setInterval(() => { if (process.ppid !== parent || answered(call, since)) process.exit(); }, 1500);   // leaving takes the card away
  const r = http.request({ host: '127.0.0.1', port: +(process.env.CLAUDE_VOICE_PORT ?? 8791), path: '/api/ask', method: 'POST', headers: { 'content-type': 'application/json', 'x-hook-key': key } }, (res) => { let o = ''; res.on('data', (d) => (o += d)); res.on('end', () => process.stdout.write(res.statusCode === 200 ? o : '', () => process.exit())); });
  r.on('error', () => process.exit()); r.end(s);
}
if (process.argv[1] === me) {
  const what = process.argv[2], file = configDir() + '/settings.json';
  if (what === 'on' || what === 'off') { const old = existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) : {};
    if (existsSync(file)) copyFileSync(file, file + '.bak-claude-voice'); writeFileSync(file + '.new', JSON.stringify(install(old, what === 'on', `"${process.execPath}" "${me}"`), null, 2) + '\n', { mode: 0o600 }); renameSync(file + '.new', file); console.log(`Dialogs on the phone page: ${what}`);
  } else forward();
}
