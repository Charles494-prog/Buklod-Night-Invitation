// RSVP form: the wedding photo is shrunk in the browser (long side 2000px, JPEG) and sent with the names
// to /api/rsvp, which keeps it in the database. No separate file storage to set up.
const MAX = 10 * 1024 * 1024; // largest original file a guest may pick
const SEND_MAX = 3.2 * 1024 * 1024; // what we actually send (Vercel bodies are capped at 4.5 MB)

async function shrink(file) {
  let bmp;
  try { bmp = await createImageBitmap(file); } catch { bmp = null; }
  if (!bmp) { // browser cannot decode it (e.g. HEIC outside Safari): send as-is if small enough
    if (file.size > SEND_MAX) throw new Error('PHOTO_FORMAT');
    return { type: file.type || 'image/heic', data: await toB64(file) };
  }
  const scale = Math.min(1, 2000 / Math.max(bmp.width, bmp.height));
  const cv = document.createElement('canvas');
  cv.width = Math.round(bmp.width * scale); cv.height = Math.round(bmp.height * scale);
  const g = cv.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, cv.width, cv.height); g.drawImage(bmp, 0, 0, cv.width, cv.height);
  for (const q of [0.88, 0.8, 0.7, 0.6, 0.5]) {
    const b = await new Promise((r) => cv.toBlob(r, 'image/jpeg', q));
    if (b && b.size <= SEND_MAX) return { type: 'image/jpeg', data: await toB64(b) };
  }
  throw new Error('PHOTO_FORMAT');
}
const toB64 = (b) => new Promise((ok, no) => { const r = new FileReader(); r.onload = () => ok(String(r.result).split(',')[1]); r.onerror = no; r.readAsDataURL(b); });
const DEADLINE = Date.parse('2026-12-03T00:00:00+08:00'); // Wednesday 12:00 midnight, Manila: a reminder only, RSVPs stay open

// after the reminder date the note changes, but guests can still register
function lateNote() {
  if (Date.now() <= DEADLINE) return;
  const d = document.querySelector('.deadline');
  if (d) d.innerHTML = 'Registration / reservation ended on <b>Wednesday, December 2, 2026 at 12:00 midnight</b>, but you may still register.';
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
  const f = form.photo.files[0], box = document.getElementById('picked'), img = document.getElementById('pickedImg'), drop = document.getElementById('drop'), rm = document.getElementById('pickedRemove');
  if (previewUrl) { URL.revokeObjectURL(previewUrl); previewUrl = null; }
  err.textContent = f && f.size > MAX ? TOO_BIG : '';
  if (!f || f.size > MAX) { box.hidden = true; drop.classList.remove('has'); rm.hidden = true; if (f) form.photo.value = ''; return; }
  drop.classList.add('has'); rm.hidden = false;
  previewUrl = URL.createObjectURL(f);
  img.classList.remove('noimg');
  img.onerror = () => img.classList.add('noimg'); // e.g. HEIC cannot be previewed in most browsers
  img.src = previewUrl;
  document.getElementById('pickedName').textContent = `${f.name} · ${(f.size / 1048576).toFixed(1)} MB`;
  box.hidden = false;
}
form.photo.addEventListener('change', showPicked);
document.getElementById('pickedRemove').addEventListener('click', () => { form.photo.value = ''; showPicked(); });

// attending alone (spouse passed away, not INC, or not in this lokal): only one name, no wedding picture
const solo = document.getElementById('solo');
function showSolo() {
  document.querySelectorAll('.pair-only').forEach((el) => { el.hidden = solo.checked; });
  document.querySelectorAll('.solo-only').forEach((el) => { el.hidden = !solo.checked; });
  form.husband.required = form.wife.required = !solo.checked;
  form.solo_name.required = solo.checked;
}
solo.addEventListener('change', showSolo);
showSolo();

form.addEventListener('submit', async (e) => {
  e.preventDefault();
  const isSolo = solo.checked;
  const husband = isSolo ? clean(form.solo_name.value) : clean(form.husband.value), wife = isSolo ? '' : clean(form.wife.value);
  const file = isSolo ? null : form.photo.files[0];
  if (isSolo && husband.length < 2) { err.textContent = 'Please enter your name.'; return; }
  if (!isSolo && (husband.length < 2 || wife.length < 2)) { err.textContent = 'Please enter both names.'; return; }
  if (!form.consent.checked) { err.textContent = 'Please agree to the terms and privacy notice.'; return; }
  if (file && file.size > MAX) { err.textContent = TOO_BIG; return; }
  if (file && file.type && !TYPES.includes(file.type)) { err.textContent = 'Please choose a photo (JPG, PNG, WEBP or HEIC).'; return; }
  if (!isSolo && !file && !(await askNoPhoto())) return;

  err.textContent = '';
  btn.disabled = true;
  try {
    let photo = null;
    if (file) { btn.textContent = 'Preparing picture…'; photo = await shrink(file); }
    btn.textContent = photo ? 'Sending picture…' : 'Sending…';
    const res = await fetch('/api/rsvp', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ husband, wife, photo, solo: isSolo, consent: true }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error || 'Something went wrong. Please try again.');
    form.hidden = true;
    document.getElementById('sentNote').hidden = false;
    const who = isSolo ? husband : `Mr. ${husband} & Mrs. ${wife}`;
    document.getElementById('rsvpDoneText').textContent = data.already
      ? `${who}, you are already on our list. We look forward to celebrating with you.`
      : `${who}, your RSVP is received. We look forward to celebrating with you.`;
    if (data.id) {
      document.getElementById('ticketNo').textContent = '#' + String(data.id).padStart(4, '0');
      document.getElementById('ticket').hidden = false;
    }
    document.getElementById('thanksPhoto').hidden = !data.photo;
    document.getElementById('rsvpDone').showModal();
  } catch (e2) {
    err.textContent = /too large|size/i.test(e2.message) ? TOO_BIG
      : e2.message === 'PHOTO_FORMAT'
        ? 'This picture could not be read on your phone. Please choose a JPG or PNG, or tap "Remove picture" and send it to the person who shared this link or any CFO officer.'
        : (e2.message || 'Something went wrong. Please try again.');
  } finally {
    btn.disabled = false; btn.textContent = 'Yes, I’m going';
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

const thanks = document.getElementById('rsvpDone');
document.getElementById('thanksClose').addEventListener('click', () => thanks.close());
thanks.addEventListener('close', () => { document.querySelector('.card h2').scrollIntoView({ block: 'start' }); });
document.getElementById('showTicket').addEventListener('click', () => thanks.showModal());
