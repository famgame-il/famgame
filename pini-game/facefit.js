'use strict';
/* Face fitting for the detective game.
   Finds face landmarks with MediaPipe Face Landmarker (runs on the device; photos are never uploaded,
   only the library and its model file are fetched from the web) and pastes one face exactly onto another head:
   eyes and mouth are aligned, the face is cut along the face outline, edges are softened and the skin color is matched. */
const FF_VER = '0.10.14';
const FF_LIB = `https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@${FF_VER}`;
const FF_MODEL = 'https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/1/face_landmarker.task';
/* landmark numbers of the face outline (forehead -> jaw -> back) */
const FF_OVAL = [10,338,297,332,284,251,389,356,454,323,361,288,397,365,379,378,400,377,152,148,176,149,150,136,172,58,132,93,234,127,162,21,54,103,67,109];
let ffLandmarker = null;
/* load the detector once; resolves to null when it cannot load (offline), then the game uses the simple oval */
function ffInit(){
  if(ffLandmarker) return ffLandmarker;
  ffLandmarker = (async ()=>{
    try{
      const v = await import(`${FF_LIB}/vision_bundle.mjs`);
      const files = await v.FilesetResolver.forVisionTasks(`${FF_LIB}/wasm`);
      return await v.FaceLandmarker.createFromOptions(files, {
        baseOptions: {modelAssetPath: FF_MODEL},
        runningMode: 'IMAGE',
        numFaces: 1
      });
    }catch(e){
      console.warn('face landmarker not available', e);
      return null;
    }
  })();
  return ffLandmarker;
}
/* find the face in a canvas: left eye, right eye, mouth centers and the outline, in canvas pixels */
async function ffDetect(cv){
  const lm = await ffInit();
  if(!lm) return null;
  const r = lm.detect(cv);
  if(!r.faceLandmarks || !r.faceLandmarks.length) return null;
  const p = r.faceLandmarks[0], W = cv.width, H = cv.height;
  const pt = i=>[p[i].x*W, p[i].y*H];
  const mid = (a, b)=>{
    const A = pt(a), B = pt(b);
    return [(A[0] + B[0])/2, (A[1] + B[1])/2];
  };
  return {le: mid(33, 133), re: mid(362, 263), mo: mid(13, 14), no: pt(1), oval: FF_OVAL.map(pt)};
}
/* is the face looking straight ahead? nose halfway between the eyes, and the face about as wide on both sides of the eyes */
function ffFrontal(f){
  if(!f || !f.no) return false;
  const dx = f.re[0] - f.le[0];
  const t = (f.no[0] - f.le[0])/dx;
  const xs = f.oval.map(p=>p[0]), l = f.le[0] - Math.min(...xs), r = Math.max(...xs) - f.re[0];
  return t > 0.4 && t < 0.6 && Math.min(l, r)/Math.max(l, r) > 0.6 && Math.abs((f.re[1] - f.le[1])/dx) < 0.2;
}
/* is this a usable photo for the game? returns '' when fine, otherwise a reason code:
   noface = no face found, profile = head turned to the side, tilted = head leaning, small = face too small */
async function ffCheckPhoto(cv){
  if(!(await ffInit())) return '';                     // detector not available: accept the photo
  const f = await ffDetect(cv);
  if(!f) return 'noface';
  const eyeDx = f.re[0] - f.le[0], eyeDy = f.re[1] - f.le[1], eyeDist = Math.hypot(eyeDx, eyeDy);
  // nose tip halfway between the eyes = looking straight; far to one side = profile
  const t = ((f.no[0] - f.le[0])*eyeDx + (f.no[1] - f.le[1])*eyeDy) / (eyeDist*eyeDist);
  if(t < 0.3 || t > 0.7) return 'profile';
  if(Math.abs(Math.atan2(eyeDy, eyeDx)) > 0.35) return 'tilted';
  if(eyeDist < cv.width*0.12) return 'small';
  return '';
}
/* draw any image into a canvas, scaled */
function ffCanvas(img, k){
  const w = img.naturalWidth || img.width, h = img.naturalHeight || img.height;
  const c = document.createElement('canvas');
  c.width = Math.round(w*k);
  c.height = Math.round(h*k);
  c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
  return c;
}
/* scale points */
function ffScalePts(f, k){
  const s = p=>[p[0]*k, p[1]*k];
  return {le: s(f.le), re: s(f.re), mo: s(f.mo), no: f.no && s(f.no), oval: f.oval.map(s)};
}
/* affine transform that maps 3 source points onto 3 target points -> [a,b,c,d,e,f] for setTransform */
function ffAffine(s, d){
  const [x1,y1] = s[0], [x2,y2] = s[1], [x3,y3] = s[2];
  const det = x1*(y2 - y3) - x2*(y1 - y3) + x3*(y1 - y2);
  const solve = (v1, v2, v3)=>[
    (v1*(y2 - y3) - v2*(y1 - y3) + v3*(y1 - y2))/det,
    (x1*(v2 - v3) - x2*(v1 - v3) + x3*(v1 - v2))/det,
    (x1*(y2*v3 - y3*v2) - x2*(y1*v3 - y3*v1) + x3*(y1*v2 - y2*v1))/det
  ];
  const [a, c, e] = solve(d[0][0], d[1][0], d[2][0]);
  const [b, dd, f] = solve(d[0][1], d[1][1], d[2][1]);
  return [a, b, c, dd, e, f];
}
/* Ayelet 22.12.26 ("in stage 2 my photo was fine and he twisted it on the faces - maybe the character's head is
   wider"): the 3 points (eyes, mouth) were matched exactly, so a drawn head with eyes far apart stretched the photo
   wide (or flat). Now the photo only grows, shrinks and turns as one piece - its own shape stays - and is placed by
   the eyes; a little stretch (up to 8%) is still allowed so it sits on the drawn head */
function ffSimilar(s, d){
  const mid = p=>[(p[0][0] + p[1][0])/2, (p[0][1] + p[1][1])/2];
  const sm = mid(s), dm = mid(d);
  const se = Math.hypot(s[1][0] - s[0][0], s[1][1] - s[0][1]), de = Math.hypot(d[1][0] - d[0][0], d[1][1] - d[0][1]);
  const sh = Math.hypot(s[2][0] - sm[0], s[2][1] - sm[1]), dh = Math.hypot(d[2][0] - dm[0], d[2][1] - dm[1]);
  // (a real face is narrower than a drawn head: 10% bigger, so it fills the head and no drawn cheek is left around it)
  const rx = de/se, ry = dh/sh, k = Math.sqrt(rx*ry)*1.1;
  const kx = k*Math.min(1.08, Math.max(0.92, rx/k)), ky = k*Math.min(1.08, Math.max(0.92, ry/k));
  // the turn of the eye line, and the photo's own axes (along the eyes, and across them)
  const sa = Math.atan2(s[1][1] - s[0][1], s[1][0] - s[0][0]), da = Math.atan2(d[1][1] - d[0][1], d[1][0] - d[0][0]);
  return s.map(p=>{
    const x = p[0] - sm[0], y = p[1] - sm[1];
    const u = (x*Math.cos(sa) + y*Math.sin(sa))*kx, v = (-x*Math.sin(sa) + y*Math.cos(sa))*ky;
    return [dm[0] + u*Math.cos(da) - v*Math.sin(da), dm[1] + u*Math.sin(da) + v*Math.cos(da)];
  });
}
/* paste face (canvas + its points) onto body (image/canvas + its face points, in body pixels); returns a new canvas */
function ffCompose(body, bf, face, ff){
  const W = body.naturalWidth || body.width, H = body.naturalHeight || body.height;
  // work at a size where the face is at least ~90px wide, so small sprites still get a clean edge
  const faceW = Math.hypot(bf.re[0] - bf.le[0], bf.re[1] - bf.le[1])*2.2;
  const k = Math.max(1, 90/faceW);
  const out = ffCanvas(body, k), B = ffScalePts(bf, k);
  const w = out.width, h = out.height, ox = out.getContext('2d');
  const cx = B.oval.reduce((a, p)=>a + p[0], 0)/B.oval.length, cy = B.oval.reduce((a, p)=>a + p[1], 0)/B.oval.length;
  const fw = Math.hypot(B.re[0] - B.le[0], B.re[1] - B.le[1])*2.2;
  const mk = ()=>{
    const c = document.createElement('canvas');
    c.width = w;
    c.height = h;
    return c;
  };
  // the body's face outline, pulled in a little (scale s), as a path on context x
  const outline = (x, s)=>{
    x.beginPath();
    B.oval.forEach((p, i)=>{
      const px = cx + (p[0] - cx)*s, py = cy + (p[1] - cy)*s;
      if(i) x.lineTo(px, py); else x.moveTo(px, py);
    });
    x.closePath();
  };
  // 1. the new face, aligned by eyes and mouth; softened a touch so it is not sharper than the drawn body
  const L = mk(), lx = L.getContext('2d');
  lx.filter = `blur(${Math.max(0.3, fw*0.005)}px)`;
  const src3 = [ff.le, ff.re, ff.mo], dst3 = ffSimilar(src3, [B.le, B.re, B.mo]);
  lx.setTransform(...ffAffine(src3, dst3));
  lx.drawImage(face, 0, 0);
  lx.setTransform(1, 0, 0, 1, 0, 0);
  lx.filter = 'none';
  // 2. soft mask: the photo's OWN face outline (moved onto the body like the face itself), with a feathered edge.
  //    Ayelet 15/12/2026: the body's outline cut a wider or slightly turned face down the cheek (a visible seam);
  //    the photo's outline always keeps the whole new face, and the body's own skin stays around it
  const M = mk(), mx = M.getContext('2d');
  mx.filter = `blur(${Math.max(1, fw*0.05)}px)`;
  mx.fillStyle = '#fff';
  const T = ffAffine(src3, dst3);
  const tp = p=>[T[0]*p[0] + T[2]*p[1] + T[4], T[1]*p[0] + T[3]*p[1] + T[5]];
  const fo = ff.oval.map(tp), fcx = fo.reduce((a, p)=>a + p[0], 0)/fo.length, fcy = fo.reduce((a, p)=>a + p[1], 0)/fo.length;
  mx.beginPath();
  fo.forEach((p, i)=>{
    // narrower than the outline at the sides: hair falling on the cheeks in the photo stays out.
    // Ayelet 22.12.26 ("the wanted man still looks unnatural"): the jaw and the chin come whole (a beard
    // was cut off and the drawn boy's bare chin showed under the photo's mustache)
    const px = fcx + (p[0] - fcx)*0.9, py = fcy + (p[1] - fcy)*(p[1] > fcy ? 1.04 : 0.94);
    if(i) mx.lineTo(px, py); else mx.moveTo(px, py);
  });
  mx.closePath();
  mx.fill();
  // 3. light and skin color: the new face gets the original face's local shading and color.
  //    Both faces are blurred inside the outline only (a blurred masked picture, read back un-premultiplied,
  //    is the local average of the face alone), then new = new * originalLocal / newLocal.
  const low = src=>{
    const a = mk(), ax = a.getContext('2d');
    ax.drawImage(src, 0, 0);
    ax.globalCompositeOperation = 'destination-in';
    ax.fillStyle = '#fff';
    outline(ax, 0.9);
    ax.fill();
    const b = mk(), bx = b.getContext('2d');
    bx.filter = `blur(${Math.max(2, fw*0.14)}px)`;
    bx.drawImage(a, 0, 0);
    return bx.getImageData(0, 0, w, h).data;
  };
  const bodyLow = low(out), faceLow = low(L);
  const md = mx.getImageData(0, 0, w, h).data, ld = lx.getImageData(0, 0, w, h), p = ld.data;
  /* one overall color ratio, for the parts of the new face that lie outside the body's face (no local average there) */
  const sum = [0, 0, 0, 0, 0, 0];
  for(let i = 0; i < p.length; i += 4)
    if(bodyLow[i+3] > 8 && faceLow[i+3] > 8)
      for(let c = 0; c < 3; c++){
        sum[c] += bodyLow[i+c];
        sum[c+3] += faceLow[i+c];
      }
  const all = [0, 1, 2].map(c=>Math.max(0.55, Math.min(1.8, (sum[c] + 2)/(sum[c+3] + 2))));
  for(let i = 0; i < p.length; i += 4){
    const a = md[i+3]/255;
    if(a > 0){
      // one overall color ratio for the whole face: a local ratio copied the body's own eyes and brows
      // onto the new face as dark rings (Ayelet 15/12/2026)
      const k = 0;
      for(let c = 0; c < 3; c++){
        const loc = k ? Math.max(0.55, Math.min(1.8, (bodyLow[i+c] + 2)/(faceLow[i+c] + 2))) : all[c];
        p[i+c] = Math.min(255, p[i+c]*(loc*k + all[c]*(1 - k)));
      }
    }
    p[i+3] = p[i+3]*a;
  }
  lx.putImageData(ld, 0, 0);  // 4. put the face on the body, keeping the body's own transparency
  ox.drawImage(L, 0, 0);
  return out;
}

/* Ayelet 15.12.26 ("the faces inside the balloons exactly on the balloon's edge"): a square crop centered on the face,
   so the face outline touches the round print edge to edge. Without a detected face the photo is returned as it was */
/* Ayelet 21.12.26 "prepare the balloons while the explanation runs, so everyone starts together": a face made once is
   kept in this tab (sessionStorage, shared with the stage frame), so the balloons find it ready */
function ffKey(src, size){
  let h = 5381;
  for(let i = 0; i < src.length; i += 7) h = ((h << 5) + h + src.charCodeAt(i)) | 0;
  return 'ff-circle:' + size + ':' + src.length + ':' + h;
}
async function ffFaceCircle(src, size){
  size = size || 320;
  const key = ffKey(String(src || ''), size);
  try{ const got = sessionStorage.getItem(key); if(got) return got; }catch(e){}
  const out = await ffFaceCircleMake(src, size);
  try{ if(out !== src) sessionStorage.setItem(key, out); }catch(e){}
  return out;
}
async function ffFaceCircleMake(src, size){
  try{
    const im = await new Promise((res, rej)=>{ const i = new Image(); i.onload = ()=>res(i); i.onerror = rej; i.src = src; });
    const cv = ffCanvas(im, 1);
    const f = await ffDetect(cv);
    if(!f) return src;
    /* the box around the face outline */
    const xs = f.oval.map(p=>p[0]), ys = f.oval.map(p=>p[1]);
    const x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys);
    const side = Math.max(x1 - x0, y1 - y0) * 1.04, cx = (x0 + x1) / 2, cy = (y0 + y1) / 2;
    const out = document.createElement('canvas');
    out.width = out.height = size;
    const c = out.getContext('2d');
    c.fillStyle = '#d9c3b0';
    c.fillRect(0, 0, size, size);
    c.drawImage(cv, cx - side / 2, cy - side / 2, side, side, 0, 0, size, size);
    return out.toDataURL('image/jpeg', 0.9);
  }catch(e){
    return src;
  }
}