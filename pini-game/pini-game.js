'use strict';
/* Ayelet 15/12/2026 - Pini the detective: the whole game flow (local version).
   One "engine" runs the game (on the projector, or on the first phone when there is no projector).
   It owns the game state and moves it forward by itself; the phones only follow it.
   Local version: all tabs of one browser talk over BroadcastChannel and share photos in localStorage.
   Later the same messages can go through the shared server instead. */
const PG = {};

/* ---------- the game, step by step ---------- */
PG.STAGES = [
  {name: 'מבחן המהירות', short: 'מהירות', icon: '🎈', url: 'index.html', cap: 160, capQuick: 50,
   lines: ['מהשמיים ייפלו בלונים עם הפרצופים שלכם.', 'פוצצו רק את הבלונים של הנעדר.', 'נגעתם במישהו אחר? יורדות נקודות!']},
  {name: 'מבחן הערנות', short: 'ערנות', icon: '👁️', url: 'sharp.html', cap: 300, capQuick: 120,
   /* Ayelet 22.12.26: one busy market only (was market, park, mall) */
   lines: ['תופיע מצלמת האבטחה של השוק. הרבה אנשים נכנסים ויוצאים.', 'ספרו כמה פעמים הנעדר מופיע.', 'רושמים את המספר ושולחים.']},
  /* Ayelet 22.12.26: one picture only (cap 450) */
  /* stage 3: 2 pictures x up to 10 close-ups, about 25 seconds each, plus the move between the pictures (Ayelet 15/12: cap 600) */
  {name: 'מבחן החדות', short: 'חדות', icon: '🔍', url: 'דוגמה-חדות/index.html', intro: 8, cap: 450, capQuick: 120, demo: true, recap: 32,
   /* Ayelet 20.12.26: the dog example moved into the explanation before the stage (demo, 32 seconds); the stage itself
      only shows the rules for a few seconds (intro 8) */
   /* Ayelet 15.12.26 - "the stage-3 explanation is not clear enough" */
   lines: ['למעלה מופיע חלק קטן מאוד מתוך ציור גדול.', 'מוצאים איפה הוא בציור, לוחצים בדיוק עליו, ומאשרים "כן".', 'יש 25 שניות לכל חלק. מהר ונכון = יותר נקודות!']},
  /* Ayelet 22.12.26: stage 4 - the captor's house, "when do we break in?" (right after the transition video, no
     explanation step): up to 3 minutes, 6 day buttons, then the solution (about 40 seconds) */
  {name: 'מבחן הבית', short: 'בית', icon: '🏠', url: 'house.html', urlArgs: '&part=house', cap: 230, capQuick: 80,
   lines: ['מתי השבוע אפשר בוודאות לשחרר את הנעדר? כשהחוטף לא בבית יותר מחצי שעה.', 'בוחרים יום ושולחים.', 'מהר ונכון = יותר נקודות!']},
  /* Ayelet 22.12.26: stage 5 - the code room: 5 digits drawn in the room, up to 6 minutes, a hint a minute from
     minute 2, then every digit circled on the picture */
  {name: 'חדר הקוד', short: 'קוד', icon: '🔐', url: 'house.html', urlArgs: '&part=code', cap: 470, capQuick: 110, recap: 54,
   /* Ayelet 22.12.26: Pini leads from the house to the code room - we know when, now the code of the locked door */
   /* (Ayelet: no video - Pini's bubble says it when the house stage is over) */
   say: ['מעולה! עכשיו אנחנו יודעים מתי פורצים.', 'נשאר לגלות רק דבר אחד: את הקוד של הדלת הנעולה, שמאחוריה הנעדר.',
     /* Ayelet 24.12.26: the kidnapper is a bit crazy and forgets everything, so he hid clues to the code in his own room */
     'השגתי תמונה של החדר של החוטף. הוא קצת משוגע ושוכח הכל, אז הוא החביא בכל החדר רמזים לקוד, בשביל עצמו.',
     'בואו נמצא את הרמזים ונפצח את הקוד!'],
   /* Ayelet 24.12.26: examples of what counts - a book open on page 5, a sign with 6 */
   lines: ['הקוד הוא 5 ספרות שכתובות בחדר כמספר: למשל ספר פתוח בעמוד 5 זה 5, ושלט עם המספר 6 זה 6. אבל לא סופרים חפצים: 5 תפוחים זה לא 5!',
     'שימו לב: צריך להקיש את הספרות בסדר הנכון! גם הסדר מסתתר בחדר.',
     /* Ayelet 31.12.26: a digit missed twice is locked, and they go on to the next one */
     'מקישים ספרה אחרי ספרה. נכון = ✅. לכל ספרה 2 ניסיונות, וכל טעות מורידה נקודות. ספרה שלא הצלחתם ננעלת, וממשיכים לבאה.',
     'מדקה 2 אפשר לבקש רמז. כל רמז מוריד קצת נקודות.']}
];
/* Ayelet 20.12.26 "one picture for everyone": stage 2 gets the same seed and the stage's start time on every phone and on
   the projector, so they all draw the same crowd on the same clock */
PG.sharedArgs = s=>s && s.stage === 1 && s.timer ? '&seed=' + encodeURIComponent(s.gameId + '-' + s.step) + '&t0=' + s.timer.at :
  /* stage 3: the stage's start, so the explanation, every close-up and its solution come at the same second everywhere;
     the balloons (Ayelet 21.12.26): they start and end at the same second everywhere */
  s && (s.stage === 2 || s.stage === 0) && s.timer ? '&t0=' + s.timer.at :
  /* Ayelet 22.12.26: the house and the code room (one page, its part) on the same clock everywhere */
  s && s.stage >= 3 && s.timer ? (PG.STAGES[s.stage].urlArgs || '') + '&t0=' + s.timer.at : '';
/* Ayelet 20.12.26 "before every stage load everything the next stage needs": while the step before it runs (video,
   explanation, score), each phone and the projector bring the next stage's files into the browser, a few at a time,
   so the stage opens at once and no picture comes up empty */
PG.STAGE_FILES = [
  aud=>['index.html', 'תמונות/רחוב-לילה.webp', 'common.js', 'facefit.js', 'stage-embed.js'],
  async aud=>{
    const out = ['sharp.html', 'walk.js', 'תמונות/פיני-מבוגר/פנים.jpg'];
    ['שוק'].forEach(p=>out.push('חומרים/זירה-' + p + '.jpg', 'חומרים/זירה-' + p + '.mp4', 'קול/רקע/' + p + '.mp3'));
    try{
      const list = await (await fetch('חומרים/גופים/bodies.json')).json();
      list.filter(b=>!b.off || (aud === 'secular' && !b.lowres)).forEach(b=>out.push('חומרים/גופים/' + b.f + '.webp'));
    }catch(e){}
    return out;
  },
  aud=>{
    const d = 'דוגמה-חדות/';
    /* Ayelet 22.12.26: the warden picture uses the old approved names */
    return [d + 'index.html', d + 'scene.webp', d + 'דוגמה-כלב/כלב.webp', d + 'דוגמה-כלב/כפה.webp']
      .concat(['01', '02', '03', '04', '06', '07', '08', '09', '10', '12', '13'].map(n=>d + 'חלקים-מצוירים/' + n + '.webp'));
  },
  /* Ayelet 22.12.26: the house picture and the code room picture (old approved names) */
  aud=>['house.html', 'דוגמה-חדות/scene2.webp'],
  aud=>['house.html', 'דוגמה-חדות/scene-secular.webp']
];
/* the length of every video, in seconds (the game does not wait for a stuck video much longer than this) */
PG.VID_SECS = {'סרטון/פתיחה.mp4': 56, 'סרטון/שלב-2.mp4': 26, 'סרטון/שלב-3.mp4': 28, 'חומרים/זירה-פארק.mp4': 43, 'סרטון/הכרזה.mp4': 40};
/* Ayelet 22.12.26: o.hd = the full videos from a folder "מקרן" beside them (e.g. סרטון/מקרן/פתיחה.mp4). Not used: the
   projector can get stuck too, so it plays the same light videos as the phones (her choice, the same day) */
PG.vsrc = (file, o)=>o && o.hd ? file.replace(/([^/]+)$/, 'מקרן/$1') : file;
PG._fetched = {};
PG.prefetch = async (s, aud)=>{
  if(!s || s.step == null || s.phase === 'stage') return;
  const nxt = PG.FLOW.slice(s.step + 1).find(f=>f.k === 'stage');
  if(!nxt) return;
  const key = s.gameId + ':' + nxt.stage;
  if(PG._fetched[key]) return;
  PG._fetched[key] = true;
  const files = await PG.STAGE_FILES[nxt.stage](aud);
  let k = 0;
  // 4 at a time, quietly, so the video that plays now is not slowed down
  /* Ayelet 22.12.26 ("the video is stuck on the moon"): on a slow phone the files of the next stage took the line the
     video needs - so while a video plays and is not fully loaded, the files wait */
  /* Ayelet 22.12.26 ("the second video stopped and went on, as if stuck"): "enough to play" was not enough - the
     market files (about 90 pictures and its own video) came back in the middle and took the line. Now the files
     wait until the playing video is loaded to its very end */
  const loaded = v=>v.duration > 0 && v.buffered.length && v.buffered.end(v.buffered.length - 1) >= v.duration - 0.5;
  const vidWait = ()=>[...document.querySelectorAll('video')].some(v=>!v.paused && !v.ended && !loaded(v));
  const worker = async ()=>{ while(k < files.length){ while(vidWait()) await new Promise(r=>setTimeout(r, 1500)); const f = files[k++]; try{ await (await fetch(encodeURI(f), {priority: 'low'})).blob(); }catch(e){} } };
  await Promise.all([worker(), worker(), worker(), worker()]);
};
PG.FLOW = [
  {k: 'lobby'},
  {k: 'video', file: 'סרטון/פתיחה.mp4'},
  {k: 'recap', stage: 0}, {k: 'stage', stage: 0}, {k: 'score', stage: 0},
  {k: 'video', file: 'סרטון/שלב-2.mp4'},
  /* Ayelet 22.12.26: no "let's understand again" before the market - its video already explains it */
  {k: 'stage', stage: 1}, {k: 'score', stage: 1},
  {k: 'video', file: 'סרטון/שלב-3.mp4'},
  {k: 'recap', stage: 2}, {k: 'stage', stage: 2}, {k: 'score', stage: 2},
  /* Ayelet 22.12.26: the transition video (Pini at the park, "more than half an hour") and right after it the house
     picture; then Pini's explanation of the code room (its own video will come later) and the code room */
  {k: 'video', file: 'חומרים/זירה-פארק.mp4'},
  {k: 'stage', stage: 3}, {k: 'score', stage: 3},
  {k: 'recap', stage: 4}, {k: 'stage', stage: 4}, {k: 'score', stage: 4},
  {k: 'video', file: 'סרטון/הכרזה.mp4'},
  {k: 'winners'}
];
PG.RECAP_SECS = 20;     // "let's understand again" waits this long, unless the projector presses "great, got it" (Ayelet 15/12: 15 -> 20, "too short")
PG.SCORE_SECS = 30;     // the stage score waits this long, unless the projector presses "continue" (Ayelet 15/12: 25 seconds; 20/12: 30, and never while Pini talks)
PG.WIN_SECS = 16;       // the winners reveal clock
PG.LINE_GAP = 1.8;      // seconds between the numbered lines of the recap
/* Ayelet 22.12.26 ("no time to read it, he talked while I read, it was a mess"): in an explanation with Pini's bubble
   (st.say) first only the bubble while he says it, then the numbered lines, one every 3.5 seconds */
PG.SAY_SECS = 17;
PG.SAY_LINE_GAP = 6.5; // Ayelet 24.12.26: one and a half seconds more for every box (twice)
PG.SAY_FIRST_EXTRA = 1.5; // Ayelet 24.12.26: and 1.5 more after box 1 (it has a lot of text)
PG.MAX_PLAYERS = 12;
/* Ayelet 21.12.26 "either until the time is up, or everyone answered - then it moves on": once every team still
   playing answered the current question, it ends this many ms later (a moment to see "everyone answered") */
PG.CUT_MS = 2000;

/* ---------- small helpers ---------- */
PG.$ = id=>document.getElementById(id);
PG.esc = t=>String(t == null ? '' : t).replace(/[&<>"']/g, c=>({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'})[c]);
PG.fresh = ()=>({v: 1, gameId: Math.random().toString(36).slice(2, 9), phase: 'lobby', step: 0, stage: null, paused: false,
  timer: null, video: null, teams: {}, players: [], wanted: {name: '', gender: 'm'}, quick: false, hostKind: '', hostTeam: null});
/* time left on the current clock, in ms (frozen while paused) */
PG.left = s=>!s || !s.timer ? 0 : s.paused ? s.timer.left : Math.max(0, s.timer.left - (Date.now() - s.timer.at));
PG.elapsed = s=>s && s.timer ? (s.timer.total - PG.left(s))/1000 : 0;
PG.total = t=>(t.scores || []).reduce((a, b)=>a + (b || 0), 0);
PG.ranking = s=>Object.values(s.teams).filter(t=>t.ready).sort((a, b)=>PG.total(b) - PG.total(a) || a.joinedAt - b.joinedAt);
/* photos are kept apart from the state (they are big): one key per team, one for the wanted person */
PG.photos = id=>{ try{ return JSON.parse(localStorage.getItem('pini-photos-' + id) || '[]'); }catch(e){ return []; } };
PG.face = id=>PG.photos(id)[0] || '';
PG.wantedPhoto = ()=>localStorage.getItem('pini-wanted-photo') || '';
PG.loadState = ()=>{ try{ return JSON.parse(localStorage.getItem('pini-state') || 'null'); }catch(e){ return null; } };
/* who runs the game: a projector tab, or (no projector) the first phone */
/* over the server the beats come every few seconds, so they stay valid longer */
PG.BEAT_MS = ()=>window.PININET && PININET.on ? 9000 : 3500;
PG.screenAlive = ()=>Date.now() - (+localStorage.getItem('pini-screen-beat') || 0) < PG.BEAT_MS() ||
  // over the server: a state sent by a projector in the last 2 minutes (its beat may be slowed in a background window)
  (!!(window.PININET && PININET.on) && Date.now() - (+localStorage.getItem('pini-screen-state') || 0) < 120000);
PG.phoneHost = ()=>{ try{ const h = JSON.parse(localStorage.getItem('pini-phone-host') || 'null'); return h && Date.now() - h.beat < PG.BEAT_MS() ? h.id : null; }catch(e){ return null; } };

/* ---------- Ayelet 15.12.26: Pini talks live, like Elkana (server pini.js) ----------
   The engine asks for a line at each moment, with the facts in plain Hebrew. Only over the server (a ?g= link). */
PG.tname = t=>(t && t.name) || 'קבוצה בלי שם';
PG.pick = a=>a[Math.floor(Math.random()*a.length)];
PG.facts = {
  list: (s, ids)=>ids.map(id=>PG.tname(s.teams[id])).join(', '),
  stageRows: s=>Object.values(s.teams).filter(t=>t.ready).sort((a, b)=>(b.scores[s.stage] || 0) - (a.scores[s.stage] || 0))
    .map(t=>`${PG.tname(t)} ${t.scores[s.stage] == null ? 'לא סיימה' : t.scores[s.stage]}`).join(', '),
  totals: s=>PG.ranking(s).map(t=>`${PG.tname(t)} ${PG.total(t)}`).join(', ')
};
/* a finale line's order is in its key: "...-fin3-..." = the 3rd line of the ending (the screens say them in this order) */
PG.talk = (s, key, moment, facts, to)=>{
  if(!(window.PININET && PININET.on && PININET.hostReq)) return;
  /* Ayelet 22.12.26: 'say' = a ready sentence, sent as is (Pini says exactly these words) */
  PININET.hostReq(s.gameId + '-' + key, moment, s.stage || 0, moment === 'say' ? facts : `הנעדר: ${s.wanted.name || 'בן משפחה'}. ${facts}`, to || 'all');
};
/* the score line of a stage (asked early, when the scores are known, or when the score screen opens - the same key,
   so it is made once); kept until the score screen ("-at-<step>"). Ayelet 23.12.26: about the first and the last only */
PG.scoreTalk = (s, stage, rows)=>{
  const at = PG.FLOW.findIndex(f=>f.k === 'score' && f.stage === stage);
  const last = stage === PG.STAGES.length - 1;
  PG.talk(s, 'score-' + stage + (at >= 0 ? '-at-' + at : ''), last ? 'scoreLast' : 'score', `התוצאות של המבחן, מהראשונה לאחרונה: ${rows}.`);
};
/* a line kept for a later step: "...-say-<step>" (an explanation's ready sentence) or "...-at-<step>" (a score line) */
PG.holdStep = l=>{ const m = /-(?:say|at)-(\d+)$/.exec(l.id || ''); return m ? +m[1] : null; };
PG.finSeq = l=>{ const m = /-fin(\d+)-/.exec(l.id || ''); return m ? +m[1] : 0; };
/* Elkana's rule (Ayelet 15.12.26): a jab about a stage that arrived after the game moved on is not said at all */
PG.hostStale = (s, l)=>{
  /* Ayelet 21.12.26 "the little Pini talked over the opening video": the waiting-room lines (welcome, "a team joined")
     are not said once the game started */
  if(s && s.phase !== 'lobby' && (l.moment === 'welcome' || l.moment === 'teamJoined' || /-join-/.test(l.id || ''))) return true;
  /* a ready sentence belongs to its explanation step: after it, it is not said */
  const hk = PG.holdStep(l);
  if(hk != null) return !!s && (s.step | 0) > hk;
  const m = /-(first|last)-(\d)$/.exec(l.id || '');
  return !!m && !(s && s.phase === 'stage' && s.stage === +m[2]);
};
PG.lineMs = l=>Math.min(9000, 2500 + String(l.text || '').length * 60);
/* Ayelet 22.12.26 ("Pini's voice started long after the text", "the text is there twice"): the ready sentence of an
   explanation (st.say) is asked for already on the score screen before it, so its voice is ready; it is kept and said
   only when its explanation step opens ("...-say-<step>"), as voice only - the explanation shows the words */
PG.sayStep = l=>{ const m = /-say-(\d+)$/.exec(l.id || ''); return m ? +m[1] : null; };
/* Ayelet 01.01.27 ("he said 'הנעדר' about Gali"): a ready sentence follows the missing person's gender */
PG.sayOf = (st, s)=>st.say.map(t=>s && s.wanted && s.wanted.gender === 'f' ? t.replace(/הנעדר(?!ת)/g, 'הנעדרת') : t);
PG.askSay = (s, step)=>{
  const f = PG.FLOW[step];
  if(!f || f.k !== 'recap' || !PG.STAGES[f.stage].say) return;
  /* Ayelet 22.12.26 ("he does not say 10:15 right in Hebrew"): the voice gets the hour in words - only the voice,
     the bubble on the screen keeps the digits */
  const spoken = PG.sayOf(PG.STAGES[f.stage], s).join(' ').replace(/ב[־-]?10:15/g, 'בעשר ורבע');
  PG.talk(s, 'say-' + step, 'say', spoken);
};

/* a game bought on the site (over the server) is one game: once it left the waiting room it cannot start again */
/* Ayelet 21.12.26: the "example faces" buttons are for testing only - a real family never sees them. They show on the
   computer, with ?test=1 in the address, or when the short test version is ticked */
PG.demoOk = s=>!(window.PININET && PININET.on) || /[?&]test=1\b/.test(location.search) || !!(s && s.quick);
PG.oneGameOnly =s=>!!(window.PININET && PININET.on && s && (s.played || (s.phase && s.phase !== 'lobby')));
/* the teams playing this stage, in the same order on every phone and the projector (players of stage 2 in the crowd) */
PG.stageTeams = s=>(s.players && s.players.length ? s.players : Object.keys(s.teams)).filter(id=>s.teams[id]).sort().slice(0, 12);
/* Ayelet 21.12.26: Pini's song (the site's music) plays during the balloons, from its start, in a loop; it stops with
   "stop" and when the stage ends. On = the projector, or (no projector) every phone. Made on the first call. */
PG.songSync = (s, on)=>{
  const want = !!on && !!s && s.phase === 'stage' && s.stage === 0 && !s.paused;
  if(!PG.song){
    if(!want) return;
    PG.song = new Audio(new URL('../pini-music.mp3', location.href).href);
    PG.song.loop = true;
    PG.song.volume = 0.35;
  }
  const song = PG.song;
  if(want && PG.songStep !== s.step){ PG.songStep = s.step; song.currentTime = 0; }
  if(want && song.paused) song.play().catch(()=>{ if(on === true && PG.soundAsk) PG.soundAsk(); });
  if(!want && !song.paused) song.pause();
};
/* the projector could not play Pini's voice (no click on the page yet): one big button that turns the sound on */
PG.soundAsk = ()=>{
  if(PG.$('soundAsk')) return;
  const b = document.createElement('button');
  b.id = 'soundAsk';
  b.type = 'button';
  b.textContent = '🔊 לחצו כאן כדי לשמוע את פיני';
  b.style.cssText = 'position:fixed;z-index:10002;left:50%;top:18px;transform:translateX(-50%);font:900 30px Rubik,Arial,sans-serif;' +
    'padding:16px 30px;border:4px solid #e8b45a;border-radius:20px;background:#c0392b;color:#fff;cursor:pointer;box-shadow:0 8px 24px #000a';
  b.onclick = ()=>{
    PG.audio();
    // a silent sound played inside the click unlocks the page's sound for good
    try{ const a = new Audio('data:audio/wav;base64,UklGRiQAAABXQVZFZm10IBAAAAABAAEAQB8AAEAfAAABAAgAZGF0YQAAAAA='); a.play().catch(()=>{}); }catch(e){}
    b.remove();
  };
  document.body.appendChild(b);
};
/* Pini on the screen: a small older Pini in the corner, a speech bubble and his voice.
   o: {screen: true} on the projector, or {team: ()=>my team id} on a phone; o.state() = the game state now.
   Lines to everyone play on the projector (or on every phone when there is no projector); a line to one team only on its phone. */
PG.hostUI = o=>{
  if(!(window.PININET && PININET.on && PININET.onHost)) return;
  const css = document.createElement('style');
  /* Ayelet 20.12.26: Pini talks at the bottom right, so he never covers the pause / skip buttons (bottom left) */
  css.textContent = `#piniHost{position:fixed;z-index:9999;right:12px;bottom:12px;display:flex;align-items:flex-end;gap:10px;direction:rtl;pointer-events:none;
      max-width:min(92vw,760px);opacity:0;transform:translateY(30px);transition:opacity .35s,transform .35s}
    #piniHost.on{opacity:1;transform:none}
    #piniHost img{width:${o.screen ? 128 : 76}px;height:${o.screen ? 128 : 76}px;border-radius:50%;border:4px solid #e8b45a;box-shadow:0 6px 18px #0008;flex:none;order:1}
    #piniHost.talk img{animation:piniTalk .32s ease-in-out infinite alternate}
    @keyframes piniTalk{from{transform:rotate(-3deg) scale(1)}to{transform:rotate(3deg) scale(1.07)}}
    #piniHost .b{background:#fff8e6;color:#1d2440;border-radius:22px 22px 4px 22px;padding:${o.screen ? '16px 22px' : '10px 14px'};font:700 ${o.screen ? 30 : 17}px/1.35 Rubik,Arial,sans-serif;
      box-shadow:0 6px 18px #0008;order:2}
    #piniHost .n{display:block;font-size:.62em;color:#a5701c;margin-bottom:2px}`;
  document.head.appendChild(css);
  const box = document.createElement('div');
  box.id = 'piniHost';
  box.innerHTML = `<img src="תמונות/פיני-מבוגר/פנים.jpg" alt=""><div class="b" role="status" aria-live="polite"><span class="n">🕵️ פיני הבלש</span><span class="t"></span></div>`;
  document.body.appendChild(box);
  const audio = new Audio();
  const q = [];
  let busy = false;
  /* Ayelet 15.12.26: on the projector a line to one team is shown as text only (no voice) */
  const mine = l=>o.screen ? true : (l.to === (o.team && o.team()) || (l.to === 'all' && !PG.screenAlive()));
  const silent = l=>!!o.screen && l.to !== 'all';
  let lastFin = 0, cut = null;
  /* Ayelet 21.12.26: a line still being said when one of Pini's videos starts stops at once (never over the video) */
  setInterval(()=>{
    const st = o.state && o.state();
    if(!cut || !st || st.phase !== 'video') return;
    audio.pause();
    cut(true);
  }, 400);
  function next(){
    if(busy || !q.length) return;
    const st = o.state && o.state();
    /* never over Pini's own videos: wait for the video to end (a line that waited over a minute is not said any more) */
    if(st && st.phase === 'video'){ setTimeout(next, 1000); return; }
    /* Elkana's rule: nothing over the winners reveal - Pini talks only after the certificate is up */
    if(st && st.phase === 'winners' && PG.elapsed(st) < PG.winTimes(PG.ranking(st).slice(0, 3).length).cert + 1.5){ setTimeout(next, 500); return; }
    /* the ending is said in its order (winners, "don't go!", every team, thanks): wait up to 20 s for the missing one */
    q.sort((a, b)=>(PG.finSeq(a) || 1e9) - (PG.finSeq(b) || 1e9));
    const h = q[0], hs = PG.finSeq(h);
    if(hs && hs > lastFin + 1 && Date.now() - h.came < 20000){ setTimeout(next, 500); return; }
    const l = q.shift();
    if(hs) lastFin = hs;
    if(Date.now() - l.came > (hs ? 300000 : 60000) || PG.hostStale(st, l)) return next();
    busy = true;
    box.querySelector('.t').textContent = l.text;
    // (a ready sentence: its words are on the explanation already - only the voice)
    // (23.12.26: a ready sentence that is not an explanation's - "the first team is here", "everyone here?" - shows its bubble)
    if(l.moment !== 'say' || PG.holdStep(l) == null) box.classList.add('on');
    let ended = false;
    const done = (now)=>{
      if(ended) return;
      ended = true;
      cut = null;
      box.classList.remove('talk');
      setTimeout(()=>{ box.classList.remove('on'); setTimeout(()=>{ busy = false; next(); }, 450); }, now === true ? 0 : 1600);
    };
    cut = done;
    if(l.audio && !silent(l)){
      audio.src = l.audio;
      audio.onended = done;
      audio.onerror = done;
      box.classList.add('talk');
      audio.play().catch(()=>{
        box.classList.remove('talk');
        /* Ayelet 21.12.26 "the projector has no sound for Pini": the browser blocks sound until someone clicks on the
           page - the projector shows a big button for it (after the click every next line is heard) */
        if(o.screen) PG.soundAsk();
        setTimeout(done, Math.min(9000, 2500 + l.text.length * 60));
      });
    }else setTimeout(done, Math.min(9000, 2500 + l.text.length * 60));
  }
  PININET.onHost(l=>{
    if(!l.text || !mine(l)) return;
    /* a ready sentence waits for its explanation step (up to 10 minutes), and is dropped once the game passed it
       (23.12.26: a score line asked early waits for its score screen the same way) */
    const k = PG.holdStep(l);
    if(k != null){
      const t0 = Date.now();
      const wait = ()=>{
        const st = o.state && o.state();
        if(!st || Date.now() - t0 > 600000 || (st.step | 0) > k) return;
        if((st.step | 0) < k) return setTimeout(wait, 400);
        q.push(Object.assign(l, {came: Date.now()}));
        next();
      };
      return wait();
    }
    q.push(Object.assign(l, {came: Date.now()}));
    next();
  });
};

/* ---------- the engine (runs on the projector, or on the host phone) ---------- */
class PiniEngine {
  /* o: {kind: 'screen'|'phone', hostTeam, onState(s), videoTime() -> seconds of the host's own video} */
  constructor(o){
    this.o = o;
    const saved = PG.loadState();
    this.s = saved && saved.gameId ? saved : PG.fresh();
    this.s.hostKind = o.kind;
    this.s.hostTeam = o.hostTeam || null;
    /* Ayelet 15.12.26 - Elkana's rules: "the stage never changes while he talks" (hostUntil = when his lines end on the screens),
       and a results screen waits for his line while it is still being written (pendingUntil) */
    this.hostUntil = 0;
    this.pendingUntil = 0;
    if(window.PININET && PININET.on && PININET.onHost) PININET.onHost(l=>this.heard(l));
    /* the admin page moved the game (like Elkana's admin): go there at once, out of a pause, Pini or not */
    if(window.PININET && PININET.on && PININET.onCmd) PININET.onCmd(c=>{
      if(!(c.step >= 0 && c.step < PG.FLOW.length)) return;
      this.takeOver();
      this.s.paused = false;
      this.hostUntil = this.pendingUntil = 0;
      this.stuck = {};
      this.go(c.step);
    });
    /* Ayelet 21.12.26 "the phone jumps every second between the score and 'you joined'": two devices ran the same
       game (a projector left open in the lobby, and the real one) and each sent its own state. Every engine now signs
       its state (lead = who runs it, since when); see rival() */
    this.pid = Math.random().toString(36).slice(2);
    this.s.lead = {pid: this.pid, at: Date.now()};
    this.ch = new BroadcastChannel('pini-game');
    this.ch.onmessage = e=>this.onMsg(e.data || {});
    this.run();
    this.send();
  }
  /* Ayelet 22.12.26 ("everyone finished and it still waits", "the score is at 0 and nothing happens"): a browser slows
     the clocks of a window that is not in front (down to once a minute), so the game's clock beats from a small worker,
     which the browser does not slow; without workers - the usual clock */
  run(){
    const beat = ms=>{
      try{
        const url = URL.createObjectURL(new Blob([`setInterval(()=>postMessage(0), ${ms})`], {type: 'text/javascript'}));
        const w = new Worker(url);
        URL.revokeObjectURL(url);
        return {w, stop: ()=>w.terminate()};
      }catch(e){ return null; }
    };
    const t = beat(250), b = beat(2000);
    if(t && b){
      t.w.onmessage = ()=>this.tick();
      b.w.onmessage = ()=>this.send();
      this.iv = t;
      this.beat = b;
    } else {
      const i = setInterval(()=>this.tick(), 250), j = setInterval(()=>this.send(), 2000);
      this.iv = {stop: ()=>clearInterval(i)};
      this.beat = {stop: ()=>clearInterval(j)};
    }
  }
  stop(){ this.iv.stop(); this.beat.stop(); this.ch.close(); }
  takeOver(){ if(this.yielded) this.claim = true; }
  /* another device runs this game too (its state reached this one). Only one may run it: the one that is further
     on (more steps), or - at the same step - the one opened or used last. The other one stops running the game and
     only shows it (this.yielded); pressing any of its buttons makes it run the game again (send) */
  rival(r){
    if(!r || !r.lead || r.lead.pid === this.pid) return;
    const s = this.s, mine = s.lead || {at: 0};
    // (another game - "new game" was pressed somewhere: the newer one wins)
    const wins = r.gameId !== s.gameId ? r.lead.at > mine.at :
      (r.step | 0) > (s.step | 0) || ((r.step | 0) === (s.step | 0) && r.lead.at > mine.at);
    if(!this.yielded && !wins) return;
    this.rivalAt = Date.now();
    if(!this.yielded){
      this.yielded = true;
      this.iv.stop();
      this.beat.stop();
      /* Ayelet 22.12.26 (the game stood still after the other device was closed): the device that runs the game sends
         its state every 2 seconds - when nothing came from it for 15 seconds, this device runs the game again */
      clearInterval(this.watch);
      this.watch = setInterval(()=>{
        if(!this.yielded) return clearInterval(this.watch);
        if(Date.now() - this.rivalAt > 15000){
          clearInterval(this.watch);
          this.claim = true;
          this.send();
        }
      }, 3000);
    }
    this.s = r;
    try{ localStorage.setItem('pini-state', JSON.stringify(r)); }catch(e){}
    if(this.o.onState) this.o.onState(r);
  }
  /* Ayelet 23.12.26: an explanation with Pini's voice - the boxes come after the voice, and the explanation's clock
     grows if it must, so every box is seen (8 seconds after the last one) */
  sayRecap(ms){
    const s = this.s, st = PG.STAGES[s.stage];
    if(!st || !st.say || !s.timer) return;
    s.sayLen = Math.round(ms/100)/10;
    /* Ayelet 24.12.26: after the last box - 15 seconds, not more (the clock grows or shrinks to it) */
    const need = (PG.sayBase(s) + (st.lines.length - 1)*PG.SAY_LINE_GAP + PG.SAY_FIRST_EXTRA + 15)*1000;
    const d = need - s.timer.total;
    s.timer.total += d;
    s.timer.left = Math.max(1000, s.timer.left + d);
    this.send();
  }
  /* a line of Pini arrived: the game waits until it was said (its voice length, one line after the other, + the bubble closing) */
  heard(l){
    if(!l.text || PG.hostStale(this.s, l)) return;
    /* Ayelet 31.12.26 ("he must finish talking before it moves on"): until the voice's length is known (a moment),
       the game already waits a few seconds, so a score clock at 0 does not jump ahead in that gap */
    const hk = PG.holdStep(l);
    if(hk == null || hk === this.s.step) this.provUntil = Date.now() + 4000;
    if(l.moment === 'score' || l.moment === 'scoreLast') this.pendingUntil = 0;
    const add =ms=>{ this.hostUntil = Math.max(this.hostUntil, Date.now()) + ms + 2200; };
    /* a ready sentence that came early: its length is kept, and the game waits for it only in its own step (go) */
    const k = PG.holdStep(l);
    if(k != null){
      this.sayMs = this.sayMs || {};
      const keep = ms=>{ this.sayMs[k] = ms; if(this.s.step === k){ add(ms); if(this.s.phase === 'recap') this.sayRecap(ms); } };
      if(!l.audio) return keep(PG.lineMs(l));
      const b = new Audio();
      b.preload = 'metadata';
      b.onloadedmetadata = ()=>keep(isFinite(b.duration) ? b.duration * 1000 : PG.lineMs(l));
      b.onerror = ()=>keep(PG.lineMs(l));
      b.src = l.audio;
      return;
    }
    if(!l.audio) return add(PG.lineMs(l));
    const a = new Audio();
    a.preload = 'metadata';
    a.onloadedmetadata = ()=>add(isFinite(a.duration) ? a.duration * 1000 : PG.lineMs(l));
    a.onerror = ()=>add(PG.lineMs(l));
    a.src = l.audio;
  }
  talking(){ return Date.now() < Math.max(this.hostUntil + 1500, this.pendingUntil, this.provUntil || 0); }
  send(){
    // a device that stepped back sends nothing (a video that ended there, a timer...), until its manager pressed one
    // of its buttons or the admin page moved the game (takeOver): then it runs the game again, from where it is now
    if(this.yielded){
      if(!this.claim) return;
      this.claim = false;
      this.yielded = false;
      this.s.hostKind = this.o.kind;
      this.s.hostTeam = this.o.hostTeam || null;
      this.run();
    }
    if(!this.yielded) this.s.lead = {pid: this.pid, at: (this.s.lead && this.s.lead.pid === this.pid) ? this.s.lead.at : Date.now()};
    const s = this.s;
    s.v++;
    try{ localStorage.setItem('pini-state', JSON.stringify(s)); }catch(e){}
    this.ch.postMessage({t: 'state', s});
    if(this.o.onState) this.o.onState(s);
  }
  onMsg(m){
    // the state of another device that runs this game (see rival); while stepped back, nothing else is handled here
    if(m.t === 'state') return this.rival(m.s);
    if(this.yielded) return;
    const s = this.s;
    if(m.t === 'hello') return this.send();
    /* a team joined (or updated its details) and is ready */
    if(m.t === 'join' && m.team && m.team.id){
      const old = s.teams[m.team.id];
      /* Ayelet 19.12.26 - a count like the Hanukkah game: a new team that goes over the participants that were bought is
         turned away (its phone shows "the game is full"). 0 = no limit (an old game, a test, or a local game) */
      const cap = window.PININET && PININET.purchased || 0;
      if(cap && !old){
        const inGame = Object.keys(s.teams).filter(id=>s.teams[id].ready).reduce((n, id)=>n + (s.teams[id].players | 0), 0);
        const want = Math.max(1, m.team.players | 0);
        s.full = s.full || {};
        if(inGame + want > cap){ s.full[m.team.id] = Math.max(0, cap - inGame); return this.send(); }
        delete s.full[m.team.id];
      }
      /* a team already in the game that changes its details does not grow past what was bought */
      if(cap && old){
        const others = Object.keys(s.teams).filter(id=>id !== m.team.id && s.teams[id].ready).reduce((n, id)=>n + (s.teams[id].players | 0), 0);
        m.team.players = Math.max(1, Math.min(m.team.players | 0, cap - others));
      }
      s.teams[m.team.id] = Object.assign(old || {scores: [null, null, null], joinedAt: Date.now()}, m.team, {ready: true});
      if(!old){
        const ids = Object.keys(s.teams).filter(id=>s.teams[id].ready);
        /* Ayelet 23.12.26 ("whoever joins first - suddenly everybody hears: oh, they already joined! who else?"): the
           first team gets a ready sentence (only the voice is made - a few seconds, no AI wait) */
        if(s.phase === 'lobby') this.lastJoin = Date.now();
        /* (Ayelet 23.12.26: not every team of a big game gets a line - with 7 teams it was too much.
           Ayelet 01.01.27: the first 6 teams (about 15 players) each get a hello; after that he only waits, and once
           it is quiet says "press 'כולנו כאן'") */
        if(ids.length > 6 && s.phase === 'lobby'){}
        else if(ids.length === 1 && s.phase === 'lobby'){
          const nm = PG.tname(m.team);
          PG.talk(s, 'join-' + m.team.id, 'say', PG.pick([`וואו, ${nm} כבר פה! הבלשים הראשונים בחקירה. מי עוד מצטרף?`,
            `${nm} הגיעו ראשונים! ככה זה בלשים אמיתיים. נו, מי הבא?`, `הנה ${nm}, ראשונים בזירה! שאר הקבוצות, אתם עוד בדרך?`]));
        }else PG.talk(s, 'join-' + m.team.id, 'teamJoined', `הקבוצה שהצטרפה עכשיו: ${PG.tname(m.team)} (${m.team.players || '?'} בלשים). ${ids.length === 1 ? 'זו הקבוצה הראשונה.' : `עכשיו יש ${ids.length} קבוצות: ${PG.facts.list(s, ids)}.`}${s.phase === 'lobby' ? '' : ' היא הצטרפה באמצע המשחק.'}`);
      }
      return this.send();
    }
    if(m.t === 'leave'){ delete s.teams[m.id]; return this.send(); }
    /* "המשחק תקוע?" from a phone (like Elkana): most of the teams said it in this step -> move on, even while Pini talks */
    if(m.t === 'stuck' && m.step === s.step && s.phase === 'stage' && !s.paused){
      const k = s.gameId + ':' + s.step;
      if(!this.stuck || this.stuck.k !== k) this.stuck = {k, ids: {}};
      this.stuck.ids[m.id] = true;
      const teams = Object.keys(s.teams).filter(id=>s.teams[id].ready).length;
      if(Object.keys(this.stuck.ids).length > teams/2){
        this.stuck = null;
        this.next();
      }
      return;
    }
    /* Ayelet 21.12.26: a team answered question m.key of this stage. When every team still playing answered it, the
       question ends for everyone PG.CUT_MS later. s.cuts[key] = when, in ms from the stage start on the stage's own
       clock (the clock that stops while paused), so every phone and the projector end it at the same second */
    /* Ayelet 23.12.26 ("the lines must come right when the scores show"): a team's score before its stage page ended
       (the house reveal still runs). When every team playing has one, Pini's score line is asked for now - it is
       kept and said when the score screen opens (key "...-at-<score step>") */
    if(m.t === 'early' && s.phase === 'stage' && s.stage === +m.stage && s.teams[m.id]){
      const st = s.stage;
      this.early = this.early || {};
      const e = this.early[s.gameId + ':' + st] = this.early[s.gameId + ':' + st] || {};
      e[m.id] = Math.round(+m.score || 0);
      const sc = id=>s.teams[id].scores[st] != null ? s.teams[id].scores[st] : e[id];
      const playing = s.players.filter(id=>s.teams[id]);
      if(playing.length && playing.every(id=>sc(id) != null)){
        const rows = playing.slice().sort((a, b)=>sc(b) - sc(a)).map(id=>`${PG.tname(s.teams[id])} ${sc(id)}`).join(', ');
        PG.scoreTalk(s, st, rows);
      }
      return;
    }
    if(m.t === 'ans' && s.phase === 'stage' && m.step === s.step && m.key && !s.paused){
      const k = String(m.key).slice(0, 20);
      s.cuts = s.cuts || {};
      /* Ayelet 22.12.26 ("in every stage, say something funny about the team that finished first"): the first team
         that answered in this stage (2+ teams) gets Pini's line - once a stage. In the code room only a team that
         really opened the door counts ('ok'), not one that was locked out */
      const firstKey = s.stage === 4 ? k === 'ok' : k !== 'ok';
      /* (Off since 23.12.26 - Ayelet: "every team finishes at the same moment, no 'waiting for the others'") */
      if(PG.FIRST_LAST_LINES && firstKey && !(this.firstSaid && this.firstSaid[s.gameId + ':' + s.stage]) && s.players.length >= 2 && s.teams[m.id]){
        this.firstSaid = this.firstSaid || {};
        this.firstSaid[s.gameId + ':' + s.stage] = true;
        const left = s.players.filter(id=>id !== m.id && s.teams[id]);
        PG.talk(s, 'first-' + s.stage, 'firstDone', `ענתה ראשונה: ${PG.tname(s.teams[m.id])}, אחרי ${Math.round(PG.elapsed(s))} שניות. עוד לא ענו: ${PG.facts.list(s, left)}.`);
      }
      if(k === 'ok') return;
      if(s.cuts[k] != null) return;
      if(!this.ans || this.ans.step !== s.step) this.ans = {step: s.step};
      (this.ans[k] = this.ans[k] || {})[m.id] = true;
      const playing = s.players.filter(id=>s.teams[id] && s.teams[id].scores[s.stage] == null);
      if(playing.length && playing.every(id=>this.ans[k][id])){
        s.cuts[k] = Math.round(PG.elapsed(s)*1000) + PG.CUT_MS;
        this.send();
      }
      return;
    }
    /* a team finished a stage (or the stage was ended early and it sent what it had) */
    if(m.t === 'done'){
      const t = s.teams[m.id];
      if(!t || t.scores[m.stage] != null) return;
      t.scores[m.stage] = Math.round(+m.score || 0);
      /* Ayelet 21.12.26 "everybody finished, why 'waiting for the other teams'": stages 2 and 3 run on one clock for
         everyone, so when one team finished, the stage is over for all - a phone that is behind (asleep, cut off)
         is not waited for; its score is added to the table when it comes */
      // (21.12.26: the balloons too now run on one clock, so this is true for every stage)
      if(s.phase === 'stage' && s.stage === m.stage && !s.overAt) s.overAt = Date.now();
      /* Pini: the first team that finished (3+ teams) - to everyone; the last team still playing - only to its phone.
         Off since 21.12.26: every stage ends together for everyone, "finished first" means nothing */
      if(PG.FIRST_LAST_LINES && s.phase === 'stage' && s.stage === m.stage){
        const done = s.players.filter(id=>s.teams[id] && s.teams[id].scores[m.stage] != null);
        const left = s.players.filter(id=>s.teams[id] && s.teams[id].scores[m.stage] == null);
        if(done.length === 1 && left.length >= 2) PG.talk(s, 'first-' + m.stage, 'firstDone', `סיימה ראשונה: ${PG.tname(t)}. עוד משחקות: ${PG.facts.list(s, left)}.`);
        if(left.length === 1 && s.players.length >= 2) PG.talk(s, 'last-' + m.stage, 'lastOne', `הקבוצה שעוד משחקת (אליה אתה מדבר): ${PG.tname(s.teams[left[0]])}. כל השאר כבר סיימו: ${PG.facts.list(s, done)}.`, left[0]);
      }
      return this.send();
    }
  }
  clock(secs){ return {total: secs*1000, left: secs*1000, at: Date.now()}; }
  go(step){
    const s = this.s, f = PG.FLOW[step];
    if(!f) return;
    s.step = step;
    s.phase = f.k;
    // (the game started: a bought game cannot be played again - PG.oneGameOnly)
    if(f.k !== 'lobby') s.played = true;
    s.stage = f.stage == null ? null : f.stage;
    s.timer = null;
    s.video = null;
    s.doneAt = null;
    s.overAt = null;
    s.introGo = null;
    s.introAt = null;
    s.cuts = {};
    if(f.k === 'video') s.video = {file: f.file, t: 0, at: Date.now(), playing: !s.paused};
    if(f.k === 'recap') s.timer = this.clock(PG.STAGES[f.stage].recap || PG.RECAP_SECS);
    if(f.k === 'stage'){
      const st = PG.STAGES[f.stage];
      s.timer = this.clock(s.quick ? st.capQuick : st.cap);
      // the teams that play this stage: everyone who is ready now
      s.players = Object.keys(s.teams).filter(id=>s.teams[id].ready);
    }
    /* Ayelet 20.12.26: at least 30 seconds to see the score; more than 5 teams - 5 more seconds a team, up to a minute */
    if(f.k === 'score'){
      const n = Object.values(s.teams).filter(t=>t.ready).length;
      s.timer = this.clock(Math.min(60, PG.SCORE_SECS + Math.max(0, n - 5)*5));
    }
    if(f.k === 'winners') s.timer = this.clock(PG.WIN_SECS);
    this.send();
    /* Ayelet 22.12.26: Pini says the bubble of a stage's explanation (st.say) in his own voice, word for word - asked
       for one step early (the score before it), so the voice is ready when the explanation opens; asked again in the
       explanation itself (the same request - nothing new is made) for a game that jumped straight to it */
    PG.askSay(s, step + 1);
    PG.askSay(s, step);
    if(this.sayMs && this.sayMs[step]){ this.hostUntil = Math.max(this.hostUntil, Date.now()) + this.sayMs[step] + 2200; }
    s.sayLen = null;
    if(f.k === 'recap' && this.sayMs && this.sayMs[step]) this.sayRecap(this.sayMs[step]);
    /* Pini: the stage results, the winners, and one line to every team's phone at the end */
    if(f.k === 'score'){
      const last = f.stage === PG.STAGES.length - 1;
      // the score waits for Pini's line (at most 25 seconds), like Elkana's results - unless it is already here (early)
      this.pendingUntil = this.sayMs && this.sayMs[step] ? 0 : Date.now() + 25000;
      /* Ayelet 21.12.26 "he says nobody found anything, but we did": when the stage ends, the phones send their scores
         a moment later - Pini waits for every team's score (at most 6 seconds) before he tells the results */
      const say = ()=>{
        if(this.s.step !== step) return;
        PG.scoreTalk(s, f.stage, PG.facts.stageRows(s));
      };
      const t0 = Date.now();
      const wait = ()=>{
        const all = s.players.every(id=>!s.teams[id] || s.teams[id].scores[f.stage] != null);
        if(all || Date.now() - t0 > 6000) say(); else setTimeout(wait, 300);
      };
      wait();
    }
    /* Ayelet 15.12.26 ("the ending exactly like Elkana's"): after the reveal - the winners, "wait, don't go! I have something to say
       about every team", a line about every team on the screen (last place first, the winners last), and thank you */
    if(f.k === 'winners'){
      const rank = PG.ranking(s);
      let q = 1;
      PG.talk(s, `fin${q++}-winners`, 'winners', `המנצחת: ${PG.tname(rank[0])}. כל הדירוג: ${PG.facts.totals(s)}.`);
      PG.talk(s, `fin${q++}-intro`, 'finalIntro', `הקבוצות: ${PG.facts.totals(s)}.`);
      rank.slice().reverse().forEach(t=>PG.talk(s, `fin${q++}-end-${t.id}`, 'teamEnd', `הקבוצה שעליה אתה מדבר עכשיו: ${PG.tname(t)}. מקום ${rank.indexOf(t) + 1} מתוך ${rank.length}. ` +
        PG.STAGES.map((st, j)=>`${st.short}: ${t.scores[j] == null ? 'לא שיחקה' : t.scores[j]}`).join(', ') + `. סך הכול ${PG.total(t)}. המנצחת: ${PG.tname(rank[0])}.`));
      PG.talk(s, `fin${q++}-thanks`, 'thanks', `המנצחת: ${PG.tname(rank[0])}.`);
    }
  }
  /* Ayelet 16.12.26: the stage's explanation ends for all the teams together, when the host says everyone understood */
  introGo(){ if(this.s.phase === 'stage'){ this.s.introGo = this.s.step; this.s.introAt = Date.now(); this.send(); } }
  next(){ if(this.s.step < PG.FLOW.length - 1) this.go(this.s.step + 1); }
  /* Ayelet 22.12.26: the manager ends the game - every phone and the projector show the closing screen */
  finish(){
    if(this.s.phase !== 'winners') return;
    this.s.phase = 'end';
    this.s.timer = null;
    this.send();
  }
  start(){ if(this.s.phase === 'lobby') this.go(1); }
  /* "stop" freezes everything: the clock, the video and the stages on the phones; "continue" goes on from the same point */
  pause(on){
    const s = this.s;
    if(!!s.paused === !!on || s.phase === 'lobby') return;
    if(s.timer){ s.timer.left = PG.left(s); s.timer.at = Date.now(); }
    if(s.video){
      const vt = this.o.videoTime ? this.o.videoTime() : null;
      s.video.t = vt != null ? vt : s.video.t + (s.video.playing ? (Date.now() - s.video.at)/1000 : 0);
      s.video.at = Date.now();
      s.video.playing = !on;
    }
    s.paused = !!on;
    this.send();
  }
  /* the host's own video reached its end */
  videoEnded(file){ if(this.s.phase === 'video' && this.s.video && this.s.video.file === file && !this.s.paused) this.next(); }
  tick(){
    const s = this.s;
    /* Pini welcomes everyone once the missing person's name is known (once per game - the id of the request) */
    if(s.phase === 'lobby' && s.wanted.name && this.welcomed !== s.gameId){
      this.welcomed = s.gameId;
      const n = Object.values(s.teams).filter(t=>t.ready).length;
      PG.talk(s, 'welcome', 'welcome', n ? `כבר הצטרפו ${n} קבוצות. מחכים לשאר הקבוצות.` : 'עוד אין קבוצות. מחכים שהקבוצות יצטרפו מהטלפונים.');
    }
    /* Ayelet 23.12.26 ("there can be 7 teams - too much"): Pini speaks on the first 3 teams only, then is quiet; when no
       team joined for 20 seconds he says once: everyone here? the projector (or the managing team) presses "we're all here" */
    /* Ayelet 01.01.27 ("they had 2 teams when he said it, then 4 more came"): said again after new teams came and
       20 quiet seconds passed - up to 3 times a game (a new key each time, so the voice is made again) */
    const nTeams = Object.values(s.teams).filter(t=>t.ready).length;
    if(this.allHereGame !== s.gameId){ this.allHereGame = s.gameId; this.allHereN = 0; this.allHereTimes = 0; }
    if(s.phase === 'lobby' && this.lastJoin && Date.now() - this.lastJoin > 20000 && nTeams > this.allHereN && this.allHereTimes < 3){
      this.allHereN = nTeams;
      this.allHereTimes++;
      const ht = this.o.kind === 'phone' && s.hostTeam && s.teams[s.hostTeam] ? PG.tname(s.teams[s.hostTeam]) : '';
      PG.talk(s, 'join-allhere' + (this.allHereTimes > 1 ? '-' + this.allHereTimes : ''), 'say', ht ?
        `כולם כאן? אז ${ht}, אתם מנהלים את החקירה: לחצו בטלפון על "כולנו כאן, מתחילים!", ויוצאים לדרך.` :
        'כולם כאן? אז לוחצים במקרן על "כולנו כאן, מתחילים!", ויוצאים לדרך.');
    }
    if(s.paused) return;
    /* Ayelet 22.12.26 ("the video is stuck on the moon"): a video that never got to its end on the device that runs the
       game (stuck, blocked) does not hold the game - 20 seconds after its length, the game moves on */
    if(s.phase === 'video' && s.video && s.video.playing && PG.VID_SECS[s.video.file] &&
      s.video.t + (Date.now() - s.video.at)/1000 > PG.VID_SECS[s.video.file] + 20){ this.next(); return; }
    /* never move on while Pini talks (the projector's "continue" still can) */
    const hold = this.talking();
    /* Ayelet 31.12.26 ("many teams - the seconds reach 0 while Pini still talks"): on the score screen the clock
       never shows the last 5 seconds while he talks - it waits at 5, and counts down only after he finished */
    if(hold && s.phase === 'score' && s.timer && PG.left(s) < 5000){
      s.timer.left = 6000;
      s.timer.at = Date.now();
      this.send();
    }
    if(s.timer && PG.left(s) <= 0 && (s.phase === 'recap' || s.phase === 'score' || s.phase === 'stage')){ if(!hold) this.next(); return; }
    if(s.phase === 'stage'){
      // every team finished: a short breath, then the score
      const all = s.players.length > 0 && (s.players.every(id=>!s.teams[id] || s.teams[id].scores[s.stage] != null) ||
        (s.overAt && Date.now() - s.overAt > 4000));
      if(all && !s.doneAt){ s.doneAt = Date.now(); this.send(); }
      else if(all && Date.now() - s.doneAt > 2500 && !hold) this.next();
    }
  }
  setWanted(name, photo, gender){
    if(photo) try{ localStorage.setItem('pini-wanted-photo', photo); }catch(e){}
    this.s.wanted.name = name;
    if(gender === 'm' || gender === 'f') this.s.wanted.gender = gender;
    this.send();
  }
  setQuick(on){ this.s.quick = !!on; this.send(); }
  newGame(){
    /* Ayelet 21.12.26 "a bought game is for one game": a game from the site that already started is never started over
       (the projector, a manager phone, or a phone that takes over the game) */
    if(PG.oneGameOnly(this.s)) return this.send();
    Object.keys(localStorage).filter(k=>k.startsWith('pini-photos-')).forEach(k=>localStorage.removeItem(k));
    // a game link from the site belongs to one event: its missing person (photo and name) stays for the next round
    const net = window.PININET && PININET.on, wantedName = this.s.wanted.name;
    if(!net) localStorage.removeItem('pini-wanted-photo');
    const keep = {hostKind: this.s.hostKind, hostTeam: this.s.hostTeam, quick: this.s.quick};
    this.s = Object.assign(PG.fresh(), keep);
    if(net) this.s.wanted.name = wantedName;
    this.send();
  }
}

/* ---------- a follower (every phone) ---------- */
class PiniClient {
  constructor(onState){
    this.s = PG.loadState();
    this.ch = new BroadcastChannel('pini-game');
    this.ch.onmessage = e=>{
      const m = e.data || {};
      if(m.t === 'state'){ this.s = m.s; this.lastAt = Date.now(); onState(m.s); }
    };
    this.ch.postMessage({t: 'hello'});
  }
  send(m){ this.ch.postMessage(m); }
}

/* ---------- screens shared by the projector and the phones ---------- */
/* "let's understand again quickly": up to 3 numbered lines, one after the other */
PG.recapHTML = s=>{
  const st = PG.STAGES[s.stage];
  /* Ayelet 22.12.26: a stage with st.say opens with Pini's face and a speech bubble (no video), then the rules */
  if(st.say) return `<div class="recap"><style>.pini-say{display:flex;align-items:center;gap:14px;direction:rtl;margin:8px auto 10px;max-width:min(92vw,900px)}
      .pini-say img{width:clamp(80px,16vh,170px);aspect-ratio:1;border-radius:50%;object-fit:cover;border:4px solid #e8b45a;flex:none}
      .pini-say .b{position:relative;background:#fff;color:#2e1a12;border-radius:20px;padding:12px 16px;font-size:clamp(17px,3vh,34px);font-weight:700;line-height:1.45;text-align:right}
      .pini-say .b:before{content:'';position:absolute;right:-12px;top:40%;border:12px solid transparent;border-left-color:#fff;border-right:0}</style>
    <style>.pini-say .s{display:block;opacity:0;transform:translateY(10px);transition:.5s}.pini-say .s.on{opacity:1;transform:none}
      .pini-say{transition:opacity .6s}.pini-say.fade{opacity:0}.pini-say.gone{display:none}</style>
    <div class="pini-say"><img src="תמונות/פיני-מבוגר/פנים.jpg" alt="פיני"><div class="b">${PG.sayAt(PG.sayOf(st, s)).map(([t, at])=>`<span class="s" data-at="${at}">${PG.esc(t)}</span>`).join('')}</div></div>
    <div class="recap-st">${st.icon} ${st.name}</div>
    <ol class="lines">${st.lines.map((l, i)=>`<li data-say="${i}"><b>${i + 1}</b><span>${PG.esc(l)}</span></li>`).join('')}</ol>
    <div class="auto" id="autoNote"></div></div>`;
  return `<div class="recap"><div class="recap-ic">${st.icon}</div>
    <h1>בואו נבין שוב מהר<br>מה צריך לעשות</h1><div class="recap-st">${st.name}</div>
    ${st.demo ? PG.dogDemo() : ''}
    <ol class="lines">${st.lines.map((l, i)=>`<li data-i="${i}"><b>${i + 1}</b><span>${PG.esc(l)}</span></li>`).join('')}</ol>
    <div class="auto" id="autoNote"></div></div>`;
};
/* Ayelet 20.12.26 "the big picture and the close-up must come with the stage-3 explanation": the dog example, on the
   projector and on the phones, beside the lines - the big picture, then the close-up, then the red circle on the tag */
PG.dogDemo = ()=>`<style>.dogdemo{position:relative;display:flex;gap:18px;align-items:center;justify-content:center;margin:10px auto 4px;direction:rtl}
    .dogdemo .dd{opacity:0;transform:scale(.7);transition:.6s;text-align:center}.dogdemo .dd.on{opacity:1;transform:none}
    .dogdemo .cap{font-weight:900;color:var(--gold2);margin-bottom:4px;font-size:clamp(15px,2.4vh,26px)}
    .dogdemo .big{position:relative;display:inline-block}.dogdemo .big img{height:clamp(130px,24vh,340px);border-radius:14px;border:4px solid #e8b45a;display:block}
    .dogdemo .small img{width:clamp(80px,16vh,200px);border-radius:14px;border:4px solid #e8b45a;display:block;margin:auto}
    .dogdemo .ring{position:absolute;left:63.4%;top:49.4%;width:16%;aspect-ratio:1;transform:translate(-50%,-50%) scale(2.5);border:5px solid #ff3b3b;border-radius:50%;box-shadow:0 0 0 4px #fff8,0 0 18px #ff3b3b;opacity:0;transition:.6s}
    .dogdemo .ring.on{opacity:1;transform:translate(-50%,-50%) scale(1)}
    .dogsay{opacity:0;transition:.5s;color:#ff8b8b;font-weight:800;font-size:clamp(15px,2.4vh,26px);margin-top:4px}.dogsay.on{opacity:1}</style>
  <div class="dogdemo"><div class="dd" id="ddBig"><div class="cap">זאת התמונה הגדולה</div><div class="big"><img src="דוגמה-חדות/דוגמה-כלב/כלב.webp" alt="כלב בפיקניק"><div class="ring" id="ddRing"></div></div></div>
    <div class="dd small" id="ddSmall"><div class="cap">וזה החלק הקטן</div><img src="דוגמה-חדות/דוגמה-כלב/כפה.webp" alt="תקריב של כפה"></div></div>
  <div class="dogsay" id="ddSay">👆 הנה היא! הכפה מצוירת על התליון שעל הצוואר של הכלב. לוחצים בדיוק שם.</div>`;
/* Ayelet 22.12.26 ("the whole explanation comes in box by box"): Pini's sentences appear one after the other while he
   says them - each one when he gets to it (by its share of the words, over the first SAY_SECS-2 seconds) */
/* Ayelet 23.12.26 ("first Pini talks to the end, then the boxes come one after the other - it's a lot of text"): the
   numbered boxes start only after his voice ended (s.sayLen = its length in seconds, set by the engine) */
PG.sayBase = s=>s && s.sayLen ? Math.max(PG.SAY_SECS, s.sayLen + 2.5) : PG.SAY_SECS;
PG.sayAt = say=>{
  const total = say.reduce((n, t)=>n + t.length, 0) || 1;
  let done = 0;
  return say.map(t=>{ const at = 0.4 + (PG.SAY_SECS - 2)*done/total; done += t.length; return [t, at.toFixed(1)]; });
};
/* the closing screen, after the manager pressed "end game" */
PG.endHTML = s=>`<div class="wrap wait" style="text-align:center;padding-top:8vh"><div style="font-size:clamp(70px,12vh,140px)">🕵️</div>
  <h1>התיק נסגר!</h1><p style="font-size:22px">מצאנו את <b style="color:var(--gold2)">${PG.esc(s.wanted.name || 'הנעדר')}</b>. תודה ששיחקתם עם פיני הבלש!</p>
  <p style="margin-top:18px"><a href="https://getfamgame.com/" style="color:var(--gold2);font-weight:800">חזרה לאתר</a></p></div>`;
PG.recapUpdate = s=>{
  const el = PG.elapsed(s);
  /* Ayelet 24.12.26: the sentences follow the real length of his voice; when he is done, Pini and his bubble go away,
     and the boxes come in from the top */
  const stretch = s && s.sayLen ? s.sayLen/(PG.SAY_SECS - 2) : 1, base = PG.sayBase(s);
  document.querySelectorAll('.pini-say .s').forEach(e=>e.classList.toggle('on', el >= +e.dataset.at*stretch));
  document.querySelectorAll('.pini-say').forEach(e=>{ e.classList.toggle('fade', el >= base - 1); e.classList.toggle('gone', el >= base - 0.4); });
  /* Ayelet 24.12.26: every box after Pini's talk comes with a chime (on the projector; on the phones only when
     there is no projector) */
  const chime = !(s && s.hostKind === 'screen' && /play\.html/.test(location.pathname));
  document.querySelectorAll('.lines li').forEach(li=>{
    // (Ayelet 24.12.26: box 1 has a lot of text - box 2, and so the ones after it, come 1.5 seconds later)
    const at = li.dataset.say != null ? base + (+li.dataset.say)*PG.SAY_LINE_GAP + (+li.dataset.say >= 1 ? PG.SAY_FIRST_EXTRA : 0)
      : 0.6 + (+li.dataset.i)*PG.LINE_GAP;
    const on = el >= at;
    if(on && !li.classList.contains('on') && li.dataset.say != null && chime && el - at < 1.5) PG.sndBox();
    li.classList.toggle('on', on);
  });
  // the dog example: the big picture with line 1, the close-up a moment later, the circle with line 2
  [['ddBig', 0.6], ['ddSmall', 2.4], ['ddRing', 0.6 + PG.LINE_GAP + 1.5], ['ddSay', 0.6 + PG.LINE_GAP + 1.5]].forEach(([id, t])=>{ const e = PG.$(id); if(e) e.classList.toggle('on', el >= t); });
  // Ayelet 21.12.26 "the red arrow from the small picture to the big one is gone": as in the stage's own explanation
  if(PG.$('ddRing')) PG.dogArrow(el >= 0.6 + PG.LINE_GAP + 2.2);
  const n = PG.$('autoNote');
  if(n) n.textContent = s.paused ? '⏸️ עצרנו' : `ממשיכים לבד בעוד ${Math.ceil(PG.left(s)/1000)} שניות`;
};
/* the red arrow from the close-up to the circle on the dog (drawn again when the screen size changes) */
PG.dogArrow = on=>{
  const d = document.querySelector('.dogdemo'), r = PG.$('ddRing'), im = document.querySelector('#ddSmall img');
  if(!d || !r || !im) return;
  let a = PG.$('ddArrow');
  if(!on){ if(a) a.remove(); return; }
  const D = d.getBoundingClientRect(), R = r.getBoundingClientRect(), P = im.getBoundingClientRect();
  const key = [D.width, D.height, R.left, R.top, P.left, P.top].map(Math.round).join(',');
  if(a && a.dataset.k === key) return;
  if(a) a.remove();
  // from the close-up's right side to the left edge of the circle, curving up between them
  const x1 = P.right - D.left - 4, y1 = P.top - D.top + P.height*0.35;
  const x2 = R.left - D.left - 4, y2 = R.top - D.top + R.height/2;
  const mx = (x1 + x2)/2, my = Math.min(y1, y2) - 40;
  a = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  a.id = 'ddArrow';
  a.dataset.k = key;
  a.setAttribute('style', 'position:absolute;left:0;top:0;width:100%;height:100%;overflow:visible;pointer-events:none');
  a.innerHTML = `<defs><marker id="ddah" markerWidth="8" markerHeight="8" refX="5" refY="4" orient="auto"><path d="M0,0 L8,4 L0,8 Z" fill="#ff3b3b"/></marker></defs>
    <path d="M${x1},${y1} Q${mx},${my} ${x2},${y2}" fill="none" stroke="#ff3b3b" stroke-width="5" stroke-linecap="round" marker-end="url(#ddah)" style="filter:drop-shadow(0 0 4px #0009)"/>`;
  d.appendChild(a);
};
/* the score after a stage. After the last stage the totals stay hidden: they are in Pini's envelope */
PG.scoreHTML = (s, me)=>{
  const st = PG.STAGES[s.stage], last = s.stage === PG.STAGES.length - 1;
  const rows = last ? Object.values(s.teams).filter(t=>t.ready).sort((a, b)=>(b.scores[s.stage] || 0) - (a.scores[s.stage] || 0)) : PG.ranking(s);
  const max = Math.max(1, ...rows.map(t=>last ? (t.scores[s.stage] || 0) : PG.total(t)));
  return `<div class="score"><h1>${st.icon} הניקוד ב${st.name}</h1>
    ${last ? '<div class="sub">✉️ הסיכום הסופי? הוא אצל פיני, במעטפה...</div>' : '<div class="sub">ניקוד כולל אחרי ' + (s.stage + 1) + ' מתוך 3 מבחנים</div>'}
    <div class="rows">${rows.map((t, i)=>{
      const got = t.scores[s.stage], val = last ? (got || 0) : PG.total(t);
      return `<div class="row${t.id === me ? ' me' : ''}" style="--d:${i*0.18}s">
        <span class="rk">${last ? '' : i + 1}</span><span class="ph" style="background-image:url('${PG.face(t.id)}')"></span>
        <span class="nm">${PG.esc(t.name)}</span>
        <span class="bar"><i style="width:${Math.max(4, val/max*100)}%"></i></span>
        <span class="gain">${got == null ? '—' : '+' + got}</span>
        ${last ? '' : `<span class="tot">${val}</span>`}</div>`;
    }).join('')}</div><div class="auto" id="autoNote"></div></div>`;
};
PG.scoreUpdate = s=>{
  const n = PG.$('autoNote');
  if(n) n.textContent = s.paused ? '⏸️ עצרנו' : `ממשיכים בעוד ${Math.ceil(PG.left(s)/1000)} שניות`;
};
/* the winners: starts golden-bright (the announcement video ends in golden light), then 3rd, 2nd, drums and 1st */
PG.winTimes = n=>n >= 3 ? {3: 3, 2: 5.5, drum: 7, 1: 10, cert: 12.5} : n === 2 ? {2: 3, drum: 4.5, 1: 7.5, cert: 10} : {drum: 1.5, 1: 4.5, cert: 7};
PG.winnersHTML = (s, me)=>{
  PG._me = me;
  PG._lastState = s;
  const R = PG.ranking(s).slice(0, 3), rest = PG.ranking(s).slice(3);
  const pod = (t, place)=>t ? `<div class="pod p${place}${t.id === me ? ' me' : ''}" data-place="${place}">
      <div class="lamp" aria-hidden="true"><b></b><i></i></div><div class="cone" aria-hidden="true"></div><div class="medal">${['', '🥇', '🥈', '🥉'][place]}</div><div class="faces">${PG.photos(t.id).slice(0, 4).map(p=>`<span style="background-image:url('${p}')"></span>`).join('')}</div>
      <div class="nm">${PG.esc(t.name)}</div><div class="pts">${PG.total(t)} נקודות</div><div class="block">${place}</div></div>` : '';
  const w = R[0];
  return `<div class="gold-start"></div><div class="winners">
    <div class="case"><span class="stamp">התיק נסגר ✔</span><h1>מי מצא את <em>${PG.esc(s.wanted.name || 'הנעדר')}</em>?</h1></div>
    <div class="podium">${pod(R[1], 2)}${pod(R[0], 1)}${pod(R[2], 3)}</div>
    <div class="drum" id="drum">🥁 תופים...</div>
    ${me && PG.ranking(s).some(t=>t.id === me) ? `<div class="myplace">🏅 המקום שלכם: ${PG.ranking(s).findIndex(t=>t.id === me) + 1} מתוך ${PG.ranking(s).length}</div>` : ''}
    ${rest.length ? `<div class="rest">${rest.map((t, i)=>`<span${t.id === me ? ' class="me"' : ''}><b>${i + 4}</b>${PG.esc(t.name)}<em>${PG.total(t)} נקודות</em></span>`).join('')}</div>` : ''}
    ${w ? `<div class="cert" id="cert"><img src="תמונות/פיני-מבוגר/פנים.jpg" alt=""><div><div class="ct">תעודת בלש מצטיין</div>
      <div class="cn">${PG.esc(w.name)}</div><div class="cs">מצאו את ${PG.esc(s.wanted.name || 'הנעדר')}! חתום: פיני הבלש 🔍</div></div></div>` : ''}
    ${me ? `<div class="selfie" id="selfie"><img src="תמונות/פיני-מבוגר/מעטפה-שקוף.webp" alt=""><div><b>רוצים תמונה עם פיני? 📸</b>
      <p>כולם נכנסים לתמונה, ופיני מצטרף עם המעטפה! התמונה נשארת רק בטלפון שלכם.</p>
      <label class="sbtn">📸 מצטלמים עם פיני<input type="file" accept="image/*" capture="user" hidden onchange="PG.selfie(this)"></label></div></div><div id="selfieOut"></div>
      <div class="endbtns" id="endBtns"><button class="sbtn" type="button" onclick="PG.certImage()">🏅 תעודה לשיתוף בוואטסאפ</button>
      <button class="sbtn" type="button" onclick="PG.truth()">🔍 מה באמת היה?</button></div><div id="certOut"></div><div id="truthOut"></div>`
      : `<img class="envelope" id="envelope" src="תמונות/פיני-מבוגר/מעטפה-שקוף.webp" alt="">`}
    <div class="confetti" id="confetti"></div></div>`;
};
/* show a made picture with "save" / "send in WhatsApp" (the selfie and the certificate) */
PG.showPic = async (cv, outId, name, title)=>{
  const out = PG.$(outId);
  const blob = await new Promise(r=>cv.toBlob(r, 'image/jpeg', 0.9)), url = URL.createObjectURL(blob);
  const f2 = new File([blob], name, {type: 'image/jpeg'});
  out.innerHTML = `<img class="selfie-img" src="${url}" alt="${PG.esc(title)}"><div class="srow"><a class="sbtn" href="${url}" download="${name}">💾 שמירה בטלפון</a>` +
    (navigator.canShare && navigator.canShare({files: [f2]}) ? '<button class="sbtn" type="button">📤 שליחה בוואטסאפ</button>' : '') + '</div>';
  const sh = out.querySelector('button');
  if(sh) sh.onclick = ()=>navigator.share({files: [f2], title}).catch(()=>{});
  out.scrollIntoView({behavior: 'smooth', block: 'center'});
};
/* (Ayelet 24.12.26: a picture that failed is tried twice more, 1.5 seconds apart) */
PG.loadImg = (src, n = 0)=>new Promise((res, rej)=>{
  const i = new Image();
  i.onload = ()=>res(i);
  i.onerror = e=>n < 2 && !/^(data|blob):/.test(src) ? setTimeout(()=>PG.loadImg(src, n + 1).then(res, rej), 1500) : rej(e);
  i.src = n ? src + (src.includes('?') ? '&' : '?') + 'r=' + Date.now() : src;
});
/* Ayelet 15.12.26 ("like Elkana's certificate - here with Pini and the envelope"): the team's certificate as a picture to share -
   the place, the team's faces, the points of every stage, and Pini holding the golden envelope */
PG.certImage = async ()=>{
  const out = PG.$('certOut'), s = PG._lastState, t = s && s.teams[PG._me];
  if(!out || !t) return;
  out.innerHTML = '<p class="snote">🏅 מכינים את התעודה…</p>';
  try{
    const rank = PG.ranking(s), place = rank.indexOf(t), pini = await PG.loadImg('תמונות/פיני-מבוגר/מעטפה-שקוף.webp');
    const W = 1080, H = 1350, cv = document.createElement('canvas');
    cv.width = W;
    cv.height = H;
    const x = cv.getContext('2d'), font = 'Rubik, Arial, sans-serif';
    /* old paper with a double gold frame */
    const bg = x.createRadialGradient(W/2, H/2, 100, W/2, H/2, 900);
    bg.addColorStop(0, '#fff8e6');
    bg.addColorStop(1, '#f0d896');
    x.fillStyle = bg;
    x.fillRect(0, 0, W, H);
    x.strokeStyle = '#8f6a1f';
    x.lineWidth = 14;
    x.strokeRect(30, 30, W - 60, H - 60);
    x.lineWidth = 4;
    x.strokeRect(56, 56, W - 112, H - 112);
    x.direction = 'rtl';
    x.textAlign = 'center';
    x.fillStyle = '#8f6a1f';
    x.font = `800 52px ${font}`;
    x.fillText('🔍 תעודת בלש מצטיין', W/2, 150);
    x.fillStyle = '#1d2440';
    x.font = `900 96px ${font}`;
    x.fillText(place === 0 ? '🏆 מקום ראשון!' : `מקום ${place + 1}`, W/2, 270);
    let fs = 84;
    do{ x.font = `900 ${fs}px ${font}`; fs -= 4; }while(x.measureText(t.name).width > W - 200 && fs > 34);
    x.fillStyle = '#b4441c';
    x.fillText(t.name, W/2, 380);
    /* the team's faces in a row */
    const faces = PG.photos(t.id).slice(0, 5), D = 150, gap = 24, row = faces.length*D + (faces.length - 1)*gap;
    for(let i = 0; i < faces.length; i++){
      try{
        const im = await PG.loadImg(faces[i]), cx = W/2 + row/2 - D/2 - i*(D + gap), cy = 500, k = Math.max(D/im.width, D/im.height);
        x.save();
        x.beginPath();
        x.arc(cx, cy, D/2, 0, Math.PI*2);
        x.clip();
        x.drawImage(im, cx - im.width*k/2, cy - im.height*k/2, im.width*k, im.height*k);
        x.restore();
        x.lineWidth = 7;
        x.strokeStyle = '#e0a940';
        x.beginPath();
        x.arc(cx, cy, D/2, 0, Math.PI*2);
        x.stroke();
      }catch(e){}
    }
    /* what they did */
    x.fillStyle = '#1d2440';
    x.font = `700 44px ${font}`;
    x.fillText(`מצאו את ${s.wanted.name || 'הנעדר'}!`, W/2, 660);
    x.textAlign = 'right';
    x.font = `700 40px ${font}`;
    /* Ayelet 22.12.26: 5 stages now - the rows are closer, the total and the signature lower */
    x.font = `700 36px ${font}`;
    PG.STAGES.forEach((st, j)=>x.fillText(`${st.icon} ${st.name}: ${t.scores[j] == null ? '—' : t.scores[j]}`, W - 110, 740 + j*52));
    x.font = `900 54px ${font}`;
    x.fillStyle = '#b4441c';
    x.fillText(`סך הכול: ${PG.total(t)} נקודות`, W - 110, 1050);
    x.fillStyle = '#8f6a1f';
    x.font = `700 36px ${font}`;
    x.fillText('חתום: פיני הבלש 🔍', W - 110, 1130);
    x.direction = 'ltr';
    x.font = `800 34px ${font}`;
    x.fillText('getfamgame.com', W - 110, 1260);
    /* Pini with the envelope, bottom left */
    const pw = 400, ph = pw*pini.height/pini.width;
    x.drawImage(pini, 50, H - ph - 40, pw, ph);
    await PG.showPic(cv, 'certOut', 'pini-certificate.jpg', 'התעודה שלנו מפיני הבלש');
  }catch(e){
    out.innerHTML = '<p class="snote">לא הצלחנו להכין את התעודה — נסו שוב.</p>';
  }
};
/* Ayelet 15.12.26 ("at the end, a way to see what really happened in every stage, like Elkana") - from what this phone played */
PG.truth = ()=>{
  const out = PG.$('truthOut'), s = PG._lastState;
  if(!out || !s) return;
  if(out.innerHTML){ out.innerHTML = ''; return; }
  const info = st=>{ try{ return JSON.parse(sessionStorage.getItem('pini-info-' + s.gameId + '-' + st) || 'null'); }catch(e){ return null; } };
  const name = PG.esc(s.wanted.name || 'הנעדר'), none = '<p class="tnote">לא שיחקתם את המבחן הזה בטלפון הזה.</p>';
  const a = info(0), b = info(1), c = info(2), h = info(3), k = info(4);
  out.innerHTML = `<div class="truth">
    <h3>🎈 ${PG.STAGES[0].name}</h3>${a ? `<p>פוצצתם <b>${a.good}</b> בלונים של ${name} ✔️<br>פוצצתם <b>${a.bad}</b> בלונים של אחרים ❌<br>פספסתם <b>${a.miss}</b> בלונים של ${name} 🎈</p>` : none}
    <h3>👁️ ${PG.STAGES[1].name}</h3>${b && b.results ? b.results.map(r=>`<p>${PG.esc(r.place)}: ${name} הופיע/ה <b>${r.truth}</b> פעמים · אמרתם ${r.guess} ${r.guess === r.truth ? '🎯' : ''} (+${r.pts})</p>`).join('') : none}
    <h3>🔍 ${PG.STAGES[2].name}</h3>${c && c.parts ? `<div class="tparts">${c.parts.map((p, i)=>`<div class="tp"><canvas data-i="${i}" width="150" height="150"></canvas><span>${p.ok ? '✅' : '❌'} ${PG.esc(p.name)}</span></div>`).join('')}</div>` : none}
    <h3>🏠 ${PG.STAGES[3].name}</h3>${h ? `<p>פורצים ביום <b>חמישי</b>, ב־10:15 · אמרתם ${h.answer ? 'יום ' + PG.esc(h.answer) : 'כלום'} ${h.answer === 'חמישי' ? '🎯' : ''}</p>` : none}
    <h3>🔐 ${PG.STAGES[4].name}</h3>${k ? `<p>הקוד: <b>12678</b> · הקלדתם ${k.answer ? PG.esc(k.answer) : 'כלום'} ${k.answer === '12678' ? '🎯' : ''} · רמזים: ${k.hints | 0}</p>` : none}
  </div>`;
  /* every close-up: the place in the big picture where it really was */
  if(c && c.parts) out.querySelectorAll('canvas').forEach(cv=>{
    const p = c.parts[+cv.dataset.i];
    PG.loadImg(p.scene).then(im=>{
      const k = im.naturalWidth/p.W, side = 420*k, cx = (p.hit.x + p.hit.s/2)*k, cy = (p.hit.y + p.hit.s/2)*k, g = cv.getContext('2d');
      g.drawImage(im, cx - side/2, cy - side/2, side, side, 0, 0, 150, 150);
      g.strokeStyle = '#ffd77a';
      g.lineWidth = 4;
      const r = Math.max(14, p.hit.s*k/side*150/2 + 8);
      g.beginPath();
      g.arc(75, 75, r, 0, Math.PI*2);
      g.stroke();
    }).catch(()=>{});
  });
  out.scrollIntoView({behavior: 'smooth', block: 'start'});
};
/* Ayelet 15.12.26 ("like Elkana: a photo with him") - the team's photo with Pini holding the golden envelope; made on the phone only */
PG.selfie = async inp=>{
  const file = inp.files && inp.files[0], out = PG.$('selfieOut');
  if(!file || !out) return;
  out.innerHTML = '<p class="snote">✨ פיני נכנס לתמונה…</p>';
  try{
    const load = src=>new Promise((res, rej)=>{ const i = new Image(); i.onload = ()=>res(i); i.onerror = rej; i.src = src; });
    const photo = await load(URL.createObjectURL(file)), pini = await load('תמונות/פיני-מבוגר/מעטפה-שקוף.webp');
    const s = PG._lastState, t = s && s.teams[PG._me], rank = s ? PG.ranking(s) : [], place = t ? rank.indexOf(t) : -1;
    const W = 1080, H = 1350, cv = document.createElement('canvas');
    cv.width = W;
    cv.height = H;
    const x = cv.getContext('2d'), font = 'Rubik, Arial, sans-serif';
    const bg = x.createLinearGradient(0, 0, 0, H);
    bg.addColorStop(0, '#1d2c5e');
    bg.addColorStop(1, '#0f1a3a');
    x.fillStyle = bg;
    x.fillRect(0, 0, W, H);
    /* the photo fills its frame (cut at the edges, not stretched) */
    const PX = 40, PY = 170, PW = W - 80, PH = 880, k = Math.max(PW / photo.width, PH / photo.height);
    x.save();
    x.beginPath();
    x.roundRect ? x.roundRect(PX, PY, PW, PH, 30) : x.rect(PX, PY, PW, PH);
    x.clip();
    x.drawImage(photo, PX + (PW - photo.width * k) / 2, PY + (PH - photo.height * k) / 2, photo.width * k, photo.height * k);
    x.restore();
    x.lineWidth = 12;
    x.strokeStyle = '#e8b45a';
    x.beginPath();
    x.roundRect ? x.roundRect(PX, PY, PW, PH, 30) : x.rect(PX, PY, PW, PH);
    x.stroke();
    /* the banner on top: the place */
    x.direction = 'rtl';
    x.textAlign = 'center';
    x.fillStyle = '#ffd77a';
    x.font = `900 84px ${font}`;
    x.fillText(place === 0 ? '🏆 מקום ראשון!' : place > 0 ? `מקום ${place + 1}` : '🔍 בלשים מצטיינים', W / 2, 125);
    /* Pini with the envelope comes into the picture, bottom left */
    const pw = 430, ph = pw * pini.height / pini.width;
    x.drawImage(pini, 0, H - ph + 20, pw, ph);
    /* the team name and points on the right */
    x.textAlign = 'right';
    x.fillStyle = '#fff6dc';
    let fs = 74;
    do{ x.font = `900 ${fs}px ${font}`; fs -= 4; }while(x.measureText(t ? t.name : '').width > 560 && fs > 30);
    x.fillText(t ? t.name : '', W - 70, 1150);
    x.fillStyle = '#ffd77a';
    x.font = `700 46px ${font}`;
    x.fillText(`${t ? PG.total(t) : 0} נקודות · פיני הבלש`, W - 70, 1220);
    x.direction = 'ltr';
    x.font = `900 38px ${font}`;
    x.fillStyle = '#e8b45a';
    x.fillText('getfamgame.com', W - 70, 1295);
    const blob = await new Promise(r=>cv.toBlob(r, 'image/jpeg', 0.9)), url = URL.createObjectURL(blob);
    const f2 = new File([blob], 'pini-photo.jpg', {type: 'image/jpeg'});
    out.innerHTML = `<img class="selfie-img" src="${url}" alt="התמונה שלכם עם פיני"><div class="srow"><a class="sbtn" href="${url}" download="pini-photo.jpg">💾 שמירה בטלפון</a>` +
      (navigator.canShare && navigator.canShare({files: [f2]}) ? '<button class="sbtn" type="button" id="selfieShare">📤 שליחה בוואטסאפ</button>' : '') + '</div>';
    const sh = PG.$('selfieShare');
    if(sh) sh.onclick = ()=>navigator.share({files: [f2], title: 'התמונה שלנו עם פיני הבלש'}).catch(()=>{});
    out.scrollIntoView({behavior: 'smooth', block: 'center'});
  }catch(e){
    out.innerHTML = '<p class="snote">לא הצלחנו להכין את התמונה — נסו שוב.</p>';
  }
  inp.value = '';
};
PG.winnersUpdate = (s, sound)=>{
  const n = PG.ranking(s).slice(0, 3).length, T = PG.winTimes(n), el = PG.elapsed(s);
  document.querySelectorAll('.pod').forEach(p=>p.classList.toggle('on', el >= T[p.dataset.place]));
  const drum = PG.$('drum');
  if(drum) drum.classList.toggle('on', el >= T.drum && el < T[1]);
  const first = el >= T[1];
  document.querySelector('.winners') && document.querySelector('.winners').classList.toggle('done', first);
  const cert = PG.$('cert');
  if(cert && el >= T.cert && !cert.classList.contains('on')){ cert.classList.add('on'); cert.scrollIntoView({behavior: 'smooth', block: 'end'}); }
  /* the photo with Pini / Pini with the envelope - a moment after the certificate */
  ['selfie', 'envelope', 'endBtns'].forEach(id=>{ const e = PG.$(id); if(e) e.classList.toggle('on', el >= T.cert + 2); });
  PG._lastState = s;
  if(first && !PG._confetti){ PG._confetti = true; PG.confetti(); PG.fireworks(sound && !s.paused); }
  if(sound && !s.paused){
    if(el >= T.drum && !PG._drum){ PG._drum = true; PG.sndDrumRoll((T[1] - T.drum)); }
    if(first && !PG._cymbal){ PG._cymbal = true; PG.sndCymbal(); PG.sndFanfare(); }
    /* (16.12.26, like Elkana) 3rd and 2nd place - a whoosh up and bells, 2nd a bit higher */
    [3, 2].forEach(p=>{ if(T[p] != null && el >= T[p] && !PG._placed[p]){ PG._placed[p] = true; PG.sndPlace(p === 2); } });
  }
};
/* Ayelet 15.12.26 ("like Elkana: 3rd, 2nd, then 1st with drums and fireworks") - Elkana's fireworks (work.html playFireworks):
   4 bursts over the whole screen (about 3 s), each with a whistle up, a bang and a crackle; a canvas that catches no touches */
PG.fireworks = sound=>{
  const BURSTS = [[0.15, 0.3, 0.35], [0.7, 0.72, 0.28], [1.3, 0.5, 0.22], [1.9, 0.25, 0.3]];
  if(sound) try{
    const ctx = PG.audio();
    const out = ctx.createDynamicsCompressor();
    out.threshold.value = -12;
    out.ratio.value = 5;
    const master = ctx.createGain();
    master.gain.value = 0.4;
    out.connect(master);
    master.connect(ctx.destination);
    const noise = secs=>{ const b = ctx.createBuffer(1, Math.ceil(ctx.sampleRate*secs), ctx.sampleRate), d = b.getChannelData(0); for(let i = 0; i < d.length; i++) d[i] = Math.random()*2 - 1; return b; };
    const bangBuf = noise(0.6), tick = noise(0.02);
    BURSTS.forEach(([when], i)=>{
      const t0 = ctx.currentTime + 0.05 + when - 0.45;
      /* the whistle going up */
      const w = ctx.createOscillator(), wg = ctx.createGain();
      w.frequency.setValueAtTime(700 + i*60, t0);
      w.frequency.exponentialRampToValueAtTime(1900 + i*80, t0 + 0.42);
      wg.gain.setValueAtTime(0.0001, t0);
      wg.gain.exponentialRampToValueAtTime(0.12, t0 + 0.05);
      wg.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.44);
      w.connect(wg);
      wg.connect(out);
      w.start(t0);
      w.stop(t0 + 0.46);
      /* the bang: a noise burst + a low thump */
      const at = t0 + 0.45, s = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain();
      s.buffer = bangBuf;
      f.type = 'lowpass';
      f.frequency.setValueAtTime(3000, at);
      f.frequency.exponentialRampToValueAtTime(300, at + 0.5);
      g.gain.setValueAtTime(1, at);
      g.gain.exponentialRampToValueAtTime(0.001, at + 0.55);
      s.connect(f);
      f.connect(g);
      g.connect(out);
      s.start(at);
      s.stop(at + 0.6);
      const th = ctx.createOscillator(), tg = ctx.createGain();
      th.frequency.setValueAtTime(140, at);
      th.frequency.exponentialRampToValueAtTime(55, at + 0.3);
      tg.gain.setValueAtTime(0.8, at);
      tg.gain.exponentialRampToValueAtTime(0.001, at + 0.35);
      th.connect(tg);
      tg.connect(out);
      th.start(at);
      th.stop(at + 0.4);
      /* the crackle: many tiny sparks */
      for(let k = 0; k < 22; k++){
        const ct = at + 0.15 + Math.random()*0.7, cs = ctx.createBufferSource(), cf = ctx.createBiquadFilter(), cg = ctx.createGain();
        cs.buffer = tick;
        cf.type = 'highpass';
        cf.frequency.value = 3000;
        cg.gain.setValueAtTime(0.25 + Math.random()*0.3, ct);
        cg.gain.exponentialRampToValueAtTime(0.001, ct + 0.02);
        cs.connect(cf);
        cf.connect(cg);
        cg.connect(out);
        cs.start(ct);
        cs.stop(ct + 0.025);
      }
    });
  }catch(e){}
  if(window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const cv = document.createElement('canvas');
  cv.style.cssText = 'position:fixed;inset:0;width:100%;height:100%;pointer-events:none;z-index:45';
  document.body.appendChild(cv);
  const W = cv.width = innerWidth, H = cv.height = innerHeight, g2 = cv.getContext('2d'), parts = [], start = performance.now();
  const COLORS = ['#ffd54a', '#ff5252', '#29b6f6', '#66bb6a', '#ab47bc', '#ff9800', '#ec407a'];
  /* the size grows with the screen (a phone and a projector both see it well) */
  const R = Math.max(3.5, Math.min(W, H)/110), SP = Math.max(1, Math.min(W, H)/380);
  BURSTS.forEach(([when, x, y])=>setTimeout(()=>{
    const col = COLORS[Math.floor(Math.random()*COLORS.length)], col2 = COLORS[Math.floor(Math.random()*COLORS.length)], n = 90;
    for(let i = 0; i < n; i++){
      const a = i/n*Math.PI*2, v = (2.5 + Math.random()*4.5)*SP;
      parts.push({x: x*W, y: y*H, px: x*W, py: y*H, vx: Math.cos(a)*v, vy: Math.sin(a)*v, life: 1, col: i % 3 ? col : col2});
    }
  }, when*1000));
  const step = now=>{
    g2.clearRect(0, 0, W, H);
    parts.forEach(p=>{
      p.px = p.x;
      p.py = p.y;
      p.x += p.vx;
      p.y += p.vy;
      p.vy += 0.06*SP;
      p.vx *= 0.985;
      p.vy *= 0.985;
      p.life -= 0.011;
      if(p.life <= 0) return;
      g2.globalAlpha = p.life;
      /* a short tail + a glowing spark */
      g2.strokeStyle = p.col;
      g2.lineWidth = R*0.7;
      g2.beginPath();
      g2.moveTo(p.px - p.vx*2, p.py - p.vy*2);
      g2.lineTo(p.x, p.y);
      g2.stroke();
      g2.shadowColor = p.col;
      g2.shadowBlur = R*2;
      g2.fillStyle = p.col;
      g2.beginPath();
      g2.arc(p.x, p.y, R, 0, Math.PI*2);
      g2.fill();
      g2.shadowBlur = 0;
    });
    if(now - start < 4200) requestAnimationFrame(step); else cv.remove();
  };
  requestAnimationFrame(step);
};
PG.resetWinners = ()=>{ PG._confetti = PG._drum = PG._cymbal = false; PG._placed = {}; };
PG._placed = {};
/* Elkana's sounds (work.html playPlaceReveal / SOUND_FINALE), Ayelet 16.12.26: "first place - a sound, the last places - sounds, like Elkana" */
PG.sndPlace = second=>{
  try{
    const ctx = PG.audio(), t0 = ctx.currentTime + 0.03;
    const out = ctx.createDynamicsCompressor();
    out.threshold.value = -12;
    out.ratio.value = 4;
    const master = ctx.createGain();
    master.gain.value = 0.38;
    out.connect(master);
    master.connect(ctx.destination);
    /* the whoosh: noise that sweeps up */
    const len = 0.45, b = ctx.createBuffer(1, Math.ceil(ctx.sampleRate*len), ctx.sampleRate), d = b.getChannelData(0);
    for(let i = 0; i < d.length; i++) d[i] = Math.random()*2 - 1;
    const ns = ctx.createBufferSource(), nf = ctx.createBiquadFilter(), ng = ctx.createGain();
    ns.buffer = b;
    nf.type = 'bandpass';
    nf.Q.value = 1.2;
    nf.frequency.setValueAtTime(600, t0);
    nf.frequency.exponentialRampToValueAtTime(4000, t0 + len);
    ng.gain.setValueAtTime(0.0001, t0);
    ng.gain.exponentialRampToValueAtTime(0.5, t0 + len*0.8);
    ng.gain.exponentialRampToValueAtTime(0.0001, t0 + len);
    ns.connect(nf);
    nf.connect(ng);
    ng.connect(out);
    ns.start(t0);
    ns.stop(t0 + len);
    /* the bells: a quick rising arpeggio that lands on a ringing chord */
    const at = t0 + len - 0.05, base = second ? 1.26 : 1, notes = second ? [523, 659, 784, 1047] : [523, 659, 784];
    const bell = (f, s, dur, v)=>[[1, v], [2.76, v*0.25]].forEach(([mul, vol])=>{
      const o = ctx.createOscillator(), g = ctx.createGain();
      o.frequency.value = f*base*mul;
      g.gain.setValueAtTime(0.0001, s);
      g.gain.exponentialRampToValueAtTime(vol, s + 0.015);
      g.gain.exponentialRampToValueAtTime(0.0001, s + dur);
      o.connect(g);
      g.connect(out);
      o.start(s);
      o.stop(s + dur + 0.05);
    });
    notes.forEach((f, i)=>bell(f, at + i*0.07, 0.5, 0.5));
    const ring = at + notes.length*0.07;
    [523, 659, 784].forEach(f=>bell(f*2, ring, second ? 1.6 : 1.2, 0.35));
  }catch(e){}
};
/* the winners' fanfare (Elkana's SOUND_FINALE) */
PG.sndFanfare = ()=>{
  try{
    const ctx = PG.audio(), t0 = ctx.currentTime + 0.05;
    [[392, 0, .2, 'square'], [392, .2, .12, 'square'], [392, .34, .12, 'square'], [523, .5, .5, 'square'], [659, 1.05, .2], [784, 1.25, .2], [1047, 1.45, .9], [784, 1.45, .9], [659, 1.45, .9]].forEach(([freq, start, len, type])=>{
      const o = ctx.createOscillator(), g = ctx.createGain();
      o.type = type || 'triangle';
      o.frequency.value = freq;
      g.gain.setValueAtTime(0.0001, t0 + start);
      g.gain.exponentialRampToValueAtTime(0.22, t0 + start + 0.02);
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + start + len);
      o.connect(g);
      g.connect(ctx.destination);
      o.start(t0 + start);
      o.stop(t0 + start + len + 0.05);
    });
  }catch(e){}
};
PG.confetti = ()=>{
  const box = PG.$('confetti');
  if(!box) return;
  const colors = ['#ffd77a', '#e0a940', '#ffffff', '#5ec8ff', '#ff7b7b', '#7dffb0'];
  for(let i = 0; i < 90; i++){
    const c = document.createElement('i');
    c.style.cssText = `left:${Math.random()*100}%;background:${colors[i % colors.length]};animation-delay:${Math.random()*1.5}s;` +
      `animation-duration:${2.5 + Math.random()*2}s;transform:rotate(${Math.random()*360}deg)`;
    box.appendChild(c);
  }
};
/* drum roll and cymbal, synthesized (no files) */
PG.ac = null;
PG.audio = ()=>{ if(!PG.ac) PG.ac = new (window.AudioContext || window.webkitAudioContext)(); if(PG.ac.state === 'suspended') PG.ac.resume(); return PG.ac; };
PG.hit = (t, vol, freq, len)=>{
  const a = PG.audio(), buf = a.createBuffer(1, Math.floor(a.sampleRate*len), a.sampleRate), d = buf.getChannelData(0);
  for(let i = 0; i < d.length; i++) d[i] = (Math.random()*2 - 1)*Math.pow(1 - i/d.length, 2);
  const src = a.createBufferSource(), f = a.createBiquadFilter(), g = a.createGain();
  src.buffer = buf; f.type = 'bandpass'; f.frequency.value = freq; g.gain.value = vol;
  src.connect(f).connect(g).connect(a.destination);
  src.start(t);
};
PG.sndDrumRoll = secs=>{
  try{
    const a = PG.audio(), t0 = a.currentTime;
    for(let x = 0; x < secs; x += 0.055) PG.hit(t0 + x, 0.25 + 0.75*(x/secs), 220, 0.09);
  }catch(e){}
};
/* Ayelet 24.12.26: a soft two-note chime when an explanation box comes in */
PG.sndBox = ()=>{
  try{
    const a = PG.audio(), t0 = a.currentTime;
    [[880, 0], [1320, 0.09]].forEach(([f, dt])=>{
      const o = a.createOscillator(), g = a.createGain();
      o.type = 'sine';
      o.frequency.value = f;
      g.gain.setValueAtTime(0.0001, t0 + dt);
      g.gain.exponentialRampToValueAtTime(0.25, t0 + dt + 0.02);
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + dt + 0.45);
      o.connect(g).connect(a.destination);
      o.start(t0 + dt);
      o.stop(t0 + dt + 0.5);
    });
  }catch(e){}
};
PG.sndCymbal = ()=>{ try{ const a = PG.audio(); PG.hit(a.currentTime, 1.4, 6500, 2.2); PG.hit(a.currentTime, 1.2, 120, 0.5); }catch(e){} };
/* small square photo from a file (kept on this device) */
PG.squarePhoto = file=>new Promise((res, rej)=>{
  const url = URL.createObjectURL(file), im = new Image();
  im.onload = ()=>{
    const s = Math.min(im.width, im.height), c = document.createElement('canvas');
    c.width = c.height = 256;
    c.getContext('2d').drawImage(im, (im.width - s)/2, Math.max(0, (im.height - s)*0.3), s, s, 0, 0, 256, 256);
    URL.revokeObjectURL(url);
    res(c.toDataURL('image/jpeg', 0.85));
  };
  im.onerror = rej;
  im.src = url;
});
/* Ayelet 15/12/2026 - the missing person's photo: customers send any photo (often the whole body, face small at the top).
   Find the face and cut a square around it; say what is wrong when the face is turned, tilted or missing.
   Returns {data, problem}: problem '' = fine, otherwise a message to show. Without the face finder: the old square cut */
PG.WANTED_PROBLEMS = {noface: 'לא מצאנו פנים בתמונה. צריך תמונה שרואים בה את הפנים ברור.', profile: 'הראש מסובב הצידה. צריך תמונה שהפנים מסתכלות ישר למצלמה.',
  tilted: 'הראש נוטה הצידה. צריך תמונה שהראש ישר.', small: 'הפנים קטנות מדי. צריך תמונה מקרוב יותר.'};
PG.wantedPhotoFromFile = async file=>{
  const url = URL.createObjectURL(file), im = new Image();
  await new Promise((res, rej)=>{ im.onload = res; im.onerror = rej; im.src = url; });
  URL.revokeObjectURL(url);
  const plain = ()=>{
    const s = Math.min(im.width, im.height), c = document.createElement('canvas');
    c.width = c.height = 256;
    c.getContext('2d').drawImage(im, (im.width - s)/2, Math.max(0, (im.height - s)*0.3), s, s, 0, 0, 256, 256);
    return c.toDataURL('image/jpeg', 0.88);
  };
  if(typeof ffInit !== 'function' || !(await ffInit())) return {data: plain(), problem: ''};
  /* look for the face on a picture of at most 1024px */
  const k = Math.min(1, 1024/Math.max(im.width, im.height)), big = document.createElement('canvas');
  big.width = Math.round(im.width*k);
  big.height = Math.round(im.height*k);
  big.getContext('2d').drawImage(im, 0, 0, big.width, big.height);
  const f = await ffDetect(big);
  if(!f) return {data: plain(), problem: PG.WANTED_PROBLEMS.noface};
  /* a square around the face outline, with room for the hair */
  const xs = f.oval.map(p=>p[0]), ys = f.oval.map(p=>p[1]);
  const cx = (Math.min(...xs) + Math.max(...xs))/2, cy = (Math.min(...ys) + Math.max(...ys))/2;
  const side = Math.min(big.width, big.height, Math.max(Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys))*1.6);
  const x0 = Math.max(0, Math.min(big.width - side, cx - side/2)), y0 = Math.max(0, Math.min(big.height - side, cy - side*0.52));
  const c = document.createElement('canvas');
  c.width = c.height = 320;
  c.getContext('2d').drawImage(big, x0, y0, side, side, 0, 0, 320, 320);
  const problem = await ffCheckPhoto(c);
  return {data: c.toDataURL('image/jpeg', 0.9), problem: problem ? PG.WANTED_PROBLEMS[problem] || '' : ''};
};
/* demo faces for testing: boys and men only (kippa, beard, short hair) */
PG.demoFace = i=>drawFace([
  {bg: '#cfe8ff', skin: '#e9b48a', hair: '#3b2412', smile: true, kippa: '#1e3a8a'},
  {bg: '#d9f2d0', skin: '#f6d2b5', hair: '#1f1f1f', smile: true, kippa: '#111'},
  {bg: '#f8d6e3', skin: '#c98b62', hair: '#2b1a0e', beard: true, kippa: '#333'},
  {bg: '#e6dcff', skin: '#f3c49b', hair: '#8b5a2b', glasses: true, kippa: '#7a1f1f'},
  {bg: '#ffe0cc', skin: '#f6d2b5', hair: '#d4a017', smile: true, kippa: '#0b5a3a'},
  {bg: '#e0f7ff', skin: '#e9b48a', hair: '#111', beard: true, glasses: true, kippa: '#222'}
][i % 6]);
/* Ayelet 15/12/2026 - test photo for the missing person: wanted-demo.png exists only on the home computer
   (never uploaded, kept out of the לאתר folder). Without it: the drawn demo face. Returns {data, name, gender} */
PG.demoWantedReal = async ()=>{
  try{
    const r = await fetch('wanted-demo.png', {cache: 'no-store'});
    if(r.ok){
      const w = await PG.wantedPhotoFromFile(new File([await r.blob()], 'wanted-demo.png', {type: 'image/png'}));
      if(w.data) return {data: w.data, name: 'שירה', gender: 'f'};
    }
  }catch(e){}
  return {data: PG.demoWanted(), name: 'יוסי', gender: 'm'};
};
PG.demoWanted = ()=>drawFace({bg: '#ffe7a3', skin: '#f3c49b', hair: '#c2410c', curly: true, glasses: true, smile: true, kippa: '#1b1b22'});

/* ---------- video: the host's video leads, every other screen follows it ---------- */
/* v: <video>, s: state, o: {host: bool, onEnded(file), sound: bool, tapBtn: element to ask for a tap when sound is blocked} */
/* Ayelet 15/12/2026 - the opening video shows an empty "מבוקש!" poster (about 18.6s-22.3s, it does not move):
   lay the missing person's photo and name over its empty box. Places are in video pixels (720x1280) */
PG.POSTER = {file: 'פתיחה.mp4', from: 18.55, to: 22.35, rot: -1.7,
  photo: {cx: 362, cy: 586, w: 302, h: 300}, name: {cx: 370, cy: 795, w: 330, h: 50, font: 40}};
PG.attachPoster = v=>{
  const box = v.parentElement, P = PG.POSTER;
  const lay = document.createElement('div');
  lay.style.cssText = 'position:absolute;pointer-events:none;opacity:0;transition:opacity .25s';
  const img = document.createElement('div'), nm = document.createElement('div');
  img.style.cssText = 'position:absolute;background:#e8d8b4 center/cover;border-radius:2px';
  nm.style.cssText = 'position:absolute;background:#efe1b8;color:#8b1a10;font-weight:900;display:flex;align-items:center;justify-content:center;white-space:nowrap;overflow:hidden;font-family:inherit';
  lay.append(img, nm);
  box.append(lay);
  const place = (el, r, k)=>{
    el.style.left = (r.cx - r.w/2)*k + 'px';
    el.style.top = (r.cy - r.h/2)*k + 'px';
    el.style.width = r.w*k + 'px';
    el.style.height = r.h*k + 'px';
    el.style.transform = 'rotate(' + P.rot + 'deg)';
  };
  const tick = ()=>{
    requestAnimationFrame(tick);
    const on = !box.hidden && v.videoWidth && decodeURIComponent(v.currentSrc || '').includes(P.file) && v.currentTime >= P.from && v.currentTime <= P.to;
    lay.style.opacity = on ? '1' : '0';
    if(!on) return;
    // where the picture really is inside the video element (it keeps its proportions)
    const er = v.getBoundingClientRect(), br = box.getBoundingClientRect();
    const k = Math.min(er.width/v.videoWidth, er.height/v.videoHeight);
    const sx = (v.videoWidth/720)*k, x0 = er.left - br.left + (er.width - v.videoWidth*k)/2, y0 = er.top - br.top + (er.height - v.videoHeight*k)/2;
    lay.style.left = x0 + 'px';
    lay.style.top = y0 + 'px';
    place(img, P.photo, sx);
    place(nm, P.name, sx);
    nm.style.fontSize = P.name.font*sx + 'px';
    const ph = PG.wantedPhoto();
    if(img.dataset.src !== ph){ img.dataset.src = ph; img.style.backgroundImage = ph ? 'url(' + JSON.stringify(ph) + ')' : ''; }
    const s = window.__piniState, n = (s && s.wanted && s.wanted.name) || '';
    if(nm.textContent !== n) nm.textContent = n;
  };
  tick();
};
/* Ayelet 24.12.26 ("the door is broken open and the missing person is freed"): the announcement video now opens with
   14.5 s of the code room's locked door forced open (a Dreamina clip, cut upright around its golden frame), then the
   announcement itself; one soundtrack all along. Laid over it, by the video's own time on every screen: the line "the
   door opened" on black, the missing person's photo inside the frame - under the chains, where the clip shows the
   frame's back wall (dark = the door, bright = chains and sparks stay from the clip) - then "<name> freed!", glow and
   fireworks, the camera flying into the picture, and a short golden light into Pini with the envelope.
   Places are in video pixels (720x1280); the frame was tracked in the clip (1344x768, cut at x 456, 432 wide) */
PG.RESCUE = {file: 'הכרזה.mp4', door: 2.2, rate: .8, clipEnd: 5.18, photoFrom: 2.4, freed: 10.25, dive: 13.2, ann: 14.5,
  track: [[2.4, 336, 180, .89], [2.9, 336, 181, .89], [3.2, 336, 180, .905], [3.5, 336, 180, .915], [3.8, 336, 180, .93],
    [4.1, 336, 179, .945], [4.4, 336, 179, .965], [4.7, 336, 178, .98], [5.0, 336, 178, .995], [5.2, 336, 178, 1]],
  inner: {x0: -132, x1: 136, y0: -188, y1: 192}, cutX: 456, k: 720/432};
/* the frame's picture area in video pixels at clip time tc */
PG.rescueRect = tc=>{
  const R = PG.RESCUE, T = R.track;
  let p = T[T.length - 1];
  if(tc <= T[0][0]) p = T[0];
  else for(let i = 1; i < T.length; i++) if(tc <= T[i][0]){
    const a = T[i - 1], b = T[i], f = (tc - a[0])/(b[0] - a[0]);
    p = [tc, a[1] + (b[1] - a[1])*f, a[2] + (b[2] - a[2])*f, a[3] + (b[3] - a[3])*f];
    break;
  }
  const [, cx, cy, s] = p, I = R.inner;
  return {x: (cx*2 + I.x0*s - R.cutX)*R.k, y: (cy*2 + I.y0*s)*R.k, w: (I.x1 - I.x0)*s*R.k, h: (I.y1 - I.y0)*s*R.k};
};
PG.attachRescue = v=>{
  const box = v.parentElement, R = PG.RESCUE;
  if(!document.getElementById('rescueCss')){
    const st = document.createElement('style');
    st.id = 'rescueCss';
    st.textContent = `.rsc{position:absolute;pointer-events:none;display:none}
.rsc canvas{position:absolute;left:0;top:0;width:100%;height:100%}
.rsc .rOpen,.rsc .rTitle{position:absolute;left:0;right:0;text-align:center;font-weight:900;color:#ffd77a;text-shadow:0 0 30px #e0a940,0 4px 0 #6b4a14;white-space:nowrap;transition:opacity .5s}
.rsc .rGlow{position:absolute;box-shadow:0 0 90px 24px #ffd77a99;border-radius:4px;transition:opacity 1.2s}
.rsc .rStamp{position:absolute;left:50%;top:50%;padding:.15em .5em;border:.14em solid #e23b3b;border-radius:.3em;color:#ff3a3a;background:#ffffffe0;font-weight:900;white-space:nowrap;transition:transform .3s cubic-bezier(.2,1.7,.5,1),opacity .15s}
.rsc .rTitle{transition:transform .5s cubic-bezier(.2,1.5,.5,1),opacity .4s}
.rscGold{position:absolute;inset:0;background:#ffe7a6;pointer-events:none;opacity:0;display:none}`;
    document.head.append(st);
  }
  const lay = document.createElement('div'), cv = document.createElement('canvas'), fx = document.createElement('canvas');
  const open = document.createElement('div'), glow = document.createElement('div'), stamp = document.createElement('div');
  const title = document.createElement('div'), gold = document.createElement('div');
  lay.className = 'rsc';
  open.className = 'rOpen';
  open.textContent = '🔓 הצלחנו! הדלת נפתחה!';
  glow.className = 'rGlow';
  stamp.className = 'rStamp';
  title.className = 'rTitle';
  gold.className = 'rscGold';
  glow.append(stamp);
  lay.append(cv, glow, fx, open, title);
  box.append(lay, gold);
  /* the photo layer works at half the video's size (light on phones): 360x640 */
  const CW = 360, CH = 640, Q = CW/720;
  cv.width = CW;
  cv.height = CH;
  const cx = cv.getContext('2d', {willReadFrequently: true}), off = document.createElement('canvas'), ox = off.getContext('2d', {willReadFrequently: true});
  const ss = (a, b, l)=>{ const k = Math.min(1, Math.max(0, (l - a)/(b - a))); return k*k*(3 - 2*k); };
  const MASK = new Float32Array(256).map((_, l)=>ss(26, 46, l)*(1 - ss(150, 190, l)));
  const photo = new Image();
  let P = null, pKey = '', drawn = '', parts = [], lastFx = 0, bursts = 0;
  const GOLD = ['#ffd77a', '#fff3c4', '#e0a940', '#ffffff'], PARTY = ['#ffd77a', '#ff7b7b', '#5ec8ff', '#7dffb0', '#ffffff', '#e0a940'];
  const burst = (x, y, n, cols, sp)=>{ for(let i = 0; i < n; i++){ const a = Math.random()*6.283, s = sp*(.4 + Math.random()); parts.push({x, y, vx: Math.cos(a)*s, vy: Math.sin(a)*s, life: 1, c: cols[i % cols.length], r: 2 + Math.random()*3}); } };
  /* the photo inside the frame, from the frame of the video shown now */
  const paint = vt=>{
    const ph = PG.wantedPhoto();
    if(photo.dataset.src !== ph){ photo.dataset.src = ph; if(ph) photo.src = ph; P = null; pKey = ''; drawn = ''; }
    const tc = Math.min(R.clipEnd, (vt - R.door)*R.rate);
    if(tc < R.photoFrom || vt > R.ann || !ph || !photo.complete || !photo.naturalWidth){ if(drawn){ cx.clearRect(0, 0, CW, CH); drawn = ''; } return; }
    const key = tc >= R.clipEnd ? 'end' + ph.length : '';
    if(key && drawn === key) return;
    const F = PG.rescueRect(tc), r = {x: Math.round(F.x*Q), y: Math.round(F.y*Q), w: Math.round(F.w*Q), h: Math.round(F.h*Q)};
    if(pKey !== r.w + 'x' + r.h){
      pKey = r.w + 'x' + r.h;
      off.width = r.w;
      off.height = r.h;
      const k = Math.max(r.w/photo.naturalWidth, r.h/photo.naturalHeight), pw = photo.naturalWidth*k, phh = photo.naturalHeight*k;
      ox.drawImage(photo, (r.w - pw)/2, (r.h - phh)/3, pw, phh);
      P = ox.getImageData(0, 0, r.w, r.h).data;
    }
    cx.clearRect(0, 0, CW, CH);
    cx.drawImage(v, F.x, F.y, F.w, F.h, r.x, r.y, r.w, r.h);
    const img = cx.getImageData(r.x, r.y, r.w, r.h), V = img.data;
    for(let i = 0; i < V.length; i += 4){
      const m = MASK[(77*V[i] + 151*V[i + 1] + 28*V[i + 2]) >> 8];
      V[i] += (P[i] - V[i])*m;
      V[i + 1] += (P[i + 1] - V[i + 1])*m;
      V[i + 2] += (P[i + 2] - V[i + 2])*m;
    }
    cx.putImageData(img, r.x, r.y);
    drawn = key || 'moving';
  };
  const onFrame = ()=>{ if(v.requestVideoFrameCallback) v.requestVideoFrameCallback(onFrame); if(lay.style.display === 'block') paint(v.currentTime); };
  if(v.requestVideoFrameCallback) v.requestVideoFrameCallback(onFrame);
  const tick = ()=>{
    requestAnimationFrame(tick);
    const vt = v.currentTime;
    const on = !box.hidden && v.videoWidth && decodeURIComponent(v.currentSrc || '').includes(R.file) && vt < R.ann + 1.2;
    lay.style.display = on ? 'block' : 'none';
    gold.style.display = on ? 'block' : 'none';
    if(!on){ v.style.transform = ''; parts = []; bursts = 0; return; }
    if(!v.requestVideoFrameCallback) paint(vt);
    /* where the picture really is inside the video element (it keeps its proportions); the element's own layout box,
       not its rectangle on the screen (that one grows while the camera flies in) */
    const er = {left: v.offsetLeft, top: v.offsetTop, width: v.offsetWidth, height: v.offsetHeight}, br = {left: 0, top: 0};
    const k = Math.min(er.width/v.videoWidth, er.height/v.videoHeight), sx = (v.videoWidth/720)*k;
    const x0 = er.left - br.left + (er.width - v.videoWidth*k)/2, y0 = er.top - br.top + (er.height - v.videoHeight*k)/2;
    Object.assign(lay.style, {left: x0 + 'px', top: y0 + 'px', width: 720*sx + 'px', height: 1280*sx + 'px'});
    const F = PG.rescueRect(9);
    Object.assign(glow.style, {left: F.x*sx + 'px', top: F.y*sx + 'px', width: F.w*sx + 'px', height: F.h*sx + 'px'});
    /* the words */
    const s = window.__piniState, w = s && s.wanted || {}, word = w.gender === 'f' ? 'שוחררה!' : 'שוחרר!';
    stamp.textContent = word;
    title.textContent = w.name ? w.name + ' ' + word : word;
    open.style.cssText = `top:${560*sx}px;font-size:${52*sx}px;opacity:${vt < R.door - .4 ? 1 : 0}`;
    const freed = vt >= R.freed && vt < R.dive;
    stamp.style.fontSize = 46*sx + 'px';
    stamp.style.opacity = freed ? 1 : 0;
    stamp.style.transform = `translate(-50%,-50%) rotate(-14deg) scale(${freed ? 1 : 5})`;
    glow.style.opacity = vt >= R.freed && vt < R.ann ? 1 : 0;
    title.style.cssText = `top:${1000*sx}px;font-size:${Math.min(84, 640/Math.max(4, title.textContent.length)*1.6)*sx}px;opacity:${freed ? 1 : 0};transform:scale(${freed ? 1 : 2.4})`;
    /* a little shake when the lock gives way and when freed */
    const sh = (t0, len, amp)=>vt >= t0 && vt < t0 + len ? amp*(1 - (vt - t0)/len)*Math.sin(vt*90) : 0;
    const dx = sh(3.7, .5, 12*sx) + sh(R.freed, 1, 14*sx);
    /* the camera flies into the picture, then the golden light, then Pini */
    let z = 1;
    if(vt >= R.dive && vt < R.ann){ const p = (vt - R.dive)/(R.ann - R.dive); z = 1 + (Math.max(720/F.w, 1280/F.h)*1.15 - 1)*p*p; }
    const ox0 = x0 + (F.x + F.w/2)*sx, oy0 = y0 + (F.y + F.h/2)*sx;
    v.style.transformOrigin = `${ox0 - er.left}px ${oy0 - er.top}px`;
    v.style.transform = z !== 1 || dx ? `translateX(${dx}px) scale(${z})` : '';
    lay.style.transformOrigin = `${(F.x + F.w/2)*sx}px ${(F.y + F.h/2)*sx}px`;
    lay.style.transform = v.style.transform;
    gold.style.opacity = vt < R.ann - .45 ? 0 : vt < R.ann ? (vt - (R.ann - .45))/.45 : Math.max(0, 1 - (vt - R.ann)/1);
    /* fireworks, by the video's time */
    if(fx.width !== Math.round(720*sx)){ fx.width = Math.round(720*sx); fx.height = Math.round(1280*sx); }
    const fc = fx.getContext('2d');
    if(!v.paused && vt >= R.freed && vt < R.dive){
      const want = Math.min(6, 1 + Math.floor((vt - R.freed)/.65));
      while(bursts < want){
        if(bursts === 0) burst((F.x + F.w/2)*sx, (F.y + F.h/2)*sx, 140, GOLD, 9*sx/0.6);
        else burst(fx.width*(.15 + Math.random()*.7), fx.height*(.12 + Math.random()*.3), 90, PARTY, 7*sx/0.6);
        bursts++;
      }
    }
    if(vt < R.freed) bursts = 0;
    const now = performance.now(), step = Math.min(3, (now - (lastFx || now))/16.7);
    lastFx = now;
    fc.clearRect(0, 0, fx.width, fx.height);
    parts = parts.filter(p=>p.life > 0);
    parts.forEach(p=>{
      if(!v.paused){ p.x += p.vx*step; p.y += p.vy*step; p.vy += .09*step; p.vx *= .985; p.life -= .011*step; }
      fc.globalAlpha = Math.max(0, p.life);
      fc.fillStyle = p.c;
      fc.beginPath();
      fc.arc(p.x, p.y, p.r, 0, 7);
      fc.fill();
    });
  };
  tick();
};
/* a follower's video keeps up with the game's point. Ayelet 21.12.26 "the video on the phone is full of jumps": a jump
   (seek) makes the phone load the video again and stop for a moment, so small gaps are closed smoothly by playing a
   little faster or slower (unheard); only a big gap (more than 4 seconds) jumps, at most once in 15 seconds, and
   never while the video is still loading */
PG.videoDrift = (v, s)=>{
  const target = s.video.t + (Date.now() - s.video.at)/1000, gap = target - v.currentTime, now = Date.now();
  if(v.readyState < 3 || v.seeking || !(target < (v.duration || 1e9) - 1)){ v.playbackRate = 1; return; }
  if(Math.abs(gap) > 4 && now - (+v.dataset.jumped || 0) > 15000){
    v.dataset.jumped = String(now);
    v.playbackRate = 1;
    v.currentTime = target;
    return;
  }
  v.playbackRate = Math.abs(gap) < 0.25 ? 1 : gap > 0 ? 1.08 : 0.93;
};
PG.syncVideo = (v, s, o)=>{
  window.__piniState = s;
  const box = v.parentElement;
  v._sync = s;
  if(s.phase !== 'video' || !s.video){
    if(!v.paused) v.pause();
    v.playbackRate = 1;
    box.hidden = true;
    v.dataset.blocked = '';
    /* Ayelet 20.12.26 "the last video gets stuck on the phone": the next video is loaded already now, in the background,
       so it is ready when its turn comes */
    const nxt = s.step != null && PG.FLOW.slice(s.step + 1).find(f=>f.k === 'video');
    if(nxt && v.dataset.file !== nxt.file && v.dataset.pre !== nxt.file){
      v.dataset.pre = nxt.file;
      v.dataset.file = '';
      v.preload = 'auto';
      v.muted = true;
      v.src = PG.vsrc(nxt.file, o);
      v.load();
    }
    return;
  }
  box.hidden = false;
  const file = s.video.file;
  if(v.dataset.file !== file){
    v.dataset.file = file;
    // (already loading in the background since the step before: keep it)
    if(v.dataset.pre !== file) v.src = PG.vsrc(file, o);
    v.dataset.pre = '';
    v.muted = !o.sound;
    v.onended = ()=>o.onEnded && o.onEnded(file);
    // a video that cannot load must not stop the game
    /* Ayelet 01.01.27 ("the market video stopped after 11 seconds"): a video that broke in the middle (the line
       dropped for a moment) is asked for again from the same point, twice, before the game moves on */
    v._errs = 0;
    v.onerror = ()=>{
      const t = v.currentTime || 0;
      if(t > 0 && v._errs < 2){
        v._errs++;
        setTimeout(()=>{
          v.load();
          v.addEventListener('loadedmetadata', ()=>{ try{ v.currentTime = t; }catch(e){} v.play().catch(()=>{}); }, {once: true});
        }, 800);
        return;
      }
      setTimeout(()=>o.onEnded && o.onEnded(file), 1500);
    };
  }
  const target = s.video.t + (s.video.playing ? (Date.now() - s.video.at)/1000 : 0);
  /* the same video started again ("back to the start") or was stopped/continued: every device, the host too, goes to its point */
  if(v.dataset.at !== String(s.video.at)){
    v.dataset.at = String(s.video.at);
    if(v.readyState > 0 && Math.abs(v.currentTime - target) > 0.5) v.currentTime = target;
  }
  if(s.video.playing){
    if(!o.host) PG.videoDrift(v, s);
    // (checked again every second, also when no new state arrives)
    v._sync = s;
    if(!v._syncT) v._syncT = setInterval(()=>{
      const st = v._sync;
      const on = st && st.phase === 'video' && st.video && st.video.playing && !v.paused;
      if(on && !o.host) PG.videoDrift(v, st);
      else v.playbackRate = 1;
      /* Ayelet 22.12.26 ("stuck on the moon, it doesn't move"): a video that stood still 7 seconds while it should
         play (the phone's line got stuck) asks for its file again from the same point, at most once in 20 seconds */
      if(!on || v.ended){ v._lastT = null; return; }
      if(v._lastT !== v.currentTime){ v._lastT = v.currentTime; v._movedAt = Date.now(); return; }
      if(Date.now() - v._movedAt > 7000 && Date.now() - (v._kickAt || 0) > 20000){
        v._kickAt = Date.now();
        const t = v.currentTime;
        v.load();
        v.addEventListener('loadedmetadata', ()=>{ try{ v.currentTime = t; }catch(e){} v.play().catch(()=>{}); }, {once: true});
      }
    }, 1000);
    if(v.paused && !v.ended){
      v.play().then(()=>{ v.dataset.blocked = ''; }).catch(()=>{
        // the browser blocked sound before a tap: play muted and offer a tap for sound
        v.muted = true;
        /* Ayelet 21.12.26 "the projector plays and the phone stands still": some phones (battery saver) block even a
           muted video - then the phone shows a button that plays it (o.onBlocked) */
        v.play().then(()=>{ v.dataset.blocked = ''; }).catch(()=>{ v.dataset.blocked = '1'; if(o.onBlocked) o.onBlocked(); });
        if(o.tapBtn) o.tapBtn.hidden = false;
      });
    }
  } else if(!v.paused){
    v.pause();
    if(!o.host && v.readyState > 0) v.currentTime = s.video.t;
  }
};

/* "you can press only after Pini finishes" - a short note instead of moving on (like Elkana's elkGate) */
PG.gate = html=>{
  let t = PG.$('piniToast');
  if(!t){
    t = document.createElement('div');
    t.id = 'piniToast';
    t.setAttribute('role', 'status');
    t.style.cssText = 'position:fixed;z-index:10000;top:18px;left:50%;transform:translateX(-50%);background:#fff8e6;color:#1d2440;border:3px solid #e8b45a;border-radius:18px;padding:10px 18px;font:800 18px Rubik,Arial,sans-serif;text-align:center;box-shadow:0 6px 18px #0008;direction:rtl;transition:opacity .3s';
    document.body.appendChild(t);
  }
  t.innerHTML = typeof html === 'string' ? html : '⏳ אפשר ללחוץ רק אחרי שפיני מסיים לדבר<br><small>עוד רגע ממשיכים 🙂</small>';
  t.style.opacity = 1;
  clearTimeout(t._h);
  t._h = setTimeout(()=>{ t.style.opacity = 0; }, 2800);
};
/* is the stage still in its explanation (the teams wait for the host's "got it"; after its seconds it goes on by itself) */
PG.inIntro = st=>{
  const g = st.phase === 'stage' && PG.STAGES[st.stage];
  if(!g || !g.intro || st.introGo === st.step || !st.timer) return false;
  return (st.timer.total - PG.left(st)) / 1000 < g.intro + 3;
};
/* a question with buttons in the middle of the screen (Ayelet 16.12.26: the host's buttons ask before they act).
   btns: [{t: text, c: color, fn: what to do}]; a tap outside or Esc closes it without doing anything */
PG.ask = (q, btns)=>{
  const old = PG.$('piniAsk');
  if(old) old.remove();
  const w = document.createElement('div');
  w.id = 'piniAsk';
  w.setAttribute('role', 'dialog');
  w.setAttribute('aria-modal', 'true');
  w.setAttribute('aria-label', q);
  w.style.cssText = 'position:fixed;inset:0;z-index:10001;background:rgba(5,10,25,.6);display:flex;align-items:center;justify-content:center;direction:rtl';
  const box = document.createElement('div');
  box.style.cssText = 'background:#fff8e6;color:#1d2440;border:4px solid #e8b45a;border-radius:22px;padding:22px 26px;max-width:min(540px,90vw);text-align:center;font:800 24px Rubik,Arial,sans-serif;box-shadow:0 10px 30px #000a';
  const txt = document.createElement('div');
  txt.style.marginBottom = '18px';
  txt.textContent = q;
  const row = document.createElement('div');
  row.style.cssText = 'display:flex;gap:10px;justify-content:center;flex-wrap:wrap';
  const close = ()=>{ w.remove(); removeEventListener('keydown', esc); };
  const esc = e=>{ if(e.key === 'Escape') close(); };
  btns.forEach(b=>{
    const x = document.createElement('button');
    x.type = 'button';
    x.textContent = b.t;
    x.style.cssText = 'font:800 20px Rubik,Arial,sans-serif;border:0;border-radius:14px;padding:12px 20px;cursor:pointer;color:#fff;background:' + (b.c || '#6b7280');
    x.onclick = ()=>{ close(); if(b.fn) b.fn(); };
    row.appendChild(x);
  });
  box.append(txt, row);
  w.appendChild(box);
  w.addEventListener('click', e=>{ if(e.target === w) close(); });
  addEventListener('keydown', esc);
  document.body.appendChild(w);
  row.firstChild.focus();
};
/* Ayelet 22.12.26 ("if something is hidden, they can move the buttons"): the buttons' bar is dragged by its ⠿ (or by
   its empty edge) anywhere on the screen; the place is kept for this device. A drag never presses a button */
PG.dragBar = bar=>{
  const KEY = 'pini-ctl-pos-' + (document.body.dataset.page || location.pathname.split('/').pop());
  const place = (x, y)=>{
    const r = bar.getBoundingClientRect();
    x = Math.max(0, Math.min(innerWidth - r.width, x));
    y = Math.max(0, Math.min(innerHeight - r.height, y));
    Object.assign(bar.style, {left: x + 'px', top: y + 'px', right: 'auto', bottom: 'auto'});
    return [x, y];
  };
  try{ const p = JSON.parse(localStorage.getItem(KEY) || 'null'); if(p) requestAnimationFrame(()=>place(p[0], p[1])); }catch(e){}
  let st = null;
  bar.addEventListener('pointerdown', e=>{
    if(e.target.closest('button') && !e.target.closest('.grip')) return;
    const r = bar.getBoundingClientRect();
    st = {dx: e.clientX - r.left, dy: e.clientY - r.top, id: e.pointerId};
    bar.setPointerCapture(e.pointerId);
    bar.classList.add('dragging');
    e.preventDefault();
  });
  bar.addEventListener('pointermove', e=>{ if(st && e.pointerId === st.id) st.at = place(e.clientX - st.dx, e.clientY - st.dy); });
  const end = e=>{
    if(!st || e.pointerId !== st.id) return;
    if(st.at) try{ localStorage.setItem(KEY, JSON.stringify(st.at)); }catch(x){}
    st = null;
    bar.classList.remove('dragging');
  };
  bar.addEventListener('pointerup', end);
  bar.addEventListener('pointercancel', end);
  // a turned phone / a resized window: keep it on the screen
  addEventListener('resize', ()=>{ if(bar.style.top) place(parseFloat(bar.style.left), parseFloat(bar.style.top)); });
};
/* ---------- the host's buttons: stop / continue, and one button that moves on ---------- */
PG.mountControls = (engine, o)=>{
  const bar = document.createElement('div');
  bar.className = 'ctl';
  bar.innerHTML = `<span class="grip" title="גוררים כדי להזיז">⠿</span><button class="stop" id="cPause">⏸️ עצור</button><button class="go" id="cGo"></button><button id="cBack" hidden>⏮️ חזור להתחלה</button>
    <button id="cNew" hidden>🔄 משחק חדש</button><button id="cMenu" hidden>⚙️</button><span class="info" id="cInfo"></span>`;
  (o && o.parent || document.body).appendChild(bar);
  PG.dragBar(bar);
  // a device that stepped back for another one (PiniEngine.rival): its manager pressed a button, so it runs the game
  bar.addEventListener('click', e=>e.target.closest('button') && engine.takeOver && engine.takeOver(), true);
  const s = ()=>engine.s;
  /* Ayelet 16.12.26: every host button asks first ("are you sure all the teams understood? continue or stop?") */
  const NO = {t: '✖ ביטול'};
  PG.$('cPause').onclick = ()=>{
    PG.audio();
    const on = !s().paused;
    PG.ask(on ? 'לעצור את המשחק לכל הקבוצות?' : 'להמשיך את המשחק?', [
      {t: on ? '⏸️ כן, עוצרים' : '▶️ כן, ממשיכים', c: on ? '#c0392b' : '#1f8a4c', fn: ()=>{ if(!!s().paused !== on) engine.pause(on); }}, NO]);
  };
  PG.$('cGo').onclick = ()=>{
    PG.audio();
    /* Elkana's rule (27.11.26): "start / got it / continue" wait while he talks - a press only says why.
       Skipping a video and ending a stuck stage still work */
    if((s().phase === 'lobby' || s().phase === 'recap' || s().phase === 'score') && engine.talking()) return PG.gate();
    /* Ayelet 22.12.26 ("at the winners - an 'end game' button, there is no way out of it") */
    if(s().phase === 'winners') return PG.ask('לסיים את המשחק? כל הטלפונים והמקרן יעברו למסך הסיום.',
      [{t: '🏁 כן, מסיימים', c: '#1f8a4c', fn: ()=>engine.finish()}, NO]);
    const st = s(), step = st.step, ph = st.phase;
    /* in a stage's explanation (stage 3): "got it" starts the stage on all the phones together */
    if(PG.inIntro(st)) return PG.ask('בטוחים שכל הקבוצות הבינו?', [{t: '▶️ כן, ממשיכים', c: '#1f8a4c', fn: ()=>{ if(s().step === step) engine.introGo(); }},
      {t: '⏸️ לעצור', c: '#c0392b', fn: ()=>{ if(!s().paused) engine.pause(true); }}, NO]);
    /* the answer counts only if the game is still where it was when the question opened (no double skip) */
    const go = ()=>{
      if(s().step !== step || s().phase !== ph) return;
      if(ph === 'lobby') engine.start(); else engine.next();
    };
    const Q = {lobby: 'להתחיל את המשחק? כל הקבוצות מוכנות?', video: 'לדלג על הסרטון לכל הקבוצות?', recap: 'בטוחים שכל הקבוצות הבינו?',
      stage: 'לסיים את המבחן עכשיו לכל הקבוצות? מי שעוד לא סיים יקבל את הניקוד שצבר עד עכשיו.', score: 'להמשיך הלאה?'};
    const btns = [{t: '▶️ כן, ממשיכים', c: '#1f8a4c', fn: go}];
    if(ph !== 'lobby' && !st.paused) btns.push({t: '⏸️ לעצור', c: '#c0392b', fn: ()=>{ if(!s().paused) engine.pause(true); }});
    btns.push(NO);
    /* Ayelet 21.12.26 "everyone comes in, the manager says we are all here, and then it all starts together":
       the start asks with the names of the teams that joined */
    if(ph === 'lobby'){
      const T = Object.values(st.teams).filter(t=>t.ready).sort((a, b)=>a.joinedAt - b.joinedAt);
      btns[0].t = '✅ כן, כולנו כאן';
      Q.lobby = `כולם כאן? הצטרפו ${T.length} ${T.length === 1 ? 'קבוצה' : 'קבוצות'}: ${T.map(t=>PG.tname(t)).join(', ')}. מתחילים את המשחק לכולם יחד? (קבוצה שתגיע אחר כך תוכל להצטרף באמצע ולשחק מהמבחן הבא)`;
    }
    PG.ask(Q[ph] || 'להמשיך?', btns);
  };
  /* Ayelet 16.12.26: "back to the start" - only on the projector, only in a video or an explanation (never once a stage started):
     the video of this part plays again from its beginning, then the explanation */
  PG.$('cBack').onclick = ()=>{
    const st = s();
    if(st.hostKind !== 'screen' || !(st.phase === 'video' || st.phase === 'recap')) return;
    const step = st.step, to = st.phase === 'recap' && PG.FLOW[st.step - 1] && PG.FLOW[st.step - 1].k === 'video' ? st.step - 1 : st.step;
    PG.ask('לחזור לתחילת החלק? הסרטון יתחיל מההתחלה.', [{t: '⏮️ כן, חוזרים', c: '#1f8a4c', fn: ()=>{ if(s().step === step) engine.go(to); }}, NO]);
  };
  /* Ayelet 22.12.26 "the manager's stop / continue hid a lot of text, I could not see the seconds left": on a phone,
     during a test, the bar shrinks to one small ⚙️ button in the corner; it opens the same choices */
  PG.$('cMenu').onclick = ()=>{
    PG.audio();
    const st = s(), step = st.step;
    const btns = [];
    if(st.paused) btns.push({t: '▶️ להמשיך', c: '#1f8a4c', fn: ()=>{ if(s().paused) engine.pause(false); }});
    else btns.push({t: '⏸️ לעצור לכולם', c: '#c0392b', fn: ()=>{ if(!s().paused) engine.pause(true); }});
    btns.push({t: '⏭️ לסיים את המבחן', c: '#24366b', fn: ()=>PG.ask(
      'לסיים את המבחן עכשיו לכל הקבוצות? מי שעוד לא סיים יקבל את הניקוד שצבר עד עכשיו.',
      [{t: '▶️ כן, מסיימים', c: '#1f8a4c', fn: ()=>{ if(s().step === step && s().phase === 'stage') engine.next(); }}, NO])});
    btns.push(NO);
    PG.ask('מנהל המשחק', btns);
  };
  PG.$('cNew').onclick = ()=>PG.ask('להתחיל משחק חדש? כל הקבוצות והניקוד יימחקו.', [{t: '🔄 כן, משחק חדש', c: '#c0392b', fn: ()=>engine.newGame()}, NO]);
  const LABEL = {lobby: '✅ כולנו כאן — מתחילים!', video: '⏭️ דלג על הסרטון', recap: '👍 מעולה, הבנו', stage: '⏭️ לסיים את המבחן', score: '➜ המשך', winners: '🏁 סיום משחק', end: ''};
  return function update(){
    const st = s(), go = PG.$('cGo'), p = PG.$('cPause');
    go.textContent = PG.inIntro(st) ? '👍 הבנו, ממשיכים' : LABEL[st.phase] || '';
    PG.$('cBack').hidden = !(st.hostKind === 'screen' && (st.phase === 'video' || st.phase === 'recap'));
    /* grey with ⏳ while Pini talks (Elkana's rule) */
    const wait = (st.phase === 'lobby' || st.phase === 'recap' || st.phase === 'score') && engine.talking();
    go.style.opacity = wait ? .5 : '';
    if(wait) go.textContent = '⏳ ' + go.textContent;
    go.hidden = st.phase === 'end';
    const ready = Object.values(st.teams).filter(t=>t.ready).length;
    go.disabled = st.phase === 'lobby' && !(ready > 0 && st.wanted.name && PG.wantedPhoto());
    p.hidden = st.phase === 'lobby' || st.phase === 'winners' || st.phase === 'end';
    p.textContent = st.paused ? '▶️ המשך' : '⏸️ עצור';
    p.className = st.paused ? 'go' : 'stop';
    PG.$('cNew').hidden = PG.oneGameOnly(st) || !(st.phase === 'lobby' || st.phase === 'winners' || st.phase === 'end' || st.paused);
    // a phone in a test (not in its explanation): only the small ⚙️ button
    // (while paused the full bar is back, with its big "continue")
    const mini = !!(o && o.mini) && st.phase === 'stage' && !PG.inIntro(st) && !st.paused;
    bar.classList.toggle('mini', mini);
    PG.$('cMenu').hidden = !mini;
    if(mini){
      go.hidden = true;
      p.hidden = true;
      PG.$('cNew').hidden = true;
    }
    // Ayelet 15/12: the game cannot start without the missing person's photo, and it says so
    PG.$('cInfo').textContent = st.phase !== 'lobby' ? '' : !PG.wantedPhoto() ? '📷 אין עדיין תמונה של הנעדר. צריך לצלם אותו כדי להתחיל' :
      !st.wanted.name ? 'כותבים את השם של הנעדר' : ready ? ready + ' קבוצות מוכנות' : 'מחכים לקבוצות';
    // Ayelet 22.12.26: beside the small ⚙️ button, that it can be moved
    if(mini) PG.$('cInfo').textContent = 'ניתן להזזה בלחיצה וגרירה';
  };
};
/* Ayelet 24.12.26 ("a picture that did not load - a 'try to load again' button instead of refreshing the page, so
   people are not scared"): a picture that fails is tried again by itself once; if it still fails, a small calm
   banner with one button loads the missing pictures again (the page and the game stay as they are) */
(function(){
  if(window.__piniImgRetry) return;
  window.__piniImgRetry = true;
  const failed = new Set(), tried = new WeakSet();
  const bust = s=>s.replace(/([?&])r=\d+/, '$1').replace(/[?&]$/, '') + (s.includes('?') ? '&' : '?') + 'r=' + Date.now();
  let bar = null;
  const hide = ()=>{ if(bar && !failed.size) bar.hidden = true; };
  const show = ()=>{
    if(!bar){
      bar = document.createElement('div');
      bar.setAttribute('role', 'status');
      bar.style.cssText = 'position:fixed;left:50%;bottom:14px;transform:translateX(-50%);z-index:99999;display:flex;gap:10px;align-items:center;'
        + 'background:#16305f;color:#fff3dc;border:2px solid #e8b45a;border-radius:16px;padding:8px 12px;font:700 16px Rubik,Arial,sans-serif;'
        + 'direction:rtl;box-shadow:0 6px 20px #0008;max-width:94vw';
      bar.innerHTML = '<span>🖼️ תמונה אחת לא נטענה</span><button type="button" style="font:inherit;padding:6px 14px;border-radius:12px;'
        + 'border:0;background:#e8b45a;color:#0b1a37;cursor:pointer">🔄 ננסה לטעון שוב</button>';
      bar.querySelector('button').onclick = ()=>{ failed.forEach(im=>{ im.src = bust(im.src); }); };
      document.body.appendChild(bar);
    }
    bar.hidden = false;
  };
  window.addEventListener('error', e=>{
    const im = e.target;
    if(!im || im.tagName !== 'IMG' || !im.src || im.src.startsWith('data:') || im.src.startsWith('blob:')) return;
    if(!tried.has(im)){ tried.add(im); setTimeout(()=>{ im.src = bust(im.src); }, 1500); return; }
    failed.add(im);
    show();
  }, true);
  window.addEventListener('load', e=>{
    const im = e.target;
    if(im && im.tagName === 'IMG' && failed.delete(im)) hide();
  }, true);
})();
