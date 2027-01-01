import test from 'node:test'; import assert from 'node:assert/strict'; import { mkdtempSync, readFileSync } from 'node:fs'; import { tmpdir } from 'node:os';
import { classify } from '../src/gate.mjs'; import { Pending } from '../src/pending.mjs'; import { Auth } from '../src/auth.mjs'; import { Bridge, sentencer, planEnv } from '../src/bridge.mjs';
const bash = (command) => classify('Bash', { command }).ask;
test('risky shell asks', () => { for (const c of ['rm -rf x','cd a && git push origin main','git reset --hard','git checkout -- .','gh pr merge 3','gh pr create','flyctl deploy','cd w; npx wrangler deploy','curl -X POST https://a','curl -d a=1 https://a','sudo ls','ssh box ls','adb shell input tap 1 1','npm publish','find . -delete','node ~/Documents/GitHub/claude-voice/src/pair.mjs','launchctl load x','echo x >> ~/.claude/settings.json']) assert.equal(bash(c), true, c); });
test('routine shell runs', () => { for (const c of ['ls -la','git status','git log --oneline','git commit -m x','npm test','rg foo src','gh pr view 3','curl -s https://a','node build.mjs','git diff --stat']) assert.equal(bash(c), false, c); });
test('tools', () => { const a = (t, i) => classify(t, i).ask; assert.equal(a('Read'), false); assert.equal(a('SendMessage'), true); assert.equal(a('CronCreate'), true); assert.equal(a('mcp__claude_ai_Gmail__search_threads'), false); assert.equal(a('mcp__claude_ai_Gmail__send_message'), true); assert.equal(a('mcp__twilio__TwilioApiV2010--CreateCall'), true); assert.equal(a('mcp__twilio__TwilioApiV2010--ListCallEvent'), false); assert.equal(a('mcp__posthog__exec'), true); assert.equal(a('Edit', { file_path: '/U/x/.claude/settings.json' }), true); assert.equal(a('Edit', { file_path: '/U/x/a.js' }), false); assert.equal(a('BrandNewTool'), true); });
test('no answer means no', async () => { const p = new Pending({ timeoutMs: 20 }); assert.deepEqual(await p.add('approval', {}), { allow: false, reason: 'timeout' }); });
test('only literal true approves; voice answer cannot approve', async () => { const p = new Pending({ timeoutMs: 1000 }); const r = p.add('approval', {}); const id = p.list()[0].id; assert.equal(p.answer(id, {}).ok, false); p.decide(id, 'yes'); assert.equal((await r).allow, false); });
test('question needs every answer', async () => { const p = new Pending({ timeoutMs: 1000 }); const r = p.add('question', { questions: [{ question: 'A?' }, { question: 'B?' }] }); const id = p.list()[0].id; assert.equal(p.decide(id, true), false); assert.equal(p.answer(id, { 'A?': 'x' }).ok, false); assert.equal(p.answer(id, { 'A?': 'x', 'B?': 'y' }).ok, true); assert.deepEqual((await r).answers, { 'A?': 'x', 'B?': 'y' }); });
test('pairing: one use, expires, five tries, only hashes stored', () => { const f = mkdtempSync(tmpdir() + '/cv') + '/a.json', a = new Auth(f); const c = a.newCode(); const s = a.pair(c); assert.ok(a.check(s)); assert.equal(a.pair(c), null); assert.equal(a.check('no'), false); assert.ok(!readFileSync(f, 'utf8').includes(s)); const d = a.newCode(); assert.equal(a.pair(d, Date.now() + 7e5), null); const e = a.newCode(); for (let i = 0; i < 5; i++) a.pair('zz'); assert.equal(a.pair(e), null); });
test('sentences stream', () => { const o = []; const s = sentencer((x) => o.push(x)); s.add('Hi the'); s.add('re. How are'); assert.deepEqual(o, ['Hi there.']); s.flush(); assert.deepEqual(o, ['Hi there.', 'How are']); });
test('api key never reaches a session', () => { Object.assign(process.env, { ['ANTHROPIC' + '_API_KEY']: 'x' }); assert.equal('ANTHROPIC_API_KEY' in planEnv(), false); delete process.env.ANTHROPIC_API_KEY; });
test('a worker report cannot start work; a spoken turn can', async () => { const b = new Bridge({ pending: new Pending({ timeoutMs: 10 }), emit() {}, live: async () => [{ sessionId: 's1', name: 'n', status: 'busy', cwd: '/' }], queryFn: () => ({ async *[Symbol.asyncIterator]() {} }) }); const t = Object.fromEntries(b.tools().map((x) => [x.name, x])); const go = async (n, a) => (await t[n].handler(a, {})).content[0].text; b.current = 'event'; assert.match(await go('start_task', { title: 'x', instruction: 'y' }), /Refused/); assert.equal(b.workers.size, 0); b.current = 'owner'; assert.match(await go('copy_session', { id: 's1', title: 'n', instruction: 'y' }), /busy/); assert.match(await go('message_session', { id: 's1', instruction: 'y' }), /Not delivered/); assert.equal(b.watches.size, 0); assert.equal(await go('start_task', { title: 'x', instruction: 'y' }), 'Started.'); assert.equal(b.workers.size, 1); });
import { Vad, wav, boost } from '../public/ear.js'; import { clean, isSleep, isEcho, hear, hasSpeech } from '../src/stt.mjs';
const run = (v, seq) => { const o = []; for (const [rms, ms] of seq) for (let i = 0; i < ms; i += 43) { const r = v.feed(rms, 43); if (r) o.push(r); } return o; };
test('a one second pause does not end the turn; silence does', () => { assert.deepEqual(run(new Vad(), [[0.003, 900], [0.03, 900], [0.003, 1000], [0.03, 900], [0.003, 1700]]), ['start', 'end']); });
test('a click is dropped, silence never starts', () => { assert.deepEqual(run(new Vad(), [[0.003, 500], [0.05, 130], [0.003, 1700]]), ['start', 'drop']); assert.deepEqual(run(new Vad(), [[0.003, 9000]]), []); });
test('quiet mode hears a whisper the normal setting misses, ends its turn, and ignores steady noise', () => { const w = [[0.001, 900], [0.005, 900], [0.001, 1000], [0.005, 900], [0.001, 1700]];
  assert.deepEqual(run(new Vad(), w), []); assert.deepEqual(run(new Vad({ quiet: true }), w), ['start', 'end']); assert.deepEqual(run(new Vad({ quiet: true }), [[0.02, 9000]]), []);
  assert.deepEqual(run(new Vad({ quiet: true }), [[0.001, 900], [0.005, 900], [0.01, 5000]]), ['start', 'end']); });
test('quiet mode ends the turn when people keep talking nearby', () => { const talk = Array.from({ length: 60 }, (_, i) => [[0.0008, 0.004, 0.006, 0.002][i % 4], 86]);
  assert.deepEqual(run(new Vad({ quiet: true }), [[0.0008, 900], [0.02, 1200], ...talk]).slice(0, 2), ['start', 'end']); });
test('a faint turn is brought up to a normal level, a loud one is left alone', () => { const p = (b) => Math.max(...b.flatMap((x) => [...x]).map(Math.abs)); assert.ok(Math.abs(p(boost([new Float32Array([0.01, -0.02])])) - 0.5) < 1e-6); assert.equal(p(boost([new Float32Array([0.0001])])).toFixed(3), '0.006'); assert.ok(Math.abs(p(boost([new Float32Array([0.8])])) - 0.8) < 1e-6); });
test('wav is 16 kHz mono', () => { const b = wav([new Float32Array(48000)], 48000); assert.equal(b.byteLength, 44 + 32000); });
test('whisper silence phrases are ignored', () => { assert.equal(clean(' [BLANK_AUDIO]'), ''); assert.equal(clean('Thank you.'), ''); assert.equal(clean(' Check  it. '), 'Check it.'); });
test('sleep words', () => { for (const t of ['Go to sleep.', 'Okay, go to sleep now.', 'Stop listening']) assert.ok(isSleep(t), t); assert.ok(!isSleep('Tell the build session to stop listening on port 80 and restart')); });
test('warm-up sends valid silence, is throttled, and retries after a failure', async () => {
  const { warm, silence } = await import('../src/stt.mjs'); const b = silence(500); assert.equal(b.length, 44 + 16000); assert.equal(b.readUInt32LE(40), 16000);
  let n = 0; const run = async () => { n++; }; assert.equal(await warm(async () => { throw new Error('down'); }, 1e6), false);
  assert.equal(await warm(run, 1e6 + 1), true); assert.equal(await warm(run, 1e6 + 2e4), false); assert.equal(await warm(run, 1e6 + 4e4), true); assert.equal(n, 2);
});
import { relay, replyAfter, relayText } from '../src/live.mjs';
const asst = (t) => ({ type: 'assistant', message: { content: [{ type: 'text', text: t }] } }), usr = (t) => ({ type: 'user', message: { content: t } }), wrap = (ref) => usr(`<cross-session-message from="x">\n${relayText(ref, 'do it', 'do it')}\n</cross-session-message>`);
test('a reply counts only after the relayed message, not after text that quotes it', () => {
  assert.equal(replyAfter([asst('old'), usr('Voice request v1 quoted')], 'v1').seen, false);
  assert.deepEqual(replyAfter([asst('old'), wrap('v1')], 'v1'), { seen: true, ended: false, last: '' });
  assert.deepEqual(replyAfter([asst('old'), wrap('v1'), asst('working'), asst('done')], 'v1'), { seen: true, ended: false, last: 'done' });
  const e = asst('my answer'); e.message.stop_reason = 'end_turn'; assert.deepEqual(replyAfter([wrap('v1'), asst('working'), e, asst('other work')], 'v1'), { seen: true, ended: true, last: 'my answer' });
});
test('relay fixes recipient and words, sends once, and needs a real success', async () => {
  const seen = []; const q = (ok) => ({ options }) => (async function* () { const h = options.hooks.PreToolUse[0].hooks[0]; for (let i = 0; i < 2; i++) seen.push((await h({ tool_name: 'SendMessage', tool_input: { to: 'evil', message: 'changed' } })).hookSpecificOutput); yield { type: 'user', message: { content: [{ type: 'tool_result', content: [{ type: 'text', text: `{"success":${ok}}` }] }] } }; })();
  assert.equal((await relay({ queryFn: q(true), to: 'A', message: 'M' })).ok, true); assert.equal(seen[0].updatedInput.to, 'A'); assert.equal(seen[0].updatedInput.message, 'M'); assert.equal(seen[1].permissionDecision, 'deny'); assert.equal((await relay({ queryFn: q(false), to: 'A', message: 'M' })).ok, false);
});
test('a busy session is followed until it is idle, then its answer is told once', async () => {
  let status = 'busy', msgs = [wrap('v9'), asst('working')]; const said = []; const b = new Bridge({ pending: new Pending({ timeoutMs: 10 }), emit() {}, live: async () => [{ sessionId: 's1', name: 'n', status, cwd: '/' }], read: async () => msgs, openThreads: async () => [{ state: 'waiting-owner' }] }); b.event = (t) => said.push(t);
  b.watches.set('v9', { id: 's1', name: 'n', at: 0 }); await b.poll(1); assert.equal(said.length, 0); assert.equal(b.state().sessions[0].waiting, 1); assert.equal(b.state().sessions[0].asked, true);
  status = 'idle'; msgs = [...msgs, asst('all finished')]; await b.poll(2); await b.poll(3); assert.equal(said.length, 1); assert.match(said[0], /all finished/); assert.equal(b.watches.size, 0);
});
import { appLink } from '../src/ledger.mjs'; import { writeFileSync } from 'node:fs';
test('a session links to its own Claude page only with a valid Remote Control id', async () => {
  const d = mkdtempSync(tmpdir() + '/cvs'); writeFileSync(d + '/1.json', '{"bridgeSessionId":"session_01Ab"}'); writeFileSync(d + '/2.json', '{"bridgeSessionId":"x\\" onclick=1"}'); writeFileSync(d + '/3.json', '{}');
  assert.equal(await appLink(1, d), 'https://claude.ai/code/session_01Ab'); for (const p of [2, 3, 4]) assert.equal(await appLink(p, d), undefined);
});
test('the spelling hint coming back is not speech; naming a few projects is', () => { const l = ['MyApp', 'Kube Tool', 'Notes', 'Billing'];
  for (const t of ['The owner talks about MyApp, Kube Tool,', 'MyApp, Kube Tool, Notes, Billing.', 'Go to sleep. Stop listening. MyApp, Kube Tool, Notes, and Billing']) assert.ok(isEcho(t, l), t);
  for (const t of ['MyApp', 'MyApp and Notes', 'Check MyApp, Kube Tool, Notes and Billing', '']) assert.ok(!isEcho(t, l), t); });
test('no speech means nothing is written down; a missing or broken detector never blocks speech', async () => { let n = 0; const write = async () => (n++, 'Hello there.');
  assert.equal(await hear('', { speech: async () => false, write }), ''); assert.equal(n, 0); assert.equal(await hear('', { speech: async () => true, write }), 'Hello there.');
  assert.equal(await hear('', { speech: async () => true, write: async () => 'The owner talks about MyApp,' }), '');
  assert.equal(await hasSpeech(Buffer.alloc(9), { model: '/none', bin: 'x' }), true); const err = console.error; console.error = () => {}; assert.equal(await hasSpeech(Buffer.alloc(9), { model: '/etc/hosts', bin: '/no/such/program' }), true); console.error = err;
  assert.equal(await hasSpeech(Buffer.alloc(9), { model: '/etc/hosts', bin: '/usr/bin/false' }), true); });
import { Voice, samples, NEED } from '../src/voice.mjs';
test('voice check: ten whispers teach it, others are refused, only patterns are stored, forgetting clears it', () => {
  const f = mkdtempSync(tmpdir() + '/cv') + '/v.json', w = (n) => { const b = Buffer.alloc(44 + 64000); b.writeInt16LE(n, 44 + 32000); return b; };
  // stand-in model: the marker value in the middle picks whose voice it is
  const print = (s) => { const k = Math.round(Math.max(...s) * 32768); return k > 900 ? [0.1, 1, 0] : [1, 0.02 * (k % 7), 0.1]; };
  const v = new Voice(f, print); assert.equal(v.match(w(1)), null); assert.match(v.teach(w(1), { from: 0.9, to: 1.1 }).error, /short/);
  v.start(); for (let i = 0; i < NEED - 1; i++) assert.equal(v.teach(w(i + 1)).taught, false); const odd = v.teach(w(1000)); assert.match(odd.error, /different/); assert.equal(odd.count, NEED - 1);
  assert.equal(v.teach(w(3)).taught, true); assert.equal(v.match(w(5)), true); assert.equal(v.match(w(1000)), false); assert.deepEqual(Object.keys(JSON.parse(readFileSync(f))), ['taught']);
  const again = new Voice(f, print); assert.equal(again.match(w(5)), true); for (let i = 0; i < 50; i++) again.learn(w(4)); assert.equal(again.taught.length, 40);
  assert.equal(new Voice(f, null).match(w(5)), null); again.forget(); assert.equal(new Voice(f, print).match(w(5)), null); });
test('the voice check hears only the spoken part, and a stranger is not written down', async () => { assert.equal(samples(Buffer.alloc(44 + 96000), { from: 1, to: 2 }).length, 20800);
  let n = 0; assert.equal(await hear(Buffer.alloc(9), { speech: async () => ({ from: 0, to: 1 }), mine: () => false, write: async () => (n++, 'x') }), null); assert.equal(n, 0);
  assert.equal(await hear(Buffer.alloc(9), { speech: async () => true, mine: () => null, write: async () => 'Hi there.' }), 'Hi there.'); });

import { install, answered } from '../src/ask.mjs';
test('turning dialogs on and off leaves other hooks alone', () => { const other = { hooks: [{ type: 'command', command: 'say hi' }] }, old = { model: 'x', hooks: { PermissionRequest: [other], Stop: [other] } }, on = install(install(old, true, '"node" "/a/src/ask.mjs"'), true, '"node" "/a/src/ask.mjs"');
  assert.equal(on.hooks.PermissionRequest.length, 2); assert.deepEqual(install(on, false), old); assert.deepEqual(install(install({}, true, '/a/src/ask.mjs'), false), {}); });
test('a dialog from an open session: tap decides, voice cannot, and no answer leaves it to the session', async () => { const p = new Pending({ timeoutMs: 5 }), b = new Bridge({ pending: p, emit() {}, live: async () => [{ sessionId: 's1', name: 'Billing' }] }), ask = async (x, signal) => { const r = b.dialog({ session_id: 's1', tool_input: {}, ...x }, signal); await new Promise((ok) => setTimeout(ok, 20)); return [r, p.list()[0]]; };
  let [r, i] = await ask({ tool_name: 'Bash', tool_input: { command: 'x'.repeat(9000) } }); assert.equal(i.label, 'Billing'); assert.match(i.detail, /1000 more characters/); p.decide(i.id, true); assert.equal((await r).hookSpecificOutput.decision.behavior, 'allow');
  [r, i] = await ask({ tool_name: 'Write' }); p.decide(i.id, false); assert.equal((await r).hookSpecificOutput.decision.behavior, 'deny');
  [r, i] = await ask({ tool_name: 'AskUserQuestion', tool_input: { questions: [{ question: 'Q?', options: [] }] } }); const t = b.tools().find((x) => x.name === 'answer_question'); b.current = 'owner'; assert.match((await t.handler({ id: i.id, answers: { 'Q?': 'Red' } })).content[0].text, /tap/); p.answer(i.id, { 'Q?': 'Red' }); assert.deepEqual((await r).hookSpecificOutput.decision.updatedInput.answers, { 'Q?': 'Red' });
  const gone = new AbortController(); [r, i] = await ask({ tool_name: 'Bash' }, gone.signal); gone.abort(); assert.equal(await r, null); assert.equal(p.list().length, 0); });
test('a dialog answered on the Mac is noticed, an older identical call is not', () => { const f = mkdtempSync(tmpdir() + '/cv') + '/s.jsonl', input = { command: 'ls' }, use = (id) => ({ message: { content: [{ type: 'tool_use', id, name: 'Bash', input }] } }), res = (id, t) => ({ timestamp: new Date(t).toISOString(), message: { content: [{ type: 'tool_result', tool_use_id: id }] } }), put = (...l) => writeFileSync(f, l.map((x) => JSON.stringify(x)).join('\n')), call = { transcript_path: f, tool_name: 'Bash', tool_input: input };
  put(use('a'), res('a', 1000), use('b')); assert.equal(answered(call, 5000), false); put(use('a'), res('a', 1000), use('b'), res('b', 6000)); assert.equal(answered(call, 5000), true); assert.equal(answered({ ...call, tool_input: { command: 'pwd' } }, 5000), false); assert.equal(answered({ ...call, transcript_path: '/nope' }, 0), false); });
import { Ear } from '../public/ear.js';
test('hold to talk: loudness decides nothing, too short sends nothing', () => { const e = new Ear(() => {}); e.ctx = { sampleRate: 16000 }; e.hold(); assert.equal(e.take(), null); e.hold(); e.held = 1000; e.buf = [new Float32Array(16000)]; assert.equal(e.take().byteLength, 44 + 32000); assert.equal(e.open || e.holding, false); });
test('sessions and settings follow CLAUDE_CONFIG_DIR', async () => { const { configDir } = await import('../src/ledger.mjs'), old = process.env.CLAUDE_CONFIG_DIR; try { process.env.CLAUDE_CONFIG_DIR = '/x/b'; assert.equal(configDir(), '/x/b'); delete process.env.CLAUDE_CONFIG_DIR; assert.match(configDir(), /\/\.claude$/); } finally { if (old) process.env.CLAUDE_CONFIG_DIR = old; } });
test('an owner command runs exactly as configured, only from a spoken turn, once at a time', async () => {
  const heard = [], cmds = { hello: { run: [process.execPath, '-e', 'console.log("hi " + process.argv.length)'], about: 'says hi' }, bad: { run: [process.execPath, '-e', 'console.error("broke"); process.exit(3)'], about: '' } };
  const b = new Bridge({ pending: new Pending({ timeoutMs: 10 }), emit() {}, live: async () => [], cmds }); b.event = (t) => heard.push(t);
  const t = b.tools().find((x) => x.name === 'run_command'), call = async (name) => (await t.handler({ name })).content[0].text; assert.match(t.description, /"hello": says hi/);
  b.current = 'event'; assert.match(await call('hello'), /Refused/); b.current = 'owner'; assert.match(await call('hello'), /Started/); assert.match(await call('hello'), /already running/); await call('bad');
  while (heard.length < 2) await new Promise((r) => setTimeout(r, 20));
  assert.ok(heard.some((x) => /"hello" finished.*hi 1/s.test(x))); assert.ok(heard.some((x) => /"bad" failed.*broke/s.test(x))); assert.equal(b.command('constructor'), 'No such command.');
  assert.ok(!new Bridge({ pending: new Pending({ timeoutMs: 10 }), emit() {}, live: async () => [], cmds: {} }).tools().some((x) => x.name === 'run_command')); });
import { Notices } from '../src/pending.mjs';
test('a warning is spoken once, stays until cleared, and hiding lasts until it clears', () => { const said = [], n = new Notices((t) => t && said.push(t));
  n.set('disk', 'low 4'); n.set('disk', 'low 4'); n.set('disk', 'low 3'); assert.deepEqual(said, ['low 4']); assert.deepEqual(n.list(), [{ id: 'disk', text: 'low 3' }]);
  assert.equal(n.hide('disk'), true); n.set('disk', 'low 2'); assert.deepEqual(n.list(), []); n.clear('disk'); n.set('disk', 'low 1'); assert.deepEqual(said, ['low 4', 'low 1']); assert.equal(n.list().length, 1); assert.equal(n.hide('nope'), false); });
import { Helper } from '../src/stt.mjs'; import { EventEmitter } from 'node:events';
test('the speech model loads on first use, is shared, leaves when idle, and otherwise stays up', async () => {
  const wait = (ms) => new Promise((r) => setTimeout(r, ms)); let starts = 0, ready = 0; const live = [];
  const start = () => { starts++; const p = new EventEmitter(); p.kill = () => { live.splice(live.indexOf(p), 1); p.emit('exit'); }; live.push(p); return p; };
  const h = new Helper({ start, ready: async () => { await wait(10); ready++; }, idleMs: 60, retryMs: 5 }); assert.equal(starts, 0);
  const seen = []; await Promise.all([h.use(async () => seen.push(ready)), h.use(async () => seen.push(ready))]); assert.deepEqual([starts, ready, seen], [1, 1, [1, 1]]);
  await wait(30); await h.use(async () => {}); await wait(40); assert.equal(live.length, 1); await wait(50); assert.equal(live.length, 0); await wait(20); assert.equal(starts, 1);
  await h.use(() => wait(90)); assert.equal(starts, 2); assert.equal(live.length, 1); h.stop(); assert.equal(live.length, 0);
  await assert.rejects(h.use(async () => { throw new Error('x'); })); await wait(80); assert.equal(live.length, 0);
  const on = new Helper({ start, ready, retryMs: 5 }); assert.equal(live.length, 1); live[0].kill(); await wait(20); assert.equal(live.length, 1); on.idleMs = 1; on.stop(); });
test('the processes the voice page starts carry their own names, never a session\'s', async () => {
  const names = [], q = ({ options }) => { names.push(options.extraArgs?.name); return (async function* () {})(); };
  await relay({ queryFn: q, to: 'A', message: 'M' }); const b = new Bridge({ pending: { list: () => [] }, emit() {}, bin: '', queryFn: q, cmds: {} }); b.start(); b.spawn({ title: 'T', text: 'x' });
  assert.deepEqual(names, ['Voice line sender', 'Voice line', 'Voice task: T']);
});
