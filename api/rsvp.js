import { db, send, readJson } from '../lib/db.js';

const BLOB_URL = /^https:\/\/[a-z0-9-]+\.public\.blob\.vercel-storage\.com\/wedding-photos\/[\w./-]+$/i;
const DEADLINE = Date.parse('2026-12-02T21:00:00+08:00'); // Wednesday 9:00 PM, Manila (keep in sync with rsvp.js)
const hits = new Map(); // best-effort per-instance rate limit (serverless memory is not shared)

const name = (v) => (typeof v === 'string' ? v.replace(/[\u0000-\u001f\u007f]/g, '').replace(/\s+/g, ' ').trim() : '');

export default async function handler(req, res) {
  if (req.method !== 'POST') return send(res, 405, { error: 'Method not allowed' });
  const now = globalThis.__RSVP_NOW__ ?? Date.now(); // tests can set the clock
  if (now > DEADLINE) return send(res, 410, { error: 'RSVP is closed.' });
  try {
    const ip = String(req.headers['x-forwarded-for'] || '').split(',')[0].trim() || 'local';
    const now = Date.now(), recent = (hits.get(ip) || []).filter((t) => now - t < 60000);
    if (recent.length >= 10) return send(res, 429, { error: 'Too many tries. Please wait a minute and try again.' });
    hits.set(ip, [...recent, now]);

    const body = await readJson(req);
    const husband = name(body.husband), wife = name(body.wife);
    if (husband.length < 2 || husband.length > 80 || wife.length < 2 || wife.length > 80) return send(res, 400, { error: 'Please enter both names (2 to 80 characters).' });
    if (body.consent !== true) return send(res, 400, { error: 'Please agree to the terms and privacy notice.' });
    const photoUrl = body.photoUrl == null || body.photoUrl === '' ? null : String(body.photoUrl);
    if (photoUrl && !BLOB_URL.test(photoUrl)) return send(res, 400, { error: 'Invalid picture link.' });

    const search = `${husband} ${wife}`.toLowerCase();
    const c = await db();
    const dup = await c.execute({ sql: 'SELECT id, photo_url FROM rsvps WHERE search = ? LIMIT 1', args: [search] });
    if (dup.rows.length) {
      if (photoUrl && !dup.rows[0].photo_url) await c.execute({ sql: 'UPDATE rsvps SET photo_url = ? WHERE id = ?', args: [photoUrl, dup.rows[0].id] });
      return send(res, 200, { ok: true, already: true, id: Number(dup.rows[0].id) });
    }
    const ins = await c.execute({ sql: "INSERT INTO rsvps (husband, wife, search, photo_url, consent_at) VALUES (?, ?, ?, ?, datetime('now'))", args: [husband, wife, search, photoUrl] });
    return send(res, 201, { ok: true, id: Number(ins.lastInsertRowid) });
  } catch (e) {
    console.error(JSON.stringify({ at: 'api/rsvp', error: e.message }));
    return send(res, e.status || 500, { error: e.status && e.status < 500 ? e.message : 'Could not save your RSVP. Please try again.' });
  }
}
