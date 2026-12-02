// Shared Turso connection + schema (the staff attendance site uses the same table).
import { createClient } from '@libsql/client';

let client, ready;

export function db() {
  if (!process.env.TURSO_DATABASE_URL) throw Object.assign(new Error('Server is not configured (TURSO_DATABASE_URL).'), { status: 500 });
  client ||= createClient({ url: process.env.TURSO_DATABASE_URL, authToken: process.env.TURSO_AUTH_TOKEN });
  ready ||= client.batch([
    `CREATE TABLE IF NOT EXISTS rsvps (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      husband TEXT NOT NULL,
      wife TEXT NOT NULL,
      search TEXT NOT NULL,
      photo_url TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      present_at TEXT
    )`,
    'CREATE INDEX IF NOT EXISTS rsvps_search ON rsvps(search)',
    // wedding pictures live in the database (photo_url = 'db') so no file storage is needed
    'CREATE TABLE IF NOT EXISTS rsvp_photos (rsvp_id INTEGER PRIMARY KEY, mime TEXT NOT NULL, data BLOB NOT NULL)',
  ], 'write')
    // added later; both sites run this so the table ends up the same whichever runs first
    .then(() => client.execute('ALTER TABLE rsvps ADD COLUMN consent_at TEXT').catch((e) => { if (!/duplicate column/i.test(e.message)) throw e; }))
    // attending alone (spouse passed away, not INC, or not in this lokal): wife is empty
    .then(() => client.execute('ALTER TABLE rsvps ADD COLUMN solo INTEGER NOT NULL DEFAULT 0').catch((e) => { if (!/duplicate column/i.test(e.message)) throw e; }))
    .catch((e) => { ready = null; throw e; });
  return ready.then(() => client);
}

export function send(res, status, body) {
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  res.end(JSON.stringify(body));
}

export async function readJson(req) {
  if (req.body && typeof req.body === 'object') return req.body; // Vercel already parsed it
  let raw = '';
  for await (const chunk of req) { raw += chunk; if (raw.length > 4_600_000) throw Object.assign(new Error('Request too large'), { status: 413 }); }
  try { return JSON.parse(raw || '{}'); } catch { throw Object.assign(new Error('Invalid JSON'), { status: 400 }); }
}
