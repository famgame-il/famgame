/* Ayelet 06.12.26 - the admin of the Sheva Brachot game ("טיפים לזוג הצעיר") inside the family game's admin screen.
   Loaded by work.html (import('./sheva-admin.js')) only after the admin logged in. Its own collections only
   (shevaOrders / shevaGames / shevaCodes / shevaCoupons / settings/shevaSecret) - nothing of the family game is touched.
   Every action only writes a small request on the order (approveReq / cancelReq / ...) - the server (sheva.js) does the work, once. */
import { getApp } from './firebase-app.js';
import { getAuth } from './firebase-auth.js';
import { getFirestore, collection, query, where, getDocs, getDoc, doc, setDoc, updateDoc, deleteDoc, onSnapshot, orderBy, limit, serverTimestamp, getCountFromServer } from './firebase-firestore.js';

const app = getApp(), db = getFirestore(app), auth = getAuth(app);
const PRICE = 250;   // Ayelet 10.12.26 - was 200
const box = () => document.getElementById('shevaAdmin');
const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const norm = s => String(s || '').trim().toUpperCase();
const sha = async s => [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(norm(s))))].map(b => b.toString(16).padStart(2, '0')).join('');
const today = () => new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Jerusalem' });
const dateHe = d => { const m = /^(\d{4})-(\d\d)-(\d\d)$/.exec(d || ''); return m ? `${+m[3]}.${+m[2]}.${m[1].slice(2)}` : esc(d || ''); };
const when = t => t && t.toDate ? t.toDate().toLocaleString('he-IL', { timeZone: 'Asia/Jerusalem', day: 'numeric', month: 'numeric', hour: '2-digit', minute: '2-digit' }) : 'עכשיו';
const isTest = o => !!o.test || o.buyerName === 'משחק בדיקה';
const page = f => new URL(f, location.href).href.replace(/[?#].*$/, '');
const phoneUrl = c => `${page('sheva-play.html')}?c=${c}`;
const screenUrl = (c, k) => `${page('sheva-screen.html')}?c=${c}&k=${k}`;
const STATUS = { pending: '⏳ ממתינה לתשלום', paid: '✅ שולמה', cancelled: '✖️ בוטלה' };
const PHASE = { lobby: 'מחכים למשתתפים', countdown: 'מתחילים', intro: 'סרטון החתן', write: 'כותבים טיפ', switch: 'עוברים לכוכבים', rate: 'מדרגים', reveal: 'חושפים', results: 'תוצאות', final: 'הסתיים' };

let orders = [], filter = 'pending', games = {}, unsub = null, liveTimer = null, coupons = [], price = PRICE;

/* ---------- the frame ---------- */
function mount() {
  const b = box(); if (!b) return false;
  b.innerHTML = `<style>
    #shevaAdmin .sv-row{border:1px solid #e3e6ee;border-radius:12px;padding:10px 12px;margin:8px 0;background:#fff}
    #shevaAdmin .sv-row.paid{border-color:#9bd3a8}#shevaAdmin .sv-row.cancelled{opacity:.6}
    #shevaAdmin .sv-head{display:flex;flex-wrap:wrap;gap:6px 14px;align-items:baseline}
    #shevaAdmin .sv-links{background:#f6f8ff;border-radius:10px;padding:8px 10px;margin-top:8px;word-break:break-all}
    #shevaAdmin .sv-tab{border:1px solid #c9cfe0;background:#fff;border-radius:20px;padding:4px 12px;margin:2px;cursor:pointer;font:inherit}
    #shevaAdmin .sv-tab.on{background:#1f2a4a;color:#fff;border-color:#1f2a4a}
    #shevaAdmin .sv-cp{display:flex;flex-wrap:wrap;gap:8px;align-items:center;margin:6px 0}
  </style>
  <div class="info"><h3>💍 שבע ברכות — "טיפים לזוג הצעיר"</h3>
    <p class="smallnote">המשחק של שבע ברכות: הזמנות, משחקים היום, קופונים ומשחק בדיקה. המחיר: <b class="svPriceNow">${PRICE}</b> ₪. "התשלום התקבל" — המשחק מוקם, ואז הכפתור הירוק "💬 שליחת הקוד והקישורים ללקוח בוואטסאפ" שולח את הקישור לכל המשתתפים, הקישור למקרן ובדיקת הטלפון.</p>
    <div id="svLive"><p class="smallnote">טוענים משחקים של היום…</p></div>
    <div id="svSum" class="smallnote"></div><div id="svTabs"></div><div id="svList"><p class="smallnote">טוענים הזמנות…</p></div>
    <details class="admin-sec"><summary>🧪 משחק בדיקה לשבע ברכות (חינם)</summary>
      <p class="smallnote">משחק אמיתי להיום, בלי תשלום ובלי מיילים ללקוח. משחקי בדיקה ישנים של שבע ברכות נמחקים קודם. פותחים את המקרן במחשב, ומכמה טלפונים נכנסים ל־getfamgame.com ← ”אני רוצה לשחק” ← הקוד.</p>
      <button class="game-btn" type="button" id="svTestBtn">💍🧪 משחק בדיקה לשבע ברכות</button><div id="svTestOut" role="status"></div></details>
    <details class="admin-sec"><summary>💰 מחיר המשחק של שבע ברכות</summary>
      <p class="smallnote">כמה עולה משחק אחד. דף ההזמנה מראה את המחיר הזה, והקופונים מורידים ממנו אחוזים. עכשיו: <b class="svPriceNow">${PRICE}</b> ₪.</p>
      <div class="sv-cp"><label><input id="svPrice" type="number" min="1" max="10000" value="${PRICE}" style="width:100px"> ₪</label><button class="game-btn" type="button" id="svPriceSave">שמירה</button></div>
      <p id="svPriceMsg" class="smallnote" role="status"></p></details>
    <details class="admin-sec"><summary>🎁 שובר מתנה לשבע ברכות</summary>
      <p class="smallnote">שובר = קוד שנותן את המשחק בחינם, להזמנה אחת. כותבים למי (לא חובה) ומספר טלפון, לוחצים "יצירת שובר", ואז "💬 שליחה בוואטסאפ". אחרי שהשובר נוצל הוא מפסיק לעבוד לבד.</p>
      <div class="sv-cp"><input id="svGiftTo" placeholder="למי (למשל: משפחת כהן)" maxlength="40" style="width:190px"><input id="svGiftPh" type="tel" dir="ltr" placeholder="05X-XXXXXXX" style="width:140px"><button class="game-btn" type="button" id="svGiftMake">🎁 יצירת שובר</button></div>
      <p id="svGiftMsg" class="smallnote" role="status"></p><div id="svGifts"></div></details>
    <details class="admin-sec"><summary>🎟️ קופונים של שבע ברכות</summary>
      <p class="smallnote">קופונים רק למשחק שבע ברכות (נפרדים מהקופונים של משחק המשפחה). 100% = בחינם, ההזמנה מאושרת לבד.</p>
      <div id="svCp"></div><div class="order-actions"><button class="game-btn" type="button" id="svCpAdd">➕ קופון חדש</button><button class="game-btn" type="button" id="svCpSave">שמירה</button></div><p id="svCpMsg" class="smallnote" role="status"></p></details>
  </div>`;
  b.querySelector('#svTestBtn').onclick = e => testGame(e.target);
  b.querySelector('#svCpAdd').onclick = () => { coupons.push({ code: '', percent: 10, active: true }); drawCoupons(); };
  b.querySelector('#svCpSave').onclick = saveCoupons;
  b.querySelector('#svPriceSave').onclick = savePrice;
  b.querySelector('#svGiftMake').onclick = makeGift;
  b.addEventListener('click', onClick);
  return true;
}

/* ---------- orders (live) ---------- */
function listen() {
  if (unsub) unsub();
  unsub = onSnapshot(query(collection(db, 'shevaOrders'), orderBy('createdAt', 'desc'), limit(300)), async snap => {
    orders = snap.docs.map(d => ({ id: d.id, ...d.data() }));
    const need = orders.filter(o => o.status === 'paid' && o.gameId && !games[o.gameId]);
    await Promise.all(need.map(async o => { try { const g = await getDoc(doc(db, 'shevaGames', o.gameId)); if (g.exists()) games[o.gameId] = g.data(); } catch (e) { console.warn('sheva game', e); } }));
    draw();
  }, err => { console.warn(err); const l = document.getElementById('svList'); if (l) l.innerHTML = '<p class="warn">לא הצלחנו לטעון את הזמנות שבע ברכות. רענני את הדף. אם זה חוזר — כנראה כללי האבטחה החדשים עוד לא פורסמו.</p>'; });
}
function draw() {
  const real = orders.filter(o => !isTest(o)), tests = orders.filter(isTest);
  const n = s => real.filter(o => o.status === s).length;
  const income = real.filter(o => o.status === 'paid').reduce((a, o) => a + (Number(o.amountPaid) || 0), 0);
  /* (10.12.26) the admin has tabs now - the Sheva tab shows how many orders wait for payment */
  const badge = document.getElementById('admTabSvN'); if (badge) badge.textContent = n('pending') || '';
  document.getElementById('svSum').innerHTML = `⏳ ממתינות: <b>${n('pending')}</b> · ✅ שולמו: <b>${n('paid')}</b> · 💰 הכנסות: <b>${income.toLocaleString('he-IL')} ₪</b>`;
  const tabs = [['pending', 'ממתינות'], ['paid', 'שולמו'], ['cancelled', 'בוטלו'], ['test', `בדיקה (${tests.length})`]];
  document.getElementById('svTabs').innerHTML = tabs.map(([k, t]) => `<button type="button" class="sv-tab${filter === k ? ' on' : ''}" data-sv="tab" data-k="${k}">${t}</button>`).join('');
  const list = filter === 'test' ? tests : real.filter(o => o.status === filter);
  document.getElementById('svList').innerHTML = list.length ? list.map(row).join('') : '<p class="smallnote">אין כאן הזמנות.</p>';
}
function row(o) {
  const amount = o.status === 'paid' && o.amountPaid != null ? o.amountPaid : o.total;
  const g = o.gameId && games[o.gameId];
  const mail = o.status === 'paid' && !isTest(o) ? (o.credEmailOk ? '📧 הקוד נשלח במייל' : o.credEmailWhy ? `<span class="warn">📧 המייל עם הקוד לא נשלח (${esc(o.credEmailWhy)})</span>` : '📧 שולחים…')
    : o.status === 'pending' && !isTest(o) ? (o.orderEmailOk ? '📧 "ההזמנה נקלטה" נשלח' : o.orderEmailWhy ? `<span class="warn">📧 לא נשלח (${esc(o.orderEmailWhy)})</span>` : '') : '';
  const btn = (act, t, cls = 'game-btn') => `<button type="button" class="${cls}" data-sv="${act}" data-id="${esc(o.id)}">${t}</button>`;
  const acts = [];
  if (o.status === 'pending') acts.push(btn('approve', isTest(o) ? '▶️ הכנת המשחק' : '✅ התשלום התקבל'));
  if (o.status === 'paid' && !isTest(o)) acts.push(btn('resend', '📧 שליחת הקוד שוב'));
  if (o.status !== 'cancelled' && !isTest(o)) acts.push(btn('date', '📅 שינוי תאריך'));
  if (o.status === 'paid' && o.gameId && !o.dataDeletedAt && !isTest(o)) acts.push(btn('wipe', '🧹 מחיקת השמות והתשובות'));
  if (o.status !== 'cancelled' && !isTest(o)) acts.push(btn('cancel', '✖️ ביטול'));
  if (o.status !== 'paid' || isTest(o)) acts.push(btn('delete', '🗑️ מחיקה'));
  // (10.12.26, Ayelet: "only WhatsApp, the emails don't work") - after payment this green button sends the code and the links
  const ready = o.status === 'paid' && g && g.joinCode;
  if (o.phone && !isTest(o)) acts.push(`<a class="game-btn" style="text-decoration:none${ready ? ';background:#25d366;color:#fff;font-weight:bold' : ''}" target="_blank" rel="noopener" href="${waLink(o, g)}">${ready ? '💬 שליחת הקוד והקישורים ללקוח בוואטסאפ' : '💬 וואטסאפ'}</a>`);
  const links = g && g.joinCode ? `<div class="sv-links">🔢 קוד המשחק: <b dir="ltr" style="font-size:18px">${esc(g.joinCode)}</b> · 🔑 סיסמת המקרן: <b dir="ltr">${esc(g.screenKey)}</b><br>
      🖥️ מקרן: <a dir="ltr" target="_blank" rel="noopener" href="${esc(screenUrl(g.joinCode, g.screenKey))}">${esc(screenUrl(g.joinCode, g.screenKey))}</a><br>
      📱 טלפונים: <a dir="ltr" target="_blank" rel="noopener" href="${esc(phoneUrl(g.joinCode))}">${esc(phoneUrl(g.joinCode))}</a></div>` : '';
  return `<div class="sv-row ${esc(o.status)}"><div class="sv-head"><b>${esc(o.buyerName)}</b><span>📅 ${dateHe(o.gameDate)}</span><span>${STATUS[o.status] || esc(o.status)}</span>
      <span>💰 ${Number(amount) || 0} ₪${o.coupon ? ` <span class="smallnote">(קופון <b dir="ltr">${esc(o.coupon)}</b>)</span>` : ''}</span>
      <span class="smallnote">הזמנה ${esc(o.code)} · ${when(o.createdAt)}</span></div>
    <div class="smallnote">📞 <span dir="ltr">${esc(o.phone)}</span> · ✉️ <span dir="ltr">${esc(o.email)}</span> ${mail ? ' · ' + mail : ''}${o.dataDeletedAt ? ' · 🧹 השמות והתשובות נמחקו' : ''}</div>
    ${links}<div class="order-actions" style="margin-top:6px">${acts.join(' ')}</div></div>`;
}
function waLink(o, g) {
  const p = String(o.phone || '').replace(/\D/g, ''), to = p.startsWith('0') ? '972' + p.slice(1) : p;
  const t = o.status === 'paid' && g && g.joinCode
    ? `שלום ${o.buyerName}, תודה! המשחק "טיפים לזוג הצעיר" לשבע ברכות מוכן ✅\n📅 יום המשחק: ${dateHe(o.gameDate)}\n📱 הקישור לכל המשתתפים — שלחו אותו לכולם, כל אחד פותח בטלפון שלו:\n${phoneUrl(g.joinCode)}\n🔢 קוד המשחק: ${g.joinCode}\n\n📽️ הקישור למקרן — רק למי שמפעיל את המשחק (פותחים אותו ראשון):\n${screenUrl(g.joinCode, g.screenKey)}\n\n📶 בדיקה שהטלפונים מתאימים (חשוב בטלפון מסונן):\nhttps://getfamgame.com/sheva-check.html\n\nבהצלחה ומזל טוב! 💍`
    : `שלום ${o.buyerName}, קיבלנו את ההזמנה שלכם (${o.code}) למשחק "טיפים לזוג הצעיר" לשבע ברכות 💍`;
  return `https://wa.me/${to}?text=${encodeURIComponent(t)}`;
}
async function onClick(e) {
  const b = e.target.closest('[data-sv]'); if (!b) return;
  const act = b.dataset.sv;
  if (act === 'tab') { filter = b.dataset.k; draw(); return; }
  const o = orders.find(x => x.id === b.dataset.id); if (!o) return;
  const ref = doc(db, 'shevaOrders', o.id);
  const ask = {
    approve: isTest(o) ? null : `לאשר שהתשלום של ${o.buyerName} התקבל? המשחק יוקם, ואז לוחצים על הכפתור הירוק "💬 שליחת הקוד והקישורים ללקוח בוואטסאפ".`,
    cancel: `לבטל את ההזמנה של ${o.buyerName}?${o.gameId ? ' המשחק שלה ייסגר וכל מה שבו יימחק.' : ''}`,
    delete: `למחוק לגמרי את ההזמנה של ${o.buyerName}? אי אפשר להחזיר.`,
    wipe: `למחוק את השמות והתשובות מהמשחק של ${o.buyerName}? (ההזמנה והקוד נשארים)`,
    resend: `לשלוח שוב ל-${o.email} את המייל עם הקוד והקישורים?`,
  }[act];
  if (ask && !confirm(ask)) return;
  const req = { approve: 'approveReq', cancel: 'cancelReq', delete: 'deleteReq', wipe: 'wipeReq', resend: 'resendReq' }[act];
  b.disabled = true;
  try {
    if (act === 'date') {
      const d = prompt('התאריך החדש של המשחק (למשל 2026-12-24):', o.gameDate || today()); if (!d) { b.disabled = false; return; }
      if (!/^20\d\d-\d\d-\d\d$/.test(d.trim())) { alert('התאריך צריך להיות כמו 2026-12-24'); b.disabled = false; return; }
      await updateDoc(ref, { newDate: d.trim(), dateReq: serverTimestamp() });
      if (o.gameId) delete games[o.gameId];
    } else await updateDoc(ref, { [req]: serverTimestamp() });
    b.textContent = '⏳ מבצעים…';
  } catch (err) { console.warn(err); alert('לא הצלחנו. רענני את הדף ונסי שוב.'); b.disabled = false; }
}

/* ---------- today's games, live ---------- */
async function live() {
  const el = document.getElementById('svLive'); if (!el) { clearInterval(liveTimer); liveTimer = null; return; }
  try {
    const snap = await getDocs(query(collection(db, 'shevaGames'), where('gameDate', '==', today())));
    const rows = await Promise.all(snap.docs.map(async d => {
      const g = d.data();
      const [st, n] = await Promise.all([getDoc(doc(db, 'shevaGames', d.id, 'live', 'state')).catch(() => null), getCountFromServer(collection(db, 'shevaGames', d.id, 'players')).catch(() => null)]);
      const s = st && st.exists() ? st.data() : null, at = s && s.at && s.at.toMillis ? s.at.toMillis() : 0;
      const players = n ? n.data().count : 0, active = s && s.phase !== 'final' && Date.now() - at < 20 * 60e3;
      return { g, s, players, active };
    }));
    const playing = rows.filter(r => r.active && !r.g.test).length;
    el.innerHTML = `<p><b>🎮 שבע ברכות היום:</b> ${rows.length ? rows.map(({ g, s, players, active }) => `<span class="sv-tab${active ? ' on' : ''}" style="cursor:default">${g.test ? '🧪 ' : ''}${esc(g.buyerName)} · ${s ? (PHASE[s.phase] || esc(s.phase)) + (s.phase === 'write' || s.phase === 'rate' ? ` (שאלה ${(Number(s.qi) || 0) + 1})` : '') : 'עוד לא התחילו'} · ${players} משתתפים</span>`).join(' ') : 'אין משחקים היום'}</p>
      ${playing ? `<p class="warn">⚠️ ${playing} משחקי שבע ברכות פעילים עכשיו — לא מעלים עכשיו שינויים לאתר.</p>` : ''}`;
  } catch (e) { console.warn('sheva live', e); el.innerHTML = '<p class="smallnote">לא הצלחנו לבדוק את המשחקים של היום.</p>'; }
}

/* ---------- coupons ---------- */
async function loadCoupons() {
  try {
    const s = await getDoc(doc(db, 'settings', 'shevaSecret'));
    if (s.exists()) coupons = (s.data().coupons || []).map(c => ({ ...c, saved: c.code }));
    else { /* the first time: SHEVA10 = 10% (the coupon of the Sheva page) */
      coupons = [{ code: 'SHEVA10', percent: 10, active: true }];
      await saveCoupons(true);
    }
  } catch (e) { console.warn('sheva coupons', e); }
  drawCoupons();
}
function drawCoupons() {
  const el = document.getElementById('svCp'); if (!el) return;
  el.innerHTML = coupons.map((c, i) => `<div class="sv-cp"><input data-cp="code" data-i="${i}" dir="ltr" placeholder="קוד" value="${esc(c.code)}" style="width:130px">
    <label><input data-cp="percent" data-i="${i}" type="number" min="1" max="100" value="${Number(c.percent) || 10}" style="width:70px"> %</label>
    <label><input data-cp="active" data-i="${i}" type="checkbox"${c.active ? ' checked' : ''}> פעיל</label>
    <button class="game-btn" type="button" data-cpdel="${i}">הסרה</button></div>`).join('') || '<p class="smallnote">אין קופונים.</p>';
  el.oninput = el.onchange = e => { const t = e.target, c = coupons[+t.dataset.i]; if (!c) return; c[t.dataset.cp] = t.type === 'checkbox' ? t.checked : t.type === 'number' ? Math.round(+t.value) : t.value; };
  el.onclick = e => { const i = e.target.dataset.cpdel; if (i == null) return; coupons[+i].removed = true; coupons = coupons.filter(c => !c.removed || c.saved); drawCoupons(); };
  [...el.querySelectorAll('[data-cpdel]')].forEach(b => { if (coupons[+b.dataset.cpdel].removed) b.closest('.sv-cp').style.display = 'none'; });
}
async function saveCoupons(quiet) {
  const msg = document.getElementById('svCpMsg');
  const keep = coupons.filter(c => !c.removed && norm(c.code));
  if (keep.some(c => !(c.percent >= 1 && c.percent <= 100))) { if (msg) msg.textContent = 'האחוז צריך להיות בין 1 ל-100.'; return; }
  try {
    for (const c of coupons) if (c.saved && (c.removed || norm(c.saved) !== norm(c.code))) await deleteDoc(doc(db, 'shevaCoupons', await sha(c.saved)));
    for (const c of keep) await setDoc(doc(db, 'shevaCoupons', await sha(c.code)), { active: !!c.active, percent: Math.round(c.percent), updatedAt: serverTimestamp() });
    await setDoc(doc(db, 'settings', 'shevaSecret'), { coupons: keep.map(c => ({ code: norm(c.code), percent: Math.round(c.percent), active: !!c.active })), updatedAt: serverTimestamp() }, { merge: true });   // merge: the gift vouchers live there too
    coupons = keep.map(c => ({ code: norm(c.code), percent: Math.round(c.percent), active: !!c.active, saved: norm(c.code) }));
    drawCoupons(); if (msg && quiet !== true) msg.textContent = 'נשמר ✓';
  } catch (e) { console.warn(e); if (msg) msg.textContent = 'לא הצלחנו לשמור. ודאי שכללי האבטחה החדשים פורסמו.'; }
}

/* ---------- the price (10.12.26, Ayelet: "a place to put how much the game costs, like Hanukkah") ----------
   settings/shevaPricing.price - the order page and the server read it; without it the price is PRICE */
async function loadPrice() {
  try { const s = await getDoc(doc(db, 'settings', 'shevaPricing')); if (s.exists() && Number(s.data().price) >= 1) price = Math.round(Number(s.data().price)); } catch (e) { console.warn('sheva price', e); }
  const inp = document.getElementById('svPrice'); if (inp) inp.value = price;
  document.querySelectorAll('.svPriceNow').forEach(el => el.textContent = price);
}
async function savePrice() {
  const msg = document.getElementById('svPriceMsg'), v = Math.round(Number(document.getElementById('svPrice').value));
  if (!(v >= 1 && v <= 10000)) { msg.textContent = 'המחיר צריך להיות מספר בין 1 ל-10,000.'; return; }
  try {
    await setDoc(doc(db, 'settings', 'shevaPricing'), { price: v, updatedAt: serverTimestamp() });
    price = v; document.querySelectorAll('.svPriceNow').forEach(el => el.textContent = price);
    msg.textContent = `נשמר ✓ — מעכשיו המשחק עולה ${v} ₪ (וקופון של 10% = ${Math.round(v * 0.9)} ₪).`;
  } catch (e) { console.warn(e); msg.textContent = 'לא הצלחנו לשמור. ודאי שכללי האבטחה החדשים פורסמו.'; }
}

/* ---------- gift vouchers (10.12.26, Ayelet: "to give a gift, like Hanukkah") ----------
   a voucher = a 100% coupon GIFT-XXXXX that works once (the server turns it off after its game is set up - sheva.js useGift).
   The codes are listed in settings/shevaSecret.gifts (admin only). */
let gifts = [];
async function loadGifts() {
  try { const s = await getDoc(doc(db, 'settings', 'shevaSecret')); gifts = (s.exists() && s.data().gifts) || []; } catch (e) { console.warn('sheva gifts', e); }
  drawGifts();
}
/* (10.12.26) the link opens the order form with the code already inside (sheva.html reads ?cp=) */
const giftLink = g => `${page('sheva.html')}?cp=${encodeURIComponent(g.code)}#buy`;
const giftText = g => `🎁 ${g.to ? `${g.to}, ` : ''}קיבלתם במתנה את המשחק "טיפים לזוג הצעיר" לשבע ברכות! 💍\nמזמינים כאן (הקוד כבר בפנים): ${giftLink(g)}\nקוד השובר: ${g.code}\nוהמשחק בחינם 🎉 (הקוד טוב להזמנה אחת)\nמזל טוב!`;
const giftWa = g => { const p = String(g.phone || '').replace(/\D/g, ''), to = p.startsWith('0') ? '972' + p.slice(1) : p; return `https://wa.me/${to}?text=${encodeURIComponent(giftText(g))}`; };
/* (10.12.26, Ayelet: "a picture like in the Hanukkah game, and send the picture together") - the voucher as a picture, black and gold like the Sheva game */
function giftCanvas(g) {
  const W = 1200, H = 675, c = document.createElement('canvas'); c.width = W; c.height = H;
  const x = c.getContext('2d'), GOLD = '#e8c66a', F = 'Rubik, Heebo, Arial, sans-serif';
  const bg = x.createRadialGradient(W / 2, 0, 50, W / 2, H / 2, 800); bg.addColorStop(0, '#3d3220'); bg.addColorStop(.6, '#17140e'); bg.addColorStop(1, '#080706');
  x.fillStyle = bg; x.fillRect(0, 0, W, H);
  const rr = (X, Y, w, h, r) => { x.beginPath(); x.roundRect(X, Y, w, h, r); };
  x.strokeStyle = GOLD; x.lineWidth = 6; rr(20, 20, W - 40, H - 40, 26); x.stroke();
  x.strokeStyle = 'rgba(232,198,106,.45)'; x.lineWidth = 1.5; x.setLineDash([5, 5]); rr(32, 32, W - 64, H - 64, 18); x.stroke(); x.setLineDash([]);
  x.fillStyle = 'rgba(255,225,150,.85)'; x.textAlign = 'center';
  [[160, 105, 20], [305, 132, 14], [1010, 76, 20], [1104, 211, 14], [862, 470, 16], [405, 520, 12]].forEach(([a, b, s]) => { x.font = `${s}px ${F}`; x.fillText('✦', a, b); });
  const t = (s, X, y, size, color = '#fff', w = 1000, weight = 900) => { x.font = `${weight} ${size}px ${F}`; x.fillStyle = color; x.textAlign = 'center'; x.direction = 'rtl'; x.fillText(s, X, y, w); };
  const load = src => new Promise(r => { const im = new Image(); im.onload = () => r(im); im.onerror = () => r(null); im.src = src; });
  return load('sheva-groom-heart.jpg').then(groom => {
    x.direction = 'ltr'; x.font = `500 19px ${F}`; x.fillStyle = 'rgba(255,255,255,.7)'; x.textAlign = 'left'; x.fillText('www.getfamgame.com', 44, 58);
    t('🎁 שובר מתנה 🎁', W / 2, 95, 32, GOLD);
    x.save(); x.shadowColor = 'rgba(232,198,106,.55)'; x.shadowBlur = 18;
    const gg = x.createLinearGradient(0, 120, 0, 190); gg.addColorStop(0, '#fff0bf'); gg.addColorStop(1, '#d9a93c');
    t(g.to ? `${g.to}, קיבלתם מתנה!` : 'קיבלתם מתנה!', W / 2, 172, 62, gg, 1000); x.restore();
    t('המשחק "טיפים לזוג הצעיר" לשבע ברכות 💍', W / 2, 228, 34, '#fff', 1000, 800);
    t('עם חתן ה־AI שמנחה את כל המשחק מהמקרן', W / 2, 272, 24, '#f1e2b8', 900, 500);
    x.fillStyle = 'rgba(255,255,255,.07)'; x.strokeStyle = 'rgba(232,198,106,.5)'; x.lineWidth = 1.5; rr(300, 300, 600, 60, 16); x.fill(); x.stroke();
    t('בלי תשלום · בלי הכנה · כל אחד מהטלפון שלו', W / 2, 340, 25, '#ffe9b0', 580, 700);
    t('קוד השובר', W / 2, 400, 19, 'rgba(255,255,255,.75)', 400, 500);
    const pg = x.createLinearGradient(0, 414, 0, 472); pg.addColorStop(0, '#fff0bf'); pg.addColorStop(1, '#d9a93c');
    x.fillStyle = pg; rr(420, 414, 360, 60, 14); x.fill();
    x.direction = 'ltr'; x.font = `900 36px ${F}`; x.fillStyle = '#17140e'; x.textAlign = 'center'; x.fillText(g.code, W / 2, 457);
    t('קוד חד־פעמי, להזמנה אחת', W / 2, 505, 20, GOLD, 500, 700);
    t('איך מממשים?', W / 2, 550, 22, '#fff', 300, 700);
    const step = (s, cx, cy, w) => { x.fillStyle = 'rgba(120,95,45,.85)'; rr(cx - w / 2, cy - 22, w, 44, 12); x.fill(); t(s, cx, cy + 8, 21, '#fff', w - 16, 500); };
    step('1 · נכנסים לקישור', 860, 596, 230); step('2 · ממלאים תאריך ופרטים', 620, 596, 250); step('3 · המשחק בחינם 🎉', 380, 596, 220);
    if (groom) {
      const bx = 50, by = 430, bw = 170, bh = 170; x.save(); rr(bx, by, bw, bh, 18); x.clip();
      const s = Math.max(bw / groom.width, bh / groom.height), w = groom.width * s, h = groom.height * s; x.drawImage(groom, bx + (bw - w) / 2, by + (bh - h) / 2, w, h); x.restore();
      x.strokeStyle = GOLD; x.lineWidth = 3; rr(bx, by, bw, bh, 18); x.stroke();
    }
    /* two gold rings (drawn - an emoji may show as a square) */
    x.save(); x.shadowColor = 'rgba(255,210,110,.9)'; x.shadowBlur = 16; x.strokeStyle = GOLD; x.lineWidth = 9;
    x.beginPath(); x.ellipse(1060, 545, 38, 30, -0.3, 0, Math.PI * 2); x.stroke();
    x.beginPath(); x.ellipse(1108, 560, 38, 30, 0.3, 0, Math.PI * 2); x.stroke();
    x.fillStyle = '#fff6d8'; x.beginPath(); x.moveTo(1048, 505); x.lineTo(1058, 492); x.lineTo(1068, 505); x.lineTo(1058, 516); x.closePath(); x.fill();
    x.restore();
    return c;
  });
}
async function showGiftPic(g, el) {
  const c = await giftCanvas(g), url = c.toDataURL('image/png');
  el.innerHTML = `<img src="${url}" alt="שובר מתנה" style="max-width:100%;width:340px;border-radius:12px;display:block;margin:8px 0">
    <div class="order-actions"><button class="game-btn" type="button" data-gs="1" style="background:#128c7e;color:#fff">📤 שליחת התמונה + ההודעה (וואטסאפ)</button><a class="game-btn" style="text-decoration:none" download="שובר-מתנה-${esc(g.code)}.png" href="${url}">⬇️ הורדת התמונה</a></div>
    <p class="smallnote">📤 שולח את <b>התמונה יחד עם ההודעה והקישור</b>: בוחרים וואטסאפ ואת איש הקשר (הכי טוב מהטלפון). במחשב שלא מאפשר: מורידים את התמונה ומצרפים אותה להודעה של "💬 שליחה בוואטסאפ".</p><p class="smallnote" data-gsmsg role="status"></p>`;
  el.querySelector('[data-gs]').onclick = async () => {
    const sm = el.querySelector('[data-gsmsg]');
    try {
      const blob = await new Promise(res => c.toBlob(res, 'image/png'));
      const file = new File([blob], `שובר-מתנה-${g.code}.png`, { type: 'image/png' });
      if (navigator.canShare && navigator.canShare({ files: [file] })) { await navigator.share({ files: [file], text: giftText(g) }); sm.textContent = '✓ נפתח השיתוף: בוחרים וואטסאפ ואת איש הקשר.'; }
      else sm.textContent = 'במכשיר הזה אי אפשר לשתף תמונה ישירות. מורידים את התמונה (⬇️) ושולחים אותה בוואטסאפ יחד עם ההודעה (💬).';
    } catch (e) { if (e && e.name !== 'AbortError') { console.warn(e); sm.textContent = 'השיתוף לא הצליח. מורידים את התמונה ומצרפים אותה ידנית.'; } }
  };
}
function drawGifts() {
  const el = document.getElementById('svGifts'); if (!el) return;
  el.innerHTML = gifts.length ? gifts.slice().reverse().map(g => `<div class="sv-row${g.usedBy ? ' cancelled' : ''}"><b dir="ltr">${esc(g.code)}</b> · ${esc(g.to || 'בלי שם')}${g.phone ? ` · <span dir="ltr">${esc(g.phone)}</span>` : ''} · ${g.usedBy ? `✅ נוצל (הזמנה ${esc(g.usedBy)})` : '🎁 עוד לא נוצל'}
      ${g.usedBy ? '' : `<div class="order-actions" style="margin-top:6px"><button class="game-btn" type="button" data-giftpic="${esc(g.code)}">🖼️ תמונת השובר</button><a class="game-btn" style="text-decoration:none;background:#25d366;color:#fff" target="_blank" rel="noopener" href="${giftWa(g)}">💬 שליחה בוואטסאפ</a><button class="game-btn" type="button" data-giftcopy="${esc(g.code)}">העתקת ההודעה</button></div><div data-picbox="${esc(g.code)}"></div>`}</div>`).join('') : '<p class="smallnote">עוד אין שוברים.</p>';
  el.onclick = e => {
    const p = e.target.dataset.giftpic; if (p) { showGiftPic(gifts.find(x => x.code === p), el.querySelector(`[data-picbox="${p}"]`)); return; }
    const c = e.target.dataset.giftcopy; if (!c) return; const g = gifts.find(x => x.code === c); navigator.clipboard.writeText(giftText(g)); e.target.textContent = 'הועתק ✓';
  };
}
async function makeGift() {
  const msg = document.getElementById('svGiftMsg'), to = document.getElementById('svGiftTo').value.trim().slice(0, 40);
  let phone = document.getElementById('svGiftPh').value.replace(/\D/g, ''); if (phone.startsWith('972')) phone = '0' + phone.slice(3);
  if (phone && !/^0\d{8,9}$/.test(phone)) { msg.textContent = 'מספר הטלפון לא תקין (אפשר גם להשאיר ריק).'; return; }
  const ABC = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789', n = crypto.getRandomValues(new Uint32Array(5));
  const code = 'GIFT-' + [...n].map(x => ABC[x % ABC.length]).join('');
  try {
    await setDoc(doc(db, 'shevaCoupons', await sha(code)), { active: true, percent: 100, updatedAt: serverTimestamp() });
    const s = await getDoc(doc(db, 'settings', 'shevaSecret')); gifts = (s.exists() && s.data().gifts) || [];
    gifts.push({ code, to, phone, createdAt: Date.now() });
    await setDoc(doc(db, 'settings', 'shevaSecret'), { gifts }, { merge: true });
    document.getElementById('svGiftTo').value = ''; document.getElementById('svGiftPh').value = '';
    msg.textContent = `נוצר שובר ${code} ✓ — הנה התמונה. לוחצים "📤 שליחת התמונה + ההודעה".`; drawGifts();
    const pb = document.querySelector(`[data-picbox="${code}"]`); if (pb) showGiftPic(gifts[gifts.length - 1], pb);
  } catch (e) { console.warn(e); msg.textContent = 'לא הצלחנו ליצור שובר. נסי שוב.'; }
}

/* ---------- a test game (old test games deleted first) ---------- */
async function testGame(btn) {
  const out = document.getElementById('svTestOut'); btn.disabled = true;
  const say = t => out.innerHTML = `<p class="smallnote">${t}</p>`;
  try {
    const old = orders.filter(isTest);
    if (old.length) {
      say(`מוחקים ${old.length} משחקי בדיקה ישנים…`);
      for (const o of old) await updateDoc(doc(db, 'shevaOrders', o.id), { deleteReq: serverTimestamp() });
      for (let t = 0; t < 40 && orders.some(o => old.some(x => x.id === o.id)); t++) await new Promise(r => setTimeout(r, 500));
    }
    say('מכינים משחק בדיקה…');
    const id = 'st' + Date.now().toString(36), code = String(100000 + Math.floor(Math.random() * 900000));
    const ref = doc(db, 'shevaOrders', id);
    await setDoc(ref, { code, buyerName: 'משחק בדיקה', email: (auth.currentUser && auth.currentUser.email) || 'test@getfamgame.com', phone: '0500000000', gameDate: today(), total: 0, status: 'pending', test: true, createdAt: serverTimestamp() });
    await updateDoc(ref, { approveReq: serverTimestamp() });
    let g = null;
    for (let t = 0; t < 60 && !g; t++) {
      await new Promise(r => setTimeout(r, 700));
      const o = (await getDoc(ref)).data() || {};
      if (o.status === 'paid' && o.gameId) { const s = await getDoc(doc(db, 'shevaGames', o.gameId)); if (s.exists()) g = s.data(); }
    }
    if (!g) { say('<span class="warn">המשחק לא הוכן — כנראה השרת של שבע ברכות עוד לא פורסם.</span>'); btn.disabled = false; return; }
    out.innerHTML = `<div class="sv-links">✅ משחק הבדיקה מוכן (פתוח 6 שעות)<br>🔢 קוד המשחק: <b dir="ltr" style="font-size:20px">${esc(g.joinCode)}</b><br>
      🖥️ <a target="_blank" rel="noopener" dir="ltr" href="${esc(screenUrl(g.joinCode, g.screenKey))}">פתיחת המקרן (מנהל המשחק)</a><br>
      📱 טלפונים: getfamgame.com ← ”אני רוצה לשחק” ← הקוד, או <a target="_blank" rel="noopener" dir="ltr" href="${esc(phoneUrl(g.joinCode))}">${esc(phoneUrl(g.joinCode))}</a></div>`;
  } catch (e) { console.warn(e); say('<span class="warn">לא הצלחנו להכין משחק בדיקה. רענני את הדף ונסי שוב.</span>'); }
  btn.disabled = false;
}

/* ---------- start ---------- */
export function start() {
  if (!mount()) return;
  listen(); loadCoupons(); loadPrice(); loadGifts(); live();
  if (liveTimer) clearInterval(liveTimer);
  liveTimer = setInterval(live, 30000);
}
start();
