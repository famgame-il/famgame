/* ===================== התקשורת במשחק האמיתי — דרך השרת של משחק המשפחה (Firestore, minyan-540d0) =====================
   !!!חשוב (06.12.26): המשחק רץ על אותו שרת ואותו חשבון של getfamgame.com, אבל באוספים משלו — לא נוגע במשחק המשפחה:
     shevaCodes/{קוד}              — קוד המשחק (6 ספרות) → איזה משחק, התאריך, מתי פתוח
     shevaGames/{משחק}/live/host   — איזה מחשב הוא המקרן (נכנס עם סיסמת המקרן מהמייל)
     shevaGames/{משחק}/live/state  — מצב המשחק (רק המקרן כותב, כל הטלפונים קוראים)
     shevaGames/{משחק}/players     — מי נכנס (כל טלפון כותב רק את עצמו)
     shevaGames/{משחק}/answers     — תשובות (רק בזמן הכתיבה, רק המקרן קורא)
     shevaGames/{משחק}/ratings     — כוכבים (רק בזמן הכוכבים, רק המקרן קורא)
     shevaGames/{משחק}/rateSets    — מה כל משתתף מקבל לדרג (רק המקרן כותב, כל אחד קורא רק את שלו)
   הכללים בכללי-אבטחה-Firestore.txt (החלק "שבע ברכות"). */
import { initializeApp } from './firebase-app.js';
import { initializeAuth, browserLocalPersistence, browserSessionPersistence, signInAnonymously, onAuthStateChanged, connectAuthEmulator } from './firebase-auth.js';
import { getFirestore, connectFirestoreEmulator, doc, getDoc, setDoc, onSnapshot, collection, query, where, writeBatch, serverTimestamp } from './firebase-firestore.js';

const CONFIG = {
  apiKey: 'AIzaSyD2RqHxKKtaVNQcSfSmvun88noAr6YhFr8', authDomain: 'minyan-540d0.firebaseapp.com', projectId: 'minyan-540d0',
  storageBucket: 'minyan-540d0.firebasestorage.app', messagingSenderId: '564612348806', appId: '1:564612348806:web:091f4f1ebbb9a4fb9f8a07'
};
const params = new URLSearchParams(location.search + '&' + location.hash.replace(/^#/, ''));
const LOCAL = /^(localhost|127\.0\.0\.1)$/.test(location.hostname);
const EMU = LOCAL && params.has('emu');                 // בדיקה על הסימולטור של Firebase (רק במחשב)
const app = initializeApp(EMU ? { ...CONFIG, projectId: 'demo-famgame', apiKey: 'demo-key' } : CONFIG, 'sheva');
/* !!!חשוב: כל טלפון שומר את הזהות שלו (גם אחרי רענון הדף הוא אותו משתתף). tab=1 — כל לשונית משתתף אחר (לבדיקות) */
const auth = initializeAuth(app, { persistence: params.has('tab') ? browserSessionPersistence : browserLocalPersistence });
const db = getFirestore(app);
if (EMU) { connectAuthEmulator(auth, 'http://127.0.0.1:9099', { disableWarnings: true }); connectFirestoreEmulator(db, '127.0.0.1', 8085); }

const code = (params.get('c') || params.get('code') || '').replace(/\D/g, '').slice(0, 6);
const ms = t => (t && t.toMillis ? t.toMillis() : Number(t) || 0);

/* כניסה (אנונימית) + חיפוש הקוד. מחזיר {uid, code, gameId, gameDate, from, until, test} או {error} */
async function open(c) {
  c = String(c || code).replace(/\D/g, '');
  if (!/^\d{6}$/.test(c)) return { error: 'no-code' };
  try {
    const user = auth.currentUser || await new Promise(res => { const st = onAuthStateChanged(auth, u => { if (u) { st(); res(u); } }); signInAnonymously(auth).catch(() => {}); setTimeout(() => res(auth.currentUser), 15000); });
    if (!user) return { error: 'net' };
    const s = await getDoc(doc(db, 'shevaCodes', c));
    if (!s.exists()) return { error: 'bad-code' };
    const d = s.data();
    Net.myId = user.uid;
    return { uid: user.uid, code: c, gameId: d.gameId, gameDate: d.gameDate || '', from: ms(d.from), until: ms(d.until), test: !!d.test };
  } catch (e) { console.warn('sheva open', e); return { error: e && e.code === 'permission-denied' ? 'closed' : 'net' }; }
}
const gref = (g, ...p) => doc(db, 'shevaGames', g, ...p);

/* ===================== טלפון ===================== */
function startPhone(g) {
  let st = null, rs = null, recvAt = 0;
  const out = () => {
    if (!st) return;
    const s = { ...st, _recv: recvAt, left: Math.max(0, (st.left || 0) - (Date.now() - recvAt)) };
    // !!!חשוב: רשימת הכוכבים של הטלפון הזה מגיעה ממסמך משלו (rateSets) — לכל אחד רק שלו
    s.rateSet = rs && rs.gid === st.gid && rs.qi === st.qi ? { [g.uid]: rs.list || [] } : {};
    Net.deliver({ t: 'state', s });
  };
  onSnapshot(gref(g.gameId, 'live', 'state'), snap => { if (!snap.exists()) return; st = snap.data(); recvAt = Date.now(); out(); },
    e => { console.warn('state', e); Net.deliver({ t: 'net-error', code: e.code }); });
  onSnapshot(gref(g.gameId, 'rateSets', g.uid), snap => { rs = snap.exists() ? snap.data() : null; out(); }, e => console.warn('rateSet', e));
  const put = (path, data) => setDoc(gref(g.gameId, ...path), data).catch(e => { console.warn('send', path[0], e); Net.deliver({ t: 'send-error', what: path[0], code: e.code }); });
  Net.impl = {
    send(m) {
      if (m.t === 'join') return put(['players', g.uid], { name: String(m.name).trim().slice(0, 20), g: m.g === 'm' ? 'm' : 'f', at: serverTimestamp() });
      if (m.t === 'answer') return put(['answers', `${g.uid}_${m.gid}_${m.qi}`], { gid: m.gid, qi: m.qi, emo: String(m.emo).slice(0, 40), text: String(m.text).slice(0, 160) });
      if (m.t === 'rate') return put(['ratings', `${g.uid}_${m.gid}_${m.qi}`], { gid: m.gid, qi: m.qi, stars: m.stars || {} });
    }
  };
}

/* ===================== המקרן (מנהל המשחק) ===================== */
/* key = סיסמת המקרן מהמייל. מחזיר {ok} או {error} */
async function claim(g, key) {
  key = String(key || '').trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
  if (!key) return { error: 'no-key' };
  try { await setDoc(gref(g.gameId, 'live', 'host'), { uid: g.uid, key, at: serverTimestamp() }); return { ok: true, key }; }
  catch (e) { console.warn('claim', e); return { error: e.code === 'permission-denied' ? 'bad-key' : 'net' }; }
}
async function readState(g) {
  try { const s = await getDoc(gref(g.gameId, 'live', 'state')); return s.exists() ? s.data() : null; } catch (e) { console.warn('readState', e); return null; }
}
function startScreen(g, { onLost } = {}) {
  /* מחשב אחר נכנס כמקרן עם הסיסמה? המקרן הזה מפסיק לנהל */
  onSnapshot(gref(g.gameId, 'live', 'host'), snap => { if (snap.exists() && snap.data().uid !== g.uid && onLost) onLost(); }, e => { if (e.code === 'permission-denied' && onLost) onLost(); });
  /* מי נכנס */
  onSnapshot(collection(db, 'shevaGames', g.gameId, 'players'), snap => snap.docChanges().forEach(ch => {
    if (ch.type === 'removed') return;
    const d = ch.doc.data(); Net.deliver({ t: 'join', id: ch.doc.id, name: d.name, g: d.g });
  }), e => console.warn('players', e));
  /* תשובות וכוכבים — רק של המשחק הנוכחי (gid). משחק חדש עם אותם משתתפים = gid חדש → מאזינים מחדש */
  let gid = null, unA = null, unR = null;
  const listen = newGid => {
    if (newGid === gid) return; gid = newGid; if (unA) unA(); if (unR) unR(); unR = null;
    const my = gid; let first = true;
    unA = onSnapshot(query(collection(db, 'shevaGames', g.gameId, 'answers'), where('gid', '==', gid)), snap => {
      snap.docChanges().forEach(ch => {
        if (ch.type !== 'added') return; const d = ch.doc.data(), uid = ch.doc.id.split('_')[0];
        Net.deliver({ t: 'answer', id: uid, aid: ch.doc.id, gid: d.gid, qi: d.qi, emo: d.emo, text: d.text });
      });
      // הכוכבים מתייחסים לתשובות — מאזינים להם רק אחרי שכל התשובות נטענו (חשוב כשהמקרן מתרענן באמצע)
      if (first && my === gid) { first = false;
        unR = onSnapshot(query(collection(db, 'shevaGames', g.gameId, 'ratings'), where('gid', '==', gid)), snap2 => snap2.docChanges().forEach(ch => {
          if (ch.type !== 'added') return; const d = ch.doc.data(), uid = ch.doc.id.split('_')[0];
          Net.deliver({ t: 'rate', id: uid, gid: d.gid, qi: d.qi, stars: d.stars || {} });
        }), e => console.warn('ratings', e));
      }
    }, e => console.warn('answers', e));
  };
  /* כתיבת המצב: לכל היותר פעם ב־350ms (עם הרבה משתתפים — לא כתיבה על כל ✔), תמיד המצב האחרון */
  let pending = null, timer = null, lastWrite = 0, rsKey = '', chain = Promise.resolve();
  /* !!!חשוב: כתיבה אחת בכל פעם, לפי הסדר — רשימות הכוכבים נכתבות לפני שהטלפונים רואים "נותנים כוכבים" */
  const flush = () => { timer = null; chain = chain.then(write); };
  const write = async () => {
    const s = pending; pending = null; if (!s) return;
    lastWrite = Date.now();
    const { rateSet, ...rest } = s;
    rest.left = Math.max(0, (s.endsAt || 0) - Date.now());
    try {
      const k = `${s.gid}-${s.qi}`;
      if (s.phase === 'rate' && rateSet && rsKey !== k) {   // פעם אחת בכל סבב כוכבים: לכל משתתף הרשימה שלו
        const ids = Object.keys(rateSet).filter(id => !/^bot/.test(id));
        for (let i = 0; i < ids.length; i += 400) {
          const b = writeBatch(db);
          ids.slice(i, i + 400).forEach(id => b.set(gref(g.gameId, 'rateSets', id), { gid: s.gid, qi: s.qi, list: rateSet[id] }));
          await b.commit();
        }
        rsKey = k;
      }
      await setDoc(gref(g.gameId, 'live', 'state'), { ...JSON.parse(JSON.stringify(rest)), at: serverTimestamp() });   // at = מתי המקרן כתב לאחרונה (בניהול: "פעיל עכשיו")
    } catch (e) { console.warn('state write', e); if (e.code === 'permission-denied' && onLost) onLost(); }
  };
  Net.impl = {
    send(m) {
      if (m.t !== 'state') return;
      listen(m.s.gid);
      pending = m.s;
      if (!timer) timer = setTimeout(flush, Math.max(0, 350 - (Date.now() - lastWrite)));
    }
  };
}

window.Fire = { code, emu: EMU, open, startPhone, claim, readState, startScreen };
window.dispatchEvent(new Event('fire-ready'));
