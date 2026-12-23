'use strict';
/* Ayelet 15/12/2026 - lets a stage page (index.html, sharp.html, דוגמה-חדות) run inside the game (play.html).
   Active only with ?embed=1 in the address. It gives the stage:
   - PINI_EMBED.on / quick (short test version, ?quick=1)
   - PINI_EMBED.done(score, info): the stage is over, the score goes to the game
   - PINI_EMBED.current = () => score: what to report if the game ends the stage early
   - PINI_EMBED.introGo: called when the host says every team understood the explanation (introPending if it came early)
   - pause: the projector's "stop" freezes the whole page (clock, timers, animations, sounds) and "continue" goes on from the same point */
(function(){
  const q = new URLSearchParams(location.search);
  const E = window.PINI_EMBED = {on: q.get('embed') === '1', quick: q.get('quick') === '1', current: null, sent: false};
  E.done = function(score, info){
    if(E.sent) return;
    E.sent = true;
    if(E.on && parent !== window) parent.postMessage({pini: 'done', score: Math.round(score) || 0, info: info || null}, '*');
  };
  /* Ayelet 23.12.26 ("Pini's line must come right when the scores show"): the score is known before the stage page
     ends (its reveal still runs) - E.early(score) tells the game now, so Pini's line is made during the reveal */
  E.early = function(score){
    if(E.sent || E.earlySent) return;
    E.earlySent = true;
    if(E.on && parent !== window) parent.postMessage({pini: 'early', score: Math.round(score) || 0}, '*');
  };
  /* Ayelet 21.12.26 "when everyone answered, move on": E.ans(key) = this team answered question key;
     E.cuts[key] = when that question ends for everyone (ms from the stage start), E.onCuts() is called when it changes */
  E.cuts = {};
  E.onCuts = null;
  E.ans = function(key){
    if(E.on && parent !== window) parent.postMessage({pini: 'ans', key: String(key)}, '*');
  };
  if(!E.on) return;
  /* ---------- a clock that stops while paused ---------- */
  const rPerf = performance.now.bind(performance), rDate = Date.now.bind(Date);
  const rST = window.setTimeout.bind(window), rCT = window.clearTimeout.bind(window);
  const rRAF = window.requestAnimationFrame.bind(window);
  let off = 0, pausedAt = null;
  const vnow = ()=>(pausedAt === null ? rPerf() : pausedAt) - off;
  performance.now = vnow;
  Date.now = ()=>rDate() - (rPerf() - vnow());
  /* timers run on the stopping clock */
  let seq = 1;
  const T = new Map();
  function arm(id){
    const t = T.get(id);
    if(!t) return;
    if(t.real) rCT(t.real);
    t.real = 0;
    if(pausedAt !== null) return;
    t.real = rST(()=>fire(id), Math.max(0, t.due - vnow()));
  }
  function fire(id){
    const t = T.get(id);
    if(!t || pausedAt !== null) return;
    if(vnow() < t.due - 1){ arm(id); return; }
    if(t.every){ t.due = vnow() + t.every; arm(id); } else T.delete(id);
    t.fn.apply(window, t.args);
  }
  function add(fn, ms, args, every){
    if(typeof fn !== 'function') fn = new Function(String(fn));
    const id = seq++;
    T.set(id, {fn, args, due: vnow() + (+ms || 0), every});
    arm(id);
    return id;
  }
  window.setTimeout = (fn, ms, ...args)=>add(fn, ms, args, 0);
  window.setInterval = (fn, ms, ...args)=>add(fn, ms, args, Math.max(4, +ms || 0));
  window.clearTimeout = window.clearInterval = id=>{
    const t = T.get(id);
    if(t){ if(t.real) rCT(t.real); T.delete(id); }
  };
  /* animation frames get the stopping clock's time; while paused they wait */
  let held = [];
  window.requestAnimationFrame = cb=>rRAF(()=>{ if(pausedAt !== null) held.push(cb); else cb(vnow()); });
  /* remember every sound engine, so it can be stopped too */
  const ACs = [];
  ['AudioContext', 'webkitAudioContext'].forEach(k=>{
    const Orig = window[k];
    if(!Orig) return;
    window[k] = function(...a){ const c = new Orig(...a); ACs.push(c); return c; };
    window[k].prototype = Orig.prototype;
  });
  /* ---------- pause / resume ---------- */
  let cover = null, pausedMedia = [];
  function pause(){
    if(pausedAt !== null) return;
    pausedAt = rPerf();
    T.forEach(t=>{ if(t.real){ rCT(t.real); t.real = 0; } });
    document.getAnimations().forEach(a=>{ try{ a.pause(); }catch(e){} });
    ACs.forEach(c=>{ try{ c.suspend(); }catch(e){} });
    pausedMedia = [...document.querySelectorAll('video,audio')].filter(m=>!m.paused);
    pausedMedia.forEach(m=>m.pause());
    if(!cover){
      cover = document.createElement('div');
      cover.style.cssText = 'position:fixed;inset:0;z-index:99999;background:rgba(10,18,40,.82);color:#ffd77a;display:flex;' +
        'flex-direction:column;align-items:center;justify-content:center;font:800 34px Rubik,Arial,sans-serif;text-align:center';
      cover.innerHTML = '⏸️<div style="margin-top:10px">עצרנו לרגע</div><div style="font-size:18px;color:#fff6dc;margin-top:8px">ממשיכים מאותה נקודה</div>';
    }
    document.body.appendChild(cover);
  }
  function resume(){
    if(pausedAt === null) return;
    off += rPerf() - pausedAt;
    pausedAt = null;
    T.forEach((t, id)=>arm(id));
    const h = held; held = [];
    h.forEach(cb=>rRAF(()=>cb(vnow())));
    document.getAnimations().forEach(a=>{ try{ if(a.playState === 'paused') a.play(); }catch(e){} });
    ACs.forEach(c=>{ try{ c.resume(); }catch(e){} });
    pausedMedia.forEach(m=>m.play().catch(()=>{}));
    if(cover) cover.remove();
  }
  addEventListener('message', e=>{
    const m = e.data || {};
    if(m.pini === 'pause') m.on ? pause() : resume();
    // Ayelet 16.12.26: the host ended the explanation for everyone (the stage page sets E.introGo; if it is not ready yet, it starts when it is)
    // (Ayelet 20.12.26: with the moment it was pressed, so the projector and the phones go on at the same second)
    if(m.pini === 'cuts' && m.cuts && typeof m.cuts === 'object'){
      E.cuts = m.cuts;
      if(E.onCuts) try{ E.onCuts(); }catch(err){ console.error(err); }
    }
    if(m.pini === 'intro-go'){ if(m.at) E.introAt = +m.at; if(E.introGo) E.introGo(); else E.introPending = true; }
    /* Ayelet 21.12.26 "prepare the stage while Pini explains": a stage page opened ahead (?park=1) loads and prepares
       everything, and starts only when the stage starts: E.goAt = the stage's start, E.onGo() is called once */
    if(m.pini === 'go' && !E.goAt){
      E.goAt = +m.t0 || Date.now();
      if(E.onGo) try{ E.onGo(); }catch(err){ console.error(err); }
    }
    // the game ends the stage now: send what was scored so far
    if(m.pini === 'end'){
      let s = 0;
      try{ s = E.current ? E.current() : 0; }catch(err){}
      E.done(s, {early: true});
    }
  });
})();
