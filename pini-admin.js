/* Ayelet 14.12.26 - the admin of the Pini detective game ("🕵️ פיני הבלש" tab) inside the family game's admin screen.
   Loaded by hanukkah.html (import('./pini-admin.js')) only after the admin logged in. Its own collection only (piniOrders).
   The game is in trial: there is no server work here - the admin answers the customer on WhatsApp and marks the order herself. */
import { getApp } from './firebase-app.js';
import { getFirestore, collection, query, where, doc, getDoc, getDocs, setDoc, updateDoc, deleteDoc, onSnapshot, orderBy, limit, serverTimestamp, Timestamp } from './firebase-firestore.js';

const db = getFirestore(getApp());
const box = () => document.getElementById('piniAdmin');
const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const dateHe = d => { const m = /^(\d{4})-(\d\d)-(\d\d)$/.exec(d || ''); return m ? `${+m[3]}.${+m[2]}.${m[1].slice(2)}` : esc(d || ''); };
const when = t => t && t.toDate ? t.toDate().toLocaleString('he-IL', { timeZone: 'Asia/Jerusalem', day: 'numeric', month: 'numeric', year: '2-digit', hour: '2-digit', minute: '2-digit' }) : 'עכשיו';
const today = () => new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Jerusalem' });
const phoneHe = p => p && p.length === 10 ? p.slice(0, 3) + '-' + p.slice(3) : (p || '');
const STATUS = { pending: '🆕 חדשה, לחזור ללקוח', paid: '✅ שולמה', cancelled: '✖️ בוטלה' };
const SOURCE = { 'pini.html': 'דף פיני הבלש (getfamgame.com/pini.html)' };

let orders = [], filter = 'pending', unsub = null, coupons = [];
/* Ayelet 15.12.26 - the game itself (piniGames/<id>): the projector and the phones open these links */
const GAME_BASE = 'https://getfamgame.com/pini-game/';
const screenUrl = o => GAME_BASE + 'screen.html?g=' + o.gameId;
const playUrl = o => GAME_BASE + 'play.html?g=' + o.gameId;
/* Ayelet 16.12.26 - like Hanukkah: the game is open only on its date, from 6:00 in the morning until 1:00 at night (Israel time) */
const dayMs = 86400000;
/* the moment it is <hour>:00 in Israel on the date d (summer or winter time) */
const israelAt = (d, hour) => {
  const utc = Date.parse(d + 'T00:00:00Z') + hour * 3600000;
  const off = t => { const p = new Intl.DateTimeFormat('en-US', { timeZone: 'Asia/Jerusalem', hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' }).formatToParts(new Date(t)).reduce((a, x) => (a[x.type] = x.value, a), {}); return Date.UTC(+p.year, p.month - 1, +p.day, +p.hour, +p.minute) - t; };
  return utc - off(utc - off(utc));
};
/* 21.12.26 a game abroad (order.shiftHours: + behind Israel, - ahead): open 6:00-1:00 by the clock where it is played */
const shiftOf = o => { const n = Math.round(Number(o && o.shiftHours) || 0); return n >= -12 && n <= 12 ? n : 0; };
const accessFor = (d, sh = 0) => ({ accessFrom: Timestamp.fromMillis(israelAt(d, 6) + sh * 3600000), accessUntil: Timestamp.fromMillis(israelAt(d, 25) + sh * 3600000) });
const abroadTxt = o => { const s = shiftOf(o); return !s ? '' : '🌍 בחו״ל: ' + (s > 0 ? `${s} שעות אחרי ישראל` : `${-s} שעות לפני ישראל`); };
const addDays = (d, n) => new Date(Date.parse(d + 'T12:00:00Z') + n * dayMs).toISOString().slice(0, 10);
/* has the manager already taken the missing person's photo? (only for games in the next days) */
const hasPhoto = {};
function checkPhotos() {
  orders.filter(o => o.gameId && o.status === 'paid' && o.gameDate >= today() && o.gameDate <= addDays(today(), 3) && !(o.gameId in hasPhoto)).forEach(o => {
    hasPhoto[o.gameId] = null;
    getDoc(doc(db, 'piniGames', o.gameId, 'live', 'wanted')).then(s => { hasPhoto[o.gameId] = !!(s.exists() && s.data().p); draw(); })
      .catch(e => { console.warn(e); delete hasPhoto[o.gameId]; });
  });
}
const norm = s => String(s || '').trim().toUpperCase();
const sha = async s => [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(norm(s))))].map(b => b.toString(16).padStart(2, '0')).join('');
let PRICING = { basePrice: 210, baseUpTo: 20, perExtra: 10, cap: 320 };
const priceFor = n => { const p = PRICING; if (n <= p.baseUpTo || !p.perExtra) return p.basePrice; const v = p.basePrice + (n - p.baseUpTo) * p.perExtra; return p.cap > 0 ? Math.min(p.cap, v) : v; };
const example = () => [10, 20, 30, 50].map(n => `${n} משתתפים: ${priceFor(n)} ₪`).join(' · ');

/* ---------- the frame ---------- */
function mount() {
  const b = box(); if (!b) return false;
  b.innerHTML = `<style>
    #piniAdmin .pi-row{border:1px solid #e3e6ee;border-radius:12px;padding:10px 12px;margin:8px 0;background:#fff}
    #piniAdmin .pi-row.pending{border-color:#f0a020;background:#fffaf0}#piniAdmin .pi-row.paid{border-color:#9bd3a8}#piniAdmin .pi-row.cancelled{opacity:.6}
    #piniAdmin .pi-head{display:flex;flex-wrap:wrap;gap:6px 14px;align-items:baseline;font-size:17px}
    #piniAdmin .pi-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(210px,1fr));gap:4px 14px;margin-top:6px}
    #piniAdmin .pi-src{display:inline-block;background:#eef3ff;border-radius:8px;padding:1px 8px;font-size:14px}
    #piniAdmin .pi-note{background:#f6f8ff;border-radius:10px;padding:6px 10px;margin-top:6px;white-space:pre-wrap}
    #piniAdmin .pi-tab{border:1px solid #c9cfe0;background:#fff;border-radius:20px;padding:4px 12px;margin:2px;cursor:pointer;font:inherit}
    #piniAdmin .pi-tab.on{background:#1f2a4a;color:#fff;border-color:#1f2a4a}
  </style>
  <div class="info"><h3>🔴 המשחקים של היום, בזמן אמת</h3><div id="piLive" class="smallnote">טוענים…</div></div>
  <div class="info"><h3>🕵️ פיני הבלש: הזמנות</h3>
    <p class="smallnote">📄 כל ההזמנות כאן מגיעות מהדף <a href="pini.html" target="_blank" rel="noopener" dir="ltr">getfamgame.com/pini.html</a>. המשחק <b>בהרצה</b>. מיד אחרי ההזמנה הלקוח רואה את פרטי התשלום (ביט / פייבוקס, מההגדרות של חנוכה). חוזרים אליו בוואטסאפ (הכפתור הירוק), וכשהתשלום מגיע לוחצים "✅ התשלום התקבל".</p>
    <div id="piSum" class="smallnote"></div><div id="piTabs"></div><div id="piList"><p class="smallnote">טוענים הזמנות…</p></div>
  </div>
  <div class="info"><h3>🧪 משחק בדיקה של פיני (חינם)</h3>
    <p class="smallnote">משחק אמיתי להיום, בלי הזמנה ובלי תשלום. פותחים את הקישור למקרן במחשב, ואת הקישור לטלפונים בטלפון אחד או יותר (כל טלפון = קבוצה). פיני מדבר בו בקול, כמו במשחק אמיתי. הקישורים פתוחים מאתמול בערב עד מחר בבוקר.</p>
    <div class="order-actions"><button class="game-btn" type="button" id="piTest">🧪 יצירת משחק בדיקה להיום</button></div>
    <div id="piTests" class="smallnote"></div></div>
  <div class="info" id="piCredit"><h3>🤖 הקרדיט של פיני (Anthropic)</h3><p class="smallnote">טוענים…</p></div>
  <h3 class="admin-group">⚙️ הגדרות של פיני <span class="smallnote">(לחיצה על כותרת פותחת אותה)</span></h3>
  <details class="info admin-sec"><summary>💰 מחירון של פיני</summary>
    <p class="smallnote">המחירים שמופיעים בדף של פיני ובטופס ההזמנה. נפרד מהמחירון של חנוכה. אפשר לשנות מתי שרוצים.</p>
    <div class="order-actions"><label>מחיר בסיס (₪)<input id="piBase" type="number" min="1" style="width:90px"></label><label>עד כמה משתתפים בבסיס<input id="piUpTo" type="number" min="2" style="width:80px"></label><label>תוספת לכל משתתף נוסף (₪)<input id="piExtra" type="number" min="0" style="width:80px"></label><label>תקרה (₪, 0 = בלי תקרה)<input id="piCap" type="number" min="0" style="width:90px"></label></div>
    <div class="order-actions" style="margin-top:8px"><button class="game-btn" type="button" id="piPriceSave">שמירה</button></div><p id="piPriceMsg" class="smallnote" role="status"></p></details>
  <details class="info admin-sec"><summary>🎟️ קופונים של פיני</summary>
    <p class="smallnote">קופונים רק למשחק פיני (נפרדים מחנוכה ומשבע ברכות). לכל קופון קוד ואחוז הנחה. 100% = בחינם. קופון שלא צריך: מורידים את "פעיל" או לוחצים "הסרה", ואז "שמירה".</p>
    <div id="piCp"></div><div class="order-actions"><button class="game-btn" type="button" id="piCpAdd">➕ קופון חדש</button><button class="game-btn" type="button" id="piCpSave">שמירה</button></div><p id="piCpMsg" class="smallnote" role="status"></p></details>`;
  b.querySelector('#piPriceSave').onclick = savePrice;
  b.querySelector('#piCpAdd').onclick = () => { coupons.push({ code: '', percent: 10, active: true }); drawCoupons(); };
  b.querySelector('#piCpSave').onclick = saveCoupons;
  b.querySelector('#piTest').onclick = makeTest;
  b.addEventListener('click', onClick);
  return true;
}

/* ---------- orders (live) ---------- */
function listen() {
  if (unsub) unsub();
  unsub = onSnapshot(query(collection(db, 'piniOrders'), orderBy('createdAt', 'desc'), limit(300)), snap => {
    orders = snap.docs.map(d => ({ id: d.id, ...d.data() }));
    draw();
    checkPhotos();
    watchLive();
  }, err => { console.warn(err); const l = document.getElementById('piList'); if (l) l.innerHTML = '<p class="warn">לא הצלחנו לטעון את הזמנות פיני. רענני את הדף. אם זה חוזר, כנראה כללי האבטחה החדשים עוד לא פורסמו.</p>'; });
}
function draw() {
  const n = s => orders.filter(o => o.status === s).length;
  const income = orders.filter(o => o.status === 'paid').reduce((a, o) => a + (Number(o.amountPaid) || 0), 0);
  const badge = document.getElementById('admTabPiN'); if (badge) badge.textContent = n('pending') || '';
  document.getElementById('piSum').innerHTML = `🆕 חדשות: <b>${n('pending')}</b> · ✅ שולמו: <b>${n('paid')}</b> · ✖️ בוטלו: <b>${n('cancelled')}</b> · 💰 הכנסות: <b>${income.toLocaleString('he-IL')} ₪</b>`;
  const tabs = [['pending', `חדשות (${n('pending')})`], ['paid', `שולמו (${n('paid')})`], ['cancelled', `בוטלו (${n('cancelled')})`], ['all', `הכול (${orders.length})`]];
  document.getElementById('piTabs').innerHTML = tabs.map(([k, t]) => `<button type="button" class="pi-tab${filter === k ? ' on' : ''}" data-pi="tab" data-k="${k}">${t}</button>`).join('');
  const list = filter === 'all' ? orders : orders.filter(o => o.status === filter);
  /* soonest event first, so the next games are on top */
  if (filter !== 'all') list.sort((a, b) => String(a.gameDate).localeCompare(String(b.gameDate)));
  document.getElementById('piList').innerHTML = list.length ? list.map(row).join('') : '<p class="smallnote">אין כאן הזמנות.</p>';
}
/* Ayelet 16.12.26 ("like Elkana, from the admin I can move the game to any stage"): the projector (or the host phone) obeys at once.
   The numbers are the steps of the game (pini-game.js PG.FLOW) */
/* Ayelet 22.12.26: the step numbers of PG.FLOW (pini-game.js) - the house and the code room were added */
const JUMPS = [[0, 'ההמתנה (לפני ההתחלה)'], [1, 'סרטון הפתיחה'], [2, 'הסבר מבחן 1 (בלונים)'], [3, 'מבחן 1: בלונים'], [5, 'סרטון מבחן 2 (שוק)'],
  [6, 'מבחן 2: שוק'], [8, 'סרטון מבחן 3'], [9, 'הסבר מבחן 3 (חדות)'], [10, 'מבחן 3: חדות'], [12, 'סרטון הפארק'], [13, 'מבחן 4: הבית'],
  [15, 'הסבר מבחן 5 (חדר הקוד)'], [16, 'מבחן 5: חדר הקוד'], [18, 'סרטון ההכרזה'], [19, 'המנצחים']];
const jumpCtl = gid => `<div class="order-actions" style="margin-top:6px">🎮 להעביר את המשחק עכשיו ל: <select data-jumpsel="${esc(gid)}">${JUMPS.map(([v, t]) => `<option value="${v}">${t}</option>`).join('')}</select>
  <button type="button" class="game-btn" data-jump="${esc(gid)}">➜ להעביר</button></div>`;
document.addEventListener('click', async e => {
  const b = e.target.closest('[data-jump]'); if (!b) return;
  const gid = b.dataset.jump, sel = document.querySelector(`[data-jumpsel="${gid}"]`), step = Number(sel && sel.value);
  if (!confirm(`להעביר את המשחק עכשיו ל"${sel.options[sel.selectedIndex].text}"? כל המסכים יעברו לשם.`)) return;
  b.disabled = true;
  try { await setDoc(doc(collection(db, 'piniGames', gid, 'cmd')), { step, at: serverTimestamp() }); b.textContent = '✔ הועבר'; setTimeout(() => { b.textContent = '➜ להעביר'; b.disabled = false; }, 2500); }
  catch (err) { console.warn(err); alert('לא הצלחנו להעביר. בדקי את האינטרנט ונסי שוב.'); b.disabled = false; }
});
function row(o) {
  const btn = (act, t) => `<button type="button" class="game-btn" data-pi="${act}" data-id="${esc(o.id)}">${t}</button>`;
  const acts = [];
  if (o.phone) acts.push(`<a class="game-btn" style="text-decoration:none;background:#25d366;color:#fff;font-weight:bold" target="_blank" rel="noopener" href="${waLink(o)}">💬 וואטסאפ ללקוח</a>`);
  if (o.status === 'pending') acts.push(btn('paid', '✅ התשלום התקבל'));
  if (o.status === 'paid' && o.gameDate && o.gameDate < today()) acts.push(howWasIt(o));
  if (o.status === 'paid' && !o.gameId) acts.push(btn('game', '🎮 יצירת משחק'));
  if (o.gameId) acts.push(`<a class="game-btn" style="text-decoration:none" target="_blank" rel="noopener" href="${esc(screenUrl(o))}">📺 לפתוח את המקרן</a>`);
  /* no photo of the missing person close to the event: a reminder she sends herself */
  const soon = o.gameId && o.status === 'paid' && o.gameDate >= today() && o.gameDate <= addDays(today(), 1);
  if (soon && hasPhoto[o.gameId] === false && o.phone) acts.push(`<a class="game-btn" style="text-decoration:none;background:#c0392b;color:#fff;font-weight:bold" target="_blank" rel="noopener" href="${waRemind(o)}">📷 תזכורת: אין תמונה של הנעדר</a>`);
  if (o.status !== 'cancelled') acts.push(btn('date', '📅 שינוי תאריך'));
  acts.push(btn('note', o.adminNote ? '📝 עריכת ההערה שלי' : '📝 הערה שלי'));
  if (o.status !== 'cancelled') acts.push(btn('cancel', '✖️ ביטול'));
  else acts.push(btn('restore', '↩️ החזרה לחדשות'));
  if (o.status !== 'paid') acts.push(btn('delete', '🗑️ מחיקה'));
  const past = o.gameDate && o.gameDate < today() ? ' <span class="smallnote">(עבר)</span>' : '';
  const photo = !o.gameId ? (o.status === 'paid' ? ' · <span class="smallnote" style="color:#b35c00">🎮 עוד לא נוצר משחק</span>' : '')
    : hasPhoto[o.gameId] === true ? ' · ✅ יש תמונה של הנעדר' : hasPhoto[o.gameId] === false ? ' · <b style="color:#c0392b">📷 אין עדיין תמונה של הנעדר!</b>' : '';
  const paid = o.status === 'paid' ? ` · 💰 שולם <b>${Number(o.amountPaid) || 0} ₪</b>${o.paidAt ? ` <span class="smallnote">(${when(o.paidAt)})</span>` : ''}` : '';
  return `<div class="pi-row ${esc(o.status)}">
    <div class="pi-head"><b>${esc(o.buyerName)}</b><span>📅 ${dateHe(o.gameDate)}${past}</span><span>${STATUS[o.status] || esc(o.status)}</span>${shiftOf(o) ? `<span>${abroadTxt(o)}</span>` : ''}${paid}${photo}</div>
    <div class="pi-grid">
      <span>🎉 אירוע: <b>${esc(o.eventType || '')}</b></span>
      <span>🕵️ מי נעלם: <b>${esc(o.missingName || '')}</b></span>
      <span>👥 ציבור: <b>${o.audience === 'secular' ? 'חילוני' : 'דתי / חרדי'}</b></span>
      <span>👥 משתתפים: <b>${esc(o.participants || '?')}</b></span>
      <span>💰 סכום: <b>${Number(o.total) || 0} ₪</b>${o.coupon ? ` <span class="smallnote">(קופון <b dir="ltr">${esc(o.coupon)}</b>)</span>` : ''}</span>
      <span>📞 <span dir="ltr">${esc(phoneHe(o.phone))}</span></span>
      <span>✉️ <span dir="ltr">${esc(o.email)}</span></span>
      <span>🔢 הזמנה <b>${esc(o.code)}</b> · נשלחה ${when(o.createdAt)}</span>
      <span>📄 מאיפה: <span class="pi-src">${esc(SOURCE[o.source] || o.source || 'דף פיני הבלש')}</span></span>
      ${o.gameId ? `<span>📺 מקרן: <a href="${esc(screenUrl(o))}" target="_blank" rel="noopener" dir="ltr">${esc(screenUrl(o))}</a></span><span>📱 טלפונים: <a href="${esc(playUrl(o))}" target="_blank" rel="noopener" dir="ltr">${esc(playUrl(o))}</a></span>` : ''}
    </div>
    ${o.notes ? `<div class="pi-note">💬 הלקוח כתב: ${esc(o.notes)}</div>` : ''}
    ${o.adminNote ? `<div class="pi-note">📝 ההערה שלי: ${esc(o.adminNote)}</div>` : ''}
    <div class="order-actions" style="margin-top:6px">${acts.join(' ')}</div>${o.gameId && o.gameDate === today() ? jumpCtl(o.gameId) : ''}</div>`;
}
/* Ayelet 15.12.26 ("like Elkana: not paid - what to pay, paid - all the game details") - the WhatsApp text follows the order's status.
   The payment details come from the same settings as the other games (settings/payment, loaded once). */
let PAY = null;
getDoc(doc(db, 'settings', 'payment')).then(s => { PAY = s.exists() ? s.data() : {}; if (orders.length) draw(); }).catch(e => { console.warn(e); PAY = {}; });
const fmtPhone = p => { const d = String(p || '').replace(/\D/g, ''); return d.length === 10 ? d.slice(0, 3) + '-' + d.slice(3) : d; };
function waLink(o) {
  const p = String(o.phone || '').replace(/\D/g, ''), to = p.startsWith('0') ? '972' + p.slice(1) : p;
  const total = Number(o.total) || 0, sum = total.toLocaleString('he-IL');
  const facts = `מספר הזמנה: ${o.code}\nאירוע: ${o.eventType || '-'} · תאריך: ${dateHe(o.gameDate)}\nמשתתפים: ${o.participants || '-'}\nהדמות שנעלמה: ${o.missingName || '-'}` + (shiftOf(o) ? `\n${abroadTxt(o)} (המשחק נפתח מ־6:00 עד 1:00 לפי השעון שלכם)` : '');
  let t;
  if (o.status === 'paid') {
    const who = o.missingName || 'הנעדר';
    const how = o.gameId
      ? `📺 הקישור למקרן (למחשב שמחובר למקרן או לטלוויזיה):\n${screenUrl(o)}\n\n📱 הקישור לטלפונים (כל קבוצה נכנסת מהטלפון שלה):\n${playUrl(o)}\n\n📷 חשוב: לפני שמתחילים צריך לצלם את ${who} במסך של המקרן (הכפתור "לצלם / לבחור תמונה"). בלי התמונה המשחק לא מתחיל. אפשר להעלות אותה כבר מיום לפני האירוע.\n📷 איך מצלמים את הנעדר: פנים ישר למצלמה, הטלפון בגובה העיניים, בלי משקפיים, בלי שיער או ידיים על הפנים, פה סגור ורגיל, ובאור טוב. כמה שיותר נקי.\n\nאין מקרן? הטלפון הראשון שנכנס מהקישור לטלפונים מנהל את המשחק ומצלם את ${who}.`
      : `🔗 הקישורים למשחק: נשלח לכם כאן בוואטסאפ כמה ימים לפני האירוע.`;
    t = `שלום ${o.buyerName}, תודה! 🎉 התשלום התקבל והמשחק "פיני הבלש" שלכם שמור ✅\n\nהנה כל הפרטים:\n${facts}\n\n🕵️ איך משחקים: פיני מוביל את כל המשחק לבד: שלושה מבחנים, ובסוף מוצאים את ${who}!\n\n${how}\n\nיש שאלה? אני כאן בשבילכם 😊`;
  } else {
    const pay = PAY || {}, lines = [];
    if (/^https:\/\//.test(pay.bitLink || '')) lines.push(`💳 בקישור (פייבוקס): ${pay.bitLink}`);
    lines.push(pay.bitPhone ? `📱 אפשר לשלם בביט, למספר ${fmtPhone(pay.bitPhone)}` : '📱 אפשר לשלם בביט (המספר בהודעה הבאה)');
    t = `שלום ${o.buyerName}, כאן משחק המשפחה 😊 קיבלנו את ההזמנה שלכם למשחק "פיני הבלש" 🕵️\n\n${facts}\nלתשלום: ${sum} ₪\n` +
      (total ? `\nכדי לשריין את התאריך נשאר רק לשלם ${sum} ₪:\n${lines.join('\n')}\nבהערה לתשלום כותבים: הזמנה ${o.code}\n` : '\nאין צורך לשלם 🎁\n') +
      `\nמיד אחרי התשלום נשלח לך כאן את הקישורים למשחק ואת כל הפרטים 🔗\nיש שאלה? אני כאן בשבילכם 😊`;
  }
  return `https://wa.me/${to}?text=${encodeURIComponent(t)}`;
}
/* the day before: there is still no photo of the missing person */
function waRemind(o) {
  const p = String(o.phone || '').replace(/\D/g, ''), to = p.startsWith('0') ? '972' + p.slice(1) : p;
  const who = o.missingName || 'הנעדר', when = o.gameDate === today() ? 'היום' : 'מחר';
  const t = `שלום ${o.buyerName} 😊 תזכורת קטנה לקראת "פיני הבלש" ${when}:\n📷 עוד אין לנו תמונה של ${who}. בלי התמונה המשחק לא יכול להתחיל.\n\nפותחים את הקישור למקרן, לוחצים "לצלם / לבחור תמונה" ומעלים תמונה של ${who}.\n📷 איך מצלמים את הנעדר: פנים ישר למצלמה, הטלפון בגובה העיניים, בלי משקפיים, בלי שיער או ידיים על הפנים, פה סגור ורגיל, ובאור טוב. כמה שיותר נקי.\n\n${screenUrl(o)}\n\nיש שאלה? אני כאן 😊`;
  return `https://wa.me/${to}?text=${encodeURIComponent(t)}`;
}
async function onClick(e) {
  const b = e.target.closest('[data-pi]'); if (!b) return;
  const act = b.dataset.pi;
  if (act === 'tab') { filter = b.dataset.k; draw(); return; }
  const o = orders.find(x => x.id === b.dataset.id); if (!o) return;
  const ref = doc(db, 'piniOrders', o.id);
  b.disabled = true;
  try {
    if (act === 'paid') {
      const a = prompt(`כמה ${o.buyerName} שילם/ה? (בשקלים)`, o.total != null ? String(o.total) : ''); if (a === null) { b.disabled = false; return; }
      const amount = Math.round(Number(String(a).replace(/[^\d.]/g, '')));
      if (!(amount >= 0 && amount <= 100000)) { alert('צריך לכתוב מספר, למשל 250'); b.disabled = false; return; }
      /* Ayelet 15.12.26 ("payment received - WhatsApp with all the details goes out by itself"): the thank-you WhatsApp opens at once,
         still inside her click (a window opened after the save would be blocked by the browser) */
      /* the game is made at the same moment (its id is known at once), so the WhatsApp already has the links */
      const g = !o.gameId && /^20\d\d-\d\d-\d\d$/.test(o.gameDate || '') ? doc(collection(db, 'piniGames')) : null;
      if (o.phone) window.open(waLink({ ...o, status: 'paid', gameId: o.gameId || (g && g.id) }), '_blank', 'noopener');
      if (g) await setDoc(g, { orderId: o.id, code: o.code || '', gameDate: o.gameDate, missingName: o.missingName || '', audience: o.audience === 'secular' ? 'secular' : 'religious', participants: Math.max(0, o.participants | 0), ...accessFor(o.gameDate, shiftOf(o)), createdAt: serverTimestamp() });
      await updateDoc(ref, { status: 'paid', amountPaid: amount, paidAt: serverTimestamp(), ...(g ? { gameId: g.id } : {}) });
    } else if (act === 'game') {
      if (!/^20\d\d-\d\d-\d\d$/.test(o.gameDate || '')) { alert('אין להזמנה תאריך תקין. קודם "📅 שינוי תאריך".'); b.disabled = false; return; }
      const g = doc(collection(db, 'piniGames'));
      await setDoc(g, { orderId: o.id, code: o.code || '', gameDate: o.gameDate, missingName: o.missingName || '', audience: o.audience === 'secular' ? 'secular' : 'religious', participants: Math.max(0, o.participants | 0), ...accessFor(o.gameDate, shiftOf(o)), createdAt: serverTimestamp() });
      await updateDoc(ref, { gameId: g.id });
      alert('✅ המשחק נוצר. עכשיו הכפתור הירוק שולח ללקוח את הקישורים.');
    } else if (act === 'date') {
      const d = prompt('התאריך החדש של האירוע (למשל 2026-12-24):', o.gameDate || today()); if (!d) { b.disabled = false; return; }
      if (!/^20\d\d-\d\d-\d\d$/.test(d.trim())) { alert('התאריך צריך להיות כמו 2026-12-24'); b.disabled = false; return; }
      if (o.gameId) await updateDoc(doc(db, 'piniGames', o.gameId), { gameDate: d.trim(), ...accessFor(d.trim(), shiftOf(o)) });
      await updateDoc(ref, { gameDate: d.trim() });
    } else if (act === 'people') {
      /* Ayelet 24.12.26 ("like Hanukkah: change the number of participants"): the order and the game (the game turns away a
         team that goes over it); the price is not changed here - she settles it with the customer */
      const a = prompt(`כמה משתתפים במשחק של ${o.buyerName}? (עכשיו: ${o.participants || '?'})`, String(o.participants || '')); if (a === null) { b.disabled = false; return; }
      const n = Math.round(Number(String(a).replace(/[^\d]/g, '')));
      if (!(n >= 1 && n <= 500)) { alert('צריך לכתוב מספר, למשל 25'); b.disabled = false; return; }
      if (o.gameId) await updateDoc(doc(db, 'piniGames', o.gameId), { participants: n });
      await updateDoc(ref, { participants: n });
      alert(`✅ עודכן ל־${n} משתתפים. המחיר לא השתנה: לפי המחירון זה ${priceFor(n)} ₪ (שולם ${Number(o.amountPaid) || 0} ₪).`);
    } else if (act === 'note') {
      const t = prompt('הערה שרק את רואה (למשל: "דיברנו, משלמים ביום ראשון"):', o.adminNote || ''); if (t === null) { b.disabled = false; return; }
      await updateDoc(ref, { adminNote: t.trim().slice(0, 500) });
    } else if (act === 'cancel') {
      if (!confirm(`לבטל את ההזמנה של ${o.buyerName}?`)) { b.disabled = false; return; }
      await updateDoc(ref, { status: 'cancelled', cancelledAt: serverTimestamp() });
    } else if (act === 'restore') {
      await updateDoc(ref, { status: 'pending' });
    } else if (act === 'delete') {
      if (!confirm(`למחוק לגמרי את ההזמנה של ${o.buyerName}? אי אפשר להחזיר.`)) { b.disabled = false; return; }
      await deleteDoc(ref);
    }
  } catch (err) { console.warn(err); alert('לא הצלחנו לשמור. בדקי את האינטרנט ונסי שוב.'); b.disabled = false; }
}

/* ---------- Ayelet 15.12.26 ("I want a test game like Elkana's, any moment"): a free game for today, no order ---------- */
async function makeTest() {
  const name = prompt('השם של הנעדר במשחק הבדיקה (למשל: אבא):', 'אבא'); if (name === null) return;
  const btn = document.getElementById('piTest'); btn.disabled = true;
  try {
    const g = doc(collection(db, 'piniGames'));
    await setDoc(g, { orderId: 'test', code: '', gameDate: today(), missingName: name.trim().slice(0, 40), ...accessFor(today()), createdAt: serverTimestamp() });
    await loadTests();
  } catch (e) { console.warn(e); alert('לא הצלחנו ליצור משחק בדיקה. בדקי את האינטרנט ונסי שוב.'); }
  btn.disabled = false;
}
/* the test games of the last days, newest first, with their two links */
async function loadTests() {
  const el = document.getElementById('piTests'); if (!el) return;
  try {
    const snap = await getDocs(query(collection(db, 'piniGames'), where('orderId', '==', 'test')));
    const list = snap.docs.map(d => ({ gameId: d.id, ...d.data() })).filter(o => o.accessUntil && o.accessUntil.toMillis() > Date.now())
      .sort((a, b) => ((b.createdAt && b.createdAt.toMillis()) || 0) - ((a.createdAt && a.createdAt.toMillis()) || 0));
    testGames = list.filter(o => o.gameDate === today());
    watchLive();
    el.innerHTML = list.length ? list.map(o => `<div class="pi-row paid"><b>🧪 משחק בדיקה · ${dateHe(o.gameDate)} · הנעדר: ${esc(o.missingName || '')}</b> <span class="smallnote">(נוצר ${when(o.createdAt)})</span>
      <div class="pi-grid"><span>📺 מקרן: <a href="${esc(screenUrl(o))}" target="_blank" rel="noopener" dir="ltr">${esc(screenUrl(o))}</a></span><span>📱 טלפונים: <a href="${esc(playUrl(o))}" target="_blank" rel="noopener" dir="ltr">${esc(playUrl(o))}</a></span></div>${jumpCtl(o.gameId)}</div>`).join('')
      : 'אין כרגע משחק בדיקה פתוח.';
  } catch (e) { console.warn('pini tests', e); el.textContent = 'לא הצלחנו לטעון את משחקי הבדיקה.'; }
}

/* ---------- Ayelet 24.12.26 ("like Hanukkah: today's games live, and move them to stages") ----------
   every game of today (paid orders + open test games): where it is now, the teams, is the projector there,
   and a "next stage" button (the same cmd/* the jump list writes) */
let testGames = [];
const live = {};   // gameId -> {state, screen, host, unsub: [..]}
const PHASE = { lobby: '⏳ מחכים בהמתנה (לפני ההתחלה)', video: '🎬 סרטון', recap: '📖 הסבר', stage: '🎮 משחקים', score: '🏅 תוצאות', winners: '🏆 המנצחים', end: '🏁 המשחק נגמר' };
const STAGE_NAMES = ['בלונים', 'שוק', 'חדות', 'הבית', 'חדר הקוד'];
const todayGames = () => [
  ...orders.filter(o => o.gameId && o.status === 'paid' && o.gameDate === today()).map(o => ({ gameId: o.gameId, title: o.buyerName, o })),
  ...testGames.map(t => ({ gameId: t.gameId, title: '🧪 משחק בדיקה · ' + (t.missingName || ''), o: null }))];
function watchLive() {
  const ids = new Set(todayGames().map(g => g.gameId));
  Object.keys(live).forEach(id => { if (!ids.has(id)) { live[id].unsub.forEach(u => u()); delete live[id]; } });
  ids.forEach(id => {
    if (live[id]) return;
    const L = live[id] = { state: null, screen: null, host: null, unsub: [] };
    const on = (name, f) => L.unsub.push(onSnapshot(doc(db, 'piniGames', id, 'live', name), d => { f(d.exists() ? d.data() : null); drawLive(); }, e => console.warn('pini live', e)));
    on('state', d => { try { L.state = d && d.s ? JSON.parse(d.s) : null; L.stateAt = d && d.at && d.at.toMillis ? d.at.toMillis() : 0; } catch (e) { L.state = null; } });
    on('screen', d => { L.screen = d && d.at && d.at.toMillis ? d.at.toMillis() : 0; });
    on('phonehost', d => { L.host = d && d.id && d.at && d.at.toMillis ? d.at.toMillis() : 0; });
  });
  drawLive();
}
const ago = t => { if (!t) return ''; const m = Math.round((Date.now() - t) / 60000); return m < 1 ? 'עכשיו' : `לפני ${m} דק׳`; };
function whereNow(s) {
  if (!s) return '⚪ עוד לא התחיל (אף אחד לא פתח את המשחק)';
  const st = s.stage != null && s.phase !== 'lobby' && s.phase !== 'winners' && s.phase !== 'end' ? ` · מבחן ${Number(s.stage) + 1}: ${STAGE_NAMES[s.stage] || ''}` : '';
  let left = '';
  if (s.timer && s.phase === 'stage') { const ms = s.paused ? s.timer.left : s.timer.left - (Date.now() - s.timer.at); if (ms > 0) left = ` · נשארו בערך ${Math.ceil(ms / 60000)} דק׳`; }
  return (PHASE[s.phase] || s.phase) + st + left + (s.paused ? ' · ⏸️ עצור' : '');
}
function nextJump(s) { const step = s ? Number(s.step) || 0 : 0; return JUMPS.find(([v]) => v > step); }
function drawLive() {
  const el = document.getElementById('piLive'); if (!el) return;
  const games = todayGames();
  if (!games.length) { el.innerHTML = 'אין היום משחקים (משחק של היום מופיע כאן כשההזמנה שולמה ונוצר לה משחק).'; return; }
  /* like Hanukkah: running games first, then not started yet, then ended */
  const rank = g => { const s = (live[g.gameId] || {}).state; return !s || s.phase === 'lobby' ? 1 : s.phase === 'end' || s.phase === 'winners' ? 2 : 0; };
  games.sort((a, b) => rank(a) - rank(b));
  const running = games.filter(g => rank(g) === 0).length;
  const top = `<div style="font-size:17px;padding:6px 12px;margin-bottom:8px;background:#e8f7ee;border:2px solid #2e9d57;border-radius:12px">${running ? `🟢 ${running === 1 ? 'משחק אחד רץ עכשיו' : running + ' משחקים רצים עכשיו'}` : '⏳ אף משחק עוד לא התחיל'} · ${games.length === 1 ? 'משחק אחד היום' : games.length + ' משחקים היום'}</div>`;
  el.innerHTML = top + games.map(g => {
    const L = live[g.gameId] || {}, s = L.state, fresh = t => t && Date.now() - t < 20000;
    const teams = s && s.teams ? Object.values(s.teams) : [];
    const people = teams.reduce((n, t) => n + (Number(t.players) || 0), 0);
    const nx = nextJump(s), o = g.o;
    const btn = (act, t) => o ? `<button type="button" class="game-btn" data-pi="${act}" data-id="${esc(o.id)}">${t}</button>` : '';
    const p = o ? String(o.phone || '').replace(/\D/g, '') : '', to = p.startsWith('0') ? '972' + p.slice(1) : p;
    const over = s && (s.phase === 'winners' || s.phase === 'end');
    const help = !p ? '' : over ? howWasIt(o) : `<a class="game-btn" style="text-decoration:none;background:#25d366;color:#fff" target="_blank" rel="noopener" href="https://wa.me/${to}?text=${encodeURIComponent(`שלום ${o.buyerName}, כאן פיני הבלש 🕵️ רצינו לבדוק שהכול מסתדר במשחק. צריכים עזרה במשהו?`)}">💬 "צריכים עזרה?"</a>`;
    const tel = p ? `<a class="game-btn" style="text-decoration:none" href="tel:${esc(p)}" dir="ltr">📞 ${esc(phoneHe(o.phone))}</a>` : '';
    const dev = fresh(L.screen) ? '📺 המקרן פתוח עכשיו ✅' : L.screen ? `📺 המקרן נראה לאחרונה ${ago(L.screen)}` : '📺 המקרן עוד לא נפתח';
    const ph = fresh(L.host) ? ' · 📱 טלפון מנהל את המשחק ✅' : '';
    return `<div class="pi-row paid"><div class="pi-head"><b>${esc(g.title)}</b>${o ? `<span>👥 ${esc(o.participants || '?')} נרכשו${people ? `, ${people} במשחק` : ''}</span>` : ''}${o && o.missingName ? `<span>🕵️ הנעדר: ${esc(o.missingName)}</span>` : ''}${hasPhoto[g.gameId] === false ? '<b style="color:#c0392b">📷 אין תמונה של הנעדר</b>' : ''}</div>
      <div style="font-size:18px;margin-top:6px"><b>${whereNow(s)}</b>${L.stateAt ? ` <span class="smallnote">(עדכון אחרון ${ago(L.stateAt)})</span>` : ''}</div>
      <div class="smallnote" style="margin-top:4px">${dev}${ph}</div>
      ${teams.length ? `<div class="smallnote" style="margin-top:4px">👥 ${teams.length} קבוצות: ${teams.map(t => `<b>${esc(t.name || '?')}</b> (${t.players ? Number(t.players) + ' משתתפים, ' : ''}${PG_total(t)} נק׳${t.ready ? '' : ', לא מוכנה'})`).join(' · ')}</div>` : ''}
      <div class="order-actions" style="margin-top:6px">${nx && s && s.phase !== 'end' ? `<button type="button" class="game-btn" data-next="${esc(g.gameId)}" data-step="${nx[0]}" data-t="${esc(nx[1])}">⏭️ לשלב הבא: ${esc(nx[1])}</button>` : ''}
        ${tel}${help}${btn('people', '👥 שינוי מספר משתתפים')}${btn('date', '📅 שינוי תאריך')}${btn('note', o && o.adminNote ? '📝 עריכת ההערה שלי' : '📝 הערה שלי')}</div>
      ${o && o.adminNote ? `<div class="pi-note">📝 ההערה שלי: ${esc(o.adminNote)}</div>` : ''}
      <div class="smallnote" style="margin-top:4px">📺 מקרן: <a href="${GAME_BASE}screen.html?g=${esc(g.gameId)}" target="_blank" rel="noopener" dir="ltr">${GAME_BASE}screen.html?g=${esc(g.gameId)}</a> · 📱 טלפונים: <a href="${GAME_BASE}play.html?g=${esc(g.gameId)}" target="_blank" rel="noopener" dir="ltr">${GAME_BASE}play.html?g=${esc(g.gameId)}</a></div>
      ${jumpCtl(g.gameId)}</div>`;
  }).join('');
}
/* Ayelet 24.12.26 ("after they played - a button 'tell us how it was', like Hanukkah") */
function howWasIt(o) {
  const p = String(o.phone || '').replace(/\D/g, ''); if (!p) return '';
  const to = p.startsWith('0') ? '972' + p.slice(1) : p;
  const t = `שלום ${o.buyerName}, תודה ששיחקתם בפיני הבלש! 🕵️🎉\nנשמח מאוד לשמוע איך היה 🙂\nמה הכי אהבתם? היה משהו שלא הסתדר, או משהו שאפשר לשפר?\n\nאפשר פשוט לענות כאן בהודעה (גם הקלטה קולית 🎙️).\nתודה רבה! 😊`;
  return `<a class="game-btn" style="text-decoration:none;background:#25d366;color:#fff" target="_blank" rel="noopener" href="https://wa.me/${to}?text=${encodeURIComponent(t)}">💬 וואטסאפ ללקוח: "איך היה?"</a>`;
}
const PG_total = t => (t.scores || []).reduce((a, b) => a + (Number(b) || 0), 0);
document.addEventListener('click', async e => {
  const b = e.target.closest('[data-next]'); if (!b) return;
  if (!confirm(`להעביר את המשחק עכשיו ל"${b.dataset.t}"? כל המסכים יעברו לשם.`)) return;
  b.disabled = true;
  try { await setDoc(doc(collection(db, 'piniGames', b.dataset.next, 'cmd')), { step: Number(b.dataset.step), at: serverTimestamp() }); b.textContent = '✔ הועבר'; }
  catch (err) { console.warn(err); alert('לא הצלחנו להעביר. בדקי את האינטרנט ונסי שוב.'); b.disabled = false; }
});
setInterval(drawLive, 20000);

/* ---------- the price list (settings/piniPricing; until it is saved the page uses the Hanukkah price list) ---------- */
async function loadPrice() {
  try {
    const s = await getDoc(doc(db, 'settings', 'piniPricing'));
    const h = s.exists() ? s : await getDoc(doc(db, 'settings', 'pricing'));
    if (h.exists() && Number(h.data().basePrice) > 0) { const d = h.data(); PRICING = { basePrice: +d.basePrice, baseUpTo: +d.baseUpTo || 20, perExtra: +d.perExtra || 0, cap: +d.cap || 0 }; }
    document.getElementById('piPriceMsg').textContent = (s.exists() ? 'כרגע: ' : 'עוד לא נשמר מחירון לפיני, אז הדף משתמש במחירון של חנוכה: ') + example();
  } catch (e) { console.warn('pini price', e); }
  [['piBase', 'basePrice'], ['piUpTo', 'baseUpTo'], ['piExtra', 'perExtra'], ['piCap', 'cap']].forEach(([id, k]) => document.getElementById(id).value = PRICING[k]);
}
async function savePrice() {
  const msg = document.getElementById('piPriceMsg'), v = id => Math.round(Number(document.getElementById(id).value));
  const p = { basePrice: v('piBase'), baseUpTo: v('piUpTo'), perExtra: v('piExtra'), cap: v('piCap') };
  if (!(p.basePrice >= 1 && p.basePrice <= 100000) || !(p.baseUpTo >= 2) || !(p.perExtra >= 0) || !(p.cap >= 0)) { msg.textContent = 'צריך מספרים: מחיר בסיס לפחות 1, ומשתתפים בבסיס לפחות 2.'; return; }
  try { await setDoc(doc(db, 'settings', 'piniPricing'), { ...p, updatedAt: serverTimestamp() }); PRICING = p; msg.textContent = 'נשמר ✓ המחירים בדף של פיני התעדכנו. לדוגמה: ' + example(); }
  catch (e) { console.warn(e); msg.textContent = 'לא הצלחנו לשמור. בדקי את האינטרנט ונסי שוב.'; }
}
/* ---------- coupons (piniCoupons = only a fingerprint of the code, public; settings/piniSecret = the real codes, admin only) ---------- */
async function loadCoupons() {
  try { const s = await getDoc(doc(db, 'settings', 'piniSecret')); coupons = s.exists() ? (s.data().coupons || []).map(c => ({ ...c, saved: c.code })) : []; } catch (e) { console.warn('pini coupons', e); }
  drawCoupons();
}
function drawCoupons() {
  const el = document.getElementById('piCp'); if (!el) return;
  el.innerHTML = coupons.map((c, i) => c.removed ? '' : `<div class="order-actions" style="margin:6px 0"><input data-cp="code" data-i="${i}" dir="ltr" placeholder="קוד" value="${esc(c.code)}" style="width:130px">
    <label><input data-cp="percent" data-i="${i}" type="number" min="1" max="100" value="${Number(c.percent) || 10}" style="width:70px"> %</label>
    <label><input data-cp="active" data-i="${i}" type="checkbox"${c.active ? ' checked' : ''}> פעיל</label>
    <button class="game-btn" type="button" data-cpdel="${i}">הסרה</button></div>`).join('') || '<p class="smallnote">אין עדיין קופונים לפיני.</p>';
  el.oninput = el.onchange = e => { const t = e.target, c = coupons[+t.dataset.i]; if (!c || !t.dataset.cp) return; c[t.dataset.cp] = t.type === 'checkbox' ? t.checked : t.type === 'number' ? Math.round(+t.value) : t.value; };
  el.onclick = e => { const i = e.target.dataset.cpdel; if (i == null) return; coupons[+i].removed = true; coupons = coupons.filter(c => !c.removed || c.saved); drawCoupons(); };
}
async function saveCoupons() {
  const msg = document.getElementById('piCpMsg');
  const keep = coupons.filter(c => !c.removed && norm(c.code));
  if (keep.some(c => !(c.percent >= 1 && c.percent <= 100))) { msg.textContent = 'האחוז צריך להיות בין 1 ל-100.'; return; }
  try {
    for (const c of coupons) if (c.saved && (c.removed || norm(c.saved) !== norm(c.code))) await deleteDoc(doc(db, 'piniCoupons', await sha(c.saved)));
    for (const c of keep) await setDoc(doc(db, 'piniCoupons', await sha(c.code)), { active: !!c.active, percent: Math.round(c.percent), updatedAt: serverTimestamp() });
    await setDoc(doc(db, 'settings', 'piniSecret'), { coupons: keep.map(c => ({ code: norm(c.code), percent: Math.round(c.percent), active: !!c.active })), updatedAt: serverTimestamp() }, { merge: true });
    coupons = keep.map(c => ({ code: norm(c.code), percent: Math.round(c.percent), active: !!c.active, saved: norm(c.code) }));
    drawCoupons(); msg.textContent = 'נשמר ✓ הקופונים פעילים בדף של פיני.';
  } catch (e) { console.warn(e); msg.textContent = 'לא הצלחנו לשמור. בדקי את האינטרנט ונסי שוב.'; }
}
/* ---------- the AI credit: Pini talks with the same Anthropic account as Elkana (settings/aiUsage, counted by the server) ---------- */
async function loadCredit() {
  const box = document.getElementById('piCredit'); if (!box) return;
  let u = {};
  try { const s = await getDoc(doc(db, 'settings', 'aiUsage')); u = s.exists() ? s.data() : {}; } catch (e) { console.warn(e); box.innerHTML = '<h3>🤖 הקרדיט של פיני</h3><p class="smallnote">לא נטען. רענני את הדף.</p>'; return; }
  const budget = Number(u.budgetUsd) || 5, spent = Number(u.spentUsd) || 0, pct = Math.min(100, Math.round(spent / budget * 100)), left = Math.max(0, budget - spent);
  const warn = u.creditProblem ? '<p class="warn" style="font-size:17px"><strong>🔴 הקרדיט ב־Anthropic נגמר (או שהמפתח לא עובד)!</strong> טעני קרדיט ב־console.anthropic.com ← Billing.</p>'
    : pct >= 80 ? `<p class="warn" style="font-size:17px"><strong>🟠 נוצלו ${pct}% מהקרדיט, כדאי לטעון עכשיו</strong> (console.anthropic.com ← Billing).</p>` : '';
  box.innerHTML = `<h3>🤖 הקרדיט של פיני (Anthropic)</h3>${warn}
    <p>נוצלו בערך <strong>$${spent.toFixed(2)}</strong> מתוך <strong>$${budget}</strong> שטענת. נשארו בערך <strong>$${left.toFixed(2)}</strong>.</p>
    <div style="background:#eee;border-radius:8px;height:14px;overflow:hidden"><div style="height:100%;width:${pct}%;background:${pct >= 80 || u.creditProblem ? '#c0392b' : '#2e9d5b'}"></div></div>
    <p class="smallnote">פיני ואלקנה מדברים מאותו חשבון Anthropic, ולכן זה אותו קרדיט בדיוק כמו בלשונית חנוכה. כשטוענים קרדיט, מעדכנים פעם אחת בלשונית חנוכה ("💳 טענתי קרדיט"), וזה מתעדכן גם כאן. פיני מדבר בקול חי בכל משחק (בערך 20 משפטים למשחק).</p>`;
}

export function start() { if (mount()) { listen(); loadPrice(); loadCoupons(); loadCredit(); loadTests(); } }
