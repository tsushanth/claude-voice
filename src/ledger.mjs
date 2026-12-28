// Reads what already exists on this Mac: live Claude sessions and the per-session thread ledgers.
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { readFile } from 'node:fs/promises';
import { homedir } from 'node:os';
const run = promisify(execFile);
export async function liveSessions(bin) {
  try { const { stdout } = await run(bin, ['agents', '--json'], { timeout: 20000, maxBuffer: 4e6 });
    const all = JSON.parse(stdout).filter((s) => s.kind === 'interactive' && s.name); if (!all.length) return [];
    // leave out sessions this bridge (or a test copy of it) started: they run the SDK's own binary
    const { stdout: ps } = await run('/bin/ps', ['-ww', '-o', 'pid=,command=', '-p', all.map((s) => +s.pid).join(',')]);
    const own = new Set(ps.split('\n').filter((l) => l.includes('claude-agent-sdk-darwin')).map((l) => parseInt(l, 10)));
    return all.filter((s) => !own.has(s.pid)).map(({ sessionId, name, status, cwd }) => ({ sessionId, name, status, cwd })); } catch { return []; }
}
export async function threads(sessionId, dir = homedir() + '/.claude/threads') {
  if (!/^[0-9a-f-]{36}$/.test(sessionId)) return [];
  try { const d = JSON.parse(await readFile(`${dir}/${sessionId}.json`, 'utf8')); const t = d.threads ?? d;
    return Object.values(t).filter((x) => x && x.state && x.state !== 'done').map((x) => ({ id: x.id, state: x.state, title: String(x.title).slice(0, 140), ask: x.ask ? String(x.ask).slice(0, 260) : undefined, next: x.next ? String(x.next).slice(0, 160) : undefined })); } catch { return []; }
}
