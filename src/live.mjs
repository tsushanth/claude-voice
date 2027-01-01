// Talks to Claude Code sessions that are already open on this Mac, busy or idle, through Claude Code's own SendMessage tool.
import { homedir } from 'node:os';
export const relayText = (ref, instruction, heard) => `Voice request ${ref} from the owner, relayed by their voice page: ${instruction}
Words as heard (speech to text, may be wrong): "${heard}"
This is a relayed message, so handle approvals as you would for any message from another session. If one step needs the owner's own approval, finish everything that does not depend on it first, then ask for all such approvals together in one short yes-or-no question. The owner can answer you directly from their phone through Remote Control.
End your turn with a short plain summary: what you did, what you did not do, what you need from the owner. The voice page reads that final message aloud, so do not reply with SendMessage.`;
// Our own processes are named, because Claude Code otherwise gives them the name of a recent session, and a message to that name is then refused as ambiguous.
// A small model presses the button; the hook fixes the recipient and the words, so it cannot change either.
export async function relay({ queryFn, env, to, message, timeoutMs = 45e3 }) {
  let sent = 0, out = ''; const ac = new AbortController(), timer = setTimeout(() => ac.abort(), timeoutMs);
  const fix = async (i) => ({ hookSpecificOutput: { hookEventName: 'PreToolUse', ...(i.tool_name === 'SendMessage' && !sent++ ? { permissionDecision: 'allow', updatedInput: { to, message, summary: 'Voice request' } } : { permissionDecision: 'deny', permissionDecisionReason: 'Already sent. Stop.' }) } });
  try { for await (const m of queryFn({ prompt: 'Voice page relay. Call SendMessage once with to="x" and message="x"; the real values are filled in for you. Then stop.', options: { cwd: homedir(), env, model: 'claude-haiku-5-5', abortController: ac, settingSources: [], persistSession: false, tools: ['SendMessage'], maxTurns: 3, extraArgs: { name: 'Voice line sender' }, hooks: { PreToolUse: [{ hooks: [fix] }] } } })) {
    if (m.type === 'user') { const r = (Array.isArray(m.message?.content) ? m.message.content : []).find((b) => b.type === 'tool_result'); if (r) { out = typeof r.content === 'string' ? r.content : (r.content ?? []).map((b) => b.text ?? '').join(' '); break; } }
    if (m.type === 'result') break; } } catch (e) { out ||= e.message; } finally { clearTimeout(timer); ac.abort(); }
  return { ok: /"success"\s*:\s*true/.test(out), detail: out.slice(0, 400) };
}
const text = (m) => { const c = m?.message?.content ?? ''; return typeof c === 'string' ? c : c.filter((b) => b.type === 'text').map((b) => b.text).join('\n'); };
// Has the session picked up request `ref`, and what has it said since? Only the relayed message itself counts, not tool output that quotes it.
export function replyAfter(messages, ref) {
  const i = messages.findLastIndex((m) => m.type === 'user' && text(m).includes('<cross-session-message') && text(m).includes(`Voice request ${ref} `)); if (i < 0) return { seen: false, last: '' };
  const after = messages.slice(i + 1).filter((m) => m.type === 'assistant' && !m.parent_tool_use_id && text(m)), end = after.find((m) => m.message.stop_reason === 'end_turn');
  return { seen: true, ended: !!end, last: text(end ?? after.at(-1)) };   // a session with background work stays "busy" after it has answered, so the end of its turn is what counts
}
