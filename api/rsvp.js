import { db, send, readJson } from '../lib/db.js';
import { qrToken } from '../lib/qr.js';

const MIMES = ['image/jpeg', 'image/png', 'image/webp', 'image/heic', 'image/heif'];
const hits = new Map(); // best-effort per-instance rate limit (serverless memory is not shared)

const name = (v) => (typeof v === 'string' ? v.replace(/[\u0000-\u001f\u007f]/g, '').replace(/\s+/g, ' ').trim() : '');

export default async function handler(req, res) {
  if (req.method !== 'POST') return send(res, 405, { error: 'Method not allowed' });
  try {
    const ip = String(req.headers['x-forwarded-for'] || '').split(',')[0].trim() || 'local';
    const now = Date.now(), recent = (hits.get(ip) || []).filter((t) => now - t < 60000);
    if (recent.length >= 10) return send(res, 429, { error: 'Too many tries. Please wait a minute and try again.' });
    hits.set(ip, [...recent, now]);

    const body = await readJson(req);
    // solo: attending alone (spouse passed away, not INC, or not in this lokal) – one name, no picture
    const solo = body.solo === true;
    const husband = name(body.husband), wife = solo ? '' : name(body.wife);
    if (solo && (husband.length < 2 || husband.length > 80)) return send(res, 400, { error: 'Please enter your name (2 to 80 characters).' });
    if (!solo && (husband.length < 2 || husband.length > 80 || wife.length < 2 || wife.length > 80)) return send(res, 400, { error: 'Please enter both names (2 to 80 characters).' });
    if (body.consent !== true) return send(res, 400, { error: 'Please agree to the terms and privacy notice.' });
    let photo = null;
    if (body.photo != null && !solo) {
      const p = body.photo;
      if (!p || !MIMES.includes(p.type) || typeof p.data !== 'string' || !/^[A-Za-z0-9+/=]+$/.test(p.data)) return send(res, 400, { error: 'Invalid picture.' });
      const buf = Buffer.from(p.data, 'base64');
      if (buf.length < 100 || buf.length > 3_400_000) return send(res, 413, { error: 'Picture too large.' });
      photo = { mime: p.type, buf };
    }
    const savePhoto = (c, id) => c.batch([
      { sql: 'INSERT OR REPLACE INTO rsvp_photos (rsvp_id, mime, data) VALUES (?, ?, ?)', args: [id, photo.mime, photo.buf] },
      { sql: "UPDATE rsvps SET photo_url = 'db' WHERE id = ?", args: [id] },
    ], 'write');

    const search = (solo ? `${husband} (solo)` : `${husband} ${wife}`).toLowerCase();
    const c = await db();
    const dup = await c.execute({ sql: 'SELECT id, photo_url FROM rsvps WHERE search = ? LIMIT 1', args: [search] });
    if (dup.rows.length) {
      const id = Number(dup.rows[0].id);
      if (photo) await savePhoto(c, id);
      return send(res, 200, { ok: true, already: true, id, qr: qrToken(id), photo: Boolean(photo || dup.rows[0].photo_url) });
    }
    const ins = await c.execute({ sql: "INSERT INTO rsvps (husband, wife, search, solo, consent_at) VALUES (?, ?, ?, ?, datetime('now'))", args: [husband, wife, search, solo ? 1 : 0] });
    const id = Number(ins.lastInsertRowid);
    if (photo) await savePhoto(c, id);
    return send(res, 201, { ok: true, id, qr: qrToken(id), photo: Boolean(photo) });
  } catch (e) {
    console.error(JSON.stringify({ at: 'api/rsvp', error: e.message }));
    return send(res, e.status || 500, { error: e.status && e.status < 500 ? e.message : 'Could not save your RSVP. Please try again.' });
  }
}
