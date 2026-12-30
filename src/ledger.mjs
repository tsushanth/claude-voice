// Reads what already exists on this Mac: live Claude sessions and the per-session thread ledgers.
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { readFile } from 'node:fs/promises';
import { homedir } from 'node:os';
const run = promisify(execFile);
export const configDir = () => process.env.CLAUDE_CONFIG_DIR || homedir() + '/.claude';   // a second sign-in keeps its own folder
// The session's own page in the Claude app, when Remote Control is on for it. What the owner types or taps there is the owner's own word, which a relayed message never is.
export async function appLink(pid, dir = configDir() + '/sessions') {
  try { const id = JSON.parse(await readFile(`${dir}/${+pid}.json`, 'utf8')).bridgeSessionId; return /^session_[A-Za-z0-9]+$/.test(id) ? `https://claude.ai/code/${id}` : undefined; } catch { return undefined; }
}
export async function liveSessions(bin) {
  try { const { stdout } = await run(bin, ['agents', '--json'], { timeout: 20000, maxBuffer: 4e6 });
    const all = JSON.parse(stdout).filter((s) => s.kind === 'interactive' && s.name); if (!all.length) return [];
    // leave out sessions this bridge (or a test copy of it) started: they run the SDK's own binary
    const { stdout: ps } = await run('/bin/ps', ['-ww', '-o', 'pid=,command=', '-p', all.map((s) => +s.pid).join(',')]);
    const own = new Set(ps.split('\n').filter((l) => l.includes('claude-agent-sdk-darwin')).map((l) => parseInt(l, 10)));
    return await Promise.all(all.filter((s) => !own.has(s.pid)).map(async ({ sessionId, name, status, cwd, pid }) => ({ sessionId, name, status, cwd, link: await appLink(pid) }))); } catch { return []; }
}
export async function threads(sessionId, dir = configDir() + '/threads') {
  if (!/^[0-9a-f-]{36}$/.test(sessionId)) return [];
  try { const d = JSON.parse(await readFile(`${dir}/${sessionId}.json`, 'utf8')); const t = d.threads ?? d;
    return Object.values(t).filter((x) => x && x.state && x.state !== 'done').map((x) => ({ id: x.id, state: x.state, title: String(x.title).slice(0, 140), ask: x.ask ? String(x.ask).slice(0, 260) : undefined, next: x.next ? String(x.next).slice(0, 160) : undefined })); } catch { return []; }
}
