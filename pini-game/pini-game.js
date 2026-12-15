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
  {name: 'מבחן הערנות', short: 'ערנות', icon: '👁️', url: 'sharp.html', cap: 780, capQuick: 240,
   lines: ['יופיעו תמונות ממצלמות האבטחה: שוק, פארק ושדרת חנויות.', 'ספרו כמה פעמים הנעדר מופיע בכל תמונה.', 'רושמים את המספר ושולחים.']},
  /* stage 3: 2 pictures x up to 10 close-ups, about 25 seconds each, plus the move between the pictures (Ayelet 15/12: cap 600) */
  {name: 'מבחן החדות', short: 'חדות', icon: '🔍', url: 'דוגמה-חדות/index.html', cap: 600, capQuick: 150,
   lines: ['יופיעו שתי תמונות גדולות, ולידן כל פעם חלק קטן מאוד.', 'מחפשים איפה החלק מסתתר, לוחצים עליו ומאשרים: בטוחים?', 'יש 20 שניות לכל חלק!']}
];
PG.FLOW = [
  {k: 'lobby'},
  {k: 'video', file: 'סרטון/פתיחה.mp4'},
  {k: 'recap', stage: 0}, {k: 'stage', stage: 0}, {k: 'score', stage: 0},
  {k: 'video', file: 'סרטון/שלב-2.mp4'},
  {k: 'recap', stage: 1}, {k: 'stage', stage: 1}, {k: 'score', stage: 1},
  {k: 'video', file: 'סרטון/שלב-3.mp4'},
  {k: 'recap', stage: 2}, {k: 'stage', stage: 2}, {k: 'score', stage: 2},
  {k: 'video', file: 'סרטון/הכרזה.mp4'},
  {k: 'winners'}
];
PG.RECAP_SECS = 15;     // "let's understand again" waits this long, unless the projector presses "great, got it" (Ayelet 15/12)
PG.SCORE_SECS = 25;     // the stage score waits this long, unless the projector presses "continue" (Ayelet 15/12: 25 seconds)
PG.WIN_SECS = 16;       // the winners reveal clock
PG.LINE_GAP = 1.8;      // seconds between the numbered lines of the recap
PG.MAX_PLAYERS = 12;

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
PG.screenAlive = ()=>Date.now() - (+localStorage.getItem('pini-screen-beat') || 0) < PG.BEAT_MS();
PG.phoneHost = ()=>{ try{ const h = JSON.parse(localStorage.getItem('pini-phone-host') || 'null'); return h && Date.now() - h.beat < PG.BEAT_MS() ? h.id : null; }catch(e){ return null; } };

/* ---------- Ayelet 15.12.26: Pini talks live, like Elkana (server pini.js) ----------
   The engine asks for a line at each moment, with the facts in plain Hebrew. Only over the server (a ?g= link). */
PG.tname = t=>(t && t.name) || 'קבוצה בלי שם';
PG.facts = {
  list: (s, ids)=>ids.map(id=>PG.tname(s.teams[id])).join(', '),
  stageRows: s=>Object.values(s.teams).filter(t=>t.ready).sort((a, b)=>(b.scores[s.stage] || 0) - (a.scores[s.stage] || 0))
    .map(t=>`${PG.tname(t)} ${t.scores[s.stage] == null ? 'לא סיימה' : t.scores[s.stage]}`).join(', '),
  totals: s=>PG.ranking(s).map(t=>`${PG.tname(t)} ${PG.total(t)}`).join(', ')
};
PG.talk = (s, key, moment, facts, to)=>{
  if(!(window.PININET && PININET.on && PININET.hostReq)) return;
  PININET.hostReq(s.gameId + '-' + key, moment, s.stage || 0, `הנעדר: ${s.wanted.name || 'בן משפחה'}. ${facts}`, to || 'all');
};

/* Pini on the screen: a small older Pini in the corner, a speech bubble and his voice.
   o: {screen: true} on the projector, or {team: ()=>my team id} on a phone; o.state() = the game state now.
   Lines to everyone play on the projector (or on every phone when there is no projector); a line to one team only on its phone. */
PG.hostUI = o=>{
  if(!(window.PININET && PININET.on && PININET.onHost)) return;
  const css = document.createElement('style');
  css.textContent = `#piniHost{position:fixed;z-index:9999;left:12px;bottom:12px;display:flex;align-items:flex-end;gap:10px;direction:rtl;pointer-events:none;
      max-width:min(92vw,760px);opacity:0;transform:translateY(30px);transition:opacity .35s,transform .35s}
    #piniHost.on{opacity:1;transform:none}
    #piniHost img{width:${o.screen ? 128 : 76}px;height:${o.screen ? 128 : 76}px;border-radius:50%;border:4px solid #e8b45a;box-shadow:0 6px 18px #0008;flex:none;order:2}
    #piniHost.talk img{animation:piniTalk .32s ease-in-out infinite alternate}
    @keyframes piniTalk{from{transform:rotate(-3deg) scale(1)}to{transform:rotate(3deg) scale(1.07)}}
    #piniHost .b{background:#fff8e6;color:#1d2440;border-radius:22px 22px 4px 22px;padding:${o.screen ? '16px 22px' : '10px 14px'};font:700 ${o.screen ? 30 : 17}px/1.35 Rubik,Arial,sans-serif;
      box-shadow:0 6px 18px #0008;order:1}
    #piniHost .n{display:block;font-size:.62em;color:#a5701c;margin-bottom:2px}`;
  document.head.appendChild(css);
  const box = document.createElement('div');
  box.id = 'piniHost';
  box.innerHTML = `<img src="תמונות/פיני-מבוגר/פנים.jpg" alt=""><div class="b" role="status" aria-live="polite"><span class="n">🕵️ פיני הבלש</span><span class="t"></span></div>`;
  document.body.appendChild(box);
  const audio = new Audio();
  const q = [];
  let busy = false;
  const mine = l=>o.screen ? l.to === 'all' : (l.to === (o.team && o.team()) || (l.to === 'all' && !PG.screenAlive()));
  function next(){
    if(busy || !q.length) return;
    const st = o.state && o.state();
    /* never over Pini's own videos: wait for the video to end (a line that waited over a minute is not said any more) */
    if(st && st.phase === 'video'){ setTimeout(next, 1000); return; }
    const l = q.shift();
    if(Date.now() - l.came > 60000) return next();
    busy = true;
    box.querySelector('.t').textContent = l.text;
    box.classList.add('on');
    const done = ()=>{ box.classList.remove('talk'); setTimeout(()=>{ box.classList.remove('on'); setTimeout(()=>{ busy = false; next(); }, 450); }, 1600); };
    if(l.audio){
      audio.src = l.audio;
      audio.onended = done;
      audio.onerror = done;
      box.classList.add('talk');
      audio.play().catch(()=>{ box.classList.remove('talk'); setTimeout(done, Math.min(9000, 2500 + l.text.length * 60)); });
    }else setTimeout(done, Math.min(9000, 2500 + l.text.length * 60));
  }
  PININET.onHost(l=>{
    if(!l.text || !mine(l)) return;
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
    this.ch = new BroadcastChannel('pini-game');
    this.ch.onmessage = e=>this.onMsg(e.data || {});
    this.iv = setInterval(()=>this.tick(), 250);
    this.beat = setInterval(()=>this.send(), 2000);
    this.send();
  }
  stop(){ clearInterval(this.iv); clearInterval(this.beat); this.ch.close(); }
  send(){
    const s = this.s;
    s.v++;
    try{ localStorage.setItem('pini-state', JSON.stringify(s)); }catch(e){}
    this.ch.postMessage({t: 'state', s});
    if(this.o.onState) this.o.onState(s);
  }
  onMsg(m){
    const s = this.s;
    if(m.t === 'hello') return this.send();
    /* a team joined (or updated its details) and is ready */
    if(m.t === 'join' && m.team && m.team.id){
      const old = s.teams[m.team.id];
      s.teams[m.team.id] = Object.assign(old || {scores: [null, null, null], joinedAt: Date.now()}, m.team, {ready: true});
      if(!old){
        const ids = Object.keys(s.teams).filter(id=>s.teams[id].ready);
        PG.talk(s, 'join-' + m.team.id, 'teamJoined', `הקבוצה שהצטרפה עכשיו: ${PG.tname(m.team)} (${m.team.players || '?'} בלשים). ${ids.length === 1 ? 'זו הקבוצה הראשונה.' : `עכשיו יש ${ids.length} קבוצות: ${PG.facts.list(s, ids)}.`}${s.phase === 'lobby' ? '' : ' היא הצטרפה באמצע המשחק.'}`);
      }
      return this.send();
    }
    if(m.t === 'leave'){ delete s.teams[m.id]; return this.send(); }
    /* a team finished a stage (or the stage was ended early and it sent what it had) */
    if(m.t === 'done'){
      const t = s.teams[m.id];
      if(!t || t.scores[m.stage] != null) return;
      t.scores[m.stage] = Math.round(+m.score || 0);
      /* Pini: the first team that finished (3+ teams) - to everyone; the last team still playing - only to its phone */
      if(s.phase === 'stage' && s.stage === m.stage){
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
    s.stage = f.stage == null ? null : f.stage;
    s.timer = null;
    s.video = null;
    s.doneAt = null;
    if(f.k === 'video') s.video = {file: f.file, t: 0, at: Date.now(), playing: !s.paused};
    if(f.k === 'recap') s.timer = this.clock(PG.RECAP_SECS);
    if(f.k === 'stage'){
      const st = PG.STAGES[f.stage];
      s.timer = this.clock(s.quick ? st.capQuick : st.cap);
      // the teams that play this stage: everyone who is ready now
      s.players = Object.keys(s.teams).filter(id=>s.teams[id].ready);
    }
    if(f.k === 'score') s.timer = this.clock(PG.SCORE_SECS);
    if(f.k === 'winners') s.timer = this.clock(PG.WIN_SECS);
    this.send();
    /* Pini: the stage results, the winners, and one line to every team's phone at the end */
    if(f.k === 'score'){
      const last = f.stage === PG.STAGES.length - 1;
      PG.talk(s, 'score-' + f.stage, last ? 'scoreLast' : 'score', `התוצאות של המבחן: ${PG.facts.stageRows(s)}.${last ? '' : ` הניקוד הכולל עד עכשיו: ${PG.facts.totals(s)}.`}`);
    }
    if(f.k === 'winners'){
      const rank = PG.ranking(s);
      PG.talk(s, 'winners', 'winners', `המנצחת: ${PG.tname(rank[0])}. כל הדירוג: ${PG.facts.totals(s)}.`);
      rank.forEach((t, i)=>PG.talk(s, 'end-' + t.id, 'teamEnd', `הקבוצה (אליה אתה מדבר): ${PG.tname(t)}. מקום ${i + 1} מתוך ${rank.length}. ` +
        PG.STAGES.map((st, j)=>`${st.short}: ${t.scores[j] == null ? 'לא שיחקה' : t.scores[j]}`).join(', ') + `. סך הכול ${PG.total(t)}. המנצחת: ${PG.tname(rank[0])}.`, t.id));
    }
  }
  next(){ if(this.s.step < PG.FLOW.length - 1) this.go(this.s.step + 1); }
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
    if(s.paused) return;
    if(s.timer && PG.left(s) <= 0 && (s.phase === 'recap' || s.phase === 'score' || s.phase === 'stage')) return this.next();
    if(s.phase === 'stage'){
      // every team finished: a short breath, then the score
      const all = s.players.length > 0 && s.players.every(id=>!s.teams[id] || s.teams[id].scores[s.stage] != null);
      if(all && !s.doneAt){ s.doneAt = Date.now(); this.send(); }
      else if(all && Date.now() - s.doneAt > 2500) this.next();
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
  return `<div class="recap"><div class="recap-ic">${st.icon}</div>
    <h1>בואו נבין שוב מהר<br>מה צריך לעשות</h1><div class="recap-st">${st.name}</div>
    <ol class="lines">${st.lines.map((l, i)=>`<li data-i="${i}"><b>${i + 1}</b><span>${PG.esc(l)}</span></li>`).join('')}</ol>
    <div class="auto" id="autoNote"></div></div>`;
};
PG.recapUpdate = s=>{
  const el = PG.elapsed(s);
  document.querySelectorAll('.lines li').forEach(li=>li.classList.toggle('on', el >= 0.6 + (+li.dataset.i)*PG.LINE_GAP));
  const n = PG.$('autoNote');
  if(n) n.textContent = s.paused ? '⏸️ עצרנו' : `ממשיכים לבד בעוד ${Math.ceil(PG.left(s)/1000)} שניות`;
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
  const R = PG.ranking(s).slice(0, 3), rest = PG.ranking(s).slice(3);
  const pod = (t, place)=>t ? `<div class="pod p${place}${t.id === me ? ' me' : ''}" data-place="${place}">
      <div class="medal">${['', '🥇', '🥈', '🥉'][place]}</div><div class="ph" style="background-image:url('${PG.face(t.id)}')"></div>
      <div class="nm">${PG.esc(t.name)}</div><div class="pts">${PG.total(t)} נקודות</div><div class="block">${place}</div></div>` : '';
  const w = R[0];
  return `<div class="gold-start"></div><div class="winners">
    <h1>🔍 מי מצא את הנעדר?</h1>
    <div class="podium">${pod(R[1], 2)}${pod(R[0], 1)}${pod(R[2], 3)}</div>
    <div class="drum" id="drum">🥁 תופים...</div>
    ${rest.length ? `<div class="rest">${rest.map((t, i)=>`<span${t.id === me ? ' class="me"' : ''}>${i + 4}. ${PG.esc(t.name)} · ${PG.total(t)}</span>`).join('')}</div>` : ''}
    ${w ? `<div class="cert" id="cert"><img src="תמונות/פיני-מבוגר/פנים.jpg" alt=""><div><div class="ct">תעודת בלש מצטיין</div>
      <div class="cn">${PG.esc(w.name)}</div><div class="cs">מצאו את ${PG.esc(s.wanted.name || 'הנעדר')}! חתום: פיני הבלש 🔍</div></div></div>` : ''}
    <div class="confetti" id="confetti"></div></div>`;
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
  if(first && !PG._confetti){ PG._confetti = true; PG.confetti(); }
  if(sound && !s.paused){
    if(el >= T.drum && !PG._drum){ PG._drum = true; PG.sndDrumRoll((T[1] - T.drum)); }
    if(first && !PG._cymbal){ PG._cymbal = true; PG.sndCymbal(); }
  }
};
PG.resetWinners = ()=>{ PG._confetti = PG._drum = PG._cymbal = false; };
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
PG.syncVideo = (v, s, o)=>{
  window.__piniState = s;
  const box = v.parentElement;
  if(s.phase !== 'video' || !s.video){
    if(!v.paused) v.pause();
    box.hidden = true;
    return;
  }
  box.hidden = false;
  const file = s.video.file;
  if(v.dataset.file !== file){
    v.dataset.file = file;
    v.src = file;
    v.muted = !o.sound;
    v.onended = ()=>o.onEnded && o.onEnded(file);
    // a video that cannot load must not stop the game
    v.onerror = ()=>setTimeout(()=>o.onEnded && o.onEnded(file), 1500);
  }
  const target = s.video.t + (s.video.playing ? (Date.now() - s.video.at)/1000 : 0);
  if(s.video.playing){
    // followers jump to where the host is when they drift too far
    if(!o.host && v.readyState > 0 && Math.abs(v.currentTime - target) > 1.5) v.currentTime = target;
    if(v.paused && !v.ended){
      v.play().catch(()=>{
        // the browser blocked sound before a tap: play muted and offer a tap for sound
        v.muted = true;
        v.play().catch(()=>{});
        if(o.tapBtn) o.tapBtn.hidden = false;
      });
    }
  } else if(!v.paused){
    v.pause();
    if(!o.host && v.readyState > 0) v.currentTime = s.video.t;
  }
};

/* ---------- the host's buttons: stop / continue, and one button that moves on ---------- */
PG.mountControls = (engine, o)=>{
  const bar = document.createElement('div');
  bar.className = 'ctl';
  bar.innerHTML = `<button class="stop" id="cPause">⏸️ עצור</button><button class="go" id="cGo"></button>
    <button id="cNew" hidden>🔄 משחק חדש</button><span class="info" id="cInfo"></span>`;
  (o && o.parent || document.body).appendChild(bar);
  const s = ()=>engine.s;
  PG.$('cPause').onclick = ()=>{ PG.audio(); engine.pause(!s().paused); };
  PG.$('cGo').onclick = ()=>{
    PG.audio();
    if(s().phase === 'lobby') engine.start(); else engine.next();
  };
  PG.$('cNew').onclick = ()=>{ if(confirm('להתחיל משחק חדש? כל הקבוצות והניקוד יימחקו.')) engine.newGame(); };
  const LABEL = {lobby: '▶️ התחל', video: '⏭️ דלג על הסרטון', recap: '👍 מעולה, הבנו', stage: '⏭️ לסיים את המבחן', score: '➜ המשך', winners: ''};
  return function update(){
    const st = s(), go = PG.$('cGo'), p = PG.$('cPause');
    go.textContent = LABEL[st.phase] || '';
    go.hidden = st.phase === 'winners';
    const ready = Object.values(st.teams).filter(t=>t.ready).length;
    go.disabled = st.phase === 'lobby' && !(ready > 0 && st.wanted.name && PG.wantedPhoto());
    p.hidden = st.phase === 'lobby' || st.phase === 'winners';
    p.textContent = st.paused ? '▶️ המשך' : '⏸️ עצור';
    p.className = st.paused ? 'go' : 'stop';
    PG.$('cNew').hidden = !(st.phase === 'lobby' || st.phase === 'winners' || st.paused);
    // Ayelet 15/12: the game cannot start without the missing person's photo, and it says so
    PG.$('cInfo').textContent = st.phase !== 'lobby' ? '' : !PG.wantedPhoto() ? '📷 אין עדיין תמונה של הנעדר. צריך לצלם אותו כדי להתחיל' :
      !st.wanted.name ? 'כותבים את השם של הנעדר' : ready ? ready + ' קבוצות מוכנות' : 'מחכים לקבוצות';
  };
};