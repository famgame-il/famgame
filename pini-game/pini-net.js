'use strict';
/* Ayelet 15/12/2026 - Pini the detective over the shared server (Firestore, the same project as the family game).
   With ?g=<game id> in the address, all the devices of one game talk through piniGames/<id>:
   - live/state      the game state, written by the device that runs the game (projector, or the host phone)
   - msgs/*          what the phones tell the game: joined, left, finished a stage
   - photos/<team>   each team's selfies; live/wanted the missing person's photo
   - live/screen, live/phonehost   "a projector is open" / "this phone runs the game"
   The game code itself (pini-game.js, screen.html, play.html) stays the same: this file stands in for
   BroadcastChannel('pini-game') and for the game's keys in localStorage.
   Without ?g= nothing changes and the game stays local (one browser, for tests). */
(function(){
  const q = new URLSearchParams(location.search);
  const G = (q.get('g') || '').replace(/[^a-z0-9]/gi, '');
  const N = window.PININET = {on: !!G, game: G, error: '', ready: null, link: p=>p + (G ? '?g=' + G : '')};
  if(!G){ N.ready = Promise.resolve(); return; }

  const CONFIG = {apiKey: 'AIzaSyD2RqHxKKtaVNQcSfSmvun88noAr6YhFr8', authDomain: 'minyan-540d0.firebaseapp.com', projectId: 'minyan-540d0',
    storageBucket: 'minyan-540d0.firebasestorage.app', messagingSenderId: '564612348806', appId: '1:564612348806:web:091f4f1ebbb9a4fb9f8a07'};
  /* the SDK files that the site already serves at its root */
  const SDK = location.hostname.endsWith('getfamgame.com') ? '/' : 'https://www.getfamgame.com/';

  const LS = window.localStorage;
  const rawSet = Storage.prototype.setItem, rawDel = Storage.prototype.removeItem;
  const lset = (k, v)=>{ try{ rawSet.call(LS, k, v); }catch(e){} };
  const ldel = k=>{ try{ rawDel.call(LS, k); }catch(e){} };
  const SHARED = k=>k === 'pini-wanted-photo' || k === 'pini-screen-beat' || k === 'pini-phone-host' || k.startsWith('pini-photos-');

  let F = null, db = null, uid = '', gameId = null;
  const buses = new Set();
  const ref = (...p)=>F.doc(db, 'piniGames', G, ...p);

  /* ---------- writes that may come fast: keep only the newest, one at a time ---------- */
  function coalesced(write){
    let busy = false, next;
    return v=>{
      next = v;
      if(busy) return;
      busy = true;
      (async ()=>{
        while(next !== undefined){ const x = next; next = undefined; try{ await write(x); }catch(e){ console.warn('pini-net', e); } }
        busy = false;
      })();
    };
  }
  const writeState = coalesced(s=>F.setDoc(ref('live', 'state'), {s: JSON.stringify(s), hn: Date.now(), uid, at: F.serverTimestamp()}));
  /* every phone's clock is a bit different: the game's times (written by the host's clock) are moved to this
     phone's clock. shift = when it arrived here - when the host sent it; the smallest one seen is the most exact */
  let shifts = [];
  function toMyClock(s, hn){
    if(!hn) return s;
    shifts.push(Date.now() - hn);
    if(shifts.length > 20) shifts.shift();
    const sh = Math.min(...shifts);
    if(s.timer && s.timer.at) s.timer.at += sh;
    if(s.video && s.video.at) s.video.at += sh;
    return s;
  }
  const writeWanted = coalesced(p=>F.setDoc(ref('live', 'wanted'), {p: p || '', uid, at: F.serverTimestamp()}));
  /* the "I am here" beats are sent at most every 3 seconds */
  const beat = (doc, data)=>{
    const now = Date.now();
    if(now - (beat[doc] || 0) < 3000) return;
    beat[doc] = now;
    F.setDoc(ref('live', doc), Object.assign({uid, at: F.serverTimestamp()}, data)).catch(e=>console.warn('pini-net', e));
  };

  /* ---------- the game's keys in localStorage go to the server too ---------- */
  function onSet(k, v){
    if(k === 'pini-wanted-photo') return writeWanted(v);
    if(k.startsWith('pini-photos-')){
      const id = k.slice(12).replace(/[^a-z0-9]/gi, '');
      if(id) F.setDoc(ref('photos', id), {p: v, uid}).catch(e=>console.warn('pini-net', e));
      return;
    }
    if(k === 'pini-screen-beat') return beat('screen', {id: 'screen'});
    if(k === 'pini-phone-host'){ try{ const h = JSON.parse(v); if(h && h.id) beat('phonehost', {id: h.id}); }catch(e){} }
  }
  function onDel(k){
    if(k === 'pini-wanted-photo') writeWanted('');
    if(k === 'pini-phone-host'){ beat.phonehost = 0; F.setDoc(ref('live', 'phonehost'), {id: '', uid, at: F.serverTimestamp()}).catch(()=>{}); }
  }

  /* ---------- BroadcastChannel('pini-game') through the server ---------- */
  let msgsOn = false;
  class Bus {
    constructor(){ this.onmessage = null; this.engine = false; buses.add(this); }
    postMessage(m){
      if(!m || !F) return;
      if(m.t === 'state'){
        this.engine = true;
        gameId = m.s && m.s.gameId;
        lset('pini-state', JSON.stringify(m.s));
        writeState(m.s);
        // the phone that runs the game also follows it, like any phone
        buses.forEach(b=>{ if(b !== this && !b.engine && b.onmessage) try{ b.onmessage({data: m}); }catch(e){ console.error(e); } });
        listenMsgs();
        return;
      }
      if(m.t === 'hello') return;   // the state is kept on the server, so nobody has to ask for it
      F.addDoc(F.collection(db, 'piniGames', G, 'msgs'), {m: JSON.stringify(m), g: gameId || '', t: Date.now(), uid})
        .catch(e=>console.warn('pini-net', e));
    }
    close(){ buses.delete(this); }
  }
  const deliver = (m, onlyEngine)=>buses.forEach(b=>{
    if(onlyEngine && !b.engine) return;
    if(b.onmessage) try{ b.onmessage({data: m}); }catch(e){ console.error(e); }
  });
  /* the device that runs the game reads what the phones sent (old messages of another game are skipped) */
  function listenMsgs(){
    if(msgsOn) return;
    msgsOn = true;
    F.onSnapshot(F.query(F.collection(db, 'piniGames', G, 'msgs'), F.orderBy('t')), snap=>{
      snap.docChanges().forEach(c=>{
        if(c.type !== 'added') return;
        const d = c.doc.data();
        if(d.g && gameId && d.g !== gameId) return;
        let m = null;
        try{ m = JSON.parse(d.m); }catch(e){}
        if(m) deliver(m, true);
      });
    }, e=>console.warn('pini-net msgs', e));
  }

  /* ---------- start: sign in, check the game, bring its current state into this browser ---------- */
  N.ready = (async ()=>{
    const [app, auth, fs] = await Promise.all([
      import(SDK + 'firebase-app.js'), import(SDK + 'firebase-auth.js'), import(SDK + 'firebase-firestore.js')]);
    F = fs;
    const a = app.initializeApp(CONFIG, 'pini-game');
    const au = auth.getAuth(a);
    await new Promise(r=>{ const u = auth.onAuthStateChanged(au, ()=>{ u(); r(); }); });
    if(!au.currentUser) await auth.signInAnonymously(au);
    uid = au.currentUser.uid;
    db = fs.getFirestore(a);
    /* is this a real game, and is it open now? */
    let g;
    try{ g = await fs.getDoc(fs.doc(db, 'piniGames', G)); }
    catch(e){ throw new Error('closed'); }
    if(!g.exists()) throw new Error('missing');
    N.missingName = g.data().missingName || '';
    /* Ayelet 16.12.26 - religious (default) or secular: the secular game gets the secular sharpness picture */
    N.audience = g.data().audience === 'secular' ? 'secular' : 'religious';
    /* Ayelet 19.12.26 - how many participants were bought (0 = no limit: an old game, or a test) */
    N.purchased = Math.max(0, g.data().participants | 0);
    /* another game left in this browser: forget it */
    Object.keys(LS).filter(k=>k.startsWith('pini-') && k !== 'pini-music').forEach(ldel);
    const [st, wanted, photos, screen, host] = await Promise.all([
      fs.getDoc(ref('live', 'state')), fs.getDoc(ref('live', 'wanted')), fs.getDocs(fs.collection(db, 'piniGames', G, 'photos')),
      fs.getDoc(ref('live', 'screen')), fs.getDoc(ref('live', 'phonehost'))]);
    if(st.exists()){ lset('pini-state', st.data().s); try{ gameId = JSON.parse(st.data().s).gameId; }catch(e){} }
    if(wanted.exists() && wanted.data().p) lset('pini-wanted-photo', wanted.data().p);
    photos.forEach(d=>lset('pini-photos-' + d.id, d.data().p));
    /* a beat counts only if it is fresh (by the server's clock) */
    const fresh = d=>d.exists() && d.data().at && Date.now() - d.data().at.toMillis() < 8000;
    if(fresh(screen)) lset('pini-screen-beat', String(Date.now()));
    if(fresh(host) && host.data().id) lset('pini-phone-host', JSON.stringify({id: host.data().id, beat: Date.now()}));

    /* from now on the game's keys and channel go through the server */
    Storage.prototype.setItem = function(k, v){
      rawSet.call(this, k, v);
      if(this === LS && SHARED(String(k))) onSet(String(k), String(v));
    };
    Storage.prototype.removeItem = function(k){
      rawDel.call(this, k);
      if(this === LS && SHARED(String(k))) onDel(String(k));
    };
    const Native = window.BroadcastChannel;
    window.BroadcastChannel = function(name){ return name === 'pini-game' ? new Bus() : new Native(name); };

    /* live updates from the server into this browser */
    fs.onSnapshot(ref('live', 'state'), d=>{
      if(!d.exists()) return;
      const raw = d.data().s;
      let s = null;
      try{ s = JSON.parse(raw); }catch(e){ return; }
      // the device that runs the game already has the newest state
      if(d.metadata.hasPendingWrites) return;
      lset('pini-state', raw);
      gameId = s.gameId;
      // a projector runs this game: its states count as signs that it is there (PG.screenAlive), also when its window
      // is in the background and its every-second beat is slowed down by the browser (Ayelet 21.12.26)
      if(s.hostKind === 'screen') lset('pini-screen-state', String(Date.now()));
      s = toMyClock(s, d.data().hn);
      // (Ayelet 21.12.26: the device that runs the game hears it too - if another device runs the same game, only one
      // of them may go on: PiniEngine.rival)
      buses.forEach(b=>{ if(b.onmessage) try{ b.onmessage({data: {t: 'state', s}}); }catch(e){ console.error(e); } });
    }, e=>console.warn('pini-net state', e));
    fs.onSnapshot(ref('live', 'wanted'), d=>{ if(d.exists() && !d.metadata.hasPendingWrites){ d.data().p ? lset('pini-wanted-photo', d.data().p) : ldel('pini-wanted-photo'); } });
    fs.onSnapshot(fs.collection(db, 'piniGames', G, 'photos'), snap=>snap.docChanges().forEach(c=>{ if(c.type !== 'removed') lset('pini-photos-' + c.doc.id, c.doc.data().p); }));
    fs.onSnapshot(ref('live', 'screen'), d=>{ if(d.exists() && !d.metadata.hasPendingWrites) lset('pini-screen-beat', String(Date.now())); });
    fs.onSnapshot(ref('live', 'phonehost'), d=>{
      if(!d.exists() || d.metadata.hasPendingWrites) return;
      d.data().id ? lset('pini-phone-host', JSON.stringify({id: d.data().id, beat: Date.now()})) : ldel('pini-phone-host');
    });
  })().catch(e=>{
    N.error = e && e.message === 'missing' ? 'missing' : 'closed';
    console.warn('pini-net', e);
    throw e;
  });

  /* ---------- Ayelet 15.12.26: Pini talks live (server pini.js) ---------- */
  /* the device that runs the game asks for a line at a moment; one id per moment, so a reload never asks twice */
  N.hostReq = (key, moment, stage, facts, to)=>{
    if(!F) return;
    const id = String(key).replace(/[^A-Za-z0-9_-]/g, '').slice(0, 60);
    F.setDoc(ref('hostReq', id), {moment, stage: stage | 0, facts: String(facts || '').slice(0, 1500), to: String(to || 'all').slice(0, 20), uid, t: Date.now()})
      .catch(()=>{});   // already asked (the id exists) - fine
  };
  /* every device hears the lines that arrive from now on (the ones already there when it opened are old - skipped,
     by the first answer and not by the clock: phones' clocks are not exact) */
  N.onHost = cb=>{
    N.ready.then(()=>{
      let first = true;
      F.onSnapshot(F.collection(db, 'piniGames', G, 'host'), snap=>{
        if(first){ first = false; return; }
        snap.docChanges().forEach(c=>{ if(c.type === 'added') cb(Object.assign({id: c.doc.id}, c.doc.data())); });
      }, e=>console.warn('pini-net host', e));
    }).catch(()=>{});
  };
  /* Ayelet 15.12.26 - like Elkana: the admin page moves the game to a step (cmd/*, written only by the admin).
     Only commands written after this page opened count */
  N.onCmd = cb=>{
    N.ready.then(()=>{
      const opened = Date.now() - 5000;
      F.onSnapshot(F.collection(db, 'piniGames', G, 'cmd'), snap=>{
        snap.docChanges().forEach(c=>{
          if(c.type !== 'added') return;
          const d = c.doc.data(), at = d.at && d.at.toMillis ? d.at.toMillis() : Date.now();
          if(at >= opened) cb(d);
        });
      }, e=>console.warn('pini-net cmd', e));
    }).catch(()=>{});
  };

  /* what a device shows when the link is wrong or the game is not open now */
  N.fail = el=>{
    el.innerHTML = `<div style="max-width:440px;margin:18vh auto 0;padding:24px;text-align:center;font:600 19px Rubik,Arial,sans-serif;color:#fff6dc">
      <div style="font-size:60px">🔒</div><h1 style="color:#ffd77a;font-size:30px;margin:8px 0">${N.error === 'missing' ? 'הקישור לא נכון' : 'המשחק לא פתוח עכשיו'}</h1>
      <p>${N.error === 'missing' ? 'בדקו שהעתקתם את כל הקישור שקיבלתם.' : 'המשחק פתוח רק בתאריך שנקבע, מ־6:00 בבוקר עד 1:00 בלילה. אם המשחק היום בשעות האלה, בדקו את החיבור לאינטרנט ונסו שוב.'}</p>
      <button onclick="location.reload()" style="margin-top:12px;padding:12px 26px;border-radius:999px;border:0;background:#e8b45a;color:#0b1a37;font:800 19px Rubik,Arial,sans-serif">לנסות שוב</button></div>`;
  };
})();
