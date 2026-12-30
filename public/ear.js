// Records one spoken turn: starts on voice, ends after silence, returns 16 kHz WAV. Keeps 0.5 s from before the voice started.
export const END_MS = 1500, MAX_MS = 90000, MIN_VOICE_MS = 300;
export class Vad { // fed ~43 ms blocks of loudness; pure, so it can be tested
  constructor({ quiet = false } = {}) { this.recent = quiet ? [] : null; this.floor = 0.004; this.voice = 0; this.quiet = 0; this.total = 0; this.active = false; }
  // Quiet mode hears whispers: a much lower bar, set by the quietest moment of the last 2 s, so steady room noise raises the bar instead of holding the turn open.
  loud(rms, ms) { if (!this.recent) { const l = rms > Math.max(0.007, this.floor * 2.8); if (!l) this.floor += (rms - this.floor) * 0.05; return l; }
    this.recent.push(rms); while (this.recent.length * ms > 2000) this.recent.shift(); const bar = Math.max(0.0012, Math.min(...this.recent) * 2.5); if (!this.active) { this.top = []; return rms > bar; }
    // Once a turn is open, only sound near the whisper's own loudness keeps it open; otherwise uneven noise or people talking would hold it open.
    this.top.push(rms); while (this.top.length * ms > 8000) this.top.shift(); return rms > Math.max(bar, 0.4 * [...this.top].sort((a, b) => b - a)[Math.min(this.top.length - 1, 5)]); }
  feed(rms, ms) { const loud = this.loud(rms, ms);
    if (!this.active) { this.voice = loud ? this.voice + ms : Math.max(0, this.voice - ms); if (this.voice >= 90) { this.active = true; this.quiet = 0; this.total = 0; return 'start'; } return null; }
    this.total += ms; if (loud) { this.voice += ms; this.quiet = 0; } else this.quiet += ms;
    if (this.quiet >= END_MS || this.total >= MAX_MS) { const ok = this.voice >= MIN_VOICE_MS; this.active = false; this.voice = 0; return ok ? 'end' : 'drop'; } return null; } }
export function wav(blocks, rate) { const n = blocks.reduce((a, b) => a + b.length, 0), all = new Float32Array(n); let o = 0; for (const b of blocks) { all.set(b, o); o += b.length; }
  const step = rate / 16000, m = Math.floor(n / step), v = new DataView(new ArrayBuffer(44 + m * 2)), s = (p, t) => [...t].forEach((c, i) => v.setUint8(p + i, c.charCodeAt(0)));
  s(0, 'RIFF'); v.setUint32(4, 36 + m * 2, true); s(8, 'WAVEfmt '); v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true); v.setUint32(24, 16000, true); v.setUint32(28, 32000, true); v.setUint16(32, 2, true); v.setUint16(34, 16, true); s(36, 'data'); v.setUint32(40, m * 2, true);
  for (let i = 0; i < m; i++) { let a = 0, c = 0; for (let j = Math.floor(i * step); j < Math.floor((i + 1) * step); j++) { a += all[j]; c++; } v.setInt16(44 + i * 2, Math.max(-1, Math.min(1, a / (c || 1))) * 32767, true); } return v.buffer; }
// Whispers arrive faint because quiet mode turns the browser's own boost off; bring the turn up to a normal level before it is written down.
export function boost(blocks, target = 0.5, most = 60) { let peak = 0; for (const b of blocks) for (const x of b) peak = Math.max(peak, Math.abs(x)); const g = Math.min(most, target / (peak || 1)); return g <= 1 ? blocks : blocks.map((b) => b.map((x) => x * g)); }
export class Ear {
  constructor(on, quiet = false) { this.on = on; this.quiet = quiet; this.open = false; }
  async start() { const clean = !this.quiet; // noise suppression treats a whisper as noise and removes it
    this.stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: clean, noiseSuppression: clean, autoGainControl: clean, channelCount: 1 } }); this.ctx = new AudioContext(); await this.ctx.resume();
    const src = this.ctx.createMediaStreamSource(this.stream), p = (this.node = this.ctx.createScriptProcessor(2048, 1, 1)); this.reset();
    p.onaudioprocess = (e) => { if (!this.open) return; const b = new Float32Array(e.inputBuffer.getChannelData(0)); if (this.holding) { if ((this.held += (b.length / this.ctx.sampleRate) * 1000) < MAX_MS) this.buf.push(b); return; } let q = 0; for (const x of b) q += x * x; this.buf.push(b); const r = this.vad.feed(Math.sqrt(q / b.length), (b.length / this.ctx.sampleRate) * 1000);
      if (!this.vad.active && !r) { while (this.buf.length > 12) this.buf.shift(); } if (r === 'start') this.on('start'); if (r === 'drop') { this.reset(); this.on('drop'); } if (r === 'end') { const w = wav(this.quiet ? boost(this.buf) : this.buf, this.ctx.sampleRate); this.reset(); this.open = false; this.on('end', w); } };
    src.connect(p); p.connect(this.ctx.destination); }
  reset() { this.buf = []; this.vad = new Vad({ quiet: this.quiet }); }
  listen() { if (!this.open) { this.reset(); this.open = true; } }
  // hold to talk: the owner's finger marks the start and the end, so loudness decides nothing
  hold() { this.reset(); this.held = 0; this.holding = this.open = true; }
  take() { const w = this.held >= MIN_VOICE_MS ? wav(this.quiet ? boost(this.buf) : this.buf, this.ctx.sampleRate) : null; this.holding = false; this.hush(); return w; }
  hush() { this.open = false; this.reset(); }
  stop() { this.hush(); this.stream?.getTracks().forEach((t) => t.stop()); this.ctx?.close(); this.ctx = null; }
}
