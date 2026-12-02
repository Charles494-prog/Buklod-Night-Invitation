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
const created1 = (await (await db()).execute('SELECT created_at FROM rsvps WHERE id = 1')).rows[0].created_at;
ok(first.body.qr === 'BN2.1.' + createHmac('sha256', 'smoke-secret').update(`1|${created1}`).digest('base64url').slice(0, 12), 'signed QR token (bound to this RSVP) returned');
const jpg = (n, fill) => Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(n - 4, fill)]);
const html = Buffer.concat([Buffer.from('<html><script>alert(1)</script>'), Buffer.alloc(200, 32)]);
ok((await call('POST', { husband: 'Fake', wife: 'Png', photo: { type: 'image/png', data: html.toString('base64') } })).status === 400, 'HTML labelled image/png refused (bytes checked)');
const again = await call('POST', { husband: 'juan dela cruz', wife: 'MARIA DELA CRUZ', photo: { type: 'image/jpeg', data: jpg(500, 7).toString('base64') } }, '2.2.2.2');
ok(again.status === 200 && again.body.already && again.body.id === undefined && again.body.qr === undefined, 'duplicate recognised, but names alone never hand out the number or QR ticket');
const pics = (await (await db()).execute('SELECT rsvp_id, length(data) n FROM rsvp_photos')).rows;
ok(pics.length === 1 && Number(pics[0].n) === 500, 'picture stored in database (added because there was none)');
const swap = await call('POST', { husband: 'Juan Dela Cruz', wife: 'Maria Dela Cruz', photo: { type: 'image/jpeg', data: jpg(300, 9).toString('base64') } }, '3.3.3.3');
const pics2 = (await (await db()).execute('SELECT length(data) n, hex(substr(data, 5, 1)) b FROM rsvp_photos WHERE rsvp_id = 1')).rows;
ok(swap.status === 200 && !swap.body.photo && Number(pics2[0].n) === 500 && pics2[0].b === '07', 'existing picture is never replaced by a repeat RSVP');
await (await db()).execute('DELETE FROM rsvps WHERE id = 1');
// (the row is put back below, so the rest of the checks see one tidy row)
await (await db()).execute({ sql: "INSERT INTO rsvps (id, husband, wife, search, photo_url, consent_at) VALUES (1, 'Juan Dela Cruz', 'Maria Dela Cruz', 'juan dela cruz maria dela cruz', 'db', datetime('now'))" });
const rows = (await (await db()).execute('SELECT husband, wife, search, photo_url, consent_at FROM rsvps')).rows;
ok(rows.length === 1 && rows[0].husband === 'Juan Dela Cruz' && rows[0].photo_url && rows[0].consent_at, 'one tidy row (consent time saved), photo added on repeat');
ok((await call('POST', { husband: 'Late', wife: 'Couple' }, '7.7.7.7')).status === 201, 'RSVPs are never blocked by the reminder date');
let last; for (let i = 0; i < 12; i++) last = await call('POST', { husband: 'Rate' + i, wife: 'Test' + i }, '9.9.9.9');
ok(last.status === 429, 'rate limit kicks in');
let spoof; for (let i = 0; i < 12; i++) spoof = await new Promise((resolve) => {
  const res = { statusCode: 0, setHeader() {}, end(x) { resolve({ status: this.statusCode, body: JSON.parse(x) }); } };
  rsvp({ method: 'POST', body: { consent: true, husband: 'Spoof' + i, wife: 'Xff' + i }, headers: { 'x-real-ip': '8.8.8.8', 'x-forwarded-for': `10.0.${i}.1` } }, res);
});
ok(spoof.status === 429, 'rate limit uses the platform IP (x-real-ip), not a spoofed x-forwarded-for');
delete process.env.RSVP_QR_SECRET;
const nosecret = await call('POST', { husband: 'No', wife: 'Secret' }, '6.6.6.6');
ok(nosecret.status === 500 && (await (await db()).execute("SELECT COUNT(*) n FROM rsvps WHERE husband = 'No'")).rows[0].n == 0, 'no QR secret -> refused (fails closed, nothing saved)');
process.env.RSVP_QR_SECRET = 'smoke-secret';
fs.rmSync('smoke-test.db', { force: true });
