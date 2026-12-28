// Records one spoken turn: starts on voice, ends after silence, returns 16 kHz WAV. Keeps 0.5 s from before the voice started.
export const END_MS = 1500, MAX_MS = 90000, MIN_VOICE_MS = 300;
export class Vad { // fed ~43 ms blocks of loudness; pure, so it can be tested
  constructor() { this.floor = 0.004; this.voice = 0; this.quiet = 0; this.total = 0; this.active = false; }
  feed(rms, ms) { const loud = rms > Math.max(0.007, this.floor * 2.8); if (!loud) this.floor += (rms - this.floor) * 0.05;
    if (!this.active) { this.voice = loud ? this.voice + ms : Math.max(0, this.voice - ms); if (this.voice >= 90) { this.active = true; this.quiet = 0; this.total = 0; return 'start'; } return null; }
    this.total += ms; if (loud) { this.voice += ms; this.quiet = 0; } else this.quiet += ms;
    if (this.quiet >= END_MS || this.total >= MAX_MS) { const ok = this.voice >= MIN_VOICE_MS; this.active = false; this.voice = 0; return ok ? 'end' : 'drop'; } return null; } }
export function wav(blocks, rate) { const n = blocks.reduce((a, b) => a + b.length, 0), all = new Float32Array(n); let o = 0; for (const b of blocks) { all.set(b, o); o += b.length; }
  const step = rate / 16000, m = Math.floor(n / step), v = new DataView(new ArrayBuffer(44 + m * 2)), s = (p, t) => [...t].forEach((c, i) => v.setUint8(p + i, c.charCodeAt(0)));
  s(0, 'RIFF'); v.setUint32(4, 36 + m * 2, true); s(8, 'WAVEfmt '); v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true); v.setUint32(24, 16000, true); v.setUint32(28, 32000, true); v.setUint16(32, 2, true); v.setUint16(34, 16, true); s(36, 'data'); v.setUint32(40, m * 2, true);
  for (let i = 0; i < m; i++) { let a = 0, c = 0; for (let j = Math.floor(i * step); j < Math.floor((i + 1) * step); j++) { a += all[j]; c++; } v.setInt16(44 + i * 2, Math.max(-1, Math.min(1, a / (c || 1))) * 32767, true); } return v.buffer; }
export class Ear {
  constructor(on) { this.on = on; this.open = false; }
  async start() { this.stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true, channelCount: 1 } }); this.ctx = new AudioContext(); await this.ctx.resume();
    const src = this.ctx.createMediaStreamSource(this.stream), p = (this.node = this.ctx.createScriptProcessor(2048, 1, 1)); this.reset();
    p.onaudioprocess = (e) => { if (!this.open) return; const b = new Float32Array(e.inputBuffer.getChannelData(0)); let q = 0; for (const x of b) q += x * x; this.buf.push(b); const r = this.vad.feed(Math.sqrt(q / b.length), (b.length / this.ctx.sampleRate) * 1000);
      if (!this.vad.active && !r) { while (this.buf.length > 12) this.buf.shift(); } if (r === 'start') this.on('start'); if (r === 'drop') { this.reset(); this.on('drop'); } if (r === 'end') { const w = wav(this.buf, this.ctx.sampleRate); this.reset(); this.open = false; this.on('end', w); } };
    src.connect(p); p.connect(this.ctx.destination); }
  reset() { this.buf = []; this.vad = new Vad(); }
  listen() { if (!this.open) { this.reset(); this.open = true; } }
  hush() { this.open = false; this.reset(); }
  stop() { this.hush(); this.stream?.getTracks().forEach((t) => t.stop()); this.ctx?.close(); this.ctx = null; }
}
