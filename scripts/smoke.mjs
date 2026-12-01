// Local check of /api/rsvp against a throwaway SQLite file (no Turso needed): node scripts/smoke.mjs
import fs from 'node:fs';
process.env.TURSO_DATABASE_URL = 'file:smoke-test.db';
fs.rmSync('smoke-test.db', { force: true });
const { default: rsvp } = await import('../api/rsvp.js');
const { db } = await import('../lib/db.js');

function call(method, body, ip = '1.1.1.1') {
  return new Promise((resolve) => {
    const res = { statusCode: 0, headers: {}, setHeader(k, v) { this.headers[k] = v; }, end(s) { resolve({ status: this.statusCode, body: JSON.parse(s) }); } };
    rsvp({ method, body: body && { consent: true, ...body }, headers: { 'x-forwarded-for': ip } }, res);
  });
}
const ok = (c, m) => { console.log((c ? 'PASS ' : 'FAIL ') + m); if (!c) process.exitCode = 1; };

ok((await call('GET')).status === 405, 'GET refused');
ok((await call('POST', { husband: 'Juan', wife: 'Maria', consent: false })).status === 400, 'no consent refused');
ok((await call('POST', { husband: 'J', wife: 'Maria' })).status === 400, 'short name refused');
ok((await call('POST', { husband: 'Juan', wife: 'Maria', photoUrl: 'https://evil.example/x.png' })).status === 400, 'foreign photo link refused');
const first = await call('POST', { husband: ' Juan  Dela Cruz ', wife: 'Maria Dela Cruz' });
ok(first.status === 201 && first.body.id === 1, 'RSVP saved, number returned');
const again = await call('POST', { husband: 'juan dela cruz', wife: 'MARIA DELA CRUZ', photoUrl: 'https://abc123.public.blob.vercel-storage.com/wedding-photos/photo-x1.jpg' });
ok(again.status === 200 && again.body.already && again.body.id === 1, 'duplicate recognised, same number');
const rows = (await (await db()).execute('SELECT husband, wife, search, photo_url, consent_at FROM rsvps')).rows;
ok(rows.length === 1 && rows[0].husband === 'Juan Dela Cruz' && rows[0].photo_url && rows[0].consent_at, 'one tidy row (consent time saved), photo added on repeat');
globalThis.__RSVP_NOW__ = Date.parse('2026-12-02T21:00:01+08:00');
ok((await call('POST', { husband: 'Late', wife: 'Couple' }, '7.7.7.7')).status === 410, 'closed after Wednesday 9:00 PM');
globalThis.__RSVP_NOW__ = Date.parse('2026-12-02T20:59:00+08:00');
ok((await call('POST', { husband: 'Just', wife: 'Intime' }, '7.7.7.8')).status === 201, 'still open at 8:59 PM');
delete globalThis.__RSVP_NOW__;
let last; for (let i = 0; i < 12; i++) last = await call('POST', { husband: 'Rate' + i, wife: 'Test' + i }, '9.9.9.9');
ok(last.status === 429, 'rate limit kicks in');
fs.rmSync('smoke-test.db', { force: true });
