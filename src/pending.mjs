// Things waiting on the owner: approvals (tap only) and questions (tap or voice).
import { randomUUID } from 'node:crypto';
export class Pending {
  constructor({ timeoutMs, onChange = () => {} }) { this.items = new Map(); this.timeoutMs = timeoutMs; this.onChange = onChange; }
  add(kind, data, signal) {
    const id = randomUUID();
    return new Promise((resolve) => {
      const done = (v) => { if (!this.items.delete(id)) return; clearTimeout(t); this.onChange(); resolve(v); };
      const t = setTimeout(() => done({ allow: false, reason: 'timeout' }), data.ttl ?? this.timeoutMs);
      this.items.set(id, { id, kind, at: Date.now(), ...data, done });
      signal?.addEventListener('abort', () => done({ allow: false, reason: 'aborted' }), { once: true });
      if (signal?.aborted) return done({ allow: false, reason: 'aborted' });
      this.onChange(this.items.get(id));
    });
  }
  list() { return [...this.items.values()].map(({ done, ...x }) => x); }
  decide(id, allow) { const i = this.items.get(id); if (i?.kind !== 'approval') return false; i.done({ allow: allow === true, reason: allow === true ? 'tapped' : 'declined' }); return true; }
  // answers: { "<question text>": "<label or free text>" }; every question must be answered
  answer(id, answers) {
    const i = this.items.get(id); if (i?.kind !== 'question') return { ok: false, error: 'no such question' };
    const missing = i.questions.filter((q) => !String(answers?.[q.question] ?? '').trim()).map((q) => q.question);
    if (missing.length) return { ok: false, error: 'unanswered: ' + missing.join(' | ') };
    i.done({ allow: true, answers: Object.fromEntries(i.questions.map((q) => [q.question, String(answers[q.question])])) });
    return { ok: true };
  }
}
