'use strict';
/* Shared helpers for the detective game prototype: demo faces, setup storage, sounds */

/* ---------- demo faces (drawn cartoons, so no real photos are needed to try it) ---------- */
function drawFace(o){
  const c = document.createElement('canvas'); c.width = c.height = 256;
  const g = c.getContext('2d');
  g.fillStyle = o.bg; g.fillRect(0,0,256,256);
  g.fillStyle = o.hair;
  if(o.long){g.beginPath(); g.ellipse(128,150,98,110,0,0,Math.PI*2); g.fill();}
  g.fillStyle = o.skin; g.beginPath(); g.ellipse(128,140,74,86,0,0,Math.PI*2); g.fill();
  g.fillStyle = o.hair; g.beginPath();
  if(o.curly){for(let i=0;i<7;i++){g.moveTo(70+i*19,72); g.arc(70+i*19,72,24,0,Math.PI*2);}}
  else {g.ellipse(128,78,78,44,0,Math.PI,0);}
  g.fill();
  if(o.kippa){g.fillStyle=o.kippa; g.beginPath(); g.ellipse(128,46,34,14,0,0,Math.PI*2); g.fill();}
  g.fillStyle = '#1f2a3a';
  g.beginPath(); g.arc(100,140,9,0,Math.PI*2); g.arc(156,140,9,0,Math.PI*2); g.fill();
  if(o.glasses){g.strokeStyle='#222'; g.lineWidth=6; g.beginPath(); g.arc(100,140,22,0,Math.PI*2); g.moveTo(178,140); g.arc(156,140,22,0,Math.PI*2); g.moveTo(122,140); g.lineTo(134,140); g.stroke();}
  g.strokeStyle='#8a3a28'; g.lineWidth=7; g.lineCap='round'; g.beginPath();
  if(o.smile) g.arc(128,172,26,0.15*Math.PI,0.85*Math.PI); else {g.moveTo(108,188); g.lineTo(148,188);}
  g.stroke();
  if(o.beard){g.fillStyle=o.hair; g.beginPath(); g.ellipse(128,206,52,24,0,0,Math.PI); g.fill();}
  g.fillStyle='#ff8a8a55'; g.beginPath(); g.arc(84,170,13,0,Math.PI*2); g.arc(172,170,13,0,Math.PI*2); g.fill();
  return c.toDataURL('image/png');
}
function demoFaces(){
  return {
    main: drawFace({bg:'#ffe7a3',skin:'#f3c49b',hair:'#c2410c',curly:true,glasses:true,smile:true}),
    group: [
      drawFace({bg:'#cfe8ff',skin:'#e9b48a',hair:'#3b2412',smile:true,kippa:'#1e3a8a'}),
      drawFace({bg:'#d9f2d0',skin:'#f6d2b5',hair:'#1f1f1f',long:true,smile:true}),
      drawFace({bg:'#f8d6e3',skin:'#c98b62',hair:'#2b1a0e',beard:true}),
      drawFace({bg:'#e6dcff',skin:'#f3c49b',hair:'#8b5a2b',glasses:true}),
      drawFace({bg:'#ffe0cc',skin:'#f6d2b5',hair:'#d4a017',long:true,smile:true})
    ]
  };
}

/* ---------- setup kept only in this browser tab (sessionStorage), never sent anywhere ---------- */
const SETUP_KEY = 'detective-setup';
function saveSetup(s){
  try{ sessionStorage.setItem(SETUP_KEY, JSON.stringify({occ:s.occ, gender:s.gender, name:s.name, main:s.main, group:s.group, team:s.team, players:s.players, teams:s.teams})); }catch(e){}
}
function loadSetup(){
  try{ return JSON.parse(sessionStorage.getItem(SETUP_KEY)); }catch(e){ return null; }
}

/* ---------- sound effects (synthesized, no files) ---------- */
let AC = null;
function ac(){ if(!AC) AC = new (window.AudioContext||window.webkitAudioContext)(); return AC; }
function sndNoise(len, freq, vol, q){
  const a = ac(), buf = a.createBuffer(1, Math.floor(a.sampleRate*len), a.sampleRate), d = buf.getChannelData(0);
  for(let i=0;i<d.length;i++) d[i] = (Math.random()*2-1) * Math.pow(1 - i/d.length, 3);
  const s = a.createBufferSource(), f = a.createBiquadFilter(), gn = a.createGain();
  s.buffer = buf; f.type = 'bandpass'; f.frequency.value = freq; f.Q.value = q||1; gn.gain.value = vol;
  s.connect(f).connect(gn).connect(a.destination); s.start();
}
function sndTone(type, f0, f1, dur, vol, delay){
  const a = ac(), t = a.currentTime + (delay||0), o = a.createOscillator(), gn = a.createGain();
  o.type = type; o.frequency.setValueAtTime(f0, t); if(f1) o.frequency.exponentialRampToValueAtTime(f1, t+dur);
  gn.gain.setValueAtTime(vol, t); gn.gain.exponentialRampToValueAtTime(0.001, t+dur);
  o.connect(gn).connect(a.destination); o.start(t); o.stop(t+dur+0.02);
}
function sndPop(){ sndNoise(0.14, 1800, 1.1); sndTone('sine', 420, 90, 0.08, 0.25); }
function sndBad(){ sndTone('square', 180, 90, 0.28, 0.16); }
function sndBeep(hi){ sndTone('sine', hi?880:520, 0, 0.25, 0.2); }
function sndCoin(){ sndTone('triangle', 988, 0, 0.09, 0.22); sndTone('triangle', 1319, 0, 0.25, 0.22, 0.08); }
function sndThud(){ sndNoise(0.25, 160, 1.4, 0.7); sndTone('sine', 140, 50, 0.3, 0.35); }
function sndWhoosh(){ sndNoise(0.18, 900, 0.35, 0.5); }
