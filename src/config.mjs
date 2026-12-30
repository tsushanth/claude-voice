// Optional personal settings: copy config.example.json to config.local.json (never committed).
import { readFileSync, existsSync } from 'node:fs';
const f = new URL('../config.local.json', import.meta.url);
const c = existsSync(f) ? JSON.parse(readFileSync(f, 'utf8')) : {};   // a broken file stops the server rather than silently dropping rules
export const notes = String(c.notes ?? '').slice(0, 2000), words = c.words ?? [], alwaysAsk = (c.alwaysAsk ?? []).map((s) => new RegExp(s));
