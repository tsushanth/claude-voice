// Quiet mode can be taught the owner's whisper, so people talking nearby are ignored. It keeps number patterns made from the whispers, never the audio, and only on this Mac.
// This is a convenience, NOT a lock: someone else whispering can get through, so risky steps still need a tap.
import { readFileSync, writeFileSync, rmSync, existsSync } from 'node:fs';
export const NEED = 10, MOST = 40;
const unit = (v) => { const l = Math.hypot(...v) || 1; return Array.from(v, (x) => x / l); }, dot = (a, b) => a.reduce((s, x, i) => s + x * b[i], 0), centre = (l) => unit(l[0].map((_, i) => l.reduce((s, v) => s + v[i], 0)));
const eachToRest = (l) => l.map((v, i) => dot(v, centre(l.filter((_, j) => j !== i)))), mean = (l) => l.reduce((a, b) => a + b, 0) / l.length;
// the spoken part of our own 16 kHz, 16-bit recording, with a little room on both sides; span is in seconds
export function samples(wav, span) { const n = (wav.length - 44) >> 1, from = Math.max(0, Math.floor(((span?.from ?? 0) - 0.15) * 16000)), to = Math.min(n, Math.ceil(((span?.to ?? n / 16000) + 0.15) * 16000)), s = new Float32Array(Math.max(0, to - from)); for (let i = 0; i < s.length; i++) s[i] = wav.readInt16LE(44 + (from + i) * 2) / 32768; return s; }
export async function loadModel(model) { if (!existsSync(model)) return null; try { const m = await import('sherpa-onnx-node'), so = m.default ?? m, x = new so.SpeakerEmbeddingExtractor({ model, numThreads: 2, debug: 0 });
  return (s) => { const t = x.createStream(); t.acceptWaveform({ samples: s, sampleRate: 16000 }); t.inputFinished(); return x.compute(t, false); }; } catch (e) { console.error('voice check not available:', e.message); return null; } }
export class Voice {
  constructor(file, print) { this.file = file; this.print = print; this.fresh = []; try { this.set(JSON.parse(readFileSync(file, 'utf8')).taught); } catch { this.taught = []; } }
  set(l) { this.taught = l; this.centre = centre(l); this.typical = mean(eachToRest(l)); }
  save() { writeFileSync(this.file, JSON.stringify({ taught: this.taught }), { mode: 0o600 }); }
  status() { return { works: !!this.print, taught: this.taught.length >= NEED, count: this.fresh.length, need: NEED }; }
  start() { this.fresh = []; return this.status(); }
  forget() { this.fresh = []; this.taught = []; rmSync(this.file, { force: true }); return this.status(); }
  teach(wav, span) { if (!this.print) return { ...this.status(), error: 'The voice check is not set up on the Mac.' }; const s = samples(wav, span); if (s.length < 16000) return { ...this.status(), error: 'That was too short.' };
    this.fresh.push(unit(this.print(s))); if (this.fresh.length < NEED) return this.status();
    const fit = eachToRest(this.fresh), usual = mean(fit), good = this.fresh.filter((_, i) => fit[i] >= usual * 0.6);   // leave out one that sounds like someone else, and ask for another
    if (usual < 0.35) { this.fresh = []; return { ...this.status(), error: 'Those did not sound alike. Find a quieter spot and start again.' }; }
    if (good.length < NEED) { this.fresh = good; return { ...this.status(), error: 'One of those sounded different, so I left it out.' }; }
    this.set(good); this.fresh = []; this.save(); return this.status(); }
  // true: sounds like the owner. false: does not. null: cannot tell, because it was not taught or does not work.
  match(wav, span) { if (this.taught.length < NEED || !this.print) return null; try { const s = samples(wav, span); return dot(unit(this.print(s)), this.centre) >= this.typical * (s.length < 24000 ? 0.5 : 0.6); } catch (e) { console.error('voice check:', e.message); return null; } }
  // "That was me": learn from the turn it got wrong; the first ones always stay
  learn(wav, span) { if (this.taught.length < NEED || !this.print) return; const s = samples(wav, span); if (s.length < 16000) return; const l = [...this.taught, unit(this.print(s))]; if (l.length > MOST) l.splice(NEED, 1); this.set(l); this.save(); }
}
