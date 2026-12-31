import http from 'node:http';
import { spawn } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
import { randomBytes } from 'node:crypto';
import { homedir, networkInterfaces } from 'node:os';
import { Auth } from './auth.mjs';
import { Pending, Notices } from './pending.mjs';
import { Bridge } from './bridge.mjs';
import { startStt, hear, hasSpeech, isSleep, warm, speechLoaded } from './stt.mjs';
import { Voice, loadModel } from './voice.mjs';
spawn('/usr/bin/caffeinate', ['-s', '-w', String(process.pid)], { stdio: 'ignore' });   // stay awake while plugged in
const PORT = +(process.env.PORT ?? 8791), root = new URL('..', import.meta.url).pathname;
const auth = new Auth(root + 'state/auth.json'), clients = new Set(), log = [];
const voice = new Voice(root + 'state/voice.json', await loadModel(root + 'models/voice.onnx'));
const hookKey = randomBytes(32).toString('hex'); writeFileSync(root + 'state/hook.key', hookKey, { mode: 0o600 });   // lets ask.mjs on this Mac in, nobody else
let seq = 0;
const emit = (type, data) => { const e = { n: ++seq, type, data }; if (type !== 'state') { log.push(e); if (log.length > 60) log.shift(); } for (const c of clients) c.write(`id: ${e.n}\nevent: ${type}\ndata: ${JSON.stringify(data)}\n\n`); };
const pending = new Pending({ timeoutMs: 30 * 60e3, onChange: (item) => { bridge.changed();
  if (item?.tapOnly) return void setTimeout(() => { if (pending.items.has(item.id)) emit('speak', { text: item.kind === 'question' ? `${item.label} is asking you something. Tap your answer on the screen.` : `${item.label} wants to ${item.why}. Check the screen and tap to answer.` }); }, 6e3);   // quiet if it was answered at the Mac
  if (item?.kind === 'approval') emit('speak', { text: `${item.label} wants to ${item.why}. Check the screen and tap to approve.` });
  if (item?.kind === 'question') bridge.event(`Task "${item.label}" asks the owner (question id ${item.id}): ${JSON.stringify(item.questions)}`); } });
const notices = new Notices((text) => { bridge.changed(); if (text) emit('speak', { text }); });
const bridge = new Bridge({ pending, notices, emit, bin: process.env.CLAUDE_BIN ?? homedir() + '/.local/bin/claude', model: process.env.VOICE_MODEL ?? 'claude-haiku-5-5' });
bridge.start(); setInterval(() => { if (clients.size || bridge.watches.size) bridge.poll(); }, 8e3); if (!process.env.NO_STT) startStt(root); setInterval(() => { for (const c of clients) c.write(': ping\n\n'); }, 20e3);
const body = (req, most = 2e4) => new Promise((ok, no) => { let s = ''; req.on('data', (d) => { s += d; if (s.length > most) { no(new Error('too big')); req.destroy(); } }); req.on('end', () => { try { ok(JSON.parse(s || '{}')); } catch (e) { no(e); } }); });
const cookie = (req) => /(?:^|;\s*)cv=([\w-]+)/.exec(req.headers.cookie ?? '')?.[1];
const handler = async (req, res) => {
  const send = (c, o, h = {}) => { res.writeHead(c, { 'content-type': 'application/json', 'cache-control': 'no-store', ...h }); res.end(JSON.stringify(o)); };
  try {
    const path = req.url.split('?')[0];
    if (req.method === 'GET' && path === '/') { res.writeHead(200, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store', 'x-frame-options': 'DENY' }); return res.end(readFileSync(root + 'public/index.html')); }
    if (req.method === 'GET' && path === '/ear.js') { res.writeHead(200, { 'content-type': 'text/javascript', 'cache-control': 'no-store' }); return res.end(readFileSync(root + 'public/ear.js')); }
    if (req.method === 'POST' && path === '/api/ask') { if (req.headers['x-hook-key'] !== hookKey || !/127\.0\.0\.1$/.test(req.socket.remoteAddress)) return send(403, {});
      const gone = new AbortController(); res.on('close', () => gone.abort()); const r = await bridge.dialog(await body(req, 2e7), gone.signal); return r ? send(200, r) : res.writeHead(204).end(); }
    if (req.method === 'POST' && path === '/api/notice') { if (req.headers['x-hook-key'] !== hookKey || !/127\.0\.0\.1$/.test(req.socket.remoteAddress)) return send(403, {});
      const { id, text } = await body(req); if (!id) return send(400, {}); if (text) notices.set(String(id).slice(0, 60), String(text).slice(0, 400)); else notices.clear(String(id).slice(0, 60)); return send(200, { ok: true }); }
    if (req.method === 'POST') {   // same-origin JSON only
      const host = req.headers['x-forwarded-host'] ?? req.headers.host, o = req.headers.origin;
      if (!o || new URL(o).host !== host || !/^(application\/json|audio\/wav)/.test(req.headers['content-type'] ?? '')) return send(403, { error: 'origin' });
      if (path === '/api/pair') { const s = auth.pair((await body(req)).code ?? ''); return s ? send(200, { ok: true }, { 'set-cookie': `cv=${s}; HttpOnly; SameSite=Strict; Path=/; Max-Age=31536000` }) : send(403, { error: 'wrong or expired code' }); }
    }
    if (!auth.check(cookie(req))) return send(401, { error: 'pair first' });
    if (path === '/api/events') { if (req.method === 'HEAD') return send(200, {}); res.writeHead(200, { 'content-type': 'text/event-stream', 'cache-control': 'no-store' }); clients.add(res); if (speechLoaded()) warm(); bridge.poll(); req.on('close', () => clients.delete(res));
      const last = +(req.headers['last-event-id'] ?? 0); if (last) { for (const e of log) if (e.n > last) res.write(`id: ${e.n}\nevent: ${e.type}\ndata: ${JSON.stringify(e.data)}\n\n`);
      } else res.write(`event: history\ndata: ${JSON.stringify(log.filter((e) => e.type === 'speak' || e.type === 'heard').slice(-30))}\n\n`);
      return res.write(`event: state\ndata: ${JSON.stringify(bridge.state())}\n\n`); }
    if (req.method !== 'POST') return send(404, {});
    if (path === '/api/hear' || path === '/api/teach') { const c = []; let n = 0; for await (const d of req) { if ((n += d.length) > 4e6) throw new Error('too long'); c.push(d); }
      const wav = Buffer.concat(c), opt = new URLSearchParams(req.url.split('?')[1]);
      if (path === '/api/teach') { const span = await hasSpeech(wav); return send(200, span ? voice.teach(wav, span) : { ...voice.status(), error: 'I did not hear anything.' }); }
      let unsure = false; const mine = (w, span) => { if (opt.get('me') === '1') { voice.learn(w, span); return true; } if (opt.get('quiet') !== '1' || !voice.status().taught) return true; const m = voice.match(w, span); unsure = m === null; return m; };
      const t0 = Date.now(), text = await hear(wav, { mine }); if (text === null) { console.log(`not the owner, ${Date.now() - t0}ms`); return send(200, { text: '', other: true }); } const sleep = isSleep(text); console.log(`stt ${Date.now() - t0}ms for ${(n / 32000).toFixed(1)}s${text ? '' : ', no speech'}`); if (text && !sleep) bridge.say(text); return send(200, { text, sleep, unsure }); }
    const b = await body(req);
    if (path === '/api/warm') { const t0 = Date.now(); warm().then((did) => did && console.log(`warm ${Date.now() - t0}ms`)); return send(200, { ok: true }); }
    if (path === '/api/voice') return send(200, b.do === 'start' ? voice.start() : b.do === 'forget' ? voice.forget() : voice.status());
    if (path === '/api/say') { const t = String(b.text ?? '').trim().slice(0, 4000); if (t) bridge.say(t); return send(200, { ok: !!t }); }
    if (path === '/api/decide') return send(200, { ok: pending.decide(b.id, b.allow) });
    if (path === '/api/hide') return send(200, { ok: notices.hide(b.id) });
    if (path === '/api/answer') return send(200, pending.answer(b.id, b.answers));
    if (path === '/api/stop') { const w = bridge.workers.get(b.id); await w?.q.interrupt(); return send(200, { ok: !!w }); }
    send(404, {});
  } catch (e) { if (!res.headersSent) send(400, { error: e.message }); }
};
// Reachable only from this Mac and, when Tailscale is up, from the owner's private network. Never 0.0.0.0.
const tailnetIp = () => Object.values(networkInterfaces()).flat().find((i) => i.family === 'IPv4' && /^100\.(6[4-9]|[7-9]\d|1[01]\d|12[0-7])\./.test(i.address))?.address;
const open = new Set(); const bind = (ip) => { if (!ip || open.has(ip)) return; open.add(ip); const s = http.createServer(handler); s.on('error', (e) => { open.delete(ip); console.error('listen', ip, e.code); }); s.listen(PORT, ip, () => console.log(new Date().toISOString(), `claude-voice on ${ip}:${PORT}`)); };
bind('127.0.0.1'); bind(tailnetIp()); setInterval(() => bind(tailnetIp()), 15e3);   // Tailscale may come up later
