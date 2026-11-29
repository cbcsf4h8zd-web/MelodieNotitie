// Speelgoedfabriek – 3D-personages met eigen skelet en animaties (eigen ontwerp)
import * as THREE from "./three.module.min.js";

// ---------- textures (met de hand gegenereerd) ----------
const rnd = (a, b) => a + Math.random() * (b - a);
function canvasTex(w, h, draw, repeat) {
  const c = document.createElement("canvas"); c.width = w; c.height = h; const g = c.getContext("2d"); draw(g, w, h);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
  if (repeat) { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(repeat, repeat); }
  return t;
}
function bumpFrom(tex) { const t = new THREE.CanvasTexture(tex.image); t.wrapS = tex.wrapS; t.wrapT = tex.wrapT; t.repeat.copy(tex.repeat); return t; }
const TEXC = {};
function furTex(base, dark, light, rep = 3) {
  const key = base + dark + light + rep; if (TEXC[key]) return TEXC[key];
  return TEXC[key] = canvasTex(256, 256, (g, w, h) => {
    g.fillStyle = base; g.fillRect(0, 0, w, h);
    for (let i = 0; i < 9000; i++) { const x = Math.random() * w, y = Math.random() * h, l = rnd(3, 8), a = Math.PI / 2 + rnd(-0.6, 0.6);
      g.strokeStyle = Math.random() < 0.45 ? dark : Math.random() < 0.5 ? light : base; g.globalAlpha = rnd(0.25, 0.7); g.lineWidth = rnd(0.6, 1.4);
      g.beginPath(); g.moveTo(x, y); g.lineTo(x + Math.cos(a) * l, y + Math.sin(a) * l); g.stroke(); }
    g.globalAlpha = 1; for (let i = 0; i < 14; i++) { g.fillStyle = `rgba(50,35,20,${rnd(0.08, 0.2)})`; g.beginPath(); g.ellipse(Math.random() * w, Math.random() * h, rnd(8, 30), rnd(6, 20), rnd(0, 3), 0, 7); g.fill(); }
  }, rep);
}
function grimeTex(base, rep = 2, spots = 30) {
  const key = "g" + base + rep; if (TEXC[key]) return TEXC[key];
  return TEXC[key] = canvasTex(256, 256, (g, w, h) => { g.fillStyle = base; g.fillRect(0, 0, w, h);
    const d = g.getImageData(0, 0, w, h); for (let i = 0; i < d.data.length; i += 4) { const z = rnd(-14, 14); d.data[i] += z; d.data[i + 1] += z; d.data[i + 2] += z; } g.putImageData(d, 0, 0);
    for (let i = 0; i < spots; i++) { g.fillStyle = `rgba(40,25,15,${rnd(0.05, 0.22)})`; g.beginPath(); g.ellipse(Math.random() * w, Math.random() * h, rnd(4, 26), rnd(3, 16), rnd(0, 3), 0, 7); g.fill(); }
    for (let i = 0; i < 10; i++) { g.strokeStyle = `rgba(20,15,10,${rnd(0.1, 0.3)})`; g.lineWidth = rnd(0.5, 1.2); g.beginPath(); let x = Math.random() * w, y = Math.random() * h; g.moveTo(x, y); for (let k = 0; k < 5; k++) { x += rnd(-12, 12); y += rnd(-12, 12); g.lineTo(x, y); } g.stroke(); }
  }, rep);
}
// materialen
function fur(base, dark, light, rep) { const t = furTex(base, dark, light, rep); return new THREE.MeshStandardMaterial({ map: t, bumpMap: bumpFrom(t), bumpScale: 2.5, roughness: 0.95, metalness: 0 }); }
const porcelain = (col = "#efe6da") => new THREE.MeshPhysicalMaterial({ map: grimeTex(col, 1, 12), color: 0xffffff, roughness: 0.28, clearcoat: 0.8, clearcoatRoughness: 0.15 });
const tin = (col, rough = 0.32) => new THREE.MeshStandardMaterial({ map: grimeTex(col, 2, 40), metalness: 0.75, roughness: rough });
const cloth = (col, rough = 0.9) => { const t = grimeTex(col, 3, 25); return new THREE.MeshStandardMaterial({ map: t, bumpMap: bumpFrom(t), bumpScale: 1, roughness: rough }); };
const plastic = (col, rough = 0.35) => new THREE.MeshStandardMaterial({ color: col, roughness: rough });
const glow = (col, i = 3) => new THREE.MeshStandardMaterial({ color: col, emissive: col, emissiveIntensity: i, roughness: 0.2 });

// ---------- bouwstenen ----------
function M(geo, mat, x = 0, y = 0, z = 0, sx = 1, sy = 1, sz = 1) { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.scale.set(sx, sy, sz); m.castShadow = true; m.receiveShadow = true; return m; }
const rot = (m, ax, v) => { m.rotation[ax] = v; return m; };
const SPH = (r, s = 32) => new THREE.SphereGeometry(r, s, Math.round(s * 0.75));
const CAP = (r, l, s = 20) => new THREE.CapsuleGeometry(r, l, 8, s);
function pivot(parent, x = 0, y = 0, z = 0) { const g = new THREE.Group(); g.position.set(x, y, z); parent.add(g); return g; }
// ledemaat: capsule die vanaf het scharnier naar beneden hangt
function limb(parent, r, len, mat, r2) { const geo = r2 ? new THREE.CylinderGeometry(r, r2, len, 20) : CAP(r, len); const m = M(geo, mat, 0, -len / 2, 0); parent.add(m); return m; }
function teethRow(parent, n, w, y, z, h, down, mat) { for (let i = 0; i < n; i++) { const t = M(new THREE.ConeGeometry(0.018, h * rnd(0.8, 1.2), 6), mat, -w / 2 + (i + 0.5) * w / n, y, z - Math.abs(i - n / 2) * 0.004); t.rotation.x = down ? Math.PI : 0; parent.add(t); } }
// gezicht op een bol schilderen (u=0.25 is voorkant van een SphereGeometry)
function faceTex(paint) { return canvasTex(1024, 512, (g, w, h) => { paint(g, w, h); }); }

// easing en helpers voor animatie
const lerp = (a, b, t) => a + (b - a) * t;
const S = Math.sin, C = Math.cos;
function noise1(t) { return S(t * 1.3) * 0.5 + S(t * 2.7 + 1.3) * 0.3 + S(t * 5.1 + 0.7) * 0.2; }

/* ======================= MENEER MUIZEL ======================= */
function buildMuis() {
  const root = new THREE.Group(), R = {};
  const F = fur("#5f5b66", "#34313a", "#8d8994", 3), FB = fur("#cfc6b8", "#9b9284", "#ece5d8", 2), GL = cloth("#e6dfd0", 0.85), SH = new THREE.MeshPhysicalMaterial({ map: grimeTex("#8a1d18", 1, 20), roughness: 0.35, clearcoat: 0.6 });
  const hips = R.hips = pivot(root, 0, 1.12, 0);
  // lijf
  const torso = R.torso = pivot(hips, 0, 0, 0);
  torso.add(M(CAP(0.27, 0.42), F, 0, 0.3, 0, 0.95, 1, 0.72));
  torso.add(M(SPH(0.2), FB, 0, 0.28, 0.13, 1, 1.15, 0.5));
  const tear = M(SPH(0.05), plastic("#140c0e", 0.9), -0.12, 0.18, 0.19, 1, 0.6, 0.4); torso.add(tear);
  for (let i = 0; i < 5; i++) torso.add(M(SPH(0.028, 10), cloth("#efe8da"), -0.12 + rnd(-0.03, 0.03), 0.18 + rnd(-0.02, 0.02), 0.205, 1, 1, 0.7));
  // hoofd
  const neck = R.neck = pivot(torso, 0, 0.66, 0), head = R.head = pivot(neck, 0, 0.18, 0);
  head.add(M(SPH(0.3), F, 0, 0, 0, 1, 0.92, 0.88));
  for (const s of [-1, 1]) { const ear = pivot(head, s * 0.24, 0.22, -0.02); ear.rotation.z = -s * 0.35; R["ear" + s] = ear;
    ear.add(M(SPH(0.17), F, 0, 0.1, 0, 1, 1, 0.3)); ear.add(M(SPH(0.115), plastic("#c27c8a", 0.6), 0, 0.1, 0.035, 1, 1, 0.15));
    const eye = M(SPH(0.075), new THREE.MeshPhysicalMaterial({ color: "#0b0809", roughness: 0.1, clearcoat: 1 }), s * 0.11, 0.06, 0.235, 1, 1.1, 0.6); head.add(eye);
    const pup = M(SPH(0.026, 12), glow("#ff2a1a", 4), s * 0.11, 0.06, 0.28); head.add(pup); R["pup" + s] = pup;
    const brow = M(new THREE.BoxGeometry(0.12, 0.022, 0.03), plastic("#1d1a1f", 0.8), s * 0.11, 0.155, 0.25); brow.rotation.z = s * 0.25; head.add(brow); R["brow" + s] = brow;
    for (let i = 0; i < 3; i++) { const w = M(new THREE.CylinderGeometry(0.003, 0.003, 0.32, 4), plastic("#111"), s * 0.25, -0.05 - i * 0.025, 0.24); w.rotation.z = Math.PI / 2 + s * (0.1 - i * 0.12); head.add(w); } }
  head.add(M(SPH(0.15), FB, 0, -0.03, 0.2, 1.25, 0.62, 0.75));
  head.add(M(SPH(0.045), new THREE.MeshPhysicalMaterial({ color: "#c45d72", roughness: 0.25, clearcoat: 1 }), 0, 0.0, 0.31, 1.2, 0.85, 1));
  // bek: kaak scharniert open
  const jaw = R.jaw = pivot(head, 0, -0.15, 0.17);
  const mouthIn = plastic("#2a070b", 0.9), TT = new THREE.MeshPhysicalMaterial({ color: "#e9dfbf", roughness: 0.4, clearcoat: 0.5 });
  head.add(M(SPH(0.13, 24), mouthIn, 0, -0.14, 0.2, 1.2, 0.4, 0.6));
  teethRow(head, 11, 0.24, -0.115, 0.27, 0.055, true, TT);
  jaw.add(M(SPH(0.12, 24), FB, 0, -0.04, 0.04, 1.05, 0.38, 0.75)); teethRow(jaw, 9, 0.2, 0.0, 0.1, 0.045, false, TT);
  // armen: schouder, elleboog, pols; iets te lang
  for (const s of [-1, 1]) {
    const sh = R["sh" + s] = pivot(torso, s * 0.27, 0.52, 0); sh.add(M(SPH(0.1), F, 0, 0, 0)); limb(sh, 0.065, 0.42, F);
    const el = R["el" + s] = pivot(sh, 0, -0.55, 0); el.add(M(SPH(0.07), F)); limb(el, 0.06, 0.4, F);
    const wr = R["wr" + s] = pivot(el, 0, -0.5, 0);
    wr.add(M(SPH(0.1), GL, 0, -0.06, 0, 1, 0.85, 0.65));
    for (let f = 0; f < 4; f++) { const fp = pivot(wr, (f - 1.5) * 0.045, -0.13, 0.01); fp.rotation.x = 0.25; limb(fp, 0.022, 0.08 + (f === 1 || f === 2 ? 0.02 : 0), GL); R["f" + s + f] = fp; }
    const th = pivot(wr, -s * 0.07, -0.07, 0.04); th.rotation.z = s * 0.8; limb(th, 0.024, 0.06, GL);
  }
  // benen: heup, knie, enkel; grote schoenen
  for (const s of [-1, 1]) {
    const hp = R["hip" + s] = pivot(hips, s * 0.13, 0.02, 0); limb(hp, 0.095, 0.38, F);
    const kn = R["kn" + s] = pivot(hp, 0, -0.52, 0); kn.add(M(SPH(0.09), F)); limb(kn, 0.08, 0.36, F);
    const an = R["an" + s] = pivot(kn, 0, -0.5, 0);
    an.add(M(SPH(0.15), SH, 0, -0.05, 0.08, 0.95, 0.6, 1.45)); an.add(M(new THREE.CylinderGeometry(0.15, 0.15, 0.03, 24), plastic("#1b1210", 0.9), 0, -0.12, 0.08, 0.95, 1, 1.45));
  }
  root.traverse(o => o.isMesh && (o.material.shadowSide = THREE.FrontSide));
  return { root, R, height: 2.25 };
}
function animMuis(c, t, st, w) {
  const R = c.R, walk = w.walk, run = w.run, atk = w.attack, idle = w.idle, sneak = w.sneak, look = w.look;
  const sp = 5.5 * walk + 9 * run + 3.5 * sneak, p = c.phase += c.dt * sp;
  const swing = 0.45 * walk + 0.85 * run + 0.35 * sneak;
  // ademhaling en loerend hoofd
  R.hips.position.y = 1.12 - sneak * 0.12 - run * 0.06 + Math.abs(S(p)) * (0.04 * walk + 0.09 * run) + S(t * 1.6) * 0.008 * idle;
  R.torso.rotation.x = 0.06 * walk + 0.35 * run + 0.45 * sneak + 0.5 * atk + S(t * 1.6) * 0.015;
  R.torso.rotation.z = S(p) * 0.05 * (walk + run);
  R.torso.rotation.y = S(p) * 0.08 * (walk + run);
  // hoofd: in rust kijkt hij rond met schokjes, bij lopen zwaait het mee
  const tw = look * (Math.round(noise1(t * 0.7) * 3) / 3) * 0.7;
  R.neck.rotation.y = tw + S(p) * -0.08 * (walk + run);
  R.neck.rotation.z = look * 0.25 * S(t * 0.9) + idle * 0.12 * S(t * 0.5) + atk * 0.3;
  R.neck.rotation.x = -0.1 * run - 0.4 * sneak - 0.3 * atk + idle * 0.05;
  R.jaw.rotation.x = 0.06 + atk * (0.65 + 0.15 * S(t * 30)) + run * 0.25 + 0.04 * S(t * 2);
  for (const s of [-1, 1]) {
    R["ear" + s].rotation.x = S(p * 2 + s) * 0.12 * (walk + run) + S(t * 3 + s) * 0.03;
    const ph = p + (s > 0 ? 0 : Math.PI);
    R["hip" + s].rotation.x = -S(ph) * swing - 0.5 * sneak;
    R["kn" + s].rotation.x = Math.max(0, C(ph)) * (0.7 * walk + 1.3 * run + 0.6 * sneak) + 0.7 * sneak;
    R["an" + s].rotation.x = -Math.max(0, C(ph)) * 0.3 * (walk + run) - 0.15 * sneak;
    // armen: slap meezwaaien; bij aanval naar voren grijpen
    R["sh" + s].rotation.x = S(ph) * (0.35 * walk + 0.9 * run) * 1 - atk * (1.7 + 0.15 * S(t * 12 + s)) - sneak * 0.6;
    R["sh" + s].rotation.z = s * (0.08 + 0.05 * S(t * 1.6)) + s * atk * 0.25;
    R["el" + s].rotation.x = -(0.15 + 0.3 * run + 0.4 * sneak + 0.2 * atk + Math.max(0, S(ph)) * 0.3 * walk);
    for (let f = 0; f < 4; f++) R["f" + s + f].rotation.x = 0.25 + atk * (0.9 + 0.3 * S(t * 15 + f)) + idle * 0.15 * S(t * 2 + f);
    R["pup" + s].material.emissiveIntensity = 3 + 2 * atk + S(t * 7) * 0.4;
  }
  R.brow1.rotation.z = 0.25 + atk * 0.3; R["brow-1"].rotation.z = -0.25 - atk * 0.3;
}

/* ======================= LOLA LACH ======================= */
function buildLola() {
  const root = new THREE.Group(), R = {};
  const P = porcelain(), DR = cloth("#7a1630", 0.75), HA = fur("#b8321f", "#6e170c", "#e0603e", 2);
  const stripes = new THREE.MeshStandardMaterial({ map: canvasTex(64, 64, (g) => { for (let y = 0; y < 64; y += 16) { g.fillStyle = "#e8e0d2"; g.fillRect(0, y, 64, 8); g.fillStyle = "#8a1c22"; g.fillRect(0, y + 8, 64, 8); } }), roughness: 0.8 });
  const hips = R.hips = pivot(root, 0, 0.62, 0), torso = R.torso = pivot(hips, 0, 0, 0);
  // jurk (draaivorm) met stippen
  const dots = canvasTex(512, 256, (g, w, h) => { g.fillStyle = "#6e1229"; g.fillRect(0, 0, w, h); for (let i = 0; i < 90; i++) { g.fillStyle = "#e9c6cf"; g.globalAlpha = 0.75; g.beginPath(); g.arc(Math.random() * w, Math.random() * h, 6, 0, 7); g.fill(); } g.globalAlpha = 1; for (let i = 0; i < 25; i++) { g.fillStyle = `rgba(30,10,10,${rnd(0.1, 0.3)})`; g.beginPath(); g.ellipse(Math.random() * w, Math.random() * h, rnd(5, 25), rnd(4, 14), 0, 0, 7); g.fill(); } });
  const pts = []; for (let i = 0; i <= 12; i++) { const y = i / 12; pts.push(new THREE.Vector2(0.12 + (1 - y) ** 1.6 * 0.3 + S(y * 40) * 0.008, y * 0.55 - 0.18)); }
  const dress = M(new THREE.LatheGeometry(pts, 48), new THREE.MeshStandardMaterial({ map: dots, roughness: 0.8, side: THREE.DoubleSide }), 0, 0, 0); torso.add(dress); R.dress = dress;
  torso.add(M(CAP(0.12, 0.2), DR, 0, 0.43, 0, 1, 1, 0.8));
  // kraag (ruche)
  const ruff = pivot(torso, 0, 0.62, 0); for (let i = 0; i < 16; i++) { const a = i / 16 * Math.PI * 2; ruff.add(M(SPH(0.06, 12), cloth("#f1ece2", 0.7), C(a) * 0.12, 0, S(a) * 0.12, 1.1, 0.7, 1.1)); }
  // hoofd: groot porseleinen hoofd met geschilderd gezicht en barsten
  const neck = R.neck = pivot(torso, 0, 0.66, 0), head = R.head = pivot(neck, 0, 0.2, 0);
  const face = faceTex((g, w, h) => { g.fillStyle = "#efe6da"; g.fillRect(0, 0, w, h); const cx = w * 0.25, cy = h * 0.52;
    for (const s of [-1, 1]) { g.fillStyle = "rgba(230,120,130,.35)"; g.beginPath(); g.ellipse(cx + s * 70, cy + 40, 40, 24, 0, 0, 7); g.fill();
      g.fillStyle = "#fff"; g.beginPath(); g.ellipse(cx + s * 55, cy - 18, 30, 24, 0, 0, 7); g.fill(); g.fillStyle = "#3f7cc0"; g.beginPath(); g.arc(cx + s * 55, cy - 16, 17, 0, 7); g.fill(); g.fillStyle = "#0a0a12"; g.beginPath(); g.arc(cx + s * 55, cy - 16, 8, 0, 7); g.fill(); g.fillStyle = "#fff"; g.beginPath(); g.arc(cx + s * 50, cy - 22, 4, 0, 7); g.fill();
      g.strokeStyle = "#2a1a1a"; g.lineWidth = 3; for (let k = 0; k < 6; k++) { g.beginPath(); g.moveTo(cx + s * (35 + k * 8), cy - 38); g.lineTo(cx + s * (33 + k * 9), cy - 50); g.stroke(); }
      g.lineWidth = 4; g.beginPath(); g.arc(cx + s * 55, cy - 60, 26, Math.PI * 1.15, Math.PI * 1.85); g.stroke(); }
    g.fillStyle = "#c33"; g.beginPath(); g.arc(cx, cy + 18, 11, 0, 7); g.fill();
    g.strokeStyle = "#a01828"; g.lineWidth = 7; g.lineCap = "round"; g.beginPath(); g.moveTo(cx - 60, cy + 55); g.quadraticCurveTo(cx, cy + 95, cx + 60, cy + 55); g.stroke();
    g.fillStyle = "#2b6cc0"; g.beginPath(); g.moveTo(cx - 55, cy + 8); g.quadraticCurveTo(cx - 60, cy + 30, cx - 55, cy + 40); g.quadraticCurveTo(cx - 50, cy + 30, cx - 55, cy + 8); g.fill();
    g.strokeStyle = "#3a2a22"; g.lineWidth = 2; const crack = (x, y, a, l, d) => { if (d <= 0) return; const x2 = x + C(a) * l, y2 = y + S(a) * l; g.beginPath(); g.moveTo(x, y); g.lineTo(x2, y2); g.stroke(); crack(x2, y2, a + rnd(-0.6, 0.6), l * 0.75, d - 1); if (Math.random() < 0.5) crack(x2, y2, a + rnd(0.6, 1.2), l * 0.5, d - 2); };
    crack(cx + 20, cy - 120, 1.4, 40, 6); crack(cx + 90, cy + 20, 2.4, 30, 5); });
  head.add(M(SPH(0.27, 48), new THREE.MeshPhysicalMaterial({ map: face, roughness: 0.25, clearcoat: 0.9, clearcoatRoughness: 0.12 }), 0, 0, 0, 1, 1.05, 0.98));
  const nose = M(SPH(0.035), new THREE.MeshPhysicalMaterial({ color: "#c22", roughness: 0.2, clearcoat: 1 }), 0, 0.0, 0.27); head.add(nose);
  // haar: rode krullen
  for (let i = 0; i < 26; i++) { const a = rnd(-2.6, 2.6) + Math.PI, y = rnd(-0.1, 0.25); if (Math.abs(a - Math.PI) > 2.2 && y < 0) continue; head.add(M(SPH(rnd(0.07, 0.1), 16), HA, S(a) * 0.25, y, C(a) * 0.22)); }
  for (const s of [-1, 1]) for (let i = 0; i < 4; i++) head.add(M(SPH(0.075, 14), HA, s * (0.26 + i * 0.015), 0.1 - i * 0.09, -0.04));
  // armen en benen (porselein, scharnierend)
  for (const s of [-1, 1]) {
    const sh = R["sh" + s] = pivot(torso, s * 0.14, 0.55, 0); limb(sh, 0.04, 0.22, P);
    const el = R["el" + s] = pivot(sh, 0, -0.28, 0); limb(el, 0.035, 0.2, P); el.add(M(SPH(0.05), P, 0, -0.27, 0));
    const hp = R["hip" + s] = pivot(hips, s * 0.07, -0.12, 0); limb(hp, 0.045, 0.22, stripes);
    const kn = R["kn" + s] = pivot(hp, 0, -0.28, 0); limb(kn, 0.04, 0.2, stripes); kn.add(M(SPH(0.07), plastic("#151010", 0.4), 0, -0.3, 0.03, 0.9, 0.6, 1.4));
  }
  return { root, R, height: 1.45 };
}
function animLola(c, t, st, w) {
  const R = c.R, walk = w.walk + w.sneak, run = w.run, atk = w.attack, idle = w.idle, look = w.look;
  // Lola beweegt schokkerig: de fase springt in stapjes, alsof een poppenspeler aan touwtjes trekt
  const sp = 6 * walk + 11 * run; c.phase += c.dt * sp; const p = Math.floor(c.phase * 3) / 3;
  const jerk = Math.round(noise1(t * 1.7) * 4) / 4;
  R.hips.position.y = 0.62 + Math.abs(S(p)) * 0.04 * (walk + run) + atk * 0.12;
  R.torso.rotation.z = S(p) * 0.1 * (walk + run) + jerk * 0.05 * idle;
  R.torso.rotation.x = 0.3 * run + 0.35 * atk;
  R.neck.rotation.z = (idle + look) * (0.35 * jerk) + walk * 0.3 * S(p * 0.5) + atk * (1.2 + 0.1 * S(t * 25));
  R.neck.rotation.y = look * jerk * 1.2 + atk * 0.2;
  R.neck.rotation.x = -0.15 * idle + 0.1 * look;
  R.dress.rotation.y = S(p) * 0.1;
  for (const s of [-1, 1]) { const ph = p + (s > 0 ? 0 : Math.PI);
    R["hip" + s].rotation.x = -S(ph) * (0.4 * walk + 0.8 * run); R["kn" + s].rotation.x = Math.max(0, C(ph)) * (0.5 * walk + 1 * run);
    R["sh" + s].rotation.x = S(ph) * 0.4 * walk - atk * 2.4 - run * 1.2; R["sh" + s].rotation.z = s * (0.2 + 0.15 * jerk * idle);
    R["el" + s].rotation.x = -0.3 - 0.4 * atk; }
}

/* ======================= TIKKIE (opwindsoldaat) ======================= */
function buildTin() {
  const root = new THREE.Group(), R = {};
  const BL = tin("#2c4f8f"), RD = tin("#9e1b24"), GD = new THREE.MeshStandardMaterial({ color: "#d4a93c", metalness: 1, roughness: 0.25 }), BK = tin("#111", 0.4), WH = tin("#dcd6c8", 0.5);
  const hips = R.hips = pivot(root, 0, 1.0, 0), torso = R.torso = pivot(hips, 0, 0, 0);
  torso.add(M(new THREE.CylinderGeometry(0.24, 0.27, 0.62, 28), BL, 0, 0.34, 0));
  torso.add(M(new THREE.CylinderGeometry(0.275, 0.275, 0.08, 28), WH, 0, 0.06, 0));
  for (const s of [-1, 1]) { const b = M(new THREE.BoxGeometry(0.06, 0.72, 0.03), WH, 0, 0.36, 0.25); b.rotation.z = s * 0.62; torso.add(b); }
  for (let i = 0; i < 4; i++) torso.add(M(SPH(0.025, 10), GD, 0.07, 0.18 + i * 0.12, 0.255));
  for (const s of [-1, 1]) { const ep = M(new THREE.CylinderGeometry(0.11, 0.09, 0.05, 20), GD, s * 0.27, 0.64, 0); torso.add(ep); }
  // opwindsleutel op de rug
  const key = R.key = pivot(torso, 0, 0.4, -0.28); key.rotation.x = Math.PI / 2;
  key.add(M(new THREE.CylinderGeometry(0.025, 0.025, 0.16, 10), GD, 0, 0.08, 0));
  for (const s of [-1, 1]) key.add(M(new THREE.TorusGeometry(0.07, 0.022, 10, 24), GD, s * 0.08, 0.18, 0));
  // hoofd met geschilderd gezicht en berenmuts
  const neck = R.neck = pivot(torso, 0, 0.7, 0), head = R.head = pivot(neck, 0, 0.14, 0);
  const face = canvasTex(1024, 256, (g, w, h) => { g.fillStyle = "#e3b48f"; g.fillRect(0, 0, w, h); const cx = w * 0.75;
    for (const s of [-1, 1]) { g.fillStyle = "#fff"; g.beginPath(); g.ellipse(cx + s * 40, 95, 22, 15, 0, 0, 7); g.fill(); g.fillStyle = "#7a0a0a"; g.beginPath(); g.arc(cx + s * 40, 96, 9, 0, 7); g.fill(); g.fillStyle = "rgba(220,60,60,.5)"; g.beginPath(); g.arc(cx + s * 60, 150, 18, 0, 7); g.fill(); }
    g.fillStyle = "#1a1010"; g.fillRect(cx - 45, 165, 90, 14); g.fillStyle = "#3a2010"; g.beginPath(); g.moveTo(cx - 50, 150); g.quadraticCurveTo(cx, 135, cx + 50, 150); g.lineTo(cx, 158); g.fill();
    for (let i = 0; i < 40; i++) { g.fillStyle = `rgba(120,60,20,${rnd(0.1, 0.4)})`; g.beginPath(); g.arc(Math.random() * w, Math.random() * h, rnd(2, 10), 0, 7); g.fill(); } });
  face.wrapS = THREE.RepeatWrapping; face.offset.x = 0.75;
  head.add(M(new THREE.CylinderGeometry(0.15, 0.16, 0.3, 32), new THREE.MeshStandardMaterial({ map: face, metalness: 0.5, roughness: 0.35 }), 0, 0.02, 0));
  head.add(M(CAP(0.19, 0.32), fur("#0d0c0e", "#000", "#2c2a30", 2), 0, 0.38, 0, 1, 1, 0.95));
  head.add(rot(M(new THREE.TorusGeometry(0.15, 0.012, 8, 24), GD, 0, -0.08, 0.02, 1, 1, 1), "x", 1.2));
  // armen stijf
  for (const s of [-1, 1]) { const sh = R["sh" + s] = pivot(torso, s * 0.31, 0.6, 0); limb(sh, 0.07, 0.5, BL, 0.06); sh.add(M(SPH(0.07), WH, 0, -0.6, 0));
    const hp = R["hip" + s] = pivot(hips, s * 0.12, 0, 0); limb(hp, 0.085, 0.84, BL, 0.075); hp.add(M(new THREE.BoxGeometry(0.02, 0.82, 0.02), RD, s * 0.08, -0.42, 0));
    hp.add(M(new THREE.CylinderGeometry(0.09, 0.1, 0.22, 20), BK, 0, -0.9, 0.0)); hp.add(M(SPH(0.1), BK, 0, -0.99, 0.06, 1, 0.5, 1.5)); }
  return { root, R, height: 2.05 };
}
function animTin(c, t, st, w) {
  const R = c.R, walk = w.walk + w.sneak * 0.6, run = w.run, atk = w.attack, idle = w.idle, look = w.look;
  const sp = 5 * walk + 8.5 * run; c.phase += c.dt * sp;
  // mechanisch: de beweging hapert een beetje (tandwielen)
  const p = c.phase + S(c.phase * 4) * 0.12;
  R.key.rotation.y = t * (2 + 6 * run + 4 * walk);
  R.hips.position.y = 1.0 + Math.abs(S(p)) * 0.05 * (walk + run);
  R.torso.rotation.x = run * 0.15 + atk * 0.25; R.torso.rotation.y = S(p) * 0.06 * (walk + run);
  R.neck.rotation.y = look * (Math.round(S(t * 0.8) * 2) / 2) * 0.9 + (idle * 0.05 * S(t * 3)); R.neck.rotation.x = atk * -0.2;
  R.neck.rotation.z = atk * 0.15 * S(t * 30);
  for (const s of [-1, 1]) { const ph = p + (s > 0 ? 0 : Math.PI);
    R["hip" + s].rotation.x = -S(ph) * (0.55 * walk + 0.8 * run); // stijve benen, geen knie
    R["sh" + s].rotation.x = S(ph) * (0.6 * walk + 0.9 * run) - atk * 1.6 + (idle * 0.03 * S(t * 2));
    R["sh" + s].rotation.z = s * (0.06 + atk * 0.2); }
}

/* ======================= SPRINGVEER ======================= */
function buildVeer() {
  const root = new THREE.Group(), R = {};
  const WOOD = new THREE.MeshStandardMaterial({ map: canvasTex(256, 256, (g, w, h) => { g.fillStyle = "#5a3418"; g.fillRect(0, 0, w, h); for (let i = 0; i < 60; i++) { g.strokeStyle = `rgba(30,15,5,${rnd(0.2, 0.5)})`; g.lineWidth = rnd(1, 3); g.beginPath(); g.moveTo(0, i * 4.3 + rnd(-2, 2)); g.bezierCurveTo(w * 0.3, i * 4.3 + rnd(-5, 5), w * 0.6, i * 4.3 + rnd(-5, 5), w, i * 4.3); g.stroke(); }
    g.fillStyle = "#d4a93c"; for (let i = 0; i < 4; i++) { const x = rnd(40, 216), y = rnd(40, 216); g.beginPath(); for (let k = 0; k < 10; k++) { const r = k % 2 ? 10 : 24, a = k / 10 * Math.PI * 2 - Math.PI / 2; g.lineTo(x + C(a) * r, y + S(a) * r); } g.fill(); } }), roughness: 0.6 });
  const GD = new THREE.MeshStandardMaterial({ color: "#c9a032", metalness: 1, roughness: 0.3 });
  root.add(M(new THREE.BoxGeometry(0.7, 0.62, 0.7), WOOD, 0, 0.31, 0));
  for (const x of [-1, 1]) for (const z of [-1, 1]) root.add(M(new THREE.BoxGeometry(0.06, 0.64, 0.06), GD, x * 0.35, 0.31, z * 0.35));
  const lid = R.lid = pivot(root, 0, 0.62, -0.35); lid.add(M(new THREE.BoxGeometry(0.7, 0.04, 0.7), WOOD, 0, 0, 0.35));
  const crank = R.crank = pivot(root, 0.37, 0.35, 0); crank.add(rot(M(new THREE.CylinderGeometry(0.02, 0.02, 0.1, 8), GD, 0.05, 0, 0), "z", Math.PI / 2));
  crank.add(M(new THREE.BoxGeometry(0.02, 0.16, 0.02), GD, 0.1, -0.08, 0)); crank.add(M(SPH(0.03), plastic("#a01818"), 0.12, -0.16, 0));
  // veer: buis langs een spiraal; wordt per frame herbouwd (in- en uitrekken)
  R.springMat = new THREE.MeshStandardMaterial({ color: "#b8b8c0", metalness: 1, roughness: 0.25 });
  R.spring = null; R.springTop = pivot(root, 0, 0.6, 0);
  const top = R.top = pivot(root, 0, 1.3, 0);
  // narrenkraag en hoofd
  for (let i = 0; i < 8; i++) { const a = i / 8 * Math.PI * 2, cone = M(new THREE.ConeGeometry(0.09, 0.32, 12), cloth(i % 2 ? "#5b1f86" : "#2b0f46", 0.6), C(a) * 0.16, 0.02, S(a) * 0.16); cone.rotation.set(S(a) * 1.3, 0, -C(a) * 1.3); top.add(cone); }
  const head = R.head = pivot(top, 0, 0.24, 0);
  const face = faceTex((g, w, h) => { g.fillStyle = "#efe7da"; g.fillRect(0, 0, w, h); const cx = w * 0.25, cy = h * 0.5;
    for (const s of [-1, 1]) { g.fillStyle = "#3a1650"; g.beginPath(); g.moveTo(cx + s * 50, cy - 90); g.lineTo(cx + s * 80, cy - 30); g.lineTo(cx + s * 50, cy + 30); g.lineTo(cx + s * 20, cy - 30); g.fill(); g.fillStyle = "#f6c94a"; g.beginPath(); g.arc(cx + s * 50, cy - 30, 14, 0, 7); g.fill(); g.fillStyle = "#000"; g.beginPath(); g.ellipse(cx + s * 50, cy - 30, 4, 11, 0, 0, 7); g.fill(); }
    g.fillStyle = "#c22"; g.beginPath(); g.arc(cx, cy + 10, 14, 0, 7); g.fill();
    g.fillStyle = "#2a0608"; g.beginPath(); g.moveTo(cx - 90, cy + 40); g.quadraticCurveTo(cx, cy + 140, cx + 90, cy + 40); g.quadraticCurveTo(cx, cy + 80, cx - 90, cy + 40); g.fill();
    g.fillStyle = "#efe2c0"; for (let i = 0; i < 12; i++) { const x = cx - 75 + i * 13.6; g.beginPath(); g.moveTo(x, cy + 52 + Math.abs(i - 5.5) * -1); g.lineTo(x + 6, cy + 72); g.lineTo(x + 12, cy + 52); g.fill(); }
    g.strokeStyle = "#3a2a22"; g.lineWidth = 2; g.beginPath(); g.moveTo(cx - 30, cy - 110); g.lineTo(cx - 10, cy - 80); g.lineTo(cx - 20, cy - 60); g.stroke(); });
  head.add(M(SPH(0.2, 48), new THREE.MeshPhysicalMaterial({ map: face, roughness: 0.25, clearcoat: 0.9 }), 0, 0, 0));
  // narrenkap met belletjes
  for (const s of [-1, 1]) { const horn = pivot(head, s * 0.1, 0.13, 0); horn.rotation.z = -s * 0.9; horn.add(M(new THREE.ConeGeometry(0.09, 0.4, 16), cloth(s > 0 ? "#5b1f86" : "#2b0f46", 0.6), 0, 0.2, 0)); const bell = M(SPH(0.04, 12), new THREE.MeshStandardMaterial({ color: "#d4a93c", metalness: 1, roughness: 0.2 }), 0, 0.42, 0); horn.add(bell); R["horn" + s] = horn; }
  head.add(M(SPH(0.21, 32, 16), cloth("#3d1460", 0.6), 0, 0.05, -0.03, 1, 0.6, 1));
  return { root, R, height: 1.9 };
}
function animVeer(c, t, st, w) {
  const R = c.R, walk = w.walk + w.sneak, run = w.run, atk = w.attack, idle = w.idle, look = w.look;
  c.phase += c.dt * (4 * walk + 7 * run + 1.5 * idle);
  const p = c.phase;
  // de doos hupt vooruit bij lopen; de veer rekt en duwt
  const hop = Math.max(0, S(p)) * (0.12 * walk + 0.25 * run);
  c.root.position.y = hop;
  let ext = 0.7 + S(t * 2.2) * 0.05 * idle + (1 - Math.abs(S(p))) * 0.15 * (walk + run) + atk * (0.65 + 0.08 * S(t * 25));
  R.crank.rotation.x = t * (1.5 + 6 * idle * 0.3);
  R.lid.rotation.x = -2.2;
  // veer opnieuw opbouwen
  const turns = 9, pts = []; for (let i = 0; i <= turns * 16; i++) { const a = i / 16 * Math.PI * 2, y = i / (turns * 16) * ext; pts.push(new THREE.Vector3(C(a) * 0.09, y, S(a) * 0.09)); }
  if (R.spring) { R.springTop.remove(R.spring); R.spring.geometry.dispose(); }
  R.spring = M(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), turns * 16, 0.016, 6), R.springMat); R.springTop.add(R.spring);
  R.top.position.y = 0.6 + ext; R.top.position.z = atk * 0.25;
  R.top.rotation.z = S(t * 1.7) * 0.25 * idle + S(p) * 0.15 * (walk + run) + noise1(t * 3) * 0.3 * look;
  R.top.rotation.x = atk * 0.5;
  R.head.rotation.y = look * Math.round(noise1(t) * 3) / 3 + S(t * 0.8) * 0.2 * idle;
  for (const s of [-1, 1]) R["horn" + s].rotation.x = S(t * 6 + s) * 0.2 * (1 + 2 * run);
}

/* ======================= KNUF ======================= */
function buildKnuf() {
  const root = new THREE.Group(), R = {}, F = fur("#6b4423", "#3e2511", "#9a6c46", 3), MU = fur("#d9bf96", "#a88560", "#efe0c3", 2);
  const hips = R.hips = pivot(root, 0, 0.75, 0), torso = R.torso = pivot(hips, 0, 0, 0);
  torso.add(M(SPH(0.48), F, 0, 0.35, 0, 1, 1.1, 0.9)); torso.add(M(SPH(0.32), MU, 0, 0.3, 0.2, 1, 1.05, 0.55));
  torso.add(M(new THREE.BoxGeometry(0.16, 0.14, 0.02), cloth("#4f7fa8"), 0.12, 0.28, 0.4));
  torso.add(rot(M(new THREE.TorusGeometry(0.3, 0.07, 12, 32), cloth("#a8291f", 0.7), 0, 0.78, 0, 1, 1, 0.9), "x", Math.PI / 2));
  const neck = R.neck = pivot(torso, 0, 0.85, 0), head = R.head = pivot(neck, 0, 0.26, 0);
  head.add(M(SPH(0.34), F, 0, 0, 0, 1, 0.92, 0.9)); head.add(M(SPH(0.15), MU, 0, -0.08, 0.26, 1.2, 0.85, 0.7));
  head.add(M(SPH(0.05), new THREE.MeshPhysicalMaterial({ color: "#1a1010", clearcoat: 1, roughness: 0.2 }), 0, -0.03, 0.37, 1.3, 0.9, 1));
  head.add(M(SPH(0.05), new THREE.MeshPhysicalMaterial({ color: "#050303", clearcoat: 1, roughness: 0.05 }), -0.12, 0.07, 0.29));
  head.add(rot(M(new THREE.CylinderGeometry(0.055, 0.055, 0.025, 20), plastic("#3577b0", 0.3), 0.12, 0.07, 0.3), "x", Math.PI / 2));
  for (const s of [-1, 1]) { const ear = R["ear" + s] = pivot(head, s * 0.24, 0.24, -0.02); ear.add(M(SPH(0.11), F, 0, 0, 0, 1, 1, 0.5)); ear.add(M(SPH(0.065), MU, 0, 0, 0.04, 1, 1, 0.3));
    const sh = R["sh" + s] = pivot(torso, s * 0.4, 0.55, 0); sh.add(M(CAP(0.12, 0.3), F, 0, -0.2, 0.02)); sh.rotation.z = s * 0.4;
    const hp = R["hip" + s] = pivot(hips, s * 0.22, 0, 0.05); hp.add(M(CAP(0.15, 0.25), F, 0, -0.28, 0.05)); hp.add(M(SPH(0.1), MU, 0, -0.42, 0.14, 1, 1, 0.4)); }
  return { root, R, height: 1.9 };
}
function animKnuf(c, t, st, w) { const R = c.R, walk = w.walk + w.sneak + w.run, idle = w.idle, atk = w.attack, look = w.look; const p = c.phase += c.dt * 4 * walk;
  R.hips.position.y = 0.75 + Math.abs(S(p)) * 0.05 * walk; R.torso.rotation.z = S(p) * 0.1 * walk + S(t * 0.9) * 0.03 * idle; R.torso.scale.set(1, 1 + S(t * 1.5) * 0.015, 1);
  R.neck.rotation.z = S(t * 0.7) * 0.12 * idle + look * 0.3 * S(t * 0.6); R.neck.rotation.y = look * S(t * 0.5) * 0.6;
  for (const s of [-1, 1]) { const ph = p + (s > 0 ? 0 : Math.PI); R["hip" + s].rotation.x = -S(ph) * 0.4 * walk; R["sh" + s].rotation.x = S(ph) * 0.4 * walk - atk * 1.2; R["sh" + s].rotation.z = s * (0.4 + atk * 0.6 + 0.04 * S(t * 1.5)); R["ear" + s].rotation.z = S(t * 2 + s) * 0.05; } }

/* ======================= BOLT ======================= */
function buildBolt() {
  const root = new THREE.Group(), R = {}, TE = tin("#3f9a8b", 0.3), MT = tin("#9aa4ad", 0.3), GD = new THREE.MeshStandardMaterial({ color: "#d4a93c", metalness: 1, roughness: 0.25 });
  const body = R.body = pivot(root, 0, 0.22, 0);
  body.add(M(new THREE.CylinderGeometry(0.22, 0.2, 0.46, 32), TE, 0, 0.23, 0)); body.add(M(new THREE.CylinderGeometry(0.225, 0.225, 0.07, 32), tin("#e7d8b0", 0.4), 0, 0.26, 0));
  const head = R.head = pivot(body, 0, 0.6, 0); head.add(M(new THREE.BoxGeometry(0.36, 0.26, 0.26), MT, 0, 0, 0));
  head.add(M(new THREE.BoxGeometry(0.29, 0.19, 0.02), plastic("#06151a", 0.1), 0, 0, 0.131));
  for (const s of [-1, 1]) { const e = R["eye" + s] = M(SPH(0.04, 16), glow("#8ff3ff", 2.5), s * 0.07, 0.01, 0.14, 1, 1.2, 0.3); head.add(e);
    const wh = R["wh" + s] = pivot(root, s * 0.14, 0.09, 0); wh.add(rot(M(new THREE.CylinderGeometry(0.09, 0.09, 0.06, 20), plastic("#222", 0.6)), "z", Math.PI / 2));
    const arm = R["arm" + s] = pivot(body, s * 0.22, 0.38, 0); limb(arm, 0.022, 0.2, MT); arm.add(M(SPH(0.04), GD, 0, -0.24, 0)); arm.rotation.z = s * 0.3; }
  const ant = R.ant = M(SPH(0.035, 12), glow("#3dff7a", 3), 0, 0.22, 0); head.add(M(new THREE.CylinderGeometry(0.008, 0.008, 0.1, 6), MT, 0, 0.17, 0)); head.add(ant);
  const key = R.key = pivot(body, 0, 0.3, -0.22); key.add(M(new THREE.TorusGeometry(0.05, 0.015, 8, 20), GD, 0, 0, -0.05));
  return { root, R, height: 1.0 };
}
function animBolt(c, t, st, w) { const R = c.R, mv = w.walk + w.run + w.sneak, atk = w.attack, idle = w.idle, look = w.look; c.phase += c.dt * (6 * mv);
  R.body.position.y = 0.22 + Math.abs(S(c.phase * 2)) * 0.02 * mv + S(t * 3) * 0.006; R.body.rotation.x = 0.15 * w.run; R.body.rotation.z = S(c.phase) * 0.05 * mv;
  R.head.rotation.y = look * S(t * 1.2) * 0.8 + idle * S(t * 0.6) * 0.2; R.head.rotation.z = idle * S(t * 1.3) * 0.08 + atk * 0.3 * S(t * 12);
  for (const s of [-1, 1]) { R["wh" + s].rotation.x = c.phase; R["arm" + s].rotation.x = S(c.phase + (s > 0 ? 0 : 3)) * 0.4 * mv - atk * 2.6; R["eye" + s].scale.y = (t % 3.2 < 0.12 ? 0.15 : 1.2); }
  R.key.rotation.z = t * 3; R.ant.material.color.set(atk > 0.5 ? "#ff3030" : "#3dff7a"); R.ant.material.emissive.copy(R.ant.material.color); }

// ---------- register ----------
export const CHARS3D = {
  muis: { naam: "Meneer Muizel", build: buildMuis, anim: animMuis },
  lola: { naam: "Lola Lach", build: buildLola, anim: animLola },
  tin: { naam: "Tikkie", build: buildTin, anim: animTin },
  veer: { naam: "Springveer", build: buildVeer, anim: animVeer },
  knuf: { naam: "Knuf", build: buildKnuf, anim: animKnuf },
  bolt: { naam: "Bolt", build: buildBolt, anim: animBolt }
};
export const ANIMS = ["idle", "look", "walk", "sneak", "run", "attack"];
// maak een personage met vloeiende overgangen tussen animaties
export function makeChar(k) {
  const def = CHARS3D[k], b = def.build();
  const c = { k, root: b.root, R: b.R, height: b.height, phase: 0, dt: 0, state: "idle", w: { idle: 1, look: 0, walk: 0, sneak: 0, run: 0, attack: 0 } };
  c.root.traverse(o => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
  c.update = (t, dt) => { c.dt = dt; for (const a of ANIMS) { const target = c.state === a ? 1 : 0; c.w[a] += (target - c.w[a]) * Math.min(1, dt * 6); } def.anim(c, t, c.state, c.w); };
  return c;
}
