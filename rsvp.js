// RSVP form: optional wedding photo goes straight from the phone to Vercel Blob (so a full 5 MB works),
// then the names (+ photo link) are saved through /api/rsvp.
import { upload } from 'https://esm.sh/@vercel/blob@0.27.3/client';

const MAX = 10 * 1024 * 1024; // keep in sync with api/upload.js
const DEADLINE = Date.parse('2026-12-02T21:00:00+08:00'); // Wednesday 9:00 PM, Manila: a reminder only, RSVPs stay open

// after the reminder date the note changes, but guests can still register
function lateNote() {
  if (Date.now() <= DEADLINE) return;
  const d = document.querySelector('.deadline');
  if (d) d.innerHTML = 'The RSVP period ended on <b>Wednesday, December 2, 2026 at 9:00 PM</b>, but you may still register.';
}

// guests without a picture are reminded to send it, and may continue
const dlg = document.getElementById('noPhoto');
function askNoPhoto() {
  return new Promise((resolve) => {
    const done = (v) => { dlg.close(); resolve(v); };
    document.getElementById('addPhoto').onclick = () => { done(false); form.photo.click(); };
    document.getElementById('skipPhoto').onclick = () => done(true);
    dlg.oncancel = (e) => { e.preventDefault(); done(false); };
    dlg.showModal();
  });
}
const TYPES = ['image/jpeg', 'image/png', 'image/webp', 'image/heic', 'image/heif'];
const form = document.getElementById('rsvp');
const err = document.getElementById('rsvpErr');
const btn = document.getElementById('rsvpBtn');
const TOO_BIG = 'Your picture is larger than 10 MB. Please send it directly to the person who shared this link with you, or to any CFO officer in charge of the event. You can still send your RSVP without a picture.';

const clean = (v) => v.replace(/\s+/g, ' ').trim();
lateNote();

// show a clear preview once a picture is chosen
let previewUrl = null;
function showPicked() {
  const f = form.photo.files[0], box = document.getElementById('picked'), img = document.getElementById('pickedImg');
  if (previewUrl) { URL.revokeObjectURL(previewUrl); previewUrl = null; }
  err.textContent = f && f.size > MAX ? TOO_BIG : '';
  if (!f || f.size > MAX) { box.hidden = true; if (f) form.photo.value = ''; return; }
  previewUrl = URL.createObjectURL(f);
  img.classList.remove('noimg');
  img.onerror = () => img.classList.add('noimg'); // e.g. HEIC cannot be previewed in most browsers
  img.src = previewUrl;
  document.getElementById('pickedName').textContent = `${f.name} · ${(f.size / 1048576).toFixed(1)} MB`;
  box.hidden = false;
}
form.photo.addEventListener('change', showPicked);
document.getElementById('pickedRemove').addEventListener('click', () => { form.photo.value = ''; showPicked(); });

form.addEventListener('submit', async (e) => {
  e.preventDefault();
  const husband = clean(form.husband.value), wife = clean(form.wife.value);
  const file = form.photo.files[0];
  if (husband.length < 2 || wife.length < 2) { err.textContent = 'Please enter both names.'; return; }
  if (!form.consent.checked) { err.textContent = 'Please agree to the terms and privacy notice.'; return; }
  if (file && file.size > MAX) { err.textContent = TOO_BIG; return; }
  if (file && file.type && !TYPES.includes(file.type)) { err.textContent = 'Please choose a photo (JPG, PNG, WEBP or HEIC).'; return; }
  if (!file && !(await askNoPhoto())) return;

  err.textContent = '';
  btn.disabled = true;
  try {
    let photoUrl = null;
    if (file) {
      btn.textContent = 'Uploading picture…';
      const ext = (file.name.split('.').pop() || 'jpg').toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 5) || 'jpg';
      const blob = await upload(`wedding-photos/photo.${ext}`, file, { access: 'public', handleUploadUrl: '/api/upload' });
      photoUrl = blob.url;
    }
    btn.textContent = 'Sending…';
    const res = await fetch('/api/rsvp', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ husband, wife, photoUrl, consent: true }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error || 'Something went wrong. Please try again.');
    form.hidden = true;
    document.getElementById('rsvpDoneText').textContent = data.already
      ? `Mr. ${husband} & Mrs. ${wife}, you are already on our list. We look forward to celebrating with you.`
      : `Mr. ${husband} & Mrs. ${wife}, your RSVP is received. We look forward to celebrating with you.`;
    if (data.id) {
      document.getElementById('ticketNo').textContent = '#' + String(data.id).padStart(4, '0');
      document.getElementById('ticket').hidden = false;
    }
    document.getElementById('rsvpDone').hidden = false;
    document.querySelector('.card').scrollIntoView({ behavior: 'smooth', block: 'start' });
  } catch (e2) {
    err.textContent = /too large|size/i.test(e2.message) ? TOO_BIG
      : /client token|blob/i.test(e2.message)
        ? 'We could not upload your picture right now. Tap "Remove picture" to send your RSVP without it, then send the picture to the person who shared this link or any CFO officer.'
        : (e2.message || 'Something went wrong. Please try again.');
  } finally {
    btn.disabled = false; btn.textContent = 'Send RSVP';
  }
});

// live countdown to the RSVP reminder date (hidden once it passes; RSVPs stay open)
function tick() {
  const box = document.getElementById('countdown');
  const diff = DEADLINE - Date.now();
  if (diff <= 0) { box.classList.add('ended'); lateNote(); return; }
  let t = Math.floor(diff / 1000);
  const d = Math.floor(t / 86400); t -= d * 86400;
  const h = Math.floor(t / 3600); t -= h * 3600;
  const m = Math.floor(t / 60), sec = t - m * 60;
  const pad = (n) => String(n).padStart(2, '0');
  document.getElementById('cd-d').textContent = d;
  document.getElementById('cd-h').textContent = pad(h);
  document.getElementById('cd-m').textContent = pad(m);
  document.getElementById('cd-s').textContent = pad(sec);
}
tick();
setInterval(tick, 1000);
