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
function fur(base, dark, light, rep, len = 0.02) { const t = furTex(base, dark, light, rep); const m = new THREE.MeshStandardMaterial({ map: t, bumpMap: bumpFrom(t), bumpScale: 2.5, roughness: 0.95, metalness: 0 }); m.userData.furLen = len; return m; }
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

/* ======================= VACHT: echte haartjes met 'schillen' ======================= */
// elke vachtlaag is een iets opgeblazen kopie van het onderdeel; alleen de haartjes blijven over
let STRANDS = null;
function strands() { if (STRANDS) return STRANDS; const c = document.createElement("canvas"); c.width = c.height = 256; const g = c.getContext("2d"), d = g.createImageData(256, 256);
  for (let i = 0; i < 256 * 256; i++) { const v = Math.pow(Math.random(), 0.7) * 255; d.data[i * 4] = d.data[i * 4 + 1] = d.data[i * 4 + 2] = v; d.data[i * 4 + 3] = 255; } g.putImageData(d, 0, 0);
  STRANDS = new THREE.CanvasTexture(c); STRANDS.wrapS = STRANDS.wrapT = THREE.RepeatWrapping; STRANDS.repeat.set(14, 14); STRANDS.magFilter = THREE.NearestFilter; return STRANDS; }
export function furShells(root, layers = 7) {
  const list = []; root.traverse(o => { if (o.isMesh && o.material.userData && o.material.userData.furLen && !o.userData.shell) list.push(o); });
  for (const m of list) { const L = m.material.userData.furLen;
    for (let i = 1; i <= layers; i++) { const h = i / layers;
      const mat = new THREE.MeshStandardMaterial({ map: m.material.map, color: new THREE.Color().setScalar(0.5 + 0.55 * h), roughness: 1, alphaMap: strands(), alphaTest: 0.15 + h * 0.8, emissive: m.material.emissive, emissiveMap: m.material.emissiveMap, emissiveIntensity: m.material.emissiveIntensity * 0.6 });
      mat.onBeforeCompile = sh => { sh.uniforms.uOff = { value: L * h }; sh.vertexShader = "uniform float uOff;\n" + sh.vertexShader.replace("#include <begin_vertex>", "#include <begin_vertex>\ntransformed += normalize(objectNormal) * uOff;"); };
      mat.customProgramCacheKey = () => "fur";
      const s = new THREE.Mesh(m.geometry, mat); s.userData.shell = true; s.castShadow = false; s.receiveShadow = true; m.add(s); } }
}

/* ======================= MENEER MUIZEL (naar de schets: lang, mager, half blind, gehavend) ======================= */
function buildMuis() {
  const root = new THREE.Group(), R = {};
  const F = fur("#5b5762", "#2f2c35", "#8a8691", 3, 0.025), FB = fur("#d2c9bb", "#9b9284", "#ece5d8", 2, 0.02), STUF = fur("#f3efe6", "#d9d2c4", "#ffffff", 2, 0.03);
  const GL = cloth("#e6dfd0", 0.85), SH = new THREE.MeshPhysicalMaterial({ map: grimeTex("#7d1a16", 1, 25), roughness: 0.4, clearcoat: 0.5 });
  const JOINT = new THREE.MeshStandardMaterial({ map: grimeTex("#8f8a80", 1, 40), roughness: 0.55, metalness: 0.25 });
  const THREAD = plastic("#15100d", 0.8), SCAR = plastic("#3a2a2e", 0.9);
  const stitchX = (parent, x, y, z, s = 0.03, rz = 0) => { for (const a of [0.78, -0.78]) { const st = M(new THREE.CylinderGeometry(0.004, 0.004, s * 1.6, 5), THREAD, x, y, z); st.rotation.z = a + rz; parent.add(st); } };
  const hips = R.hips = pivot(root, 0, 1.22, 0);
  hips.add(M(SPH(0.15), F, 0, 0.02, 0, 1.3, 0.75, 0.9));
  // lijf: lang en smal
  const torso = R.torso = pivot(hips, 0, 0, 0);
  torso.add(M(CAP(0.19, 0.55), F, 0, 0.38, 0, 1, 1, 0.75));
  torso.add(M(SPH(0.14), FB, 0, 0.36, 0.09, 1, 1.6, 0.45));
  // gestikte wond schuin over de borst (zoals in de schets: rij kruissteken)
  const scar = M(new THREE.CylinderGeometry(0.008, 0.008, 0.42, 6), SCAR, -0.01, 0.42, 0.155); scar.rotation.z = 0.75; scar.rotation.x = -0.12; torso.add(scar);
  for (let i = 0; i < 7; i++) stitchX(torso, -0.14 + i * 0.046, 0.28 + i * 0.042, 0.158 - Math.abs(i - 3) * 0.006, 0.028, 0.75);
  // een tweede scheur waar vulling uitpuilt
  torso.add(M(SPH(0.05), plastic("#1a1214", 0.9), 0.1, 0.18, 0.13, 1.2, 0.7, 0.3));
  for (let i = 0; i < 5; i++) torso.add(M(SPH(0.026, 12), STUF, 0.1 + rnd(-0.03, 0.03), 0.18 + rnd(-0.02, 0.02), 0.145 + rnd(0, 0.02)));
  // hoofd
  const neck = R.neck = pivot(torso, 0, 0.76, 0); neck.add(M(SPH(0.06), JOINT));
  const head = R.head = pivot(neck, 0, 0.2, 0);
  head.add(M(SPH(0.27), F, 0, 0, 0, 1, 0.95, 0.9));
  head.add(M(SPH(0.14), FB, 0, -0.07, 0.17, 1.25, 0.72, 0.85));
  head.add(M(SPH(0.04), new THREE.MeshPhysicalMaterial({ color: "#c45d72", roughness: 0.25, clearcoat: 1 }), 0, -0.02, 0.29, 1.2, 0.85, 1));
  // oren: groot en rond; het rechteroor is gescheurd en de vulling puilt eruit
  for (const s of [-1, 1]) { const ear = pivot(head, s * 0.2, 0.2, -0.02); ear.rotation.z = -s * 0.3; R["ear" + s] = ear;
    if (s < 0) { ear.add(M(SPH(0.17), F, 0, 0.12, 0, 1, 1, 0.22)); ear.add(M(SPH(0.12), plastic("#b9707e", 0.7), 0, 0.12, 0.03, 1, 1, 0.12)); }
    else { // gescheurd: halve oorschelp met een hap eruit en vulling
      ear.add(M(new THREE.SphereGeometry(0.17, 32, 24, 0, Math.PI * 1.25), F, 0, 0.12, 0, 1, 1, 0.22)); ear.add(M(new THREE.SphereGeometry(0.12, 24, 18, 0, Math.PI * 1.25), plastic("#b9707e", 0.7), 0, 0.12, 0.03, 1, 1, 0.12));
      for (let i = 0; i < 9; i++) ear.add(M(SPH(rnd(0.025, 0.045), 12), STUF, rnd(-0.12, -0.02), 0.16 + rnd(-0.06, 0.1), rnd(-0.03, 0.04)));
      stitchX(ear, 0.02, 0.0, 0.04, 0.025); } }
  // ogen: links gloeiend rood, rechts dichtgenaaid met een kruis (half blind)
  head.add(M(SPH(0.07), new THREE.MeshPhysicalMaterial({ color: "#0b0809", roughness: 0.08, clearcoat: 1 }), -0.1, 0.06, 0.21, 1, 1.1, 0.6));
  const pup = R.pup = M(SPH(0.024, 12), glow("#ff2a1a", 4), -0.1, 0.06, 0.255); head.add(pup);
  head.add(M(new THREE.CylinderGeometry(0.06, 0.06, 0.02, 24), cloth("#2b2620", 0.9), 0.1, 0.06, 0.225, 1, 1, 1)).children; 
  head.children[head.children.length - 1].rotation.x = Math.PI / 2;
  stitchX(head, 0.1, 0.06, 0.24, 0.06); stitchX(head, 0.1, 0.06, 0.241, 0.06, 0.15);
  // naad over het gezicht, van het blinde oog naar het voorhoofd
  for (let i = 0; i < 5; i++) { const st = M(new THREE.CylinderGeometry(0.004, 0.004, 0.035, 5), THREAD, 0.12 + i * 0.012, 0.11 + i * 0.03, 0.2 - i * 0.025); st.rotation.z = Math.PI / 2 - 0.3; head.add(st); }
  const brow = M(new THREE.BoxGeometry(0.11, 0.02, 0.03), plastic("#1d1a1f", 0.8), -0.1, 0.15, 0.22); brow.rotation.z = -0.35; head.add(brow); R.brow = brow;
  for (const s of [-1, 1]) for (let i = 0; i < 3; i++) { const w = M(new THREE.CylinderGeometry(0.0025, 0.0025, 0.3, 4), plastic("#111"), s * 0.22, -0.05 - i * 0.022, 0.21); w.rotation.z = Math.PI / 2 + s * (0.12 - i * 0.13); head.add(w); }
  // bek met rafelige tanden
  const mouthIn = plastic("#2a070b", 0.9), TT = new THREE.MeshPhysicalMaterial({ map: grimeTex("#e2d6b0", 1, 30), roughness: 0.45, clearcoat: 0.4 });
  head.add(M(SPH(0.12, 24), mouthIn, 0, -0.14, 0.17, 1.2, 0.45, 0.6)); teethRow(head, 10, 0.22, -0.115, 0.24, 0.055, true, TT);
  const jaw = R.jaw = pivot(head, 0, -0.15, 0.15); jaw.add(M(SPH(0.11, 24), FB, 0, -0.04, 0.04, 1.05, 0.4, 0.75)); teethRow(jaw, 8, 0.18, 0.0, 0.09, 0.045, false, TT);
  // armen: lang, met zichtbare kogelgewrichten (schouder, elleboog, pols), pluizige manchet en handschoen
  for (const s of [-1, 1]) {
    const sh = R["sh" + s] = pivot(torso, s * 0.22, 0.68, 0); sh.add(M(SPH(0.075), JOINT)); limb(sh, 0.05, 0.5, F);
    const el = R["el" + s] = pivot(sh, 0, -0.62, 0); el.add(M(SPH(0.06), JOINT)); limb(el, 0.045, 0.46, F);
    const wr = R["wr" + s] = pivot(el, 0, -0.58, 0);
    wr.add(M(new THREE.TorusGeometry(0.06, 0.035, 12, 24), STUF, 0, 0.03, 0)).children; wr.children[wr.children.length - 1].rotation.x = Math.PI / 2;
    wr.add(M(SPH(0.04), JOINT, 0, 0, 0));
    wr.add(M(SPH(0.085), GL, 0, -0.07, 0, 1, 0.9, 0.62));
    for (let f = 0; f < 4; f++) { const fp = pivot(wr, (f - 1.5) * 0.04, -0.14, 0.008); fp.rotation.x = 0.25; const L = 0.075 + (f === 1 || f === 2 ? 0.02 : 0); limb(fp, 0.02, L, GL); fp.add(rot(M(new THREE.ConeGeometry(0.009, 0.035, 6), TT, 0, -L - 0.035, 0.005), "x", Math.PI)); R["f" + s + f] = fp; }
    const th = pivot(wr, -s * 0.065, -0.07, 0.03); th.rotation.z = s * 0.8; limb(th, 0.022, 0.055, GL);
  }
  // benen: lang en dun met kogelgewrichten, kleine schoenen
  for (const s of [-1, 1]) {
    const hp = R["hip" + s] = pivot(hips, s * 0.11, 0, 0); hp.add(M(SPH(0.07), JOINT)); limb(hp, 0.06, 0.46, F);
    const kn = R["kn" + s] = pivot(hp, 0, -0.58, 0); kn.add(M(SPH(0.065), JOINT)); limb(kn, 0.052, 0.44, F);
    const an = R["an" + s] = pivot(kn, 0, -0.56, 0); an.add(M(SPH(0.045), JOINT));
    an.add(M(SPH(0.11), SH, 0, -0.05, 0.05, 0.9, 0.6, 1.4)); an.add(M(new THREE.CylinderGeometry(0.11, 0.11, 0.025, 24), plastic("#1b1210", 0.9), 0, -0.1, 0.05, 0.9, 1, 1.4));
  }
  // linkerbeen beschadigd: verband
  for (let i = 0; i < 4; i++) { const b = M(new THREE.TorusGeometry(0.058, 0.012, 6, 20), cloth("#d8cfb8", 0.9), 0, -0.12 - i * 0.05, 0); b.rotation.x = Math.PI / 2 + rnd(-0.2, 0.2); R["kn-1"].add(b); }
  return { root, R, height: 2.5 };
}
function animMuis(c, t, st, w) {
  const R = c.R, walk = w.walk, run = w.run, atk = w.attack, idle = w.idle, sneak = w.sneak, look = w.look;
  // mank lopen: het linkerbeen is gewond, dus de pas is ongelijk (kort-lang) en hij zakt erop door
  const sp = 4.6 * walk + 7.5 * run + 3 * sneak; c.phase += c.dt * sp;
  const p = c.phase + 0.45 * S(c.phase), mv = walk + run + sneak;
  const onBad = Math.max(0, S(p + Math.PI)); // fase waarin het gewonde been draagt
  R.hips.position.y = 1.22 - sneak * 0.14 - run * 0.05 - onBad * 0.07 * mv + Math.abs(S(p)) * 0.03 * mv + S(t * 1.6) * 0.008 * idle;
  R.hips.rotation.z = -onBad * 0.12 * mv + 0.05 * idle;
  R.torso.rotation.x = 0.08 * walk + 0.35 * run + 0.45 * sneak + 0.45 * atk + S(t * 1.6) * 0.015 + 0.05 * idle;
  R.torso.rotation.z = onBad * 0.1 * mv - 0.04 * idle;
  R.torso.rotation.y = S(p) * 0.1 * mv;
  // hoofd: scheef, met schokken; het blinde oog naar je toe draaien om je te zien
  const tw = look * (Math.round(noise1(t * 0.7) * 3) / 3) * 0.8;
  R.neck.rotation.y = tw - 0.25 * idle + S(p) * -0.08 * mv;
  R.neck.rotation.z = 0.28 * idle + look * 0.3 * S(t * 0.9) + atk * 0.3 + (noise1(t * 9) > 0.85 ? 0.15 : 0);
  R.neck.rotation.x = -0.1 * run - 0.4 * sneak - 0.3 * atk + idle * 0.1;
  R.jaw.rotation.x = 0.08 + atk * (0.7 + 0.15 * S(t * 30)) + run * 0.25 + 0.05 * S(t * 2) * idle;
  R["ear1"].rotation.x = S(t * 5) * 0.06 + S(p * 2) * 0.15 * mv; R["ear-1"].rotation.x = S(p * 2 + 1) * 0.1 * mv;
  for (const s of [-1, 1]) {
    const ph = p + (s > 0 ? 0 : Math.PI), bad = s < 0;
    R["hip" + s].rotation.x = -S(ph) * (bad ? 0.3 : 0.5) * (walk + run * 1.4) - 0.5 * sneak;
    R["kn" + s].rotation.x = (bad ? 0.12 : Math.max(0, C(ph)) * (0.8 * walk + 1.3 * run + 0.6 * sneak)) + 0.6 * sneak;
    R["an" + s].rotation.x = -Math.max(0, C(ph)) * 0.25 * mv - (bad ? 0.25 * mv : 0);
    // linkerarm hangt slap (bungelt na), rechterarm grijpt
    const dangle = s < 0 ? S(p - 0.6) * 0.35 * mv + S(t * 1.3) * 0.05 : 0;
    R["sh" + s].rotation.x = (s > 0 ? S(ph) * (0.35 * walk + 0.9 * run) : dangle) - atk * (s > 0 ? 1.8 : 1.1) - sneak * 0.6;
    R["sh" + s].rotation.z = s * (0.06 + 0.04 * S(t * 1.6)) + s * atk * 0.2 + (s < 0 ? -0.05 : 0);
    R["el" + s].rotation.x = -(0.12 + 0.3 * run + 0.4 * sneak + (s > 0 ? 0.25 : 0.05) * atk + Math.max(0, S(ph)) * 0.25 * walk);
    for (let f = 0; f < 4; f++) R["f" + s + f].rotation.x = 0.25 + atk * (0.9 + 0.3 * S(t * 15 + f)) + idle * 0.2 * Math.max(0, S(t * 1.1 + f * 0.4));
  }
  R.pup.material.emissiveIntensity = 3 + 2 * atk + S(t * 7) * 0.5;
}

/* ======================= BURNERD (naar de schets): verbrand, kruipt, staart met een hand ======================= */
function emberTex() { return canvasTex(256, 256, (g, w, h) => { g.fillStyle = "#000"; g.fillRect(0, 0, w, h); g.strokeStyle = "#ff7a1a"; g.lineCap = "round";
  for (let k = 0; k < 14; k++) { let x = Math.random() * w, y = Math.random() * h; g.lineWidth = rnd(1, 3); g.beginPath(); g.moveTo(x, y); for (let i = 0; i < 6; i++) { x += rnd(-18, 18); y += rnd(-18, 18); g.lineTo(x, y); } g.stroke(); }
  for (let i = 0; i < 40; i++) { g.fillStyle = `rgba(255,${rnd(60, 160)},20,${rnd(0.3, 1)})`; g.beginPath(); g.arc(Math.random() * w, Math.random() * h, rnd(1, 3), 0, 7); g.fill(); } }, 2); }
function burntFur() { const t = canvasTex(256, 256, (g, w, h) => { g.fillStyle = "#4e3f36"; g.fillRect(0, 0, w, h);
    for (let i = 0; i < 9000; i++) { const x = Math.random() * w, y = Math.random() * h; g.strokeStyle = Math.random() < 0.5 ? "#2b211c" : "#6f5b4d"; g.globalAlpha = rnd(0.3, 0.7); g.lineWidth = rnd(0.6, 1.3); g.beginPath(); g.moveTo(x, y); g.lineTo(x + rnd(-2, 2), y + rnd(3, 8)); g.stroke(); }
    g.globalAlpha = 1; for (let i = 0; i < 12; i++) { const gr = g.createRadialGradient(0, 0, 0, 0, 0, 1); const x = Math.random() * w, y = Math.random() * h, r = rnd(15, 45); g.save(); g.translate(x, y); g.scale(r, r * rnd(0.5, 1)); gr.addColorStop(0, "rgba(8,6,5,.95)"); gr.addColorStop(0.7, "rgba(20,14,10,.6)"); gr.addColorStop(1, "rgba(20,14,10,0)"); g.fillStyle = gr; g.beginPath(); g.arc(0, 0, 1, 0, 7); g.fill(); g.restore(); } }, 3);
  const m = new THREE.MeshStandardMaterial({ map: t, bumpMap: bumpFrom(t), bumpScale: 2.5, roughness: 0.97, emissive: new THREE.Color("#ff5a10"), emissiveMap: emberTex(), emissiveIntensity: 1.6 }); m.userData.furLen = 0.022; return m; }
function buildBurnerd() {
  const root = new THREE.Group(), R = {};
  const F = burntFur(), FL = fur("#6b594c", "#3a2d25", "#9a8572", 2, 0.045), JOINT = new THREE.MeshStandardMaterial({ map: grimeTex("#3a3330", 1, 40), roughness: 0.6, metalness: 0.3 });
  const GL = cloth("#ddd3bf", 0.85), GD = new THREE.MeshStandardMaterial({ color: "#c9a032", metalness: 1, roughness: 0.3 }), TT = new THREE.MeshPhysicalMaterial({ map: grimeTex("#d8cba5", 1, 30), roughness: 0.45, clearcoat: 0.4 });
  const hips = R.hips = pivot(root, 0, 1.1, 0); hips.add(M(SPH(0.17), F, 0, 0, 0, 1.2, 0.8, 0.95));
  const torso = R.torso = pivot(hips, 0, 0, 0);
  torso.add(M(CAP(0.21, 0.5), F, 0, 0.38, 0, 1.05, 1, 0.78));
  // schroeiplekken waar Muizel hem raakte: klauwsporen
  for (let i = 0; i < 3; i++) { const sc = M(new THREE.BoxGeometry(0.012, 0.22, 0.01), plastic("#120a07", 0.9), -0.05 + i * 0.05, 0.42, 0.165); sc.rotation.z = 0.5; torso.add(sc); }
  // zon-broche aan de kraag
  const br = pivot(torso, 0, 0.66, 0.15); br.add(M(SPH(0.035), GD)); for (let i = 0; i < 10; i++) { const a = i / 10 * Math.PI * 2; br.add(rot(M(new THREE.ConeGeometry(0.012, 0.05, 6), GD, C(a) * 0.045, S(a) * 0.045, 0), "z", a - Math.PI / 2)); }
  // hoofd: lange snuit, scheve hoge hoed met brandgat
  const neck = R.neck = pivot(torso, 0, 0.76, 0); neck.add(M(SPH(0.07), JOINT));
  const head = R.head = pivot(neck, 0, 0.17, 0);
  head.add(M(SPH(0.2), F, 0, 0, 0, 1, 0.9, 1));
  const snout = M(SPH(0.12), F, 0, -0.05, 0.22, 0.85, 0.7, 1.7); head.add(snout);
  head.add(M(SPH(0.035), new THREE.MeshPhysicalMaterial({ color: "#1a0d0d", clearcoat: 1, roughness: 0.2 }), 0, -0.02, 0.42));
  for (const s of [-1, 1]) { head.add(M(SPH(0.055), new THREE.MeshPhysicalMaterial({ color: "#efe9da", roughness: 0.2, clearcoat: 1 }), s * 0.085, 0.06, 0.15, 1, 1.15, 0.6));
    const pp = M(SPH(0.024, 12), glow(s < 0 ? "#ffb020" : "#ff6a10", 3), s * 0.085, 0.055, 0.183); head.add(pp); R["pup" + s] = pp;
    for (let i = 0; i < 3; i++) { const wk = M(new THREE.CylinderGeometry(0.0025, 0.0025, 0.26, 4), plastic("#111"), s * 0.12, -0.05 - i * 0.018, 0.33); wk.rotation.z = Math.PI / 2 + s * (0.15 - i * 0.12); head.add(wk); }
    const ear = M(new THREE.ConeGeometry(0.06, 0.14, 12), F, s * 0.13, 0.17, -0.02); ear.rotation.z = -s * 0.5; head.add(ear); }
  const jaw = R.jaw = pivot(head, 0, -0.1, 0.15); jaw.add(M(SPH(0.09), F, 0, -0.02, 0.12, 0.75, 0.35, 1.6)); teethRow(jaw, 7, 0.12, 0.0, 0.2, 0.035, false, TT);
  teethRow(head, 8, 0.13, -0.09, 0.33, 0.04, true, TT);
  const hat = R.hat = pivot(head, 0.03, 0.17, -0.02); hat.rotation.z = -0.25; hat.rotation.x = -0.1;
  const HM = new THREE.MeshStandardMaterial({ map: grimeTex("#121012", 1, 50), roughness: 0.75 });
  hat.add(M(new THREE.CylinderGeometry(0.24, 0.24, 0.02, 32), HM)); hat.add(M(new THREE.CylinderGeometry(0.14, 0.15, 0.3, 28), HM, 0, 0.16, 0)); hat.add(M(new THREE.CylinderGeometry(0.152, 0.152, 0.05, 28), cloth("#6e1410", 0.7), 0, 0.04, 0));
  hat.add(M(SPH(0.04), glow("#ff6a10", 1.5), 0.1, 0.2, 0.09, 1, 1, 0.3));
  // armen met kogelgewrichten en klauwhanden
  for (const s of [-1, 1]) {
    const sh = R["sh" + s] = pivot(torso, s * 0.24, 0.66, 0); sh.add(M(SPH(0.08), JOINT)); limb(sh, 0.055, 0.46, F);
    const el = R["el" + s] = pivot(sh, 0, -0.58, 0); el.add(M(SPH(0.06), JOINT)); limb(el, 0.05, 0.44, F);
    const wr = R["wr" + s] = pivot(el, 0, -0.56, 0); wr.add(M(SPH(0.075), F, 0, -0.05, 0, 1, 0.8, 0.7));
    for (let f = 0; f < 4; f++) { const fp = pivot(wr, (f - 1.5) * 0.035, -0.1, 0.01); fp.rotation.x = 0.4; limb(fp, 0.016, 0.06, F); fp.add(rot(M(new THREE.ConeGeometry(0.01, 0.06, 6), TT, 0, -0.1, 0.01), "x", Math.PI + 0.3)); R["c" + s + f] = fp; }
  }
  // benen met pluizige 'wolken' vacht onderaan (zoals in de schets)
  for (const s of [-1, 1]) {
    const hp = R["hip" + s] = pivot(hips, s * 0.12, 0, 0); hp.add(M(SPH(0.075), JOINT)); limb(hp, 0.065, 0.42, F);
    const kn = R["kn" + s] = pivot(hp, 0, -0.55, 0); kn.add(M(SPH(0.065), JOINT)); limb(kn, 0.058, 0.4, F);
    for (let i = 0; i < 7; i++) kn.add(M(SPH(rnd(0.07, 0.1), 16), FL, rnd(-0.05, 0.05), -0.25 - i * 0.04, rnd(-0.04, 0.05)));
    const an = R["an" + s] = pivot(kn, 0, -0.55, 0); an.add(M(SPH(0.09), F, 0, -0.03, 0.05, 0.9, 0.6, 1.4));
  }
  // staart: ketting van stukjes die in een boog over de rug krult, met een hand aan het eind
  let seg = pivot(hips, 0, 0.02, -0.15); R.tail = [];
  for (let i = 0; i < 16; i++) { const r = 0.055 - i * 0.0022; seg.add(M(CAP(r, 0.07, 12), F, 0, 0.06, 0)); R.tail.push(seg); seg = pivot(seg, 0, 0.11, 0); }
  // de hand (zoals op het app-icoon): vieze handschoen met klauwen
  const hand = R.thand = pivot(seg, 0, 0.02, 0); hand.add(M(new THREE.TorusGeometry(0.06, 0.03, 10, 20), cloth("#6e1410", 0.7), 0, -0.01, 0, 1, 1, 1)).children; hand.children[hand.children.length - 1].rotation.x = Math.PI / 2;
  hand.add(M(SPH(0.1), GL, 0, 0.09, 0, 1.05, 1, 0.6));
  for (let f = 0; f < 4; f++) { const fp = pivot(hand, (f - 1.5) * 0.045, 0.17, 0); fp.rotation.x = -0.2; const L = 0.09 + (f === 1 || f === 2 ? 0.025 : 0);
    const fm = M(CAP(0.023, L, 12), GL, 0, L / 2 + 0.02, 0); fp.add(fm); fp.add(rot(M(new THREE.ConeGeometry(0.012, 0.07, 6), TT, 0, L + 0.075, 0.01), "x", 0.2)); R["h" + f] = fp; }
  const th = pivot(hand, -0.1, 0.08, 0.03); th.rotation.z = 0.9; th.add(M(CAP(0.025, 0.06, 10), GL, 0, 0.05, 0));
  // rook die van hem afkringelt
  const smokeT = canvasTex(64, 64, (g) => { const gr = g.createRadialGradient(32, 32, 0, 32, 32, 32); gr.addColorStop(0, "rgba(120,110,105,.55)"); gr.addColorStop(1, "rgba(60,55,50,0)"); g.fillStyle = gr; g.fillRect(0, 0, 64, 64); });
  R.smoke = []; for (let i = 0; i < 14; i++) { const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: smokeT, transparent: true, depthWrite: false, opacity: 0.5 })); sp.userData.t = Math.random(); torso.add(sp); R.smoke.push(sp); }
  return { root, R, height: 1.7, labels: { idle: "😮‍💨 Liggen", look: "👀 Rondkijken", walk: "🦎 Kruipen", sneak: "🐍 Buikkruipen", run: "🏃 Snel kruipen", attack: "😱 Uitval" } };
}
// twee-botten-IK in het zijaanzicht (y omhoog, z naar voren). Een ledemaat hangt standaard langs -y;
// draaiing om x met hoek φ geeft richting (y,z) = (-cos φ, -sin φ). bendBack: gewricht wijst naar achteren (ellebogen) of naar voren (knieën).
function ik2(sy, sz, ty, tz, L1, L2, bendBack) {
  let dy = ty - sy, dz = tz - sz, D = Math.hypot(dy, dz); const Dm = Math.min(L1 + L2 - 1e-3, Math.max(Math.abs(L1 - L2) + 1e-3, D)); if (D > 1e-6) { dy *= Dm / D; dz *= Dm / D; } D = Dm;
  const a = Math.atan2(-dz, -dy), a1 = Math.acos(Math.max(-1, Math.min(1, (L1 * L1 + D * D - L2 * L2) / (2 * L1 * D))));
  const f1 = bendBack ? a + a1 : a - a1, ey = sy - Math.cos(f1) * L1, ez = sz - Math.sin(f1) * L1, f2 = Math.atan2(-(sz + dz - ez), -(sy + dy - ey));
  return [f1, f2];
}
// voetstap-cyclus: op de grond schuift het steunpunt naar achteren, daarna tilt het en zwaait naar voren
function stepCycle(u, a, lift) { u -= Math.floor(u); if (u < 0.62) return [0, a - 2 * a * u / 0.62]; const s = (u - 0.62) / 0.38; return [lift * Math.sin(Math.PI * s), -a + 2 * a * (s * s * (3 - 2 * s))]; }
function animBurnerd(c, t, st, w) {
  const R = c.R, W = w, mix = (o) => W.idle * o.idle + W.look * o.look + W.walk * o.walk + W.sneak * o.sneak + W.run * o.run + W.attack * o.attack;
  // houding per animatie; tussen animaties mengen we de getallen, zo blijft alles vloeiend
  const H = mix({ idle: 0.36, look: 0.5, walk: 0.52, sneak: 0.3, run: 0.56, attack: 0.55 });
  const P = mix({ idle: 1.47, look: 1.3, walk: 1.33, sneak: 1.53, run: 1.27, attack: 1.2 });
  const stride = mix({ idle: 0, look: 0, walk: 0.17, sneak: 0.24, run: 0.27, attack: 0 });
  const lift = mix({ idle: 0, look: 0, walk: 0.1, sneak: 0.03, run: 0.16, attack: 0 });
  const rate = mix({ idle: 0, look: 0, walk: 0.55, sneak: 0.32, run: 1.15, attack: 0 });
  const reach = mix({ idle: 0.05, look: 0.12, walk: 0.18, sneak: 0.42, run: 0.2, attack: 0.25 });
  const headUp = mix({ idle: 0.05, look: 0.55, walk: 0.25, sneak: 0.1, run: 0.1, attack: 0.7 });
  const spread = mix({ idle: 0.35, look: 0.25, walk: 0.22, sneak: 0.45, run: 0.2, attack: 0.3 });
  c.cyc = (c.cyc || 0) + c.dt * rate; const u = c.cyc;
  // uitval: hij spant zich, schiet naar voren en klauwt, en trekt terug (cyclus van 1.8 s)
  const ap = (t % 1.8) / 1.8, lunge = W.attack * (ap < 0.35 ? -0.12 * (ap / 0.35) : ap < 0.55 ? -0.12 + 0.62 * ((ap - 0.35) / 0.2) : 0.5 * (1 - (ap - 0.55) / 0.45));
  const breath = Math.sin(t * (W.idle > 0.5 ? 2.6 : 1.8));
  // lijf
  const bob = Math.abs(Math.sin(u * Math.PI * 2)) * 0.035 * (W.walk + W.run * 1.6) + breath * 0.012 * (W.idle + W.look);
  c.root.position.z = lunge;
  R.hips.position.y = H + bob + Math.max(0, lunge) * 0.15;
  R.hips.rotation.z = Math.sin(u * Math.PI * 2) * 0.07 * (W.walk + W.run + W.sneak);
  R.hips.rotation.y = Math.sin(u * Math.PI * 2) * 0.1 * (W.walk + W.run);
  const Pt = P - Math.max(0, lunge) * 0.4 + breath * 0.015;
  R.torso.rotation.x = Pt; R.torso.rotation.z = -Math.sin(u * Math.PI * 2) * 0.09 * (W.walk + W.run + W.sneak * 1.4);
  R.torso.scale.set(1 + breath * 0.02 * W.idle, 1, 1 + breath * 0.03 * W.idle);
  // hoofd kijkt vooruit; bij rondkijken schokkerig opzij
  const snap = Math.round(noise1(t * 0.8) * 3) / 3;
  R.neck.rotation.x = -Pt + 0.25 - headUp * 0.55 + Math.sin(u * Math.PI * 4) * 0.05 * (W.walk + W.run);
  R.neck.rotation.y = W.look * snap * 0.9 + Math.sin(u * Math.PI * 2) * 0.18 * (W.walk + W.run) + W.idle * Math.sin(t * 0.4) * 0.2;
  R.neck.rotation.z = W.look * snap * 0.3 + 0.25 * W.idle;
  R.jaw.rotation.x = 0.1 + W.attack * (ap > 0.35 && ap < 0.75 ? 0.7 : 0.25) + 0.25 * W.run + 0.12 * W.idle * Math.max(0, breath);
  R.hat.rotation.z = -0.25 + Math.sin(u * Math.PI * 4) * 0.05 * (W.walk + W.run);
  // armen: echte handen-op-de-grond met IK. Kruislings met de benen (links-voor met rechts-achter)
  const shy = 0.66, sY = R.hips.position.y + Math.cos(Pt) * shy, sZ = Math.sin(Pt) * shy;
  for (const s of [-1, 1]) {
    const phase = u + (s > 0 ? 0 : 0.5);
    let [ly, lz] = stepCycle(phase, stride, lift);
    if (W.attack > 0.01) { const grab = ap > 0.35 && ap < 0.75 ? Math.sin((ap - 0.35) / 0.4 * Math.PI) : 0; ly += W.attack * grab * (0.55 + 0.1 * s); lz += W.attack * grab * 0.35; }
    if (W.idle > 0.01) ly += W.idle * (s > 0 && (t % 5) > 4.2 ? 0.08 * Math.sin(((t % 5) - 4.2) / 0.8 * Math.PI) : 0); // af en toe een klauw die tikt
    const [f1, f2] = ik2(sY, sZ, 0.09 + ly, sZ + reach + lz, 0.58, 0.56, true);
    R["sh" + s].rotation.x = f1 - Pt; R["el" + s].rotation.x = f2 - f1;
    R["sh" + s].rotation.z = s * spread;
    R["wr" + s].rotation.x = -Math.PI / 2 - f2 + 0.25 + ly * 2; // hand plat op de vloer
    for (let f = 0; f < 4; f++) R["c" + s + f].rotation.x = 0.5 + 0.4 * (ly > 0.02 ? 1 : 0) + W.attack * 0.5 + W.idle * 0.15 * Math.max(0, Math.sin(t * 1.3 + f));
    R["pup" + s].material.emissiveIntensity = 2.5 + 2.5 * W.attack + noise1(t * 4 + s) * 0.8;
  }
  // benen: rechterbeen duwt op de knie, linkerbeen is kapot en sleept slap achter hem aan
  const hY = R.hips.position.y;
  { const [ly, lz] = stepCycle(u + 0.5, stride * 0.8, lift * 0.7);
    const kneeZ = 0.05 + lz - 0.1 * W.sneak, kneeY = 0.07 + ly;
    // dij naar de knie, scheenbeen ligt plat naar achteren
    const dz = kneeZ, dy = kneeY - hY, f1 = Math.atan2(-dz, -dy);
    R["hip1"].rotation.x = f1; R["hip1"].rotation.z = 0.12 + 0.25 * W.sneak; R["kn1"].rotation.x = Math.PI / 2 - f1 + 0.1 + ly * 1.5; }
  { const drag = Math.sin(u * Math.PI * 2) * 0.03, [f1, f2] = ik2(hY, 0, 0.11, -0.7 - 0.12 * W.sneak + drag, 0.55, 0.55, false);
    R["hip-1"].rotation.x = f1; R["hip-1"].rotation.z = -0.18 - 0.1 * W.sneak + Math.sin(t * 0.9) * 0.02; R["kn-1"].rotation.x = f2 - f1; R["an-1"].rotation.x = 0.6; }
  R["an1"].rotation.x = 0.4;
  // staart: krult over de rug; de hand grijpt in de lucht, en slaat toe bij de uitval
  const n = R.tail.length, strike = W.attack * (ap > 0.3 && ap < 0.7 ? Math.sin((ap - 0.3) / 0.4 * Math.PI) : 0);
  R.tail.forEach((sg, i) => { sg.rotation.x = (i === 0 ? -2.15 - Pt * 0.15 + strike * 0.5 : 0.16 + 0.05 * Math.sin(t * 1.5 - i * 0.4) + strike * 0.05);
    sg.rotation.z = Math.sin(t * 1.3 - i * 0.35) * 0.07 * (1 + W.walk + W.run) + Math.sin(u * Math.PI * 2 - i * 0.3) * 0.05 * (W.walk + W.run); });
  const grab = Math.max(0, Math.sin(t * 1.7)) * 0.6 * (1 - W.attack) + W.attack * (0.3 + 0.7 * strike);
  for (let f = 0; f < 4; f++) R["h" + f].rotation.x = -0.2 - grab * (1.1 + f * 0.05);
  c.root.traverse(o => { if (o.isMesh && o.material.emissiveMap && !o.userData.shell) o.material.emissiveIntensity = 1.2 + 0.6 * noise1(t * 2.5) + W.attack; });
  for (const sp of R.smoke) { sp.userData.t += c.dt * 0.35; if (sp.userData.t > 1) { sp.userData.t = 0; sp.userData.x = rnd(-0.15, 0.15); sp.userData.z = rnd(-0.12, 0.05); } const v = sp.userData.t;
    sp.position.set((sp.userData.x || 0) + Math.sin(v * 6 + sp.id) * 0.05, 0.55 + v * 0.9, sp.userData.z || 0); sp.scale.setScalar(0.12 + v * 0.4); sp.material.opacity = 0.45 * Math.sin(v * Math.PI); }
}

/* ======================= DE GRIJPER: de hand van het app-icoon, als monster ======================= */
function buildGrijper() {
  const root = new THREE.Group(), R = {};
  const GL = (() => { const t = canvasTex(512, 512, (g, w, h) => { g.fillStyle = "#ddd5c4"; g.fillRect(0, 0, w, h);
      for (let y = 0; y < h; y += 3) { g.fillStyle = `rgba(0,0,0,${rnd(0.03, 0.07)})`; g.fillRect(0, y, w, 1); }
      for (let i = 0; i < 70; i++) { g.fillStyle = `rgba(${rnd(60, 90)},${rnd(45, 60)},25,${rnd(0.06, 0.25)})`; g.beginPath(); g.ellipse(Math.random() * w, Math.random() * h, rnd(6, 50), rnd(4, 30), rnd(0, 3), 0, 7); g.fill(); }
      for (let i = 0; i < 10; i++) { const x = Math.random() * w, y = Math.random() * h, r = rnd(8, 26), gr = g.createRadialGradient(x, y, 0, x, y, r); gr.addColorStop(0, "rgba(100,20,12,.6)"); gr.addColorStop(1, "rgba(100,20,12,0)"); g.fillStyle = gr; g.beginPath(); g.arc(x, y, r, 0, 7); g.fill(); } }, 1);
    return new THREE.MeshStandardMaterial({ map: t, bumpMap: bumpFrom(t), bumpScale: 1.5, roughness: 0.9 }); })();
  const TT = new THREE.MeshPhysicalMaterial({ map: grimeTex("#d8cfb4", 1, 30), roughness: 0.35, clearcoat: 0.6 }), THREAD = plastic("#1a120d", 0.8), DARK = plastic("#120a08", 0.95);
  const SLV = new THREE.MeshStandardMaterial({ map: grimeTex("#6e1410", 2, 40), roughness: 0.85, side: THREE.DoubleSide });
  const body = R.body = pivot(root, 0, 0.42, 0);
  // handpalm / handrug
  body.add(M(SPH(0.32), GL, 0, 0, 0.02, 1.05, 0.48, 1));
  // knokkels
  for (let f = 0; f < 4; f++) body.add(M(SPH(0.07), GL, (f - 1.5) * 0.15, 0.09, 0.26));
  // naden over de handrug
  for (let f = 0; f < 3; f++) { for (let i = 0; i < 5; i++) { const st = M(new THREE.CylinderGeometry(0.005, 0.005, 0.03, 5), THREAD, (f - 1) * 0.15 + 0.075, 0.15, -0.05 + i * 0.06); st.rotation.z = Math.PI / 2; body.add(st); } }
  // het oog op de handrug (dicht genaaid lijkt het, maar het gaat open)
  const eye = R.eye = pivot(body, 0.02, 0.17, -0.02);
  eye.add(M(SPH(0.11, 32), new THREE.MeshPhysicalMaterial({ color: "#f1eadb", roughness: 0.15, clearcoat: 1 }), 0, 0, 0, 1, 0.75, 1));
  const iris = R.iris = M(SPH(0.05, 24), new THREE.MeshPhysicalMaterial({ color: "#5a0a05", emissive: "#ff2a10", emissiveIntensity: 1.2, roughness: 0.1, clearcoat: 1 }), 0, 0.055, 0.03, 1, 0.5, 1); eye.add(iris);
  eye.add(M(SPH(0.02, 12), plastic("#000", 0.1), 0, 0.075, 0.04, 1, 0.5, 1));
  const lidT = R.lidT = pivot(eye, 0, 0, 0), lidB = R.lidB = pivot(eye, 0, 0, 0);
  lidT.add(M(new THREE.SphereGeometry(0.118, 32, 16, 0, Math.PI * 2, 0, Math.PI / 2), GL, 0, 0, 0, 1, 0.78, 1)); lidB.add(rot(M(new THREE.SphereGeometry(0.118, 32, 16, 0, Math.PI * 2, 0, Math.PI / 2), GL, 0, 0, 0, 1, 0.78, 1), "x", Math.PI));
  for (let i = 0; i < 4; i++) { const st = M(new THREE.CylinderGeometry(0.004, 0.004, 0.05, 5), THREAD, -0.06 + i * 0.04, 0.09, 0.0); lidT.add(st); }
  // vingers: 3 kootjes, met klauwen die door de toppen zijn gescheurd
  R.fing = [];
  for (let f = 0; f < 4; f++) { const L = [0.17, 0.13, 0.1].map(v => v * (f === 1 || f === 2 ? 1.15 : f === 3 ? 0.85 : 1)), r = 0.055 - (f === 3 ? 0.008 : 0);
    let pv = pivot(body, (f - 1.5) * 0.15, 0.06, 0.28); const segs = [];
    for (let k = 0; k < 3; k++) { const sg = pivot(pv, 0, 0, 0); sg.rotation.order = "YXZ"; segs.push(sg);
      sg.add(rot(M(CAP(r - k * 0.007, L[k], 14), GL, 0, 0, L[k] / 2), "x", Math.PI / 2)); sg.add(M(SPH(r - k * 0.007 + 0.006, 14), GL));
      for (let j = 0; j < 2; j++) { const cr = M(new THREE.TorusGeometry(r * 0.75, 0.004, 4, 12, Math.PI), THREAD, 0, 0.01, L[k] * 0.2 + j * 0.012); cr.rotation.y = Math.PI / 2; cr.rotation.z = Math.PI / 2; sg.add(cr); }
      pv = pivot(sg, 0, 0, L[k]); }
    // kapotte top met klauw
    pv.add(M(SPH(0.035, 12), DARK, 0, 0, -0.005, 1, 1, 0.5));
    const cl = M(new THREE.ConeGeometry(0.02, 0.13, 8), TT, 0, -0.03, 0.06); cl.rotation.x = Math.PI / 2 + 0.6; pv.add(cl);
    for (let j = 0; j < 4; j++) { const th = M(new THREE.CylinderGeometry(0.003, 0.003, 0.05, 4), plastic("#e8e0cc", 0.9), rnd(-0.03, 0.03), rnd(-0.02, 0.02), 0.01); th.rotation.set(rnd(-1, 1), 0, rnd(-1, 1)); pv.add(th); }
    R.fing.push(segs); }
  // duim aan de zijkant
  { let pv = pivot(body, -0.3, 0.02, 0.1); pv.rotation.y = -0.9; const segs = []; for (let k = 0; k < 2; k++) { const sg = pivot(pv, 0, 0, 0); segs.push(sg); sg.add(rot(M(CAP(0.06, 0.12, 14), GL, 0, 0, 0.06), "x", Math.PI / 2)); pv = pivot(sg, 0, 0, 0.15); }
    const cl = M(new THREE.ConeGeometry(0.02, 0.12, 8), TT, 0, -0.02, 0.05); cl.rotation.x = Math.PI / 2 + 0.6; pv.add(cl); R.thumb = segs; }
  // verscheurde rode mouw aan de achterkant met hangende draden en een zwart gat
  const sleeve = R.sleeve = pivot(body, 0, 0.0, -0.3);
  const sg = new THREE.CylinderGeometry(0.25, 0.28, 0.34, 28, 3, true), pos = sg.attributes.position; for (let i = 0; i < pos.count; i++) if (pos.getY(i) < -0.1) pos.setY(i, pos.getY(i) - rnd(0, 0.08)); sg.computeVertexNormals();
  const slv = M(sg, SLV, 0, 0, -0.12); slv.rotation.x = Math.PI / 2 + 0.1; slv.scale.set(1.1, 1, 0.7); sleeve.add(slv);
  sleeve.add(rot(M(new THREE.CircleGeometry(0.24, 24), DARK, 0, 0.02, -0.12), "y", Math.PI));
  R.threads = []; for (let i = 0; i < 9; i++) { const th = pivot(sleeve, rnd(-0.22, 0.22), rnd(-0.12, 0.05), -0.28); th.add(M(new THREE.CylinderGeometry(0.004, 0.003, rnd(0.08, 0.2), 4), plastic("#8e2018", 0.9), 0, -0.06, 0)); R.threads.push(th); }
  return { root, R, height: 1.2, labels: { walk: "🕷️ Kruipen", sneak: "🐾 Sluipen", run: "🏃 Rennen", idle: "😐 Tikken", attack: "😱 Grijpen" } };
}
function animGrijper(c, t, st, w) {
  const R = c.R, walk = w.walk, run = w.run, sneak = w.sneak, atk = w.attack, idle = w.idle, look = w.look, mv = walk + run + sneak;
  c.phase += c.dt * (5 * walk + 10 * run + 2.5 * sneak); const p = c.phase;
  // lopen op de vingertoppen als een spin (twee groepen vingers om de beurt)
  R.body.position.y = 0.42 - 0.1 * sneak + Math.abs(S(p)) * 0.04 * mv + S(t * 2) * 0.01 * idle + 0.35 * atk;
  R.body.rotation.x = -0.05 * mv - 0.9 * atk + S(t * 1.5) * 0.02;
  R.body.rotation.z = S(p) * 0.06 * mv + look * 0.1 * S(t * 0.8);
  R.body.rotation.y = look * noise1(t * 0.6) * 0.5;
  R.fing.forEach((segs, f) => { const ph = p + (f % 2 ? Math.PI : 0), lift = Math.max(0, S(ph)) * mv;
    const tap = idle * Math.max(0, S(t * 6 - f * 0.9)) * 0.35; // vingers tikken één voor één op de vloer
    segs[0].rotation.x = -0.25 - lift * 0.5 - tap - atk * 0.6 + 0.05 * S(t * 2 + f);
    segs[0].rotation.y = (f - 1.5) * (0.12 + 0.15 * mv) + S(ph) * 0.15 * mv + atk * (f - 1.5) * 0.25;
    segs[1].rotation.x = 1.05 + lift * 0.3 + tap * 0.5 - atk * 1.0;
    segs[2].rotation.x = 0.7 + lift * 0.2 - atk * 0.6 + atk * 0.9 * Math.max(0, S(t * 10)); });
  R.thumb[0].rotation.x = 0.5 - atk * 0.8 + S(p) * 0.2 * mv; R.thumb[1].rotation.x = 0.6 - atk * 0.4;
  // oog: knippert, kijkt rond, gaat wijd open bij aanval
  const blink = (t % 4.3) < 0.15 ? 1 : 0, open = 0.5 + 0.5 * atk + 0.35 * look + 0.2 * mv;
  R.lidT.rotation.x = -(1 - blink) * open * 1.2; R.lidB.rotation.x = (1 - blink) * open * 0.9;
  R.iris.position.x = noise1(t * 0.9) * 0.03 * (1 + look); R.iris.material.emissiveIntensity = 1 + 2.5 * atk + S(t * 5) * 0.3;
  R.threads.forEach((th, i) => { th.rotation.x = S(t * 2 + i) * 0.3 + S(p * 2) * 0.4 * mv; th.rotation.z = S(t * 1.7 + i * 2) * 0.2; });
}

/* ======================= MEESTER DRAAD: de eigenaar van de hand op het app-icoon =======================
   Vroeger de poppenspeler-mascotte van de fabriek. Hij trekt aan de touwtjes van alle andere speelgoedmonsters.
   Lang en krom, gescheurde rode slipjas (de rode mouw van het icoon), vieze handschoenen waar klauwen doorheen
   zijn gescheurd, een jutezak als hoofd met knoopogen, en marionettendraden die van zijn vingers hangen. */
function gloveHand(parent, R, key, GL, TT, THREAD, size = 1) {
  const hand = pivot(parent, 0, 0, 0); hand.scale.setScalar(size);
  hand.add(M(SPH(0.1), GL, 0, -0.1, 0, 1.05, 1, 0.55));
  for (let f = 0; f < 4; f++) hand.add(M(SPH(0.032, 12), GL, (f - 1.5) * 0.048, -0.18, 0.02));
  // naden op de handrug
  for (let i = 0; i < 4; i++) hand.add(rot(M(new THREE.CylinderGeometry(0.003, 0.003, 0.025, 4), THREAD, 0.02, -0.06 - i * 0.03, 0.055), "z", Math.PI / 2));
  R[key] = [];
  for (let f = 0; f < 4; f++) { const L = [0.075, 0.06, 0.05].map(v => v * (f === 1 || f === 2 ? 1.18 : f === 3 ? 0.85 : 1)), r = 0.025 - (f === 3 ? 0.003 : 0);
    let pv = pivot(hand, (f - 1.5) * 0.048, -0.19, 0.01); const segs = [];
    for (let k = 0; k < 3; k++) { const sg = pivot(pv, 0, 0, 0); segs.push(sg); sg.add(M(CAP(r - k * 0.003, L[k], 10), GL, 0, -L[k] / 2, 0)); pv = pivot(sg, 0, -L[k] - 0.012, 0); }
    pv.add(M(SPH(0.016, 10), plastic("#140a08", 0.95), 0, 0.006, 0, 1, 0.6, 1));
    pv.add(rot(M(new THREE.ConeGeometry(0.01, 0.075, 8), TT, 0, -0.03, 0.008), "x", Math.PI + 0.25));
    // marionettedraad hangt van elke vingertop naar beneden
    const str = pivot(pv, 0, 0, 0); str.add(M(new THREE.CylinderGeometry(0.0015, 0.0015, 0.9, 3), plastic("#d8d2c0", 0.6), 0, -0.45, 0)); segs.push(str);
    R[key].push(segs); }
  const th = pivot(hand, -0.085, -0.09, 0.03); th.rotation.z = 0.7; th.add(M(CAP(0.026, 0.07, 10), GL, 0, -0.05, 0)); th.add(rot(M(new THREE.ConeGeometry(0.01, 0.06, 8), TT, 0, -0.12, 0.01), "x", Math.PI));
  R[key + "th"] = th; return hand;
}
function buildDraad() {
  const root = new THREE.Group(), R = {};
  const GL = (() => { const t = canvasTex(256, 256, (g, w, h) => { g.fillStyle = "#ddd5c4"; g.fillRect(0, 0, w, h); for (let y = 0; y < h; y += 3) { g.fillStyle = `rgba(0,0,0,${rnd(0.03, 0.07)})`; g.fillRect(0, y, w, 1); }
      for (let i = 0; i < 40; i++) { g.fillStyle = `rgba(${rnd(60, 90)},${rnd(45, 60)},25,${rnd(0.06, 0.25)})`; g.beginPath(); g.ellipse(Math.random() * w, Math.random() * h, rnd(5, 30), rnd(4, 20), rnd(0, 3), 0, 7); g.fill(); }
      for (let i = 0; i < 6; i++) { const x = Math.random() * w, y = Math.random() * h, r = rnd(6, 18), gr = g.createRadialGradient(x, y, 0, x, y, r); gr.addColorStop(0, "rgba(100,20,12,.55)"); gr.addColorStop(1, "rgba(100,20,12,0)"); g.fillStyle = gr; g.beginPath(); g.arc(x, y, r, 0, 7); g.fill(); } }, 1);
    return new THREE.MeshStandardMaterial({ map: t, bumpMap: bumpFrom(t), bumpScale: 1.5, roughness: 0.9 }); })();
  const TT = new THREE.MeshPhysicalMaterial({ map: grimeTex("#d8cfb4", 1, 30), roughness: 0.35, clearcoat: 0.6 }), THREAD = plastic("#1a120d", 0.8);
  const COAT = (() => { const t = canvasTex(256, 256, (g, w, h) => { g.fillStyle = "#6e1410"; g.fillRect(0, 0, w, h); for (let i = 0; i < 3000; i++) { g.fillStyle = `rgba(${Math.random() < 0.5 ? "0,0,0" : "255,120,100"},${rnd(0.03, 0.1)})`; g.fillRect(Math.random() * w, Math.random() * h, rnd(1, 3), 1); }
      for (let i = 0; i < 25; i++) { g.fillStyle = `rgba(20,8,5,${rnd(0.1, 0.35)})`; g.beginPath(); g.ellipse(Math.random() * w, Math.random() * h, rnd(5, 30), rnd(4, 18), rnd(0, 3), 0, 7); g.fill(); } }, 2);
    return new THREE.MeshStandardMaterial({ map: t, bumpMap: bumpFrom(t), bumpScale: 1, roughness: 0.85, side: THREE.DoubleSide }); })();
  const SACK = (() => { const t = canvasTex(256, 256, (g, w, h) => { g.fillStyle = "#9c8460"; g.fillRect(0, 0, w, h);
      for (let y = 0; y < h; y += 4) for (let x = 0; x < w; x += 4) { g.fillStyle = `rgba(${(x + y) % 8 ? "60,45,25" : "190,170,130"},${rnd(0.15, 0.4)})`; g.fillRect(x, y, 3, 3); }
      for (let i = 0; i < 20; i++) { g.fillStyle = `rgba(40,25,10,${rnd(0.1, 0.35)})`; g.beginPath(); g.ellipse(Math.random() * w, Math.random() * h, rnd(6, 30), rnd(4, 20), rnd(0, 3), 0, 7); g.fill(); } }, 2);
    return new THREE.MeshStandardMaterial({ map: t, bumpMap: bumpFrom(t), bumpScale: 3, roughness: 1 }); })();
  const PANTS = cloth("#16131a", 0.85), BOOT = new THREE.MeshPhysicalMaterial({ map: grimeTex("#120e0c", 1, 30), roughness: 0.4, clearcoat: 0.5 }), GD = new THREE.MeshStandardMaterial({ color: "#b8902c", metalness: 1, roughness: 0.35 });
  const hips = R.hips = pivot(root, 0, 1.3, 0);
  const torso = R.torso = pivot(hips, 0, 0, 0);
  // overhemd, vest en strik
  torso.add(M(CAP(0.2, 0.5), cloth("#d9d1bf", 0.8), 0, 0.38, 0, 1, 1, 0.7));
  torso.add(M(CAP(0.205, 0.38), cloth("#2a1d14", 0.8), 0, 0.3, -0.005, 1.02, 1, 0.72));
  for (let i = 0; i < 4; i++) torso.add(M(SPH(0.018, 10), GD, 0, 0.18 + i * 0.08, 0.145));
  const bt = pivot(torso, 0, 0.66, 0.14); for (const s of [-1, 1]) bt.add(rot(M(new THREE.ConeGeometry(0.05, 0.09, 10), plastic("#0b0909", 0.5), s * 0.045, 0, 0, 1, 1, 0.5), "z", s * Math.PI / 2)); bt.add(M(SPH(0.02), plastic("#0b0909", 0.5)));
  // slipjas: open voorkant, rafelige panden aan de achterkant
  const coatPts = []; for (let i = 0; i <= 10; i++) { const y = i / 10; coatPts.push(new THREE.Vector2(0.21 + (1 - y) * 0.04 + S(y * 3) * 0.01, y * 0.72)); }
  const coat = M(new THREE.LatheGeometry(coatPts, 32, Math.PI * 0.2, Math.PI * 1.6), COAT, 0, 0.0, 0, 1, 1, 0.82); torso.add(coat);
  const tails = R.tails = []; for (const s of [-1, 1]) { const tp = pivot(torso, s * 0.08, 0.02, -0.15); const sg = new THREE.PlaneGeometry(0.16, 0.6, 4, 6), pp = sg.attributes.position; for (let i = 0; i < pp.count; i++) { if (pp.getY(i) < -0.25) pp.setY(i, pp.getY(i) - rnd(0, 0.1)); } sg.computeVertexNormals(); sg.translate(0, -0.3, 0); tp.add(M(sg, COAT)); tails.push(tp); }
  for (const s of [-1, 1]) { const lap = M(new THREE.PlaneGeometry(0.09, 0.32), COAT, s * 0.1, 0.52, 0.15); lap.rotation.y = s * 0.5; lap.rotation.z = s * -0.25; torso.add(lap); }
  // schouders met gescheurde naden
  for (const s of [-1, 1]) torso.add(M(SPH(0.09), COAT, s * 0.23, 0.66, 0, 1.2, 0.8, 1));
  // hals met kraag-ruche en de jutezak als hoofd
  const neck = R.neck = pivot(torso, 0, 0.78, 0);
  for (let i = 0; i < 12; i++) { const a = i / 12 * Math.PI * 2; neck.add(M(SPH(0.045, 10), cloth("#e8e0cf", 0.8), C(a) * 0.1, 0.02, S(a) * 0.1, 1.2, 0.6, 1.2)); }
  const head = R.head = pivot(neck, 0, 0.22, 0);
  const sg = new THREE.SphereGeometry(0.2, 32, 24), pa = sg.attributes.position; for (let i = 0; i < pa.count; i++) { const y = pa.getY(i); pa.setX(i, pa.getX(i) * (1 + rnd(-0.03, 0.03))); pa.setZ(i, pa.getZ(i) * (1 + rnd(-0.03, 0.03))); if (y > 0.12) pa.setY(i, y + (y - 0.12) * 0.8); } sg.computeVertexNormals();
  head.add(M(sg, SACK, 0, 0, 0, 1, 1.05, 0.95));
  // dichtgeknoopte punt van de zak, met touw
  head.add(rot(M(new THREE.ConeGeometry(0.08, 0.16, 12), SACK, 0.05, 0.33, -0.02), "z", -0.5));
  head.add(rot(M(new THREE.TorusGeometry(0.045, 0.012, 6, 16), plastic("#5a4426", 0.9), 0.03, 0.28, -0.01), "x", Math.PI / 2));
  // knoopogen: één goed, één hangt los aan een draadje
  const BTN = new THREE.MeshPhysicalMaterial({ color: "#1c1c22", roughness: 0.2, clearcoat: 1 });
  const e1 = M(new THREE.CylinderGeometry(0.045, 0.045, 0.015, 24), BTN, -0.075, 0.04, 0.185); e1.rotation.x = Math.PI / 2 - 0.15; head.add(e1);
  for (let i = 0; i < 4; i++) head.add(M(SPH(0.008, 8), glow("#ff3020", 2.5), -0.075 + (i % 2 - 0.5) * 0.03, 0.04 + ((i >> 1) - 0.5) * 0.03, 0.195));
  const eh = R.eyeHang = pivot(head, 0.08, 0.04, 0.18); eh.add(M(new THREE.CylinderGeometry(0.002, 0.002, 0.08, 4), THREAD, 0, -0.04, 0)); const e2 = M(new THREE.CylinderGeometry(0.04, 0.04, 0.015, 24), BTN, 0, -0.09, 0.01); e2.rotation.x = Math.PI / 2; eh.add(e2);
  head.add(M(SPH(0.04, 12), plastic("#0a0606", 0.95), 0.08, 0.04, 0.17, 1, 1, 0.4));
  // dichtgenaaide grijns van oor tot oor
  const mouth = R.mouth = pivot(head, 0, -0.07, 0.17);
  const mo = M(new THREE.TorusGeometry(0.11, 0.006, 6, 40, Math.PI), plastic("#120a06", 0.9), 0, 0.05, 0); mo.rotation.z = Math.PI; mouth.add(mo);
  for (let i = 0; i < 11; i++) { const a = Math.PI + 0.15 + i / 10 * (Math.PI - 0.3), st = M(new THREE.CylinderGeometry(0.003, 0.003, 0.045, 4), THREAD, C(a) * 0.11, 0.05 + S(a) * 0.11, 0.01); st.rotation.z = a; mouth.add(st); }
  // armen: heel lang, slipjas-mouw met gescheurde manchet (zoals op het icoon), en de handschoen
  for (const s of [-1, 1]) {
    const sh = R["sh" + s] = pivot(torso, s * 0.26, 0.66, 0); limb(sh, 0.06, 0.52, COAT);
    const el = R["el" + s] = pivot(sh, 0, -0.64, 0); el.add(M(SPH(0.065), COAT)); limb(el, 0.055, 0.5, COAT);
    const wr = R["wr" + s] = pivot(el, 0, -0.62, 0);
    const cg = new THREE.CylinderGeometry(0.075, 0.08, 0.1, 20, 2, true), cp = cg.attributes.position; for (let i = 0; i < cp.count; i++) if (cp.getY(i) < 0) cp.setY(i, cp.getY(i) - rnd(0, 0.05)); cg.computeVertexNormals();
    wr.add(M(cg, COAT, 0, 0.02, 0));
    for (let i = 0; i < 6; i++) wr.add(M(new THREE.CylinderGeometry(0.003, 0.002, rnd(0.05, 0.12), 4), plastic("#8e2018", 0.9), rnd(-0.06, 0.06), -0.05, rnd(-0.05, 0.05)));
    gloveHand(wr, R, "fg" + s, GL, TT, THREAD, 1.25);
  }
  // benen: lang, zwarte broek, puntige laarzen
  for (const s of [-1, 1]) {
    const hp = R["hip" + s] = pivot(hips, s * 0.11, 0, 0); limb(hp, 0.075, 0.5, PANTS);
    const kn = R["kn" + s] = pivot(hp, 0, -0.62, 0); kn.add(M(SPH(0.07), PANTS)); limb(kn, 0.065, 0.48, PANTS);
    const an = R["an" + s] = pivot(kn, 0, -0.62, 0);
    an.add(M(new THREE.CylinderGeometry(0.075, 0.07, 0.12, 16), BOOT, 0, 0.02, 0)); an.add(M(SPH(0.08), BOOT, 0, -0.04, 0.07, 0.85, 0.55, 1.8)); an.add(rot(M(new THREE.ConeGeometry(0.04, 0.12, 10), BOOT, 0, -0.03, 0.23, 1, 1, 0.6), "x", Math.PI / 2 - 0.4));
  }
  return { root, R, height: 2.6, labels: { idle: "🎭 Aan de touwtjes", attack: "😱 Grijpen" } };
}
function animDraad(c, t, st, w) {
  const R = c.R, walk = w.walk, run = w.run, atk = w.attack, idle = w.idle, sneak = w.sneak, look = w.look, mv = walk + run + sneak;
  c.phase += c.dt * (3.6 * walk + 6.5 * run + 2.4 * sneak); const p = c.phase;
  // lange, trage passen; bij rennen schokkerig voorover vallend
  R.hips.position.y = 1.3 - 0.12 * sneak - 0.04 * run + Math.abs(S(p)) * 0.04 * mv + S(t * 1.2) * 0.008;
  R.torso.rotation.x = 0.18 + 0.1 * walk + 0.4 * run + 0.5 * sneak + 0.25 * atk + S(t * 1.2) * 0.01;
  R.torso.rotation.z = S(p) * 0.06 * mv + 0.05 * idle * S(t * 0.4);
  R.torso.rotation.y = S(p) * 0.1 * mv;
  // hoofd: knakt opzij, het losse knoopoog bungelt
  const snap = Math.round(noise1(t * 0.6) * 3) / 3;
  R.neck.rotation.z = 0.35 * idle + snap * 0.5 * look + atk * 0.2 + S(t * 0.7) * 0.05;
  R.neck.rotation.y = look * snap * 0.9 - S(p) * 0.08 * mv;
  R.neck.rotation.x = -0.15 - 0.3 * run - 0.4 * sneak - 0.25 * atk;
  R.eyeHang.rotation.z = S(t * 2.3) * 0.25 + S(p * 2) * 0.3 * mv; R.eyeHang.rotation.x = S(t * 1.7) * 0.15;
  R.mouth.scale.y = 1 + atk * 0.5;
  for (const s of [-1, 1]) { const ph = p + (s > 0 ? 0 : Math.PI);
    R["hip" + s].rotation.x = -S(ph) * (0.5 * walk + 0.8 * run + 0.35 * sneak) - 0.4 * sneak;
    R["kn" + s].rotation.x = Math.max(0, C(ph)) * (0.8 * walk + 1.3 * run + 0.7 * sneak) + 0.5 * sneak;
    R["an" + s].rotation.x = -Math.max(0, C(ph)) * 0.2 * mv;
    // armen: als een poppenspeler naar voren, handen boven onzichtbare poppen; bij aanval wijd naar je toe
    R["sh" + s].rotation.x = -0.55 * idle - 0.35 * look + S(ph) * (0.25 * walk + 0.6 * run) - 0.7 * sneak - 1.75 * atk + S(t * 1.3 + s) * 0.06;
    R["sh" + s].rotation.z = s * (0.18 + 0.05 * S(t * 1.1)) - s * atk * 0.2;
    R["el" + s].rotation.x = -(0.9 * idle + 0.6 * look + 0.3 * walk + 0.5 * run + 0.8 * sneak + 0.1 * atk);
    R["wr" + s].rotation.x = 0.6 * idle + 0.5 * sneak - 0.3 * atk;
    // vingers trekken om de beurt aan de draden
    R["fg" + s].forEach((segs, f) => { const pull = Math.max(0, S(t * 3.2 + f * 1.3 + s)) * (idle + look + sneak) * 0.7;
      segs[0].rotation.x = 0.25 + pull + atk * (0.15 - 0.6 * Math.max(0, S(t * 8))) ; segs[1].rotation.x = 0.3 + pull * 0.8 + atk * 0.2; segs[2].rotation.x = 0.25 + pull * 0.5;
      segs[0].rotation.z = (f - 1.5) * (0.08 + 0.2 * atk);
      // draad blijft naar beneden hangen (tegen de handrotatie in)
      segs[3].rotation.x = -(segs[0].rotation.x + segs[1].rotation.x + segs[2].rotation.x) - R["wr" + s].rotation.x - R["el" + s].rotation.x - R["sh" + s].rotation.x - R.torso.rotation.x + S(t * 2 + f) * 0.05; });
    R["fg" + s + "th"].rotation.z = s > 0 ? 0.7 : 0.7; }
  R.tails.forEach((tp, i) => { tp.rotation.x = 0.25 + S(p + i) * 0.15 * mv + S(t * 1.5 + i) * 0.05 + run * 0.4; });
}

/* ======================= DOLLY (naar de schets): porseleinen pop in een lange bloemenjurk =======================
   Alleen zwart, rood, wit en oranje. */
const DCOL = { k: "#111014", r: "#b3121a", w: "#f1ede6", o: "#f0701a" };
function buildLola() {
  const root = new THREE.Group(), R = {};
  // porselein met zwarte barsten
  const crackTex = (base, n) => canvasTex(512, 512, (g, w, h) => { g.fillStyle = base; g.fillRect(0, 0, w, h);
    const d = g.getImageData(0, 0, w, h); for (let i = 0; i < d.data.length; i += 4) { const z = rnd(-6, 6); d.data[i] += z; d.data[i + 1] += z; d.data[i + 2] += z; } g.putImageData(d, 0, 0);
    g.strokeStyle = DCOL.k; const crack = (x, y, a, l, dp) => { if (dp <= 0) return; const x2 = x + C(a) * l, y2 = y + S(a) * l; g.lineWidth = dp * 0.5; g.beginPath(); g.moveTo(x, y); g.lineTo(x2, y2); g.stroke(); crack(x2, y2, a + rnd(-0.7, 0.7), l * 0.78, dp - 1); if (Math.random() < 0.45) crack(x2, y2, a + rnd(0.7, 1.4) * (Math.random() < 0.5 ? 1 : -1), l * 0.55, dp - 2); };
    for (let i = 0; i < n; i++) crack(Math.random() * w, Math.random() * h, rnd(0, 6.3), rnd(20, 45), 6); });
  const P = new THREE.MeshPhysicalMaterial({ map: crackTex(DCOL.w, 5), roughness: 0.25, clearcoat: 0.9, clearcoatRoughness: 0.12 });
  // jurk: wit met rode, oranje en zwarte bloemen (zoals in de schets), een paar barsten en vlekken
  const flower = (g, x, y, r, col, line) => { for (let k = 0; k < 5; k++) { const a = k / 5 * Math.PI * 2; g.fillStyle = col; g.beginPath(); g.arc(x + C(a) * r * 0.62, y + S(a) * r * 0.62, r * 0.5, 0, 7); g.fill(); g.strokeStyle = line; g.lineWidth = r * 0.08; g.stroke(); } g.fillStyle = line; g.beginPath(); g.arc(x, y, r * 0.25, 0, 7); g.fill(); };
  const dressT = canvasTex(1024, 512, (g, w, h) => { g.fillStyle = DCOL.w; g.fillRect(0, 0, w, h);
    for (let i = 0; i < 130; i++) { const col = [DCOL.r, DCOL.o, DCOL.w, DCOL.k][(Math.random() * 4) | 0]; flower(g, Math.random() * w, Math.random() * h, rnd(10, 26), col, col === DCOL.k ? DCOL.r : DCOL.k); }
    for (let i = 0; i < 30; i++) { g.fillStyle = `rgba(17,16,20,${rnd(0.03, 0.1)})`; g.beginPath(); g.ellipse(Math.random() * w, Math.random() * h, rnd(10, 50), rnd(6, 25), 0, 0, 7); g.fill(); } });
  const DR = new THREE.MeshStandardMaterial({ map: dressT, bumpMap: bumpFrom(grimeTex("#888", 3, 10)), bumpScale: 0.6, roughness: 0.8, side: THREE.DoubleSide });
  const LACE = new THREE.MeshStandardMaterial({ map: canvasTex(256, 64, (g, w, h) => { g.fillStyle = DCOL.w; g.fillRect(0, 0, w, h); g.fillStyle = DCOL.k; for (let x = 0; x < w; x += 16) for (let y = 6; y < h; y += 16) { g.beginPath(); g.arc(x + 8, y + 4, 3, 0, 7); g.fill(); } g.strokeStyle = DCOL.k; g.lineWidth = 2; for (let x = 0; x < w; x += 16) { g.beginPath(); g.arc(x + 8, h, 8, Math.PI, 0); g.stroke(); } }), roughness: 0.8, side: THREE.DoubleSide, transparent: false });
  const HAIR = fur(DCOL.k, "#000", "#2a2628", 2, 0.03), BOW = new THREE.MeshPhysicalMaterial({ color: DCOL.r, roughness: 0.35, clearcoat: 0.7, side: THREE.DoubleSide }), BLK = new THREE.MeshPhysicalMaterial({ color: DCOL.k, roughness: 0.3, clearcoat: 0.8 });
  const hips = R.hips = pivot(root, 0, 0.72, 0), torso = R.torso = pivot(hips, 0, 0, 0);
  // lange klokjurk tot op de grond, met gerimpelde zoom
  const pts = []; for (let i = 0; i <= 16; i++) { const y = i / 16; pts.push(new THREE.Vector2(0.13 + Math.pow(1 - y, 1.4) * 0.33 + S(y * 50) * 0.004, y * 0.98 - 0.7)); }
  const dress = M(new THREE.LatheGeometry(pts, 64), DR, 0, 0, 0); torso.add(dress); R.dress = dress;
  { const hem = new THREE.CylinderGeometry(0.47, 0.5, 0.07, 64, 1, true), hp = hem.attributes.position; for (let i = 0; i < hp.count; i++) { const a = Math.atan2(hp.getZ(i), hp.getX(i)); hp.setY(i, hp.getY(i) + (hp.getY(i) < 0 ? S(a * 24) * 0.012 : 0)); } dress.add(M(hem, LACE, 0, -0.69, 0)); }
  // lijfje en een grote bloem op de borst (zoals in de schets)
  torso.add(M(CAP(0.12, 0.2), DR, 0, 0.42, 0, 1, 1, 0.78));
  const chestF = pivot(torso, 0, 0.42, 0.1); for (let k = 0; k < 5; k++) { const a = k / 5 * Math.PI * 2; chestF.add(M(SPH(0.035, 14), BOW, C(a) * 0.035, S(a) * 0.035, 0, 1, 1, 0.4)); } chestF.add(M(SPH(0.02, 10), BLK, 0, 0, 0.01));
  for (let i = 0; i < 18; i++) { const a = i / 18 * Math.PI * 2; torso.add(M(SPH(0.03, 8), LACE, C(a) * 0.115, 0.6, S(a) * 0.1, 1.2, 0.6, 1.2)); }
  // hoofd: groot porselein, holle zwarte ogen, rode mond met barst, oranje wangen
  const neck = R.neck = pivot(torso, 0, 0.64, 0), head = R.head = pivot(neck, 0, 0.21, 0);
  const face = faceTex((g, w, h) => { g.fillStyle = DCOL.w; g.fillRect(0, 0, w, h); const cx = w * 0.25, cy = h * 0.52;
    for (const s of [-1, 1]) { g.fillStyle = "rgba(240,112,26,.35)"; g.beginPath(); g.ellipse(cx + s * 72, cy + 42, 36, 20, 0, 0, 7); g.fill();
      const eg = g.createRadialGradient(cx + s * 55, cy - 15, 4, cx + s * 55, cy - 15, 34); eg.addColorStop(0, "#000"); eg.addColorStop(0.75, DCOL.k); eg.addColorStop(1, "rgba(17,16,20,0)"); g.fillStyle = eg; g.beginPath(); g.ellipse(cx + s * 55, cy - 15, 32, 28, 0, 0, 7); g.fill();
      g.fillStyle = DCOL.w; g.beginPath(); g.arc(cx + s * 55, cy - 15, 3.5, 0, 7); g.fill();
      g.strokeStyle = DCOL.k; g.lineWidth = 3; for (let k = 0; k < 7; k++) { g.beginPath(); g.moveTo(cx + s * (30 + k * 8), cy - 40); g.lineTo(cx + s * (27 + k * 9), cy - 54); g.stroke(); }
      g.lineWidth = 4; g.beginPath(); g.arc(cx + s * 55, cy - 62, 24, Math.PI * 1.15, Math.PI * 1.85); g.stroke(); }
    g.fillStyle = DCOL.r; g.beginPath(); g.moveTo(cx - 30, cy + 62); g.quadraticCurveTo(cx, cy + 50, cx + 30, cy + 62); g.quadraticCurveTo(cx, cy + 82, cx - 30, cy + 62); g.fill();
    g.strokeStyle = DCOL.k; g.lineWidth = 2; g.beginPath(); g.moveTo(cx - 30, cy + 62); g.lineTo(cx + 30, cy + 62); g.stroke();
    // stiksels van mondhoeken naar de wangen
    for (const s of [-1, 1]) for (let k = 0; k < 4; k++) { const x = cx + s * (36 + k * 12), y = cy + 62 - k * 6; g.beginPath(); g.moveTo(x - 5, y - 6); g.lineTo(x + 5, y + 6); g.stroke(); }
    const crack = (x, y, a, l, dp) => { if (dp <= 0) return; const x2 = x + C(a) * l, y2 = y + S(a) * l; g.lineWidth = dp * 0.6; g.beginPath(); g.moveTo(x, y); g.lineTo(x2, y2); g.stroke(); crack(x2, y2, a + rnd(-0.6, 0.6), l * 0.75, dp - 1); if (Math.random() < 0.5) crack(x2, y2, a + rnd(0.6, 1.2), l * 0.5, dp - 2); };
    crack(cx + 20, cy - 140, 1.4, 45, 6); crack(cx - 90, cy + 20, 0.4, 32, 5); crack(cx + 60, cy + 10, 1.9, 28, 4); });
  head.add(M(SPH(0.25, 48), new THREE.MeshPhysicalMaterial({ map: face, roughness: 0.22, clearcoat: 0.95, clearcoatRoughness: 0.1 }), 0, 0, 0, 1, 1.05, 0.97));
  head.add(M(SPH(0.03), new THREE.MeshPhysicalMaterial({ color: DCOL.w, roughness: 0.2, clearcoat: 1 }), 0, -0.01, 0.245));
  // een stukje van de wang is eruit gebroken: zwart gat
  head.add(M(SPH(0.045, 16), plastic("#050405", 0.95), -0.15, -0.06, 0.18, 1, 0.8, 0.35));
  // zwart krullend haar: twee grote knotten opzij + krullen rond het gezicht (schets)
  for (const s of [-1, 1]) { const bun = pivot(head, s * 0.27, 0.05, -0.02); for (let i = 0; i < 14; i++) bun.add(M(SPH(rnd(0.06, 0.09), 14), HAIR, rnd(-0.08, 0.08), rnd(-0.1, 0.1), rnd(-0.07, 0.07))); R["bun" + s] = bun; }
  for (let i = 0; i < 24; i++) { const a = rnd(-2.4, 2.4) + Math.PI, y = rnd(-0.02, 0.24); head.add(M(SPH(rnd(0.055, 0.08), 14), HAIR, S(a) * 0.23, y, C(a) * 0.2)); }
  for (let i = 0; i < 6; i++) head.add(M(SPH(0.05, 12), HAIR, rnd(-0.16, 0.16), 0.22 + rnd(0, 0.04), 0.1 + rnd(0, 0.06)));
  // grote rode strik met zwarte rand, scheef op het hoofd
  const bow = R.bow = pivot(head, -0.13, 0.25, 0.08); bow.rotation.z = 0.35;
  for (const s of [-1, 1]) { const lp = M(new THREE.ConeGeometry(0.11, 0.2, 4, 1, true), BOW, s * 0.1, 0, 0, 1, 1, 0.35); lp.rotation.z = -s * Math.PI / 2; bow.add(lp);
    const rim = M(new THREE.TorusGeometry(0.075, 0.008, 6, 4), BLK, s * 0.16, 0, 0, 0.5, 1.4, 1); rim.rotation.z = Math.PI / 4; bow.add(rim);
    const tail = M(new THREE.BoxGeometry(0.035, 0.16, 0.01), BOW, s * 0.04, -0.09, 0); tail.rotation.z = s * 0.35; bow.add(tail); }
  bow.add(M(SPH(0.035), BLK, 0, 0, 0.01, 1, 1, 0.7));
  // armen: lange klokmouwen met kanten manchet; gebarsten porseleinen handen steken eruit
  for (const s of [-1, 1]) {
    const sh = R["sh" + s] = pivot(torso, s * 0.14, 0.55, 0); limb(sh, 0.045, 0.2, DR);
    const el = R["el" + s] = pivot(sh, 0, -0.26, 0); el.add(M(SPH(0.05), DR));
    const sl = new THREE.CylinderGeometry(0.05, 0.1, 0.24, 24, 1, true); el.add(M(sl, DR, 0, -0.12, 0));
    el.add(M(new THREE.CylinderGeometry(0.1, 0.11, 0.05, 24, 1, true), LACE, 0, -0.26, 0));
    const hand = pivot(el, 0, -0.27, 0); hand.add(M(SPH(0.04), P, 0, -0.03, 0, 0.9, 1.2, 0.6));
    for (let f = 0; f < 4; f++) hand.add(M(CAP(0.009, 0.04, 6), P, (f - 1.5) * 0.017, -0.085, 0.005));
  }
  // beentjes met zwarte lakschoentjes die onder de zoom uitkomen
  for (const s of [-1, 1]) { const hp = R["hip" + s] = pivot(hips, s * 0.07, -0.15, 0); limb(hp, 0.04, 0.24, P);
    const kn = R["kn" + s] = pivot(hp, 0, -0.3, 0); limb(kn, 0.035, 0.18, P); kn.add(M(SPH(0.06), BLK, 0, -0.26, 0.03, 0.9, 0.6, 1.5)); kn.add(rot(M(new THREE.TorusGeometry(0.035, 0.006, 6, 12), BLK, 0, -0.23, 0.02), "x", Math.PI / 2)); }
  return { root, R, height: 1.55 };
}

function animLola(c, t, st, w) {
  const R = c.R, walk = w.walk + w.sneak, run = w.run, atk = w.attack, idle = w.idle, look = w.look;
  // Lola beweegt schokkerig: de fase springt in stapjes, alsof een poppenspeler aan touwtjes trekt
  const sp = 6 * walk + 11 * run; c.phase += c.dt * sp; const p = Math.floor(c.phase * 3) / 3;
  const jerk = Math.round(noise1(t * 1.7) * 4) / 4;
  R.hips.position.y = 0.72 + Math.abs(S(p)) * 0.03 * (walk + run) + atk * 0.06; if (R.bun1) { R.bun1.rotation.z = S(p * 2) * 0.1 * (walk + run) + jerk * 0.05; R["bun-1"].rotation.z = -R.bun1.rotation.z; R.dress.rotation.z = S(p) * 0.03 * (walk + run); R.dress.scale.set(1 + S(p * 2) * 0.02 * (walk + run), 1, 1 - S(p * 2) * 0.02 * (walk + run)); }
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
  for (const s of [-1, 1]) { const ep = M(new THREE.CylinderGeometry(0.11, 0.09, 0.05, 20), GD, s * 0.27, 0.64, 0); torso.add(ep); for (let i = 0; i < 10; i++) { const a = i / 10 * Math.PI * 2; torso.add(M(new THREE.CylinderGeometry(0.008, 0.008, 0.07, 5), GD, s * 0.27 + C(a) * 0.1, 0.6, S(a) * 0.1)); } }
  for (let i = 0; i < 6; i++) { const rs = M(new THREE.BoxGeometry(0.02, rnd(0.08, 0.2), 0.005), new THREE.MeshStandardMaterial({ color: "#6a3a18", roughness: 1, transparent: true, opacity: 0.7 }), rnd(-0.18, 0.18), rnd(0.15, 0.5), 0.0); const a = rnd(-1.2, 1.2); rs.position.x = S(a) * 0.255; rs.position.z = C(a) * 0.255; rs.rotation.y = a; torso.add(rs); }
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
  head.add(M(CAP(0.19, 0.32), fur("#0d0c0e", "#000", "#2c2a30", 2, 0.03), 0, 0.38, 0, 1, 1, 0.95));
  { const pl = pivot(head, 0.14, 0.42, 0.05); pl.rotation.z = -0.3; const PF = fur("#b01e1e", "#6e0c0c", "#e04a3a", 1, 0.03); for (let i = 0; i < 6; i++) pl.add(M(SPH(0.045 - i * 0.004, 12), PF, 0, i * 0.05, 0)); }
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
  burnerd: { naam: "Burnerd", build: buildBurnerd, anim: animBurnerd },
  draad: { naam: "Meester Draad", build: buildDraad, anim: animDraad },
  lola: { naam: "Dolly", build: buildLola, anim: animLola },
  tin: { naam: "Tikkie", build: buildTin, anim: animTin },
  veer: { naam: "Springveer", build: buildVeer, anim: animVeer },
  knuf: { naam: "Knuf", build: buildKnuf, anim: animKnuf },
  bolt: { naam: "Bolt", build: buildBolt, anim: animBolt }
};
export const ANIMS = ["idle", "look", "walk", "sneak", "run", "attack"];
// maak een personage met vloeiende overgangen tussen animaties
export function makeChar(k) {
  const def = CHARS3D[k], b = def.build();
  furShells(b.root); const c = { k, labels: b.labels || {}, root: b.root, R: b.R, height: b.height, phase: 0, dt: 0, state: "idle", w: { idle: 1, look: 0, walk: 0, sneak: 0, run: 0, attack: 0 } };
  c.root.traverse(o => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
  c.update = (t, dt) => { c.dt = dt; for (const a of ANIMS) { const target = c.state === a ? 1 : 0; c.w[a] += (target - c.w[a]) * Math.min(1, dt * 6); } def.anim(c, t, c.state, c.w); };
  return c;
}
