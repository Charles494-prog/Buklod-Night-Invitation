# Buklod Night – RSVP

The RSVP page for Buklod Night (the cinematic invitation is kept separately). Guests enter the husband's and wife's names, can attach a wedding picture (up to 10 MB), agree to the terms, and send. The staff attendance site (separate repo) reads the same Turso database.

## Deploy on Vercel

1. Import this repo in Vercel (no framework, no build command).
2. Storage → **Blob** → create a store and connect it to this project (adds `BLOB_READ_WRITE_TOKEN`).
3. Settings → Environment Variables: `TURSO_DATABASE_URL`, `TURSO_AUTH_TOKEN` (same database as the attendance site).
4. Deploy. The `rsvps` table is created automatically on the first RSVP.

## Files

- `index.html` + `style.css` – the RSVP page.
- `rsvp.js` – RSVP form; uploads the picture straight to Vercel Blob, then calls `/api/rsvp`.
- `api/rsvp.js` – validates and saves the RSVP (names, picture link, consent time). `api/upload.js` – grants a one-time Blob upload (images only, 10 MB).
- `lib/db.js` – Turso client + shared schema. `terms.html` – terms and privacy notice.
- `scripts/smoke.mjs` – local test of the RSVP API against a throwaway SQLite file: `npm run smoke`.

## Notes

- To change the picture limit, edit `MAX` in `rsvp.js` and `maximumSizeInBytes` in `api/upload.js`.
- Uploaded pictures are public links with a random name (hard to guess, but anyone with the link can open them). The privacy notice lets couples ask for their data to be removed at any time; delete their row in Turso and their picture in the Blob store when asked.
