/* Ayelet 17/12/2026 - real walking for the cut-out characters (alertness stage, sharp.html).
   Every character is one front-facing cut-out picture. Instead of sliding the whole picture, it is split into parts:
   - the two legs below the hip (each one a thigh and a shin), found from the picture's transparency,
   - the forearms that hang free of the body (when there is a gap between arm and body),
   - the rest of the body (head, face, clothes, things held), which moves as one piece, so a fitted face stays on the head.
   Each leg is drawn so its shoe lands exactly on the floor point the caller gives (a planted foot stays put = no sliding).
   Units in this file are pixels of the character picture ("sprite px"); the caller gives scale and position on screen. */
'use strict';
const WALK = (()=>{
  /* ---------- rig: find hip, legs and free arms in one picture ---------- */
  function alphaOf(img){
    const w = img.naturalWidth || img.width, h = img.naturalHeight || img.height;
    const c = document.createElement('canvas');
    c.width = w;
    c.height = h;
    const x = c.getContext('2d', {willReadFrequently: true});
    x.drawImage(img, 0, 0);
    const d = x.getImageData(0, 0, w, h).data, A = new Uint8Array(w*h);
    for(let i = 0; i < w*h; i++) A[i] = d[i*4 + 3];
    return {w, h, A};
  }
  /* solid runs of one row (gaps of 1 px are joined), as [x0, x1] */
  function runsOf(A, w, y){
    const out = [];
    let s = -1, last = -9;
    for(let x = 0; x < w; x++){
      if(A[y*w + x] < 128) continue;
      if(x - last > 2){
        if(s >= 0) out.push([s, last]);
        s = x;
      }
      last = x;
    }
    if(s >= 0) out.push([s, last]);
    return out;
  }
  /* b = the bodies.json entry (headCx = the anchor column). Returns null when the picture has no usable legs. */
  function rig(img, b){
    const {w, h, A} = alphaOf(img);
    const ax = b.headCx;
    let foot = h - 1;
    while(foot > h*0.5 && !runsOf(A, w, foot).length) foot--;
    const R = {w, h, ax, foot, legs: null, arms: [null, null], walk: false};
    /* 1. the two legs at the ankles: the pair of neighbouring runs whose gap is closest to the anchor column */
    const yA = Math.round(foot - h*0.06);
    const runs = runsOf(A, w, yA).filter(r=>r[1] - r[0] + 1 >= h*0.022 && r[1] - r[0] + 1 <= h*0.2 && Math.abs((r[0] + r[1])/2 - ax) < h*0.2);
    let best = null;
    for(let i = 0; i + 1 < runs.length; i++){
      const gap = (runs[i][1] + runs[i + 1][0])/2, score = Math.abs(gap - ax);
      if(runs[i + 1][0] - runs[i][1] < h*0.25 && (!best || score < best.score)) best = {i, gap, score};
    }
    if(!best) return R;
    /* 2. climb from the ankles while there is still daylight between the legs: the hip (crotch) is where it ends */
    let gx = best.gap, crotch = yA;
    const gaps = [];
    for(let y = yA - 1; y > h*0.3; y--){
      const xi = Math.round(gx);
      let a = xi, z = xi;
      if(A[y*w + xi] >= 128){
        // the gap may have moved a pixel or two
        let found = false;
        for(const k of [-1, 1, -2, 2]){
          if(A[y*w + xi + k] < 128){ a = z = xi + k; found = true; break; }
        }
        if(!found){ crotch = y + 1; break; }
      }
      while(a > 0 && A[y*w + a - 1] < 128) a--;
      while(z < w - 1 && A[y*w + z + 1] < 128) z++;
      // a hole that opens to the side of the picture is not between the legs
      if(a === 0 || z === w - 1){ crotch = y + 1; break; }
      gx = (a + z)/2;
      gaps.push(gx);
      crotch = y;
    }
    if(foot - crotch < h*0.14) return R;
    gaps.sort((p, q)=>p - q);
    const xs = Math.round(gaps[gaps.length >> 1]);
    /* 3. outer edge of each leg: the run touching the gap, on every row from hip to shoe (never wider than a leg) */
    let l0 = xs, r1 = xs;
    for(let y = crotch; y <= foot; y++){
      for(const r of runsOf(A, w, y)){
        if(r[1] < xs && xs - r[1] < h*0.03) l0 = Math.min(l0, Math.max(r[0], xs - Math.round(h*0.15)));
        if(r[0] > xs && r[0] - xs < h*0.03) r1 = Math.max(r1, Math.min(r[1], xs + Math.round(h*0.15)));
        if(r[0] <= xs && r[1] >= xs){
          // a row where the legs touch below the hip (rare): take its width around the gap
          l0 = Math.min(l0, Math.max(r[0], xs - Math.round(h*0.15)));
          r1 = Math.max(r1, Math.min(r[1], xs + Math.round(h*0.15)));
        }
      }
    }
    // the shoes are often wider than the trousers and their edge can be a separate run: take every run
    // near the bottom (lowest 12%) that lies within a leg's reach of the gap
    for(let y = Math.round(foot - h*0.12); y <= foot; y++){
      for(const r of runsOf(A, w, y)){
        if(r[1] < xs - h*0.15 || r[0] > xs + h*0.15) continue;
        if(r[1] < xs) l0 = Math.min(l0, r[0]);
        else if(r[0] > xs) r1 = Math.max(r1, r[1]);
      }
    }
    if(xs - l0 < h*0.025 || r1 - xs < h*0.025) return R;
    /* no walking for a picture that is wide (a dog on a leash, a bike next to them) or whose "legs" are short
       (wheels of a bike or a scooter); the modest girls' legs show only below the skirt, so they may be short */
    if(w/h > 0.47 || (foot - crotch)/h < (b.place === 'girls' ? 0.14 : 0.3)) return R;
    const knee = Math.round(crotch + (foot - crotch)*0.48);
    R.crotch = crotch;
    R.knee = knee;
    R.xs = xs;
    R.legs = [{x0: l0, x1: xs}, {x0: xs + 1, x1: r1}];
    R.walk = true;
    /* 4. free forearms: rows between chest and hand where a run stands apart from the body on the outer side */
    const yS = Math.round((b.neckY || h*0.14) + h*0.12), yE = Math.min(foot - Math.round(h*0.06), crotch + Math.round(h*0.18));
    for(const side of [0, 1]){
      let blk = null, cur = null;
      for(let y = yS; y <= yE; y++){
        const rr = runsOf(A, w, y);
        // the body run = the one holding the anchor column, or the nearest one
        let bi = rr.findIndex(r=>r[0] <= ax && r[1] >= ax);
        if(bi < 0){
          let dm = 1e9;
          rr.forEach((r, i)=>{ const dd = Math.min(Math.abs(r[0] - ax), Math.abs(r[1] - ax)); if(dd < dm){ dm = dd; bi = i; } });
        }
        const arm = side === 0 ? rr[bi - 1] : rr[bi + 1], body = rr[bi];
        const ok = arm && body && (side === 0 ? arm[1] < body[0] - 1 : arm[0] > body[1] + 1) && Math.abs((arm[0] + arm[1])/2 - ax) < h*0.32;
        if(ok){
          if(!cur) cur = {y0: y, y1: y, x0: arm[0], x1: arm[1], in: side === 0 ? body[0] : body[1]};
          cur.y1 = y;
          cur.x0 = Math.min(cur.x0, arm[0]);
          cur.x1 = Math.max(cur.x1, arm[1]);
          cur.in = side === 0 ? Math.min(cur.in, body[0]) : Math.max(cur.in, body[1]);
        } else if(cur){
          if(!blk || cur.y1 - cur.y0 > blk.y1 - blk.y0) blk = cur;
          cur = null;
        }
      }
      if(cur && (!blk || cur.y1 - cur.y0 > blk.y1 - blk.y0)) blk = cur;
      if(!blk || blk.y1 - blk.y0 < h*0.07){
        /* most hands rest against the body, with no gap. Then only the part of the hand (and what it holds)
           that hangs below the hip, beside the leg, swings: its top stays at the hip line */
        const edge = side === 0 ? l0 - 2 : r1 + 2;
        let lo = null;
        for(let y = crotch; y < foot - h*0.08; y++){
          const out = runsOf(A, w, y).filter(r=>side === 0 ? r[1] <= edge && r[1] > edge - h*0.12 : r[0] >= edge && r[0] < edge + h*0.12);
          if(!out.length) break;
          if(!lo) lo = {x0: w, x1: 0, y0: crotch, y1: y};
          lo.y1 = y;
          out.forEach(r=>{ lo.x0 = Math.min(lo.x0, r[0]); lo.x1 = Math.max(lo.x1, r[1]); });
        }
        // the hanging part must end above the floor (else it is a cane or a pole) and be big enough to see
        const below = lo ? lo.y1 + 1 : 0;
        if(lo && lo.y1 - lo.y0 >= h*0.025 && !runsOf(A, w, below).some(r=>side === 0 ? r[1] <= edge && r[1] > edge - h*0.12 : r[0] >= edge && r[0] < edge + h*0.12)){
          lo.x0 = side === 0 ? lo.x0 : edge;
          lo.x1 = side === 0 ? edge : lo.x1;
          lo.low = true;
          R.arms[side] = lo;
        }
        continue;
      }
      // the arm piece may hold nothing of the body, and must not reach the floor (a cane, a walking pole)
      if(side === 0 ? blk.x1 >= blk.in : blk.x0 <= blk.in) continue;
      if(blk.y1 > foot - h*0.08) continue;
      // nor overlap a leg below the hip
      if(blk.y1 >= crotch && blk.x1 >= l0 && blk.x0 <= r1) continue;
      R.arms[side] = {x0: blk.x0, x1: blk.x1, y0: blk.y0, y1: blk.y1};
    }
    return R;
  }
  /* ---------- the body without the moving parts (built once per picture, kept on the picture) ---------- */
  /* the picture may be sharper than the one the rig was found on (a body with a fitted face is made larger, so the
     face stays sharp when zoomed in): k = its pixels per rig pixel */
  const kOf = (img, R)=>(img.naturalWidth || img.width)/R.w;
  function baseOf(img, R){
    if(img._walkBase && img._walkBase.R === R) return img._walkBase.c;
    const k = kOf(img, R), c = document.createElement('canvas');
    c.width = img.naturalWidth || img.width;
    c.height = img.naturalHeight || img.height;
    const x = c.getContext('2d');
    x.drawImage(img, 0, 0);
    x.scale(k, k);
    if(R.legs) x.clearRect(R.legs[0].x0, R.crotch, R.legs[1].x1 - R.legs[0].x0 + 1, R.h - R.crotch);
    R.arms.forEach(a=>{ if(a) x.clearRect(a.x0, a.y0, a.x1 - a.x0 + 1, a.y1 - a.y0 + 1); });
    img._walkBase = {R, c};
    return c;
  }
  /* one piece of the picture drawn as a slanted, stretched strip: its top-left corner goes to (tx,ty),
     its bottom edge is shifted sideways by dxb and the strip is dh tall (all in rig px; k = picture px per rig px) */
  function strip(c, img, k, sx, sy, sw, sh, tx, ty, dxb, dh){
    if(sh <= 0 || dh <= 0.2) return;
    c.save();
    c.transform(1, 0, dxb/sh, dh/sh, tx, ty);
    c.drawImage(img, sx*k, sy*k, sw*k, sh*k, 0, 0, sw, sh);
    c.restore();
  }
  /* ---------- draw one character in a pose ----------
     x,y = screen point of the anchor at floor level, s = screen px per sprite px, flip = mirrored.
     pose (sprite px): bx, by = body offset (by < 0 is up), roll = body tilt in radians,
     legs[i] = {dx, dy, lift}: where shoe i is compared with standing (dy > 0 = lower on screen, closer), lift = shoe raised,
     arms[i] = swing -1..1 (+ = forward). With no rig or pose the picture is drawn as it is. */
  function draw(c, img, R, x, y, s, flip, pose){
    c.save();
    c.translate(x, y);
    c.scale(flip ? -s : s, s);
    c.translate(-R.ax, -R.h);
    if(!pose || !R.legs || pose.whole){
      // one piece: no rig, or a standing pose (a slight lean around the shoes, so they stay where they are)
      if(pose && pose.whole && pose.roll){
        c.translate(R.ax, R.h);
        c.rotate(pose.roll);
        c.translate(-R.ax, -R.h);
      }
      if(pose) c.translate(pose.bx || 0, pose.by || 0);
      c.drawImage(img, 0, 0, R.w, R.h);
      c.restore();
      return;
    }
    const base = baseOf(img, R), bx = pose.bx || 0, by = pose.by || 0, k = kOf(img, R);
    /* legs: the one further back first */
    const order = (pose.legs[0].dy || 0) <= (pose.legs[1].dy || 0) ? [0, 1] : [1, 0];
    for(const i of order){
      const L = R.legs[i], P = pose.legs[i], sw = L.x1 - L.x0 + 1;
      const top = R.crotch - 2, T = R.knee - top, Sh = R.h - R.knee;
      // leg length on screen: from the hip (moves with the body) to where the shoe must land
      const want = (R.h + (P.dy || 0) - (P.lift || 0)) - (top + by), d = want - (T + Sh);
      // a shorter leg bends: the thigh comes forward (shorter) more than the shin
      const dT = d < 0 ? d*0.58 : d*T/(T + Sh), dS = d - dT;
      const kneeDx = bx + ((P.dx || 0) - bx)*0.5 + (P.lift || 0)*0.15*(i === 0 ? 1 : -1);
      strip(c, img, k, L.x0, top, sw, T, L.x0 + bx, top + by, kneeDx - bx, T + dT);
      strip(c, img, k, L.x0, R.knee - 1, sw, Sh + 1, L.x0 + kneeDx, top + by + T + dT - 1, (P.dx || 0) - kneeDx, Sh + dS + 1);
    }
    /* body (with the head and face) on top, tilted around the hip */
    c.save();
    c.translate(R.ax + bx, R.crotch + by);
    if(pose.roll) c.rotate(pose.roll);
    c.translate(-R.ax, -R.crotch);
    c.drawImage(base, 0, 0, R.w, R.h);
    /* free forearms: a forward or backward swing lifts the hand a little; forward also brings it in towards the body */
    R.arms.forEach((a, i)=>{
      if(!a) return;
      const sv = pose.arms ? pose.arms[i] || 0 : 0, ah = a.y1 - a.y0 + 1, aw = a.x1 - a.x0 + 1;
      // a hand piece that starts at the hip is short: it gets a fixed lift, at most 40% of its height
      const rise = a.low ? Math.min(ah*0.4, R.h*0.02*sv*sv) : ah*0.16*sv*sv;
      const inward = (i === 0 ? 1 : -1)*(a.low ? R.h*0.012 : ah*0.1)*sv;
      strip(c, img, k, a.x0, a.y0, aw, ah, a.x0, a.y0, inward, ah - rise);
    });
    c.restore();
    c.restore();
  }
  /* ---------- poses ---------- */
  const BETA = 0.6;                    // part of a stride each foot is on the floor
  const smooth = u=>u <= 0 ? 0 : u >= 1 ? 1 : u*u*(3 - 2*u);
  /* forward walk (toward the camera). phi = stride phase (1 = two steps). Returns for each foot its depth offset
     from the body in strides (+ = ahead) and its lift (0..1), plus body bob (0..1) and arm swing.
     Foot 0 lands at phi 0, foot 1 at phi 0.5. While a foot is down its offset falls by exactly the body's advance,
     so a planted foot does not move on the floor (no sliding). */
  function gait(phi){
    const feet = [0, 0.5].map(p0=>{
      const u = ((phi - p0)%1 + 1)%1;
      if(u < BETA) return {off: BETA*(0.5 - u/BETA), lift: 0};
      const v = (u - BETA)/(1 - BETA);
      return {off: BETA*(-0.5 + smooth(v)), lift: Math.sin(Math.PI*v)};
    });
    // highest when one foot is right under the body (middle of each stance), lowest when both feet are down
    const bob = 0.5 - 0.5*Math.cos(2*Math.PI*(2*phi - 2*BETA/2 + 0.5));
    // arms swing against the legs: arm 0 is furthest forward when foot 1 lands (phi 0.5), furthest back when foot 0 lands
    const arm = Math.sin(2*Math.PI*(phi - 0.25));
    return {feet, bob, arms: [arm, -arm]};
  }
  /* ---------- the floor in perspective ----------
     F = {hy: horizon y, vx: vanishing x, f: focal length}, all in screen px. Depth z is measured in body heights.
     A person standing at (x, y) with body height Hs on screen gets c = Hs/(y - hy) (fixed for that person) and
     xn = (x - vx)/(y - hy) (fixed while walking straight toward the camera): then everything follows from z. */
  function person(F, x, y, Hs){
    const G = Math.max(1, y - F.hy);
    return {c: Hs/G, xn: (x - F.vx)/G, z: F.f/Hs};
  }
  function at(F, P, z){
    const G = F.f/(P.c*z);
    return {x: F.vx + P.xn*G, y: F.hy + G, Hs: P.c*G};
  }
  /* a foot nearer or further than the body is seen bigger or smaller, and so is its distance from the body's middle:
     the extra sideways shift (sprite px) of leg i when its foot is k times the body's scale */
  function legSpread(R, i, k){
    if(!R.legs) return 0;
    const L = R.legs[i];
    return ((L.x0 + L.x1)/2 - R.ax)*(k - 1);
  }
  /* full pose of a forward walker: body at depth z, stride phase phi, stride L (body heights), amp 0..1 (0 = standing).
     R = rig, spriteH = picture height, flip = mirrored. Returns screen x, y, scale and the pose for draw(). */
  function walkFrame(F, P, R, z, phi, L, amp, flip){
    const g = gait(phi), b = at(F, P, z), s = b.Hs/R.h, fl = flip ? -1 : 1;
    const legs = g.feet.map((ft, i)=>{
      // the foot's own place on the floor: ahead of the body = closer to the camera = lower and further out
      const p = at(F, P, z - ft.off*L*amp);
      return {dx: (p.x - b.x)/s*fl + legSpread(R, i, p.Hs/b.Hs), dy: (p.y - b.y)/s, lift: ft.lift*amp*R.h*0.045};
    });
    const sway = Math.sin(2*Math.PI*(phi - 0.05));
    return {x: b.x, y: b.y, s, Hs: b.Hs,
            pose: {bx: -sway*R.h*0.009*amp*fl, by: -g.bob*R.h*0.012*amp, roll: -sway*0.012*amp*fl,
                   legs, arms: g.arms.map(a=>a*amp)}};
  }
  /* side step (facing the camera): w = 0..1 through one step, lead = the leg on the side it moves to, D = step in sprite px
     (signed, + = to the sprite's right). The lead foot moves first, then the other one; the body follows between them. */
  function sideStep(w, lead, D){
    const a = smooth(w/0.5), b = smooth((w - 0.5)/0.5);
    const la = w < 0.5 ? Math.sin(Math.PI*w/0.5) : 0, lb = w >= 0.5 ? Math.sin(Math.PI*(w - 0.5)/0.5) : 0;
    const feet = [];
    feet[lead] = {dx: D*a, lift: la};
    feet[1 - lead] = {dx: D*b, lift: lb};
    return {body: D*(a + b)/2, feet};
  }
  /* soft shadow under the body plus a small contact shadow under each shoe that is on the floor */
  function shadow(c, R, x, y, s, flip, pose){
    const fl = flip ? -1 : 1, halfW = R.w*s*0.4;
    c.save();
    c.fillStyle = 'rgba(0,0,0,.18)';
    c.beginPath();
    c.ellipse(x, y, halfW, Math.max(1, halfW*0.2), 0, 0, Math.PI*2);
    c.fill();
    if(R.legs){
      R.legs.forEach((L, i)=>{
        const P = pose && pose.legs ? pose.legs[i] : {dx: 0, dy: 0, lift: 0};
        const k = Math.max(0, 1 - (P.lift || 0)/(R.h*0.045));
        if(k <= 0.05) return;
        const lx = x + ((L.x0 + L.x1)/2 - R.ax + (P.dx || 0))*s*fl, ly = y + (P.dy || 0)*s;
        const rw = (L.x1 - L.x0)*s*0.6;
        c.fillStyle = `rgba(0,0,0,${0.22*k})`;
        c.beginPath();
        c.ellipse(lx, ly - rw*0.05, rw, Math.max(0.8, rw*0.22), 0, 0, Math.PI*2);
        c.fill();
      });
    }
    c.restore();
  }
  return {rig, draw, gait, smooth, BETA, baseOf, person, at, legSpread, walkFrame, sideStep, shadow};
})();
