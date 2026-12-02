// Local check of /api/rsvp against a throwaway SQLite file (no Turso needed): node scripts/smoke.mjs
import fs from 'node:fs';
process.env.TURSO_DATABASE_URL = 'file:smoke-test.db';
process.env.RSVP_QR_SECRET = 'smoke-secret';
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
ok((await call('POST', { husband: 'Juan', wife: 'Maria', photo: { type: 'text/html', data: 'AAAA' } })).status === 400, 'bad picture refused');
const first = await call('POST', { husband: ' Juan  Dela Cruz ', wife: 'Maria Dela Cruz' });
ok(first.status === 201 && first.body.id === 1, 'RSVP saved, number returned');
const { createHmac } = await import('node:crypto');
ok(first.body.qr === 'BN1.1.' + createHmac('sha256', 'smoke-secret').update('1').digest('base64url').slice(0, 12), 'signed QR token returned');
const again = await call('POST', { husband: 'juan dela cruz', wife: 'MARIA DELA CRUZ', photo: { type: 'image/jpeg', data: Buffer.alloc(500, 7).toString('base64') } });
ok(again.status === 200 && again.body.already && again.body.id === 1 && again.body.qr === first.body.qr, 'duplicate recognised, same number and QR');
const pics = (await (await db()).execute('SELECT rsvp_id, length(data) n FROM rsvp_photos')).rows;
ok(pics.length === 1 && Number(pics[0].n) === 500, 'picture stored in database');
const rows = (await (await db()).execute('SELECT husband, wife, search, photo_url, consent_at FROM rsvps')).rows;
ok(rows.length === 1 && rows[0].husband === 'Juan Dela Cruz' && rows[0].photo_url && rows[0].consent_at, 'one tidy row (consent time saved), photo added on repeat');
ok((await call('POST', { husband: 'Late', wife: 'Couple' }, '7.7.7.7')).status === 201, 'RSVPs are never blocked by the reminder date');
let last; for (let i = 0; i < 12; i++) last = await call('POST', { husband: 'Rate' + i, wife: 'Test' + i }, '9.9.9.9');
ok(last.status === 429, 'rate limit kicks in');
fs.rmSync('smoke-test.db', { force: true });
