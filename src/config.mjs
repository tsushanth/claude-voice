// Optional personal settings: copy config.example.json to config.local.json (never committed).
import { readFileSync, existsSync } from 'node:fs';
const f = new URL('../config.local.json', import.meta.url);
const c = existsSync(f) ? JSON.parse(readFileSync(f, 'utf8')) : {};   // a broken file stops the server rather than silently dropping rules
export const notes = String(c.notes ?? '').slice(0, 2000), words = c.words ?? [], unloadSpeechAfterMin = Math.max(0, Number(c.unloadSpeechAfterMin) || 0), alwaysAsk = (c.alwaysAsk ?? []).map((s) => new RegExp(s));
// Things the owner can say to run one fixed command: { "sync now": { "run": ["/path/to/script", "arg"], "about": "what it does" } }. Nothing from the conversation is added to it.
export const commands = Object.fromEntries(Object.entries(c.commands ?? {}).map(([k, v]) => { if (!Array.isArray(v?.run) || !v.run.length || v.run.some((x) => typeof x !== 'string')) throw new Error(`config.local.json: commands."${k}".run must be a list of strings`); return [k, { run: v.run, about: String(v.about ?? '') }]; }));
