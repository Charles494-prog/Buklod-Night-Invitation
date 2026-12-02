import { createHmac } from 'node:crypto';

// Signed check-in code for the QR: "BN2.<id>.<sig>", sig = first 12 base64url chars of
// HMAC-SHA256("<id>|<created_at>", RSVP_QR_SECRET). Tying it to the moment the RSVP was made means
// that if a record is removed and its number is used again later, the old ticket no longer works.
// The attendance site verifies it with the same secret. No secret = no ticket (fail closed: a bare
// number would let anyone make a working QR for any guest).
export function qrToken(id, createdAt) {
  const secret = process.env.RSVP_QR_SECRET;
  if (!secret) throw Object.assign(new Error('RSVP_QR_SECRET is not set'), { status: 500 });
  const sig = createHmac('sha256', secret).update(`${id}|${createdAt}`).digest('base64url').slice(0, 12);
  return `BN2.${id}.${sig}`;
}
