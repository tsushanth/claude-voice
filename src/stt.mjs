// Local speech to text: whisper.cpp stays loaded on this Mac. Audio never leaves it and is not saved.
import { spawn } from 'node:child_process'; import { existsSync } from 'node:fs';
import { words } from './config.mjs';
const PORT = +(process.env.STT_PORT ?? 8794), WORDS = [...words, 'Claude Code', 'GitHub', 'pull request', 'deploy'].join(', ') + '.';
export const isSleep = (t) => t.split(/\s+/).length <= 7 && /\b(go to sleep|stop listening|good ?bye|that's all for now)\b/i.test(t);
export const clean = (t) => { const s = String(t).replace(/\[[^\]]*\]|\([^)]*\)|\*[^*]*\*/g, ' ').replace(/\s+/g, ' ').trim(); return /^(you|thank you|thanks for watching|bye|\.*)[.!]?$/i.test(s) ? '' : s; };
export function startStt(root) {
  const model = root + 'models/turbo.bin', bin = process.env.WHISPER_SERVER ?? 'whisper-server'; if (!existsSync(model)) throw new Error('speech model missing: ' + model);
  const run = () => { const p = spawn(bin, ['-m', model, '--host', '127.0.0.1', '--port', PORT, '-t', '6', '-l', 'en', '-nt', '-sns', '--prompt', `Go to sleep. Stop listening. The owner talks about ${WORDS}`], { stdio: 'ignore' }); p.on('error', (e) => console.error('whisper-server:', e.message, '(brew install whisper-cpp)')); p.on('exit', () => setTimeout(run, 2000).unref()); process.once('exit', () => p.kill()); };
  run(); for (const s of ['SIGTERM', 'SIGINT']) process.once(s, () => process.exit(0));
}
// An idle model gets swapped out and the next request then takes over 10 seconds. Half a second of silence loads it back while the owner is still getting ready to talk.
export const silence = (ms = 500) => { const n = 32 * ms, b = Buffer.alloc(44 + n); b.write('RIFF', 0); b.writeUInt32LE(36 + n, 4); b.write('WAVEfmt ', 8); b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(1, 22); b.writeUInt32LE(16000, 24); b.writeUInt32LE(32000, 28); b.writeUInt16LE(2, 32); b.writeUInt16LE(16, 34); b.write('data', 36); b.writeUInt32LE(n, 40); return b; };
let warmed = 0;
export async function warm(run = transcribe, now = Date.now()) { if (now - warmed < 30e3) return false; warmed = now; try { await run(silence()); return true; } catch (e) { warmed = 0; console.error('warm-up:', e.message); return false; } }
export async function transcribe(wav) {
  const f = new FormData(); f.set('file', new Blob([wav], { type: 'audio/wav' }), 'a.wav'); f.set('response_format', 'json'); f.set('temperature', '0');
  const r = await fetch(`http://127.0.0.1:${PORT}/inference`, { method: 'POST', body: f, signal: AbortSignal.timeout(30e3) }); if (!r.ok) throw new Error('speech ' + r.status); return clean((await r.json()).text ?? '');
}
