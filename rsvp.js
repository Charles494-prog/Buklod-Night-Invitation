import qrcode from './vendor/qrcode.js';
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
document.querySelectorAll('input[name=who]').forEach((r) => r.addEventListener('change', () => { solo.checked = form.who.value === 'solo'; err.textContent = ''; showSolo(); }));
form.addEventListener('change', (e) => { if (e.target.name === 'consent' && e.target.checked) err.textContent = ''; });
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
      ? `${who}, you are already on our list. Please use the check-in ticket you saved when you first registered (or tell the staff your names at the entrance). We look forward to celebrating with you.`
      : `${who}, your RSVP is received. We look forward to celebrating with you.`;
    if (data.id) {
      const t = { id: data.id, qr: data.qr || String(data.id), who };
      lastTicket = t;
      showTicketData(t);
    }
    document.getElementById('thanksPhoto').hidden = !data.photo;
    // already registered: the server does not hand the ticket out again (names alone are not proof)
    if (data.already) { document.getElementById('ticket').hidden = true; current = null; thanks.dataset.ready = '1'; }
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
document.getElementById('showTicket').addEventListener('click', () => {
  if (!thanks.dataset.ready) {
    const t = loadTicket();
    if (t) { document.getElementById('rsvpDoneText').textContent = `${t.who}, we look forward to celebrating with you.`; showTicketData(t); }
  }
  thanks.showModal();
});


// ---- check-in QR code + RSVP number (the QR holds a signed code made by the server) ----
const TICKET_KEY = 'buklod-rsvp-ticket';
// kept in memory only: reloading the page starts a fresh form and remembers nothing
let lastTicket = null;
try { localStorage.removeItem(TICKET_KEY); } catch { /* ignore */ } // forget tickets saved by older versions
function loadTicket() { return lastTicket; }
const ticketNo = (id) => '#' + String(id).padStart(4, '0');
let current = null;

// draw the QR as dark squares on a canvas; scale = pixels per module, quiet zone of 4 modules
function qrCanvas(text, scale) {
  const q = qrcode(0, 'M'); q.addData(text); q.make();
  const n = q.getModuleCount(), size = (n + 8) * scale;
  const cv = document.createElement('canvas'); cv.width = cv.height = size;
  const g = cv.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, size, size); g.fillStyle = '#000';
  for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) if (q.isDark(r, c)) g.fillRect((c + 4) * scale, (r + 4) * scale, scale, scale);
  return cv;
}

function showTicketData(t) {
  current = t;
  const box = document.getElementById('ticketQr');
  box.replaceChildren(qrCanvas(t.qr, 8));
  box.setAttribute('aria-label', `Check-in QR code for RSVP number ${ticketNo(t.id)}`);
  document.getElementById('ticketNo').textContent = ticketNo(t.id);
  document.getElementById('saveQrMsg').textContent = '';
  document.getElementById('ticket').hidden = false;
  thanks.dataset.ready = '1';
}

// a keepsake JPEG: title, names, QR, number
function ticketJpeg(t) {
  const W = 1080, H = 1500, cv = document.createElement('canvas'); cv.width = W; cv.height = H;
  const g = cv.getContext('2d');
  g.fillStyle = '#14101c'; g.fillRect(0, 0, W, H);
  g.strokeStyle = '#d8b25a'; g.lineWidth = 4; g.strokeRect(40, 40, W - 80, H - 80);
  g.lineWidth = 1.5; g.strokeRect(58, 58, W - 116, H - 116);
  g.textAlign = 'center'; g.fillStyle = '#f2d68c';
  g.font = '600 96px "Cormorant Garamond", Georgia, serif'; g.fillText('Buklod Night', W / 2, 200);
  g.fillStyle = '#e9e1d2'; g.font = '36px "Cormorant Garamond", Georgia, serif';
  g.fillText('Friday, December 4, 2026 · 7:00 PM · Garden Mirror', W / 2, 260);
  g.font = 'italic 46px "Cormorant Garamond", Georgia, serif';
  // shrink long names to fit
  let fs = 46; while (fs > 26 && g.measureText(t.who).width > W - 180) { fs -= 2; g.font = `italic ${fs}px "Cormorant Garamond", Georgia, serif`; }
  g.fillText(t.who, W / 2, 350);
  const qr = qrCanvas(t.qr, 1), px = Math.floor(640 / qr.width) * qr.width || 640, x = (W - px) / 2;
  g.fillStyle = '#fff'; g.fillRect(x - 20, 410, px + 40, px + 40);
  g.imageSmoothingEnabled = false; g.drawImage(qr, x, 430, px, px);
  const y = 430 + px + 20;
  g.fillStyle = '#c9bfae'; g.font = '30px "Cormorant Garamond", Georgia, serif'; g.fillText('YOUR RSVP NUMBER', W / 2, y + 70);
  g.fillStyle = '#f2d68c'; g.font = '600 120px "Cormorant Garamond", Georgia, serif'; g.fillText(ticketNo(t.id), W / 2, y + 190);
  g.fillStyle = '#e9e1d2'; g.font = 'italic 34px "Cormorant Garamond", Georgia, serif'; g.fillText('Show either one to the staff at the entrance.', W / 2, Math.min(H - 90, y + 260));
  return new Promise((r) => cv.toBlob(r, 'image/jpeg', 0.92));
}

document.getElementById('saveQr').addEventListener('click', async () => {
  const msg = document.getElementById('saveQrMsg'), b = document.getElementById('saveQr');
  if (!current) return;
  b.disabled = true; msg.textContent = 'Preparing image…';
  try {
    const blob = await ticketJpeg(current);
    if (!blob) throw new Error('no image');
    const name = `buklod-night-rsvp-${String(current.id).padStart(4, '0')}.jpg`;
    const file = new File([blob], name, { type: 'image/jpeg' });
    const iOS = /iP(hone|ad|od)/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
    if (iOS && navigator.canShare && navigator.canShare({ files: [file] })) {
      // iPhone: the share sheet has "Save Image" to put it in Photos
      try { await navigator.share({ files: [file], title: 'Buklod Night RSVP' }); msg.textContent = 'Choose "Save Image" to keep it in Photos.'; return; } catch (e) { if (e.name === 'AbortError') { msg.textContent = ''; return; } }
    }
    const url = URL.createObjectURL(blob);
    if (iOS) {
      // fallback: open the picture; press and hold it, then "Save to Photos"
      window.open(url, '_blank') || (location.href = url);
      msg.textContent = 'Press and hold the picture, then tap "Save to Photos".';
    } else {
      const a = document.createElement('a'); a.href = url; a.download = name; document.body.append(a); a.click(); a.remove();
      msg.textContent = 'Saved to your downloads.';
    }
    setTimeout(() => URL.revokeObjectURL(url), 60000);
  } catch {
    msg.textContent = 'Could not make the image. Please take a screenshot instead.';
  } finally { b.disabled = false; }
});



