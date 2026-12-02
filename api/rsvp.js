import { db, send, readJson } from '../lib/db.js';
import { qrToken } from '../lib/qr.js';

const MIMES = ['image/jpeg', 'image/png', 'image/webp', 'image/heic', 'image/heif'];
const hits = new Map(); // best-effort per-instance rate limit (serverless memory is not shared)

// what the file really is (first bytes), so junk or HTML labelled "image/png" is refused
function sniff(b) {
  if (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return 'image/jpeg';
  if (b.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return 'image/png';
  if (b.toString('latin1', 0, 4) === 'RIFF' && b.toString('latin1', 8, 12) === 'WEBP') return 'image/webp';
  if (b.toString('latin1', 4, 8) === 'ftyp' && /^(heic|heix|hevc|hevx|heim|heis|mif1|msf1)$/.test(b.toString('latin1', 8, 12))) return /^(mif1|msf1)$/.test(b.toString('latin1', 8, 12)) ? 'image/heif' : 'image/heic';
  return null;
}
// Vercel sets x-real-ip / x-vercel-forwarded-for itself; a client-sent x-forwarded-for is only a fallback (local runs)
const clientIp = (req) => String(req.headers?.['x-real-ip'] || req.headers?.['x-vercel-forwarded-for'] || req.headers?.['x-forwarded-for'] || req.socket?.remoteAddress || 'local').split(',')[0].trim();

const name = (v) => (typeof v === 'string' ? v.replace(/[\u0000-\u001f\u007f]/g, '').replace(/\s+/g, ' ').trim() : '');

export default async function handler(req, res) {
  if (req.method !== 'POST') return send(res, 405, { error: 'Method not allowed' });
  try {
    // tickets must be signed: without the secret a QR would be just the RSVP number (forgeable)
    if (!process.env.RSVP_QR_SECRET) throw Object.assign(new Error('RSVP_QR_SECRET is not set'), { status: 500 });
    const ip = clientIp(req);
    const now = Date.now();
    if (hits.size > 5000) for (const [k, v] of hits) if (!v.some((t) => now - t < 60000)) hits.delete(k);
    const recent = (hits.get(ip) || []).filter((t) => now - t < 60000);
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
      const real = sniff(buf);
      if (!real) return send(res, 400, { error: 'Invalid picture.' });
      photo = { mime: real, buf };
    }
    // only ever ADDS a picture: an existing one is never replaced (someone who merely knows the names
    // must not be able to swap it), and nothing is written for an RSVP staff removed meanwhile
    const savePhoto = (c, id) => c.batch([
      { sql: "INSERT OR IGNORE INTO rsvp_photos (rsvp_id, mime, data) SELECT id, ?, ? FROM rsvps WHERE id = ? AND (photo_url IS NULL OR photo_url = '')", args: [photo.mime, photo.buf, id] },
      { sql: "UPDATE rsvps SET photo_url = 'db' WHERE id = ? AND (photo_url IS NULL OR photo_url = '') AND EXISTS (SELECT 1 FROM rsvp_photos WHERE rsvp_id = ?)", args: [id, id] },
    ], 'write');

    const search = (solo ? `${husband} (solo)` : `${husband} ${wife}`).toLowerCase();
    const c = await db();
    const dup = await c.execute({ sql: 'SELECT id, photo_url, created_at FROM rsvps WHERE search = ? LIMIT 1', args: [search] });
    if (dup.rows.length) {
      // names are not a secret: never hand out the ticket (or number) here, or anyone who knows a
      // couple's names could check in as them. The couple keeps the ticket they saved; staff can find them by name.
      const id = Number(dup.rows[0].id);
      if (photo && !dup.rows[0].photo_url) await savePhoto(c, id);
      return send(res, 200, { ok: true, already: true, photo: Boolean(photo && !dup.rows[0].photo_url) });
    }
    const ins = await c.execute({ sql: "INSERT INTO rsvps (husband, wife, search, solo, consent_at) VALUES (?, ?, ?, ?, datetime('now')) RETURNING id, created_at", args: [husband, wife, search, solo ? 1 : 0] });
    const id = Number(ins.rows[0].id), createdAt = ins.rows[0].created_at;
    if (photo) await savePhoto(c, id);
    return send(res, 201, { ok: true, id, qr: qrToken(id, createdAt), photo: Boolean(photo) });
  } catch (e) {
    console.error(JSON.stringify({ at: 'api/rsvp', error: e.message }));
    return send(res, e.status || 500, { error: e.status && e.status < 500 ? e.message : 'Could not save your RSVP. Please try again.' });
  }
}
