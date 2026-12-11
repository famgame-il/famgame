/* ===================== קוד משותף: מסך המשחק + הטלפונים ===================== */
/* זמנים — !!!חשוב: תוכנית של כ־40 דקות (בערך 35–45, תלוי כמה מהר כולם עונים) */
const NQ = 13;                // the most questions in a game (each side) = all the questions in the bank (questions.js, 13 a side)
/* (10.12.26, Ayelet: "everyone gets 10 questions, then an option to add another") - 10 always; after the 10th the projector asks, up to NQ */
const NQ_BASE = 10;
const MORE_SEC = 40;          // nobody pressed? go on to the stars
const LIMITS = {5:2, 4:2};    // בכל שאלה: 5 כוכבים רק לשתי תשובות, 4 כוכבים רק לשתיים
const COUNTDOWN_SEC = 10;   // (11.12.26, Ayelet: "10 seconds after the video, not 20") the last call after the video     // השעון לפני שמתחילים
const WRITE_SEC = 150;        // זמן לכתוב תשובה לכל שאלה
const RATE_SEC = 90;          // זמן לתת כוכבים לכל שאלה
const SWITCH_SEC = 20;        // "מחליפים תפקידים" — 20 שניות, שיספיקו לקרוא
const REVEAL_SEC = 20;       // אחרי הכוכבים של כל שאלה: "הטיפ הכי טוב בשאלה הזאת"
const MAX_RATE = 8;           // !!!חשוב: כל משתתף מקבל לכל היותר 8 תשובות לדרג בכל שאלה (גם כשיש 40 משתתפים)
const FINAL_SEC = 10;        // ספירה לאחור גדולה כשהזמן נגמר ועוד לא כולם סיימו

const $ = id => document.getElementById(id);
const esc = s => String(s).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const G = (p, m, f) => p.g === 'm' ? m : f;
const bankFor = p => p.g === 'm' ? 'f' : 'm';            // עזרת גברים עונה בתפקיד הכלה, עזרת נשים בתפקיד החתן
const stickersFor = p => p.g === 'm' ? STICKERS.b : STICKERS.g;   // והאימוג'י מתאים לתפקיד
const hostFor = p => p.g === 'm' ? 'bride' : 'groom';     // עזרת גברים רואה את הכלה, עזרת נשים רואה את החתן
const rnd = a => a[Math.floor(Math.random()*a.length)];
const shuffle = a => { a = a.slice(); for (let i=a.length-1;i>0;i--){const j=Math.floor(Math.random()*(i+1));[a[i],a[j]]=[a[j],a[i]];} return a; };
const f1 = x => x.toFixed(1);

let usedLines = new Set();
function pick(list, p) {        // משפט שעוד לא נאמר במשחק הזה
  let opts = list.filter(l => !usedLines.has(l)); if (!opts.length) opts = list;
  const l = rnd(opts); usedLines.add(l);
  return esc(l).replace(/\{name\}/g, p ? esc(p.name) : '');
}
const say = (pool, p) => pick(LINES[hostFor(p)][pool], p);   // הכלה/החתן מדברים אל המשתתף
const sayS = pool => pick(LINES.screen[pool]);               // החתן מדבר אל כולם במסך

/* ===================== צלילים ===================== */
let actx = null;
document.addEventListener('pointerdown', () => { if (!actx) try { actx = new (window.AudioContext||window.webkitAudioContext)(); } catch(e){} });
function tone(freq, vol, len) {
  if (!actx) return;
  const o = actx.createOscillator(), g = actx.createGain();
  o.type = 'square'; o.frequency.value = freq;
  g.gain.setValueAtTime(vol, actx.currentTime);
  g.gain.exponentialRampToValueAtTime(.0001, actx.currentTime + len);
  o.connect(g); g.connect(actx.destination); o.start(); o.stop(actx.currentTime + len + .02);
}
const tick = final => final ? tone(660, .12, .35) : tone(1500, .05, .03);
const beep = high => tone(high ? 990 : 520, .1, .18);

/* ===================== המנחה ===================== */
['groom','bride'].forEach(w => ['welcome','cheer','point','yay','think','shock','wink','heart','trophy','shrug']
  .forEach(p => { const i = new Image(); i.src = `sheva-${w}-${p}.jpg`; }));
const host = (who, pose, html, cls='') =>
  `<div class="host ${cls}"><div class="hw"><img class="talk" src="sheva-${who}-${pose}.jpg" alt="${who==='groom'?'החתן':'הכלה'}"></div><div class="bubble">${html}</div></div>`;
function hostSays(id, who, pose, html, cls='') {
  const el = $(id); if (el) el.outerHTML = host(who, pose, html, cls).replace('class="host', `id="${id}" class="host`);
}

/* ===================== שעון ומי בפנים ===================== */
function timerUI(left, total) {
  const tl = $('tl'), tb = $('tb'), s = Math.ceil(left/1000);
  if (tl) { tl.textContent = s > 0 ? `⏱️ נשארו ${s} שניות` : '⏰ נגמר הזמן!'; tl.classList.toggle('low', s <= 10); }
  if (tb) tb.style.width = Math.max(0, Math.min(100, left/total*100)) + '%';
}
const chipsHTML = (list, done) => list.map(p => {
  const ok = done && done.includes(p.id);
  return `<span class="chip ${ok?'ok':''}">${ok?'✔ ':''}${esc(p.name)}${p.bot?' 🤖':''}</span>`;
}).join('') || '<span class="hint">עוד אף אחד...</span>';

/* ===================== התוצאות — אותו סדר במקרן ובטלפונים, כולם ביחד =====================
   0 תופים · 1 עזרת גברים מול עזרת נשים · 2 האלוף של עזרת גברים · 3 האלופה של עזרת נשים
   4 מקום שלישי · 5 מקום שני · 6 תופים · 7 מקום ראשון (קונפטי) · 8 הסוף */
const RES_STEPS = 8;
const RES_WAIT = [9800, 7000, 3500, 3500, 6300, 3500, 10000, 5000];   // (11.12.26: step 0 = 3 s tune + the 5.6 s groom video) (10.12.26) room for the drum rolls / booms (screen.html resultsSound)   // כמה זמן כל שלב נשאר לפני הבא
const CLOSING_LINE = 'תודה רבה לכולכם! 💛<br>תודה שבאתם לשמוח איתנו בשמחה שלנו.<br>ועכשיו — <b>כפיים לכולם!</b> 👏👏👏';
/* (10.12.26, Ayelet: "how many rated each answer") - "(8 דירוגים)" next to an average */
const nR = s => s && s.n ? ` <small>(${s.n} ${s.n === 1 ? 'דירוג' : 'דירוגים'})</small>` : '';
function resultsHTML(r, step) {
  const sc = r.score, w = sc[0];
  const men = sc.filter(s => s.g === 'm'), women = sc.filter(s => s.g === 'f');
  const tm = r.tm, tf = r.tf;
  const tn = x => f1(tm) === f1(tf) && tm !== tf ? x.toFixed(2) : f1(x);   // שלא ייראה תיקו כשיש מנצח
  const box = (k, html, cls='') => step >= k ? `<div class="place ${cls} ${step === k ? '' : 'still'}">${html}</div>` : '';
  const talk = [
    ['groom','shock','🥁🥁🥁 תופים... בואו נראה מי נתן את הטיפים הכי טובים!'],
    tm === tf ? ['groom','wink','תיקו בין עזרת גברים לעזרת נשים! זה מה שנקרא שלום בית 🤝']
      : tm > tf ? ['bride','yay','עזרת גברים ניצחה! סוף סוף מישהו מבין אותנו 😄']
                : ['groom','yay','עזרת נשים ניצחה... כצפוי. אני רושם הכול בפנקס 📒'],
    ['bride','trophy', men[0] ? `האלוף של עזרת גברים: <b>${esc(men[0].name)}</b>! 🏅` : ''],
    ['groom','trophy', women[0] ? `האלופה של עזרת נשים: <b>${esc(women[0].name)}</b>! 🏅` : ''],
    ['groom','point','ועכשיו — המקומות של כל הערב! מקום שלישי...'],
    ['groom','wink','מקום שני...'],
    // (10.12.26, Ayelet: "let's give a round of applause for first place, and then he brings first place")
    ['groom','shock','🥁🥁🥁 רגע של מתח... אפילו מתחת לחופה לא הייתי כל כך לחוץ!<br><b>בואו נעשה כפיים למקום הראשון!</b> 👏👏👏'],
    [hostFor(w),'trophy', `מקום ראשון: ${esc(w.name)}! מהיום ${G(w,'אתה היועץ הרשמי','את היועצת הרשמית')} שלנו 🏆`],
    // (10.12.26, Ayelet: "a closing line - thank you for coming to share our simcha, and a round of applause") - keep in step with make-groom-voice.cjs
    ['groom','cheer', CLOSING_LINE]
  ][Math.min(step, 8)];
  return `${host(talk[0], talk[1], talk[2], step === 0 || step === 6 ? 'big' : '')}
    ${step >= 1 ? `<div class="teams ${step === 1 ? 'pp' : ''}">
      <div class="team ${tm>=tf?'win':''}"><img src="sheva-bride-yay.jpg" alt=""><div>עזרת גברים</div><div class="n">${tn(tm)}⭐</div><div class="hint">ממוצע כוכבים</div></div>
      <div class="team ${tf>=tm?'win':''}"><img src="sheva-groom-yay.jpg" alt=""><div>עזרת נשים</div><div class="n">${tn(tf)}⭐</div><div class="hint">ממוצע כוכבים</div></div>
    </div>` : ''}
    ${men[0] ? box(2, `🏅 האלוף של עזרת גברים: <b>${esc(men[0].name)}</b> · ${f1(men[0].avg)}⭐${nR(men[0])}<br><small>הכי טוב בעזרת גברים</small>`) : ''}
    ${women[0] ? box(3, `🏅 האלופה של עזרת נשים: <b>${esc(women[0].name)}</b> · ${f1(women[0].avg)}⭐${nR(women[0])}<br><small>הכי טובה בעזרת נשים</small>`) : ''}
    ${step >= 4 ? '<h2 style="margin-top:16px">🏆 המקומות של הערב</h2>' : ''}
    ${box(7, `🥇 מקום ראשון: <b>${esc(w.name)}</b> · ${f1(w.avg)}⭐${nR(w)}`, 'first')}
    ${sc[1] ? box(5, `🥈 מקום שני: <b>${esc(sc[1].name)}</b> · ${f1(sc[1].avg)}⭐${nR(sc[1])}`) : ''}
    ${sc[2] ? box(4, `🥉 מקום שלישי: <b>${esc(sc[2].name)}</b> · ${f1(sc[2].avg)}⭐${nR(sc[2])}`) : ''}`;
}

/* 10, 9, 8... — כשהזמן נגמר ועוד לא כולם סיימו, כולם רואים (מקרן וטלפונים) */
function finalCount(left, show) {
  let el = $('fc'); const s = Math.ceil(left/1000);
  if (!show || s < 1 || s > FINAL_SEC) { if (el) el.remove(); return; }
  if (!el) { el = document.createElement('div'); el.id = 'fc'; el.className = 'fc'; document.body.appendChild(el); }
  if (el.dataset.s !== String(s)) { el.dataset.s = s; el.textContent = s; el.classList.remove('pp'); void el.offsetWidth; el.classList.add('pp'); beep(s <= 3); }
}
const someoneLeft = S => (S.phase === 'write' || S.phase === 'rate') && !S.players.every(p => S.done.includes(p.id));

/* אחרי הכוכבים של כל שאלה: הטיפ הכי טוב של כל צד (בלי שמות) */
function revealHTML(S) {
  const rv = S.reveal || {}, card = (b, title) => {
    const a = rv[b]; if (!a) return '';
    return `<div class="best pp" style="margin-bottom:12px"><span class="role">${title}</span>
      <div class="hint" style="text-align:right">${esc(a.q)}</div>
      <div class="ans" style="margin:8px 0 0"><div class="top"><img class="si" src="${stickerSrc(a.emo)}" alt=""><span class="t">${esc(a.text)}</span></div>
      <div style="text-align:center;font-weight:700;color:var(--navy);margin-top:6px">${f1(a.avg)}⭐</div></div></div>`;
  };
  return `<div class="progress">שאלה ${S.qi+1} מתוך ${S.nq || NQ}</div>
    <div class="tbar"><i id="tb"></i></div>
    ${host('groom', ['wink','yay','heart','cheer','point'][S.qi % 5], pick(LINES.screen.reveal))}
    <h2>💡 הטיפים הכי טובים בשאלה הזאת</h2>
    ${card('m', '🤵 מה עזרת נשים ענו בתפקיד החתן')}${card('f', '💐 מה עזרת גברים ענו בתפקיד הכלה')}
    ${!rv.m && !rv.f ? '<p class="sub">לא היו תשובות בשאלה הזאת 🤷</p>' : ''}`;
}

function showNewest() {             // מה שנחשף עכשיו — שיהיה מול העיניים, גם בטלפון קטן
  setTimeout(() => { const n = document.querySelector('.place:not(.still), .teams.pp'); if (n) n.scrollIntoView({block:'center', behavior:'smooth'}); }, 80);
}

function confetti() {
  const items = ['🎉','✨','⭐','🎊','💛'];
  for (let i=0;i<40;i++) { const d=document.createElement('div'); d.className='confetti'; d.textContent=rnd(items);
    d.style.left=Math.random()*100+'vw'; d.style.animationDuration=(2.5+Math.random()*2.5)+'s'; d.style.animationDelay=Math.random()+'s';
    document.body.appendChild(d); setTimeout(()=>d.remove(),6000); }
}

/* ===================== תקשורת בין המסך לטלפונים =====================
   !!!חשוב (06.12.26): במשחק האמיתי ההודעות עוברות דרך השרת של משחק המשפחה (Firestore) — net-fire.js מחבר את זה
   (Net.impl). בלי קוד משחק בכתובת (קובץ מקומי / index.html) — ההדגמה הישנה על מחשב אחד, דרך דף ההדגמה.
   ההודעות עצמן לא השתנו: טלפון → מקרן {t:'join'|'answer'|'rate'}, מקרן → כולם {t:'state', s}. */
const Net = (() => {
  const handlers = [], inFrame = window.parent !== window;
  const deliver = m => { if (m && m.sg) handlers.forEach(h => h(m)); };
  let bc = null;
  const local = {
    start() {
      try { bc = new BroadcastChannel('sheva-brachot'); bc.onmessage = e => deliver(e.data); } catch(e) {}
      window.addEventListener('message', e => deliver(e.data));
    },
    send(m) { if (inFrame) parent.postMessage(m, '*'); else if (bc) bc.postMessage(m); }
  };
  const N = {
    impl: null, myId: null,
    send(m) { m.sg = 1; (N.impl || local).send(m); },
    on(fn) { handlers.push(fn); },
    deliver(m) { if (m) { m.sg = 1; deliver(m); } }
  };
  // יש קוד משחק בכתובת? net-fire.js יחבר את השרת. אחרת — ההדגמה המקומית
  N.online = /[?&#](c|code)=\d{6}/.test(location.search + location.hash) || /[?&]online\b/.test(location.search);
  if (!N.online) local.start();
  return N;
})();

/* Ayelet 11.12.26 - gold sparkles: n glowing dots falling slowly inside host (body = full-screen layer behind everything) */
function goldDots(host, n) {
  if (!host || host.querySelector(':scope>.gd')) return;
  const fix = host === document.body, g = document.createElement('div');
  g.className = 'gd' + (fix ? ' fix' : ''); g.setAttribute('aria-hidden', 'true');
  for (let k = 0; k < n; k++) {
    const i = document.createElement('i'), big = Math.random() < .18;
    const s = big ? 14 + Math.random() * 18 : 2.5 + Math.random() * 4, d = 10 + Math.random() * 14;
    if (big) i.className = 'b';
    i.style.cssText = `left:${(Math.random() * 100).toFixed(1)}%;width:${s.toFixed(1)}px;height:${s.toFixed(1)}px;--d:${d.toFixed(1)}s;--w:${(-Math.random() * d).toFixed(1)}s;--t:${(1.8 + Math.random() * 2.6).toFixed(1)}s;--x:${((Math.random() - .5) * 70).toFixed(0)}px;--y:${(Math.random() * 100).toFixed(0)}%`;
    g.append(i);
  }
  const setH = () => g.style.setProperty('--h', ((fix ? innerHeight : host.offsetHeight) + 60) + 'px');
  host.prepend(g); setH(); addEventListener('resize', setH);
}
document.readyState==='loading' ? addEventListener('DOMContentLoaded',()=>goldDots(document.body,28)) : goldDots(document.body,28);
