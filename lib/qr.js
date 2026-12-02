import { createHmac } from 'node:crypto';

// Signed check-in code for the QR: "BN1.<id>.<sig>", sig = first 12 base64url chars of HMAC-SHA256(id, RSVP_QR_SECRET).
// The attendance site verifies it with the same secret. Without a secret the QR holds just the number.
let warned = false;
export function qrToken(id) {
  const secret = process.env.RSVP_QR_SECRET;
  if (!secret) {
    if (!warned) { console.warn(JSON.stringify({ at: 'lib/qr', warn: 'RSVP_QR_SECRET is not set; QR codes contain only the RSVP number' })); warned = true; }
    return String(id);
  }
  const sig = createHmac('sha256', secret).update(String(id)).digest('base64url').slice(0, 12);
  return `BN1.${id}.${sig}`;
}
