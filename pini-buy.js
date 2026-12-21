/* Ayelet 14.12.26 - the Pini order form (pini.html): price list, coupons and payment, like the other games of the site.
   The order is saved on the shared server (piniOrders). The price list (settings/piniPricing) and the coupons (piniCoupons)
   are set in the admin, "🕵️ פיני הבלש" tab. Payment details come from settings/payment (the same Bit / PayBox as every game). */
import { initializeApp } from './firebase-app.js';
import { getFirestore, doc, getDoc, setDoc, serverTimestamp } from './firebase-firestore.js';
const app = initializeApp({ apiKey: 'AIzaSyD2RqHxKKtaVNQcSfSmvun88noAr6YhFr8', authDomain: 'minyan-540d0.firebaseapp.com', projectId: 'minyan-540d0',
  storageBucket: 'minyan-540d0.firebasestorage.app', messagingSenderId: '564612348806', appId: '1:564612348806:web:091f4f1ebbb9a4fb9f8a07' }, 'pini-buy');
const db = getFirestore(app);
const $ = id => document.getElementById(id);
const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const withTimeout = (p, ms) => Promise.race([p, new Promise((_, rej) => setTimeout(() => rej(Object.assign(new Error('timeout'), { code: 'timeout' })), ms))]);
const israelToday = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Jerusalem' }).format(new Date());
const heDate = s => { const [y, m, d] = s.split('-'); return `${d}/${m}/${y.slice(2)}`; };
const fmtPhone = p => p && p.length === 10 ? p.slice(0, 3) + '-' + p.slice(3) : (p || '');
$('pd').min = israelToday();

/* ---- the price list: base price up to N participants, more per extra participant, a cap (like Hanukkah) ---- */
let PRICING = null;   // null = not loaded yet
const people = () => Math.round(Number($('pq').value) || 0);
function priceFor(n) {
  const p = PRICING; if (!p) return 0;
  if (n <= p.baseUpTo || !p.perExtra) return p.basePrice;
  const v = p.basePrice + (n - p.baseUpTo) * p.perExtra;
  return p.cap > 0 ? Math.min(p.cap, v) : v;
}
let percent = 0, couponCode = '';
const total = () => Math.round(priceFor(Math.max(people(), 3)) * (100 - percent) / 100);
function showPrice() {
  const p = PRICING;
  if (!p) { $('pprice').textContent = 'המחיר יופיע כאן בעוד רגע…'; return; }
  $('pprice').innerHTML = `💰 <b>${p.basePrice} ₪</b> למשחק עד ${p.baseUpTo} משתתפים`
    + (p.perExtra ? ` · כל משתתף נוסף ${p.perExtra} ₪` : '') + (p.perExtra && p.cap ? ` · ולא יותר מ־${p.cap} ₪` : '');
  const n = people();
  const full = priceFor(Math.max(n, 3));
  $('ptot').innerHTML = !n ? '' : percent >= 100 ? `לתשלום: <b>0 ₪</b>, בחינם! 🎁 <s>${full} ₪</s>`
    : percent ? `לתשלום: <b>${total()} ₪</b> <s>${full} ₪</s> (${percent}% הנחה)` : `לתשלום: <b>${full} ₪</b> (${n} משתתפים)`;
}
const setPricing = d => { if (d && Number(d.basePrice) > 0) { PRICING = { basePrice: Math.round(+d.basePrice), baseUpTo: Math.round(+d.baseUpTo) || 20, perExtra: Math.round(+d.perExtra) || 0, cap: Math.round(+d.cap) || 0 }; return true; } return false; };
/* Pini's own price list; until Ayelet saves one in the admin - the price list of the Hanukkah game */
(async () => {
  try { const s = await withTimeout(getDoc(doc(db, 'settings', 'piniPricing')), 10000); if (s.exists() && setPricing(s.data())) return showPrice(); } catch (e) { console.warn('price', e); }
  try { const s = await withTimeout(getDoc(doc(db, 'settings', 'pricing')), 10000); if (s.exists()) setPricing(s.data()); } catch (e) { console.warn('price', e); }
  if (!PRICING) setPricing({ basePrice: 210, baseUpTo: 20, perExtra: 10, cap: 320 });
  showPrice();
})();
$('pq').oninput = showPrice;
showPrice();

/* ---- coupons: like the other games - also with spaces / hidden marks / a Hebrew keyboard ---- */
const norm = s => String(s || '').trim().toUpperCase();
const HEB = { 'ק': 'E', 'ר': 'R', 'א': 'T', 'ט': 'Y', 'ו': 'U', 'ן': 'I', 'ם': 'O', 'פ': 'P', 'ש': 'A', 'ד': 'S', 'ג': 'D', 'כ': 'F', 'ע': 'G', 'י': 'H', 'ח': 'J', 'ל': 'K', 'ך': 'L', 'ף': ';', 'ז': 'Z', 'ס': 'X', 'ב': 'C', 'ה': 'V', 'נ': 'B', 'מ': 'N', 'צ': 'M', 'ת': ',', 'ץ': '.' };
const variants = s => {
  const raw = norm(s), clean = norm(String(s || '').normalize('NFKC').replace(/[\s​-‏‪-‮⁦-⁩﻿]/g, ''));
  return [...new Set([raw, clean, [...clean].map(ch => HEB[ch] || ch).join('')])].filter(Boolean);
};
const sha = async s => [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(norm(s))))].map(b => b.toString(16).padStart(2, '0')).join('');
async function applyCoupon() {
  const typed = $('pc').value;
  if (!norm(typed)) { $('pcmsg').textContent = 'כתבו קוד קופון ואז לחצו "הפעלת הקופון"'; return false; }
  $('pcmsg').textContent = 'בודקים…';
  let found = null, err = false;
  for (const v of variants(typed)) {
    try { const s = await withTimeout(getDoc(doc(db, 'piniCoupons', await sha(v))), 12000); if (s.exists() && s.data().active) { found = { code: v, ...s.data() }; break; } }
    catch (e) { console.warn(e); err = true; }
  }
  if (found) {
    percent = Math.min(100, Number(found.percent) || 0); couponCode = found.code;
    $('pcmsg').textContent = percent >= 100 ? '🎁 הקופון הופעל: המשחק בחינם!' : `🎉 הקופון הופעל! ${percent}% הנחה`;
  } else {
    percent = 0; couponCode = '';
    $('pcmsg').textContent = err ? 'לא הצלחנו לבדוק את הקופון. כנראה האינטרנט איטי או מסונן. נסו שוב בעוד רגע, או כתבו לנו 😊' : 'הקוד לא תקף. בדקו שהוא כתוב בדיוק כמו שקיבלתם.';
  }
  showPrice(); return !!found;
}
$('pcb').onclick = applyCoupon;
$('pc').oninput = () => { if (percent) { percent = 0; couponCode = ''; $('pcmsg').textContent = ''; showPrice(); } };
/* a gift / coupon link (?cp=CODE) - the code is already in the form */
const cpFromLink = new URLSearchParams(location.search).get('cp');
if (cpFromLink) { $('pc').value = cpFromLink.slice(0, 30); applyCoupon(); }

/* ---- Ayelet 21.12.26 - the game is abroad (like Hanukkah): shiftHours = how many hours the place is behind Israel
   (positive, e.g. Brazil) or ahead (negative, e.g. Australia). The phone knows its own clock, so it is found by itself;
   the list fixes it (ordering from Israel for a game abroad). 0 = Israel = nothing is sent. ---- */
const israelOffsetMs = t => { const p = new Intl.DateTimeFormat('en-US', { timeZone: 'Asia/Jerusalem', hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' }).formatToParts(t).reduce((a, x) => (a[x.type] = x.value, a), {}); return Date.UTC(+p.year, p.month - 1, +p.day, +p.hour, +p.minute) - Math.floor(t.getTime() / 60000) * 60000; };
function abroadDetect() {
  const ds = /^\d{4}-\d\d-\d\d$/.test($('pd').value) ? $('pd').value : israelToday();
  const t = new Date(ds + 'T12:00:00');
  return Math.max(-12, Math.min(12, Math.round((israelOffsetMs(t) + t.getTimezoneOffset() * 60000) / 3600000)));
}
const abroadLabel = s => s > 0 ? `${s} שעות אחרי ישראל` : s < 0 ? `${-s} שעות לפני ישראל` : 'אותה שעה כמו בישראל';
function abroadShiftNow() { if (!$('pab').checked) return 0; const n = parseInt($('pabShift').value, 10); return n >= -12 && n <= 12 ? n : 0; }
function abroadShow(picked) {
  const on = $('pab').checked; $('pabBox').hidden = !on; if (!on) return;
  const sel = $('pabShift');
  if (!sel.options.length) { let h = ''; for (let s = 12; s >= -12; s--) h += `<option value="${s}">${abroadLabel(s)}</option>`; sel.innerHTML = h; }
  if (!picked) sel.value = String(abroadDetect());
  const s = abroadShiftNow();
  $('pabMsg').innerHTML = s ? `✓ ${picked ? '' : 'זיהינו מהטלפון: '}השעון במקום המשחק <b>${abroadLabel(s)}</b>. המשחק ייפתח מ־6:00 בבוקר עד 1:00 בלילה <b>לפי השעון אצלכם</b>.`
    : 'השעון כאן כמו בישראל. אם המשחק בחו״ל, בחרו למטה את ההפרש משעון ישראל במקום המשחק.';
}
$('pab').onchange = () => abroadShow(false);
$('pabShift').onchange = () => abroadShow(true);
$('pd').addEventListener('change', () => { if ($('pab').checked) abroadShow(false); });

/* ---- sending: the same id on every try - a second click never makes a second order ---- */
let pending = null;
$('psend').onclick = async () => {
  const d = $('pd').value, ev = $('pe').value, aud = $('pau') ? $('pau').value : 'religious', miss = $('pm').value.trim(), nm = $('pn').value.trim(), em = $('pa').value.trim().toLowerCase(), notes = $('px').value.trim(), n = people();
  let ph = $('pp').value.replace(/\D/g, ''); if (ph.startsWith('972')) ph = '0' + ph.slice(3);
  const err = s => { $('perr').textContent = s; };
  if (!d) return err('צריך לבחור את תאריך האירוע');
  if (d < israelToday()) return err('התאריך כבר עבר. בחרו תאריך מהיום והלאה');
  if (!ev) return err('צריך לבחור את סוג האירוע');
  if (!aud) return err('צריך לבחור דתי/חרדי או חילוני');
  if (miss.length < 2) return err('צריך לכתוב את השם של הדמות המרכזית');
  if (nm.length < 2) return err('צריך לכתוב את שם המזמין/ה');
  if (!/^0\d{8,9}$/.test(ph)) return err('מספר הטלפון לא תקין. לדוגמה: 050-1234567');
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(em)) return err('האימייל לא נראה תקין');
  if (!(n >= 3 && n <= 300)) return err('צריך לכתוב כמה משתתפים בערך (מינימום 3, עד 300)');   // 21.12.26 Ayelet: no real minimum, the main thing is 3 groups
  if (!PRICING) return err('המחיר עוד נטען. חכו רגע ולחצו שוב');
  if (norm($('pc').value) && !percent && !(await applyCoupon())) return err('קוד הקופון לא תקף. תקנו אותו או מחקו אותו, ואז שלחו שוב.');
  err('');
  if (!pending) { const r = new Uint32Array(1); crypto.getRandomValues(r); pending = { id: 'p' + Date.now().toString(36) + Math.random().toString(36).slice(2, 8), code: String(100000 + r[0] % 900000), tried: false }; }
  const order = { code: pending.code, buyerName: nm.slice(0, 60), email: em, phone: ph, gameDate: d, eventType: ev, audience: aud === 'secular' ? 'secular' : 'religious', missingName: miss.slice(0, 40),
    participants: n, total: total(), source: 'pini.html', status: 'pending', createdAt: serverTimestamp() };
  if (couponCode) order.coupon = couponCode.slice(0, 30);
  if (notes) order.notes = notes.slice(0, 300);
  const abShift = abroadShiftNow(); if (abShift) order.shiftHours = abShift;   // 21.12.26 a game abroad
  $('psend').disabled = true; $('psend').textContent = 'שולחים… ⏳';
  try { await withTimeout(setDoc(doc(db, 'piniOrders', pending.id), order), 15000); }
  catch (e) {
    console.warn(e);
    // an earlier try was saved (only the answer got stuck) - the server refuses a second save, so the order is already in
    if (!(pending.tried && e.code === 'permission-denied')) {
      pending.tried = true; $('psend').disabled = false; $('psend').textContent = '🕵️ שליחת ההזמנה';
      return err('לא הצלחנו לוודא שההזמנה נשלחה. אולי האינטרנט איטי או מסונן. לחצו שוב, זה לא ייצור הזמנה כפולה.');
    }
  }
  const o = { ...order, id: pending.id }; pending = null;
  showPay(o);
};
/* after the order: how to pay (the same Bit / PayBox as the other games) */
async function showPay(o) {
  let bitPhone = '', bitLink = '';
  try { const s = await withTimeout(getDoc(doc(db, 'settings', 'payment')), 10000); if (s.exists()) { bitPhone = s.data().bitPhone || ''; bitLink = /^https:\/\//.test(s.data().bitLink || '') ? s.data().bitLink : ''; } } catch (e) { console.warn(e); }
  const t = o.total.toLocaleString('he-IL');
  const head = `<h3>✅ ההזמנה נקלטה! מספר הזמנה: ${esc(o.code)}</h3>
    <p>שריינו לכם את <b>${heDate(o.gameDate)}</b> (${esc(o.eventType)}). פיני כבר מתחיל לחפש את ${esc(o.missingName)} 🕵️</p>`
    + (o.shiftHours ? `<p>🌍 המשחק בחו״ל (${abroadLabel(o.shiftHours)}): הוא ייפתח מ־6:00 בבוקר עד 1:00 בלילה לפי השעון אצלכם.</p>` : '');
  let pay;
  if (!o.total) pay = '<p><b>אין צורך לשלם</b> 🎁</p>';
  else {
    const opt1 = bitLink ? `<div class="opt"><b>${bitPhone ? 'אפשרות 1: ' : ''}בקישור (פייבוקס)</b><p><a class="btn" href="${esc(bitLink)}" target="_blank" rel="noopener">💳 לתשלום: ${t} ₪</a></p></div>` : '';
    const opt2 = bitPhone ? `<div class="opt"><b>${bitLink ? 'אפשרות 2: ' : ''}בביט</b><p>פותחים את אפליקציית ביט ומעבירים <b>${t} ₪</b> למספר <b dir="ltr">${esc(fmtPhone(bitPhone))}</b> <button class="copy" type="button" data-copy="${esc(bitPhone)}">העתקת המספר</button></p></div>` : '';
    pay = `<p>נשאר רק לשלם <b>${t} ₪</b>:</p>${opt1 || opt2 ? opt1 + opt2 : '<p>פרטי התשלום יישלחו אליכם בוואטסאפ.</p>'}<p>בהערה לתשלום כותבים: <b>הזמנה ${esc(o.code)}</b></p>`;
  }
  $('orderDone').innerHTML = head + pay
    + `<p>המשחק בהרצה. <b>נחזור אליכם בוואטסאפ</b> למספר <b dir="ltr">${esc(fmtPhone(o.phone))}</b> עם כל הפרטים לפני האירוע.</p>
    <a class="wa" href="https://wa.me/972548920993?text=${encodeURIComponent('היי, שלחתי הזמנה למשחק פיני הבלש (הזמנה ' + o.code + ')')}" target="_blank" rel="noopener">💬 לכתוב לנו עכשיו</a>`;
  $('orderDone').querySelectorAll('[data-copy]').forEach(b => b.onclick = () => { navigator.clipboard && navigator.clipboard.writeText(b.dataset.copy); b.textContent = 'הועתק ✓'; });
  $('orderForm').hidden = true; $('orderDone').hidden = false; $('buy').scrollIntoView({ behavior: 'smooth', block: 'start' });
}
