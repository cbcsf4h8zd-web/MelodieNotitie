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
/* ---------- REALISTISCHE MATERIALEN ----------
   Alles wordt hier per pixel opgebouwd: kleur (albedo), hoogte -> normalmap (reliëf dat op licht reageert),
   ruwheid en metaal. Alle patronen zijn naadloos (herhalen zonder zichtbare naad). */
const TEXC = {};
const hex = (h) => { const n = parseInt(h.replace("#", ""), 16); return [(n >> 16) & 255, (n >> 8) & 255, n & 255]; };
// naadloze ruis (value noise met meerdere octaven)
function fbm(N, base = 4, oct = 5, seed = Math.random() * 1e4) {
  const out = new Float32Array(N * N); let amp = 1, tot = 0;
  for (let o = 0; o < oct; o++) { const g = base << o, grid = new Float32Array(g * g); for (let i = 0; i < g * g; i++) grid[i] = Math.random();
    const sc = g / N; for (let y = 0; y < N; y++) { const fy = y * sc, y0 = fy | 0, ty = fy - y0, sy = ty * ty * (3 - 2 * ty), r0 = (y0 % g) * g, r1 = ((y0 + 1) % g) * g;
      for (let x = 0; x < N; x++) { const fx = x * sc, x0 = fx | 0, tx = fx - x0, sx = tx * tx * (3 - 2 * tx), c0 = x0 % g, c1 = (x0 + 1) % g;
        const a = grid[r0 + c0] + (grid[r0 + c1] - grid[r0 + c0]) * sx, b = grid[r1 + c0] + (grid[r1 + c1] - grid[r1 + c0]) * sx; out[y * N + x] += (a + (b - a) * sy) * amp; } }
    tot += amp; amp *= 0.5; }
  for (let i = 0; i < N * N; i++) out[i] /= tot; return out;
}
// celstructuur (voor craquelé-barstjes in porselein): afstand tot de rand van de dichtstbijzijnde cel
function cellEdges(N, cells) { const pts = []; for (let i = 0; i < cells; i++) pts.push([Math.random() * N, Math.random() * N]); const out = new Float32Array(N * N);
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) { let d1 = 1e9, d2 = 1e9; for (const [px, py] of pts) { let dx = Math.abs(x - px), dy = Math.abs(y - py); if (dx > N / 2) dx = N - dx; if (dy > N / 2) dy = N - dy; const d = dx * dx + dy * dy; if (d < d1) { d2 = d1; d1 = d; } else if (d < d2) d2 = d; } out[y * N + x] = Math.sqrt(d2) - Math.sqrt(d1); }
  return out; }
function toCanvas(N, fill) { const c = document.createElement("canvas"); c.width = c.height = N; const g = c.getContext("2d"), id = g.createImageData(N, N); fill(id.data); g.putImageData(id, 0, 0); return c; }
function texOf(canvas, rep, srgb) { const t = new THREE.CanvasTexture(canvas); if (srgb) t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(rep, rep); t.anisotropy = 8; return t; }
function normalFromHeight(N, H, strength) { return toCanvas(N, d => { for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) { const l = H[y * N + (x + N - 1) % N], r = H[y * N + (x + 1) % N], u = H[((y + N - 1) % N) * N + x], dn = H[((y + 1) % N) * N + x];
  let nx = (l - r) * strength, ny = (u - dn) * strength, nz = 1; const len = Math.hypot(nx, ny, nz), i = (y * N + x) * 4; d[i] = (nx / len * 0.5 + 0.5) * 255; d[i + 1] = (ny / len * 0.5 + 0.5) * 255; d[i + 2] = (nz / len * 0.5 + 0.5) * 255; d[i + 3] = 255; } }); }
// een volledige PBR-set uit een per-pixel functie: geeft [r,g,b, hoogte, ruwheid, metaal]
function pbrSet(key, N, rep, pixel, nStrength = 6) {
  if (TEXC[key]) return TEXC[key];
  const col = new Uint8ClampedArray(N * N * 4), H = new Float32Array(N * N), orm = new Uint8ClampedArray(N * N * 4), o = [0, 0, 0, 0, 0.8, 0];
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) { const i = y * N + x; pixel(x, y, i, o); col[i * 4] = o[0]; col[i * 4 + 1] = o[1]; col[i * 4 + 2] = o[2]; col[i * 4 + 3] = 255; H[i] = o[3]; orm[i * 4] = 255; orm[i * 4 + 1] = o[4] * 255; orm[i * 4 + 2] = o[5] * 255; orm[i * 4 + 3] = 255; }
  const map = texOf(toCanvas(N, d => d.set(col)), rep, true), normal = texOf(normalFromHeight(N, H, nStrength), rep, false), rough = texOf(toCanvas(N, d => d.set(orm)), rep, false);
  return TEXC[key] = { map, normal, rough };
}
// ---- stof: geweven draden, pluis, vlekken, slijtplekken ----
function fabricSet(base, rep = 4, dirt = 0.35) {
  const N = 512, [R0, G0, B0] = hex(base), n1 = fbm(N, 4, 5), n2 = fbm(N, 16, 3), st = fbm(N, 3, 4), P = 8;
  return pbrSet("fab" + base + rep, N, rep, (x, y, i, o) => {
    const cx = x % P, cy = y % P, warp = ((x / P | 0) + (y / P | 0)) % 2; // plat weefpatroon
    const t = warp ? Math.sin(cx / P * Math.PI) : Math.sin(cy / P * Math.PI), h = 0.55 * t + 0.25 * n2[i] + 0.2 * Math.random();
    const stain = Math.max(0, st[i] - 0.55) * 2.2 * dirt, wear = Math.max(0, n1[i] - 0.7) * 1.5;
    const k = (0.72 + 0.28 * t) * (0.85 + 0.3 * n1[i]) * (1 - stain * 0.6) * (1 + wear * 0.25) + (Math.random() - 0.5) * 0.06;
    o[0] = R0 * k - stain * 20; o[1] = G0 * k - stain * 25; o[2] = B0 * k - stain * 30; o[3] = h; o[4] = 0.85 + 0.1 * n2[i] - wear * 0.1; o[5] = 0; }, 3);
}
// ---- jute (grof weefsel) ----
function burlapSet(base) { const N = 512, [R0, G0, B0] = hex(base), n1 = fbm(N, 4, 5), P = 16;
  return pbrSet("burl" + base, N, 2, (x, y, i, o) => { const cx = x % P, cy = y % P, warp = ((x / P | 0) + (y / P | 0)) % 2, t = warp ? Math.sin(cx / P * Math.PI) * (0.8 + 0.2 * Math.sin(y * 0.9)) : Math.sin(cy / P * Math.PI) * (0.8 + 0.2 * Math.sin(x * 0.9));
    const gap = t < 0.15 ? 0.35 : 1, k = (0.55 + 0.5 * t) * gap * (0.8 + 0.4 * n1[i]) + (Math.random() - 0.5) * 0.12; o[0] = R0 * k; o[1] = G0 * k; o[2] = B0 * k; o[3] = t * gap + Math.random() * 0.15; o[4] = 0.95; o[5] = 0; }, 8); }
// ---- porselein: glad, iets vergeeld, fijne craquelé-barstjes met vuil erin ----
function porcelainSet(base) { const N = 512, [R0, G0, B0] = hex(base), n1 = fbm(N, 3, 5), ce = cellEdges(N, 90);
  return pbrSet("por" + base, N, 1, (x, y, i, o) => { const crack = ce[i] < 0.8 ? 1 - ce[i] / 0.8 : 0, yel = n1[i] * 0.12, dirt = crack * 0.18;
    o[0] = R0 * (1 - dirt) - yel * 10; o[1] = G0 * (1 - dirt) - yel * 18; o[2] = B0 * (1 - dirt) - yel * 40; o[3] = 1 - crack * 0.25 + n1[i] * 0.05; o[4] = 0.12 + 0.18 * n1[i] + crack * 0.3; o[5] = 0; }, 3); }
// ---- geverfd blik: verf met afgebladderde plekken (kaal metaal), roest, krassen ----
function tinSet(base) { const N = 512, [R0, G0, B0] = hex(base), n1 = fbm(N, 4, 5), n2 = fbm(N, 6, 4), sc = new Float32Array(N * N);
  for (let k = 0; k < 40; k++) { let x = Math.random() * N, y = Math.random() * N; const a = Math.random() * 6.28, L = 20 + Math.random() * 80; for (let s = 0; s < L; s++) { sc[((y | 0) % N + N) % N * N + ((x | 0) % N + N) % N] = 1; x += Math.cos(a); y += Math.sin(a); } }
  return pbrSet("tin" + base, N, 2, (x, y, i, o) => { const chip = n2[i] > 0.73, rust = !chip && n2[i] > 0.67 ? (n2[i] - 0.67) / 0.06 : 0, scr = sc[i];
    if (chip) { const m = 140 + n1[i] * 60; o[0] = m; o[1] = m * 0.97; o[2] = m * 0.93; o[3] = 0.2; o[4] = 0.35; o[5] = 1; }
    else { const k = 0.85 + 0.25 * n1[i]; o[0] = R0 * k * (1 - rust) + 120 * rust; o[1] = G0 * k * (1 - rust) + 60 * rust; o[2] = B0 * k * (1 - rust) + 25 * rust; o[3] = 1; o[4] = 0.42 + 0.15 * n1[i] + rust * 0.45; o[5] = 0.15; }
    if (scr) { o[0] = 170; o[1] = 168; o[2] = 160; o[3] = 0.5; o[4] = 0.3; o[5] = 1; } }, 5); }
// ---- vacht: dichte, gebundelde haren; wortels donkerder ----
function furSet(base, dark, light) { const N = 512, [R0, G0, B0] = hex(base), [R1, G1, B1] = hex(dark), [R2, G2, B2] = hex(light), cl = fbm(N, 12, 3), n1 = fbm(N, 3, 4);
  const c = document.createElement("canvas"); c.width = c.height = N; const g = c.getContext("2d"); g.fillStyle = base; g.fillRect(0, 0, N, N);
  for (let i = 0; i < 26000; i++) { const x = Math.random() * N, y = Math.random() * N, l = rnd(4, 10), a = Math.PI / 2 + (cl[((y | 0) % N) * N + ((x | 0) % N)] - 0.5) * 1.4, r = Math.random();
    g.strokeStyle = r < 0.35 ? dark : r < 0.6 ? light : base; g.globalAlpha = rnd(0.2, 0.6); g.lineWidth = rnd(0.5, 1.3);
    for (const ox of [0, N, -N]) for (const oy of [0, N, -N]) { g.beginPath(); g.moveTo(x + ox, y + oy); g.quadraticCurveTo(x + ox + Math.cos(a + 0.3) * l * 0.5, y + oy + Math.sin(a + 0.3) * l * 0.5, x + ox + Math.cos(a) * l, y + oy + Math.sin(a) * l); g.stroke(); } }
  const id = g.getImageData(0, 0, N, N), d = id.data, H = new Float32Array(N * N);
  for (let i = 0; i < N * N; i++) { const k = 0.8 + 0.35 * n1[i]; d[i * 4] *= k; d[i * 4 + 1] *= k; d[i * 4 + 2] *= k; H[i] = (d[i * 4] + d[i * 4 + 1] + d[i * 4 + 2]) / 765 * 0.7 + cl[i] * 0.3; }
  g.putImageData(id, 0, 0); return { map: texOf(c, 3, true), normal: texOf(normalFromHeight(N, H, 5), 3, false) }; }
// algemene "vuil"-textuur (voor kleine onderdelen)
function grimeTex(base, rep = 2, spots = 30) {
  const key = "g" + base + rep; if (TEXC[key]) return TEXC[key];
  const N = 256, [R0, G0, B0] = hex(base), n1 = fbm(N, 4, 5), n2 = fbm(N, 8, 3);
  const c = toCanvas(N, d => { for (let i = 0; i < N * N; i++) { const st = Math.max(0, n2[i] - 0.6) * 1.5, k = (0.82 + 0.3 * n1[i]) * (1 - st * 0.5) + (Math.random() - 0.5) * 0.06; d[i * 4] = R0 * k; d[i * 4 + 1] = G0 * k; d[i * 4 + 2] = B0 * k; d[i * 4 + 3] = 255; } });
  const g = c.getContext("2d"); for (let i = 0; i < 12; i++) { g.strokeStyle = `rgba(20,15,10,${rnd(0.08, 0.25)})`; g.lineWidth = rnd(0.4, 1); g.beginPath(); let x = Math.random() * N, y = Math.random() * N; g.moveTo(x, y); for (let k = 0; k < 5; k++) { x += rnd(-12, 12); y += rnd(-12, 12); g.lineTo(x, y); } g.stroke(); }
  return TEXC[key] = texOf(c, rep, true); }
function furTex(base, dark, light, rep = 3) { return furSet(base, dark, light).map; }
function bumpFrom(tex) { const t = new THREE.CanvasTexture(tex.image); t.wrapS = tex.wrapS; t.wrapT = tex.wrapT; t.repeat.copy(tex.repeat); return t; }
// materialen
function fur(base, dark, light, rep, len = 0.02) { const k = "fur" + base + dark + light; const s = TEXC[k] || (TEXC[k] = furSet(base, dark, light));
  const m = new THREE.MeshStandardMaterial({ map: s.map, normalMap: s.normal, normalScale: new THREE.Vector2(0.8, 0.8), roughness: 1, metalness: 0 }); m.userData.furLen = len * 1.4; return m; }
const porcelain = (col = "#efe6da") => { const s = porcelainSet(col); return new THREE.MeshPhysicalMaterial({ map: s.map, normalMap: s.normal, normalScale: new THREE.Vector2(0.5, 0.5), roughnessMap: s.rough, roughness: 1, clearcoat: 0.85, clearcoatRoughness: 0.08, sheen: 0.3, sheenColor: new THREE.Color("#ffffff") }); };
const tin = (col, rough = 0.32) => { const s = tinSet(col); return new THREE.MeshStandardMaterial({ map: s.map, normalMap: s.normal, normalScale: new THREE.Vector2(0.6, 0.6), roughnessMap: s.rough, metalnessMap: s.rough, roughness: 1, metalness: 1 }); };
const cloth = (col, rough = 0.9) => { const s = fabricSet(col); const c = new THREE.Color(col); return new THREE.MeshPhysicalMaterial({ map: s.map, normalMap: s.normal, normalScale: new THREE.Vector2(0.7, 0.7), roughnessMap: s.rough, roughness: 1, sheen: 0.25, sheenRoughness: 0.8, sheenColor: c.clone() }); };
const burlap = (col) => { const s = burlapSet(col); return new THREE.MeshPhysicalMaterial({ map: s.map, normalMap: s.normal, normalScale: new THREE.Vector2(1.2, 1.2), roughness: 1, sheen: 0.6, sheenRoughness: 0.9, sheenColor: new THREE.Color("#d8c8a0") }); };
const plastic = (col, rough = 0.35) => new THREE.MeshPhysicalMaterial({ color: col, roughness: rough, clearcoat: rough < 0.5 ? 0.3 : 0 });
const glow = (col, i = 3) => new THREE.MeshStandardMaterial({ color: col, emissive: col, emissiveIntensity: i, roughness: 0.2 });
// alles wat nog een vlakke textuur heeft krijgt automatisch reliëf (normalmap uit de helderheid)
const NCACHE = new Map();
export function enrich(root) { root.traverse(o => { if (!o.isMesh || o.userData.shell) return; const m = o.material; if (!m || !m.map || m.normalMap || !m.map.image || !m.map.image.getContext) return;
  let nm = NCACHE.get(m.map); if (!nm) { const img = m.map.image, W = img.width, Hh = img.height; if (W !== Hh) return; const d = img.getContext("2d").getImageData(0, 0, W, W).data, H = new Float32Array(W * W); for (let i = 0; i < W * W; i++) H[i] = (d[i * 4] + d[i * 4 + 1] + d[i * 4 + 2]) / 765;
    nm = texOf(normalFromHeight(W, H, 3), 1, false); nm.repeat.copy(m.map.repeat); nm.wrapS = m.map.wrapS; nm.wrapT = m.map.wrapT; NCACHE.set(m.map, nm); }
  m.normalMap = nm; m.normalScale = new THREE.Vector2(0.45, 0.45); if (m.bumpMap) m.bumpMap = null; m.needsUpdate = true; }); }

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
function strands() { if (STRANDS) return STRANDS; const N = 512, cl = fbm(N, 24, 2), c = toCanvas(N, d => { for (let i = 0; i < N * N; i++) { // haarlengte per pixel; in plukjes gegroepeerd
    const v = Math.min(1, Math.pow(Math.random(), 0.55) * (0.55 + 0.7 * cl[i])) * 255; d[i * 4] = d[i * 4 + 1] = d[i * 4 + 2] = v; d[i * 4 + 3] = 255; } });
  STRANDS = new THREE.CanvasTexture(c); STRANDS.wrapS = STRANDS.wrapT = THREE.RepeatWrapping; STRANDS.repeat.set(10, 10); STRANDS.magFilter = THREE.NearestFilter; STRANDS.minFilter = THREE.NearestFilter; STRANDS.generateMipmaps = false; return STRANDS; }

/* ============ realisme-pass: gladdere vormen, slijtage op kale materialen, glans en vuil ============ */
function wearSet() { const N = 512, n1 = fbm(N, 4, 5), n2 = fbm(N, 14, 3), st = fbm(N, 3, 4), sc = new Float32Array(N * N);
  for (let k = 0; k < 70; k++) { let x = Math.random() * N, y = Math.random() * N; const a = Math.random() * 6.28, L = 10 + Math.random() * 70; for (let s = 0; s < L; s++) { sc[(((y | 0) % N + N) % N) * N + (((x | 0) % N + N) % N)] = 1; x += Math.cos(a); y += Math.sin(a); } }
  return pbrSet("wear", N, 2, (x, y, i, o) => { const stain = Math.max(0, st[i] - 0.58) * 2.4, grime = Math.max(0, n1[i] - 0.62) * 1.6, k = 255 * (0.9 + 0.1 * n2[i]) * (1 - stain * 0.45) * (1 - grime * 0.3);
    o[0] = k * (1 - stain * 0.05); o[1] = k * (1 - stain * 0.12); o[2] = k * (1 - stain * 0.2); o[3] = 0.6 + 0.2 * n2[i] - sc[i] * 0.4; o[4] = 0.45 + 0.35 * n1[i] + stain * 0.3 + sc[i] * 0.2; o[5] = 0; }, 2.2); }
const SEG = { SphereGeometry: g => { const p = g.parameters; return new THREE.SphereGeometry(p.radius, Math.min(64, Math.max(p.widthSegments, 32)), Math.min(48, Math.max(p.heightSegments, 22)), p.phiStart, p.phiLength, p.thetaStart, p.thetaLength); },
  CylinderGeometry: g => { const p = g.parameters; return new THREE.CylinderGeometry(p.radiusTop, p.radiusBottom, p.height, Math.min(40, Math.max(p.radialSegments, 24)), p.heightSegments, p.openEnded, p.thetaStart, p.thetaLength); },
  ConeGeometry: g => { const p = g.parameters; return new THREE.ConeGeometry(p.radius, p.height, Math.min(40, Math.max(p.radialSegments, 24)), p.heightSegments, p.openEnded, p.thetaStart, p.thetaLength); },
  CapsuleGeometry: g => { const p = g.parameters; return new THREE.CapsuleGeometry(p.radius, p.length ?? p.height, Math.max(p.capSegments, 10), Math.min(40, Math.max(p.radialSegments, 28))); },
  TorusGeometry: g => { const p = g.parameters; return new THREE.TorusGeometry(p.radius, p.tube, Math.max(p.radialSegments, 16), Math.min(80, Math.max(p.tubularSegments, 48)), p.arc); } };
const GEOC = new WeakMap();
function smoothGeo(g) { if (GEOC.has(g)) return GEOC.get(g); let out = g; const f = SEG[g.type];
  if (f && g.parameters) { try { const n = f(g); g.computeBoundingBox(); n.computeBoundingBox(); const a = g.boundingBox, b = n.boundingBox;
    if (a.min.distanceTo(b.min) < 1e-3 * (1 + a.max.length()) && a.max.distanceTo(b.max) < 1e-3 * (1 + a.max.length()) && n.attributes.position.count > g.attributes.position.count) out = n; else n.dispose(); } catch (e) { } }
  GEOC.set(g, out); return out; }

// organische vorm: kleine bulten, deuken en doorzakking, zodat niets meer een perfecte bol of buis is
function hash3(x, y, z) { let h = (x * 374761393 + y * 668265263 + z * 2147483647) | 0; h = (h ^ (h >>> 13)) * 1274126177 | 0; return ((h ^ (h >>> 16)) >>> 0) / 4294967295; }
function vnoise(x, y, z) { const xi = Math.floor(x), yi = Math.floor(y), zi = Math.floor(z), xf = x - xi, yf = y - yi, zf = z - zi, s = v => v * v * (3 - 2 * v), u = s(xf), v = s(yf), w = s(zf);
  const L = (a, b, t) => a + (b - a) * t; let r = 0;
  for (let k = 0; k < 2; k++) { const a = L(L(hash3(xi, yi, zi + k), hash3(xi + 1, yi, zi + k), u), L(hash3(xi, yi + 1, zi + k), hash3(xi + 1, yi + 1, zi + k), u), v); r = k ? L(r, a, w) : a; } return r; }
const fbm3 = (x, y, z) => vnoise(x, y, z) * 0.6 + vnoise(x * 2.1 + 7, y * 2.1, z * 2.1) * 0.28 + vnoise(x * 4.3, y * 4.3 + 3, z * 4.3) * 0.12;
function sculpt(o, amp, seed) { const g = o.geometry.clone(), P = g.attributes.position, n = P.count; g.computeBoundingBox(); g.computeBoundingSphere();
  const c = g.boundingSphere.center, R = g.boundingSphere.radius, f = 2.2 / Math.max(0.02, R), A = amp * R, v = new THREE.Vector3();
  for (let i = 0; i < n; i++) { v.fromBufferAttribute(P, i); const d = v.clone().sub(c), len = d.length(); if (len < 1e-6) continue; d.divideScalar(len);
    const k = (fbm3(v.x * f + seed, v.y * f, v.z * f) - 0.5) * 2, sag = -Math.max(0, -d.y) * 0.25; v.addScaledVector(d, A * (k + sag)); P.setXYZ(i, v.x, v.y, v.z); }
  g.computeVertexNormals(); o.geometry = g; }
// nep-occlusie en vuil: onderkanten en lage delen donkerder, zoals bij echt versleten speelgoed
function shade(root) { root.updateMatrixWorld(true); const bb = new THREE.Box3().setFromObject(root), H = Math.max(0.1, bb.max.y - bb.min.y), v = new THREE.Vector3(), nm = new THREE.Vector3(), nmat = new THREE.Matrix3();
  root.traverse(o => { if (!o.isMesh || o.userData.shell || !o.material || o.material.userData.noShade) return; const g = o.geometry, P = g.attributes.position, N = g.attributes.normal; if (!N) return; nmat.getNormalMatrix(o.matrixWorld);
    const col = new Float32Array(P.count * 3); for (let i = 0; i < P.count; i++) { v.fromBufferAttribute(P, i).applyMatrix4(o.matrixWorld); nm.fromBufferAttribute(N, i).applyMatrix3(nmat).normalize();
      const low = (v.y - bb.min.y) / H, under = Math.max(0, -nm.y), dirt = hash3(Math.floor(v.x * 40), Math.floor(v.y * 40), Math.floor(v.z * 40)) * 0.06;
      let c = (1 - under * 0.38) * (0.84 + 0.16 * Math.min(1, low * 1.6)) - dirt; c = Math.max(0.25, Math.min(1, c)); col[i * 3] = c; col[i * 3 + 1] = c * 0.97; col[i * 3 + 2] = c * 0.93; }
    if (o.geometry.userData.shared !== false) { o.geometry = o.geometry === g ? g.clone() : o.geometry; }
    o.geometry.setAttribute("color", new THREE.BufferAttribute(col, 3)); o.material.vertexColors = true; o.material.needsUpdate = true; });
}
const MATC = new WeakMap();
function realify(root) {
  const W = wearSet();
  root.traverse(o => { if (!o.isMesh || o.userData.shell) return;
    if (!o.morphTargetInfluences && !o.isSkinnedMesh && !(o.material && o.material.userData && o.material.userData.furLen) && o.geometry.attributes.position.count < 4000) o.geometry = smoothGeo(o.geometry);
    const m = o.material; if (!m || Array.isArray(m)) return;
    const glowy = m.emissive && m.emissiveIntensity > 0.5 && (m.emissive.r + m.emissive.g + m.emissive.b) > 0.05;
    if (glowy || m.transparent) m.userData.noShade = true;
    { o.geometry.computeBoundingSphere(); const R = o.geometry.boundingSphere.radius * Math.max(o.scale.x, o.scale.y, o.scale.z); const soft = !!(m.userData.furLen || m.sheen);
      if (!glowy && !m.transparent && R > 0.035 && o.geometry.attributes.position.count > 40 && o.geometry.attributes.normal) sculpt(o, soft ? 0.07 : m.metalness > 0.5 ? 0.012 : 0.028, Math.random() * 100); }
    if (MATC.has(m)) return; MATC.set(m, 1);
    if (glowy || m.transparent || m.userData.furLen) return;
    if (!m.map) { m.map = W.map; if (!m.roughnessMap) m.roughnessMap = W.rough; if (!m.normalMap) { m.normalMap = W.normal; m.normalScale = new THREE.Vector2(0.25, 0.25); } m.roughness = Math.min(1, (m.roughness ?? 0.5) * 1.15 + 0.05); }
    m.envMapIntensity = m.clearcoat ? 4 : m.metalness > 0.5 ? 3 : 1.6;
    if (m.isMeshPhysicalMaterial && m.clearcoat) m.clearcoatRoughness = Math.max(m.clearcoatRoughness || 0, 0.18);
    m.needsUpdate = true; });
}
export function furShells(root, layers = 10) {
  const list = []; root.traverse(o => { if (o.isMesh && o.material.userData && o.material.userData.furLen && !o.userData.shell) list.push(o); });
  for (const m of list) { const L = m.material.userData.furLen;
    for (let i = 1; i <= layers; i++) { const h = i / layers;
      const mat = new THREE.MeshStandardMaterial({ map: m.material.map, normalMap: m.material.normalMap, color: new THREE.Color().setScalar(0.42 + 0.68 * Math.pow(h, 0.8)), roughness: 1, alphaMap: strands(), alphaTest: 0.08 + h * 0.86, emissive: m.material.emissive, emissiveMap: m.material.emissiveMap, emissiveIntensity: m.material.emissiveIntensity * (1 - h) * 0.8 });
      // haren buigen een beetje door de zwaartekracht (naar beneden in de wereld)
      mat.onBeforeCompile = sh => { sh.uniforms.uOff = { value: L * h }; sh.uniforms.uDroop = { value: L * h * h * 0.6 };
        sh.vertexShader = "uniform float uOff; uniform float uDroop;\n" + sh.vertexShader.replace("#include <begin_vertex>", "#include <begin_vertex>\ntransformed += normalize(objectNormal) * uOff;")
          .replace("#include <project_vertex>", "vec4 mvPosition = vec4( transformed, 1.0 );\n#ifdef USE_INSTANCING\nmvPosition = instanceMatrix * mvPosition;\n#endif\nvec4 wp = modelMatrix * mvPosition; wp.y -= uDroop; mvPosition = viewMatrix * wp;\ngl_Position = projectionMatrix * mvPosition;"); };
      if (m.geometry.attributes.color) mat.vertexColors = true;
      mat.customProgramCacheKey = () => "fur2" + (mat.vertexColors ? "c" : "");
      const s = new THREE.Mesh(m.geometry, mat); s.userData.shell = true; s.castShadow = false; s.receiveShadow = true; m.add(s); } }
}


/* ============ gedeelde animatie-hulpjes (dezelfde aanpak als bij Dolly) ============ */
// mix: per animatie een getal, vloeiend gemengd met de gewichten
const MIX = (W) => (o) => W.idle * (o.idle || 0) + W.look * (o.look || 0) + W.walk * (o.walk || 0) + W.sneak * (o.sneak || 0) + W.run * (o.run || 0) + W.attack * (o.attack || 0);
// 'schok': elke paar seconden een nieuwe doelhouding die er in één ruk naartoe springt
function snapper(c, key, t, lo, hi, gen) { const s = c[key] || (c[key] = { next: 0, v: gen() }); if (t > s.next) { s.next = t + rnd(lo, hi); s.v = gen(); } return s.v; }
// aanvalscyclus: aanloop (inhouden) → toeslaan → terugtrekken
function atkCycle(t, P = 1.7) { const ap = (t % P) / P, ant = ap < 0.28 ? ease(ap / 0.28) : ap < 0.4 ? 1 - ease((ap - 0.28) / 0.12) : 0;
  const strike = ap < 0.28 ? 0 : ap < 0.4 ? ease((ap - 0.28) / 0.12) : ap < 0.68 ? 1 : 1 - ease((ap - 0.68) / 0.32); return { ap, ant, strike, hit: ap > 0.38 && ap < 0.6 ? 1 : 0 }; }
// hoe hard iets 'schokt' (snelheid van een hoek) – voor na-zwiepen
function jolt(c, key, v) { const k = "_j" + key, prev = c[k] === undefined ? v : c[k]; c[k] = v; return (v - prev) / Math.max(1e-3, c.dt); }


function chain(c, sp, key, segs, rest, jx, jz, k, d, axis2 = "z") {
  const n = segs.length; segs.forEach((sg, i) => { const f = (i + 1) / n;
    sg.rotation.x = spring(sp, key + "x" + i, rest[i] - jx * (0.012 + 0.02 * f), k * (1.3 - f * 0.6), d, c.dt);
    sg.rotation[axis2] = spring(sp, key + "z" + i, -jz * (0.012 + 0.02 * f), k * (1.3 - f * 0.6), d, c.dt); }); }
/* ======================= MENEER MUIZEL (naar de schets: lang, mager, half blind, gehavend) ======================= */
function buildMuis() {
  const root = new THREE.Group(), R = {};
  const F = fur("#5b5762", "#2f2c35", "#8a8691", 3, 0.022), FB = fur("#d2c9bb", "#9b9284", "#ece5d8", 2, 0.016), STUF = fur("#f3efe6", "#d9d2c4", "#ffffff", 2, 0.03);
  const GL = cloth("#e3dccc"), SH = new THREE.MeshPhysicalMaterial({ map: grimeTex("#7d1a16", 1, 25), roughness: 0.35, clearcoat: 0.6 }), SOLE = plastic("#1b1210", 0.9);
  const JOINT = new THREE.MeshStandardMaterial({ map: grimeTex("#6f6a62", 1, 40), roughness: 0.45, metalness: 0.6 });
  const THREAD = plastic("#15100d", 0.8), PINK = new THREE.MeshPhysicalMaterial({ color: "#b56a78", roughness: 0.5, sheen: 0.6, sheenColor: new THREE.Color("#ffb0c0") });
  const TT = new THREE.MeshPhysicalMaterial({ map: grimeTex("#e2d6b0", 1, 30), roughness: 0.35, clearcoat: 0.5 }), MOUTH = plastic("#25060a", 0.9);
  const stitchX = (p, x, y, z, s = 0.03, rz = 0) => { for (const a of [0.78, -0.78]) { const st = M(new THREE.CylinderGeometry(0.004, 0.004, s * 1.6, 5), THREAD, x, y, z); st.rotation.z = a + rz; p.add(st); } };
  // ---- bekken en lijf ----
  const hips = R.hips = pivot(root, 0, 1.16, 0); hips.add(M(SPH(0.15), F, 0, 0, 0, 1.25, 0.8, 0.95));
  const torso = R.torso = pivot(hips, 0, 0.05, 0);
  const spine = R.spine = pivot(torso, 0, 0.18, 0); spine.add(M(CAP(0.12, 0.16), F, 0, 0.02, 0, 1, 1, 0.8)); spine.add(M(SPH(0.05), JOINT, 0, -0.12, -0.06));
  const chest = R.chest = pivot(spine, 0, 0.2, 0);
  chest.add(M(SPH(0.2), F, 0, 0.12, 0, 1.08, 1.15, 0.78)); chest.add(M(SPH(0.15), FB, 0, 0.1, 0.07, 0.95, 1.2, 0.55));
  // gestikte wond schuin over de borst
  { const scar = M(new THREE.CylinderGeometry(0.007, 0.007, 0.36, 6), plastic("#3a2a2e", 0.9), 0, 0.1, 0.155); scar.rotation.z = 0.8; scar.rotation.x = -0.15; chest.add(scar); for (let i = 0; i < 7; i++) stitchX(chest, -0.13 + i * 0.043, -0.02 + i * 0.04, 0.152 - Math.abs(i - 3) * 0.008, 0.024, 0.8); }
  // scheur met puilende vulling
  chest.add(M(SPH(0.05), plastic("#1a1214", 0.9), 0.1, -0.02, 0.12, 1.2, 0.8, 0.35));
  R.stuff = []; for (let i = 0; i < 7; i++) { const s = M(SPH(rnd(0.02, 0.032), 12), STUF, 0.1 + rnd(-0.035, 0.035), -0.02 + rnd(-0.025, 0.025), 0.135 + rnd(0, 0.025)); chest.add(s); R.stuff.push(s); }
  // ---- hoofd: muizenschedel met snuit ----
  const neck = R.neck = pivot(chest, 0, 0.36, -0.01); neck.add(M(SPH(0.055), JOINT)); neck.add(M(CAP(0.045, 0.08), F, 0, 0.06, 0));
  const head = R.head = pivot(neck, 0, 0.17, 0.02);
  head.add(M(SPH(0.21, 40), F, 0, 0.02, 0, 1, 0.95, 1));
  const snout = pivot(head, 0, -0.08, 0.15); snout.add(M(SPH(0.13, 32), FB, 0, 0, 0.04, 0.8, 0.6, 1.2));
  snout.add(M(SPH(0.028, 20), new THREE.MeshPhysicalMaterial({ color: "#c45d72", roughness: 0.2, clearcoat: 1 }), 0, 0.03, 0.19, 1.2, 0.9, 1));
  snout.add(M(SPH(0.1, 24), MOUTH, 0, -0.06, 0.07, 0.95, 0.4, 1)); teethRow(snout, 9, 0.17, -0.05, 0.15, 0.05, true, TT);
  const jaw = R.jaw = pivot(snout, 0, -0.07, -0.02); jaw.add(M(SPH(0.1, 24), FB, 0, -0.02, 0.09, 0.85, 0.35, 1.05)); teethRow(jaw, 7, 0.14, 0.0, 0.16, 0.04, false, TT);
  // linkeroog: glas met rode gloed; rechteroog: dichtgenaaide knoop
  head.add(M(SPH(0.058, 24), new THREE.MeshPhysicalMaterial({ color: "#0a0708", roughness: 0.05, clearcoat: 1 }), -0.09, 0.075, 0.165, 1, 1.05, 0.7));
  const pup = R.pup = M(SPH(0.02, 12), glow("#ff2a1a", 4), -0.09, 0.077, 0.205); head.add(pup);
  head.add(rot(M(new THREE.CylinderGeometry(0.05, 0.05, 0.016, 24), cloth("#2b2620"), 0.09, 0.075, 0.18), "x", Math.PI / 2 - 0.3));
  stitchX(head, 0.09, 0.075, 0.19, 0.05);
  for (let i = 0; i < 5; i++) { const st = M(new THREE.CylinderGeometry(0.003, 0.003, 0.03, 5), THREAD, 0.1 + i * 0.012, 0.1 + i * 0.028, 0.17 - i * 0.025); st.rotation.z = Math.PI / 2 - 0.3; head.add(st); }
  const brow = R.brow = M(new THREE.BoxGeometry(0.09, 0.018, 0.025), F, -0.09, 0.145, 0.16); brow.rotation.z = -0.3; head.add(brow);
  // snorharen (veren na)
  R.whisk = []; for (const s of [-1, 1]) for (let i = 0; i < 3; i++) { const wp = pivot(snout, s * 0.09, 0.0 - i * 0.02, 0.16); wp.add(rot(M(new THREE.CylinderGeometry(0.002, 0.0012, 0.26, 4), plastic("#111"), s * 0.13, 0, 0), "z", Math.PI / 2)); wp.rotation.z = s * (0.15 - i * 0.14); wp.userData.rz = wp.rotation.z; wp.rotation.y = -s * 0.35; R.whisk.push(wp); }
  // oren: groot en rond; rechteroor gescheurd met vulling
  for (const s of [-1, 1]) { const ear = R["ear" + s] = pivot(head, s * 0.17, 0.17, -0.02); ear.rotation.z = -s * 0.35;
    const full = s < 0, th = full ? Math.PI * 2 : Math.PI * 1.35;
    ear.add(rot(M(new THREE.CylinderGeometry(0.16, 0.16, 0.025, 36, 1, false, 0, th), F, 0, 0.13, 0), "x", Math.PI / 2));
    ear.add(rot(M(new THREE.CylinderGeometry(0.115, 0.115, 0.01, 30, 1, false, 0, th), PINK, 0, 0.13, 0.014), "x", Math.PI / 2));
    if (!full) { for (let i = 0; i < 9; i++) ear.add(M(SPH(rnd(0.022, 0.04), 12), STUF, rnd(0.03, 0.12), 0.13 + rnd(-0.11, 0.0), rnd(-0.02, 0.03))); stitchX(ear, -0.06, 0.06, 0.02, 0.022); } }
  // ---- armen: lang, kogelgewrichten, pluizige manchet, handschoen ----
  for (const s of [-1, 1]) {
    const sh = R["sh" + s] = pivot(chest, s * 0.21, 0.27, 0); sh.add(M(SPH(0.07), JOINT)); limb(sh, 0.048, 0.46, F);
    const el = R["el" + s] = pivot(sh, 0, -0.58, 0); el.add(M(SPH(0.058), JOINT)); limb(el, 0.043, 0.42, F);
    const wr = R["wr" + s] = pivot(el, 0, -0.54, 0);
    for (let i = 0; i < 10; i++) { const a = i / 10 * Math.PI * 2; wr.add(M(SPH(0.034, 12), STUF, C(a) * 0.055, 0.03, S(a) * 0.05)); }
    wr.add(M(SPH(0.038), JOINT)); wr.add(M(SPH(0.08, 24), GL, 0, -0.07, 0, 1, 0.95, 0.6));
    R["fing" + s] = [];
    for (let f = 0; f < 4; f++) { let pv = pivot(wr, (f - 1.5) * 0.04, -0.13, 0.008); const L = [0.05, 0.045].map(v => v * (f === 1 || f === 2 ? 1.2 : 1)), segs = [];
      for (let k = 0; k < 2; k++) { const sg = pivot(pv, 0, 0, 0); segs.push(sg); sg.add(M(CAP(0.019 - k * 0.002, L[k], 8), GL, 0, -L[k] / 2 - 0.01, 0)); pv = pivot(sg, 0, -L[k] - 0.02, 0); }
      pv.add(rot(M(new THREE.ConeGeometry(0.008, 0.035, 6), TT, 0, -0.012, 0.004), "x", Math.PI)); R["fing" + s].push(segs); }
    const th = R["th" + s] = pivot(wr, -s * 0.065, -0.07, 0.03); th.rotation.z = s * 0.8; limb(th, 0.02, 0.05, GL);
  }
  // ---- benen: lang en dun, grote schoenen ----
  for (const s of [-1, 1]) {
    const hp = R["hip" + s] = pivot(hips, s * 0.11, -0.02, 0); hp.add(M(SPH(0.068), JOINT)); limb(hp, 0.058, 0.44, F);
    const kn = R["kn" + s] = pivot(hp, 0, -0.56, 0); kn.add(M(SPH(0.062), JOINT)); limb(kn, 0.05, 0.42, F);
    const an = R["an" + s] = pivot(kn, 0, -0.54, 0); an.add(M(SPH(0.045), JOINT));
    an.add(M(SPH(0.11, 28), SH, 0, -0.05, 0.06, 0.9, 0.62, 1.45)); an.add(M(new THREE.CylinderGeometry(0.105, 0.11, 0.025, 28), SOLE, 0, -0.1, 0.06, 0.9, 1, 1.45));
    an.add(M(SPH(0.03, 10), plastic("#e9e1cf", 0.6), 0, -0.01, 0.17)); // knoopje op de neus
  }
  for (let i = 0; i < 4; i++) { const b = M(new THREE.TorusGeometry(0.056, 0.011, 6, 20), cloth("#d8cfb8"), 0, -0.12 - i * 0.05, 0); b.rotation.x = Math.PI / 2 + rnd(-0.2, 0.2); R["kn-1"].add(b); }
  // ---- staart: lange ketting ----
  R.tail = []; let tp = pivot(hips, 0, -0.02, -0.14);
  for (let i = 0; i < 16; i++) { const L = 0.085, r = 0.026 - i * 0.0013; const sg = pivot(tp, 0, 0, 0); sg.add(rot(M(CAP(r, L, 8), i < 2 ? F : PINK, 0, 0, -L / 2), "x", Math.PI / 2)); R.tail.push(sg); tp = pivot(sg, 0, 0, -L); }
  return { root, R, height: 2.45, labels: { idle: "😐 Loeren", look: "👀 Snuffelen", walk: "🦯 Mank lopen", sneak: "🐾 Sluipen", run: "🏃 Rennen", attack: "😱 Aanval" } };
}
function animMuis(c, t, st, w) {
  const R = c.R, W = w, mix = MIX(W), sp = c.sp || (c.sp = {}), mv = W.walk + W.run + W.sneak;
  c.cyc = (c.cyc || 0) + c.dt * mix({ walk: 0.72, run: 1.25, sneak: 0.48 }); const ph0 = c.cyc * Math.PI * 2, p = ph0 + 0.45 * S(ph0);
  const onBad = Math.max(0, S(p + Math.PI)), A = atkCycle(t, 1.8), breath = S(t * 1.7);
  const sn = snapper(c, "s", t, 0.9, 2.6, () => ({ tilt: rnd(-0.45, 0.45), yaw: rnd(-0.7, 0.7), jaw: Math.random() < 0.35 ? rnd(0.1, 0.3) : 0.03, hand: Math.random() < 0.4 ? 1 : 0 }));
  const tilt = spring(sp, "tilt", sn.tilt, 420, 24, c.dt), yaw = spring(sp, "yaw", sn.yaw, 420, 24, c.dt);
  // lijf: zakt door op het gewonde been, hijgt, ruggengraat krom
  R.hips.position.y = 1.16 - 0.14 * W.sneak - 0.05 * W.run - onBad * 0.07 * mv + Math.abs(S(p)) * 0.03 * mv + breath * 0.006 * (W.idle + W.look) - A.ant * 0.12 * W.attack;
  R.hips.rotation.z = -onBad * 0.12 * mv + 0.05 * W.idle;
  c.root.position.z = W.attack * (A.strike * 0.4 - A.ant * 0.08);
  const bend = 0.04 * W.walk + 0.2 * W.run + 0.25 * W.sneak + W.attack * (0.12 + A.ant * 0.12 + A.strike * 0.18) + 0.08 * W.idle;
  R.torso.rotation.x = bend * 0.6 + breath * 0.01; R.spine.rotation.x = bend * 0.5; R.chest.rotation.x = bend * 0.5 + breath * 0.015;
  R.torso.rotation.z = onBad * 0.1 * mv - 0.04 * W.idle; R.chest.rotation.z = -R.torso.rotation.z * 0.5 + breath * 0.01;
  R.torso.rotation.y = S(p) * 0.09 * mv + W.attack * A.ant * 0.2;
  R.chest.scale.set(1 + breath * 0.02, 1 + breath * 0.012, 1 + breath * 0.025);
  // hoofd: schokt; draait zijn goede (linker)oog naar je toe; snuffelt
  const sniff = (W.look + W.sneak * 0.5) * (Math.max(0, S(t * 13)) * 0.04);
  R.neck.rotation.z = W.idle * (0.18 + tilt * 0.5) + W.look * (0.4 + tilt * 0.3) + W.walk * (0.1 + tilt * 0.15) + W.sneak * 0.25 + W.attack * (A.ant * 0.35) + W.run * S(t * 27) * 0.04;
  R.neck.rotation.y = W.idle * (yaw * 0.5 + 0.25) + W.look * (S(t * 0.5) * 1.1 + yaw * 0.2) + W.walk * yaw * 0.2 - S(p) * 0.06 * mv;
  R.neck.rotation.x = -bend * 0.9 + W.idle * 0.05 + sniff * 3 - W.attack * A.strike * 0.2;
  R.jaw.rotation.x = Math.max(0, W.idle * sn.jaw + W.look * Math.max(0, S(t * 13)) * 0.08 + W.run * (0.3 + 0.1 * S(t * 16)) + W.sneak * 0.05 + W.walk * 0.04 + W.attack * (A.ant * 0.12 + A.strike * (0.7 + 0.1 * S(t * 34))));
  R.brow.rotation.z = -0.3 - W.attack * 0.35;
  const hj = jolt(c, "head", R.neck.rotation.z + R.neck.rotation.y * 0.5 + R.chest.rotation.x), bj = jolt(c, "body", R.hips.position.y * 6 + R.hips.rotation.z);
  for (const s of [-1, 1]) R["ear" + s].rotation.x = spring(sp, "ex" + s, -hj * 0.02 - bj * 0.01 + S(p * 2 + s) * 0.08 * mv, 150, 8, c.dt);
  R["ear1"].rotation.z = -0.35 + spring(sp, "ez1", -hj * 0.015, 110, 6, c.dt); R["ear-1"].rotation.z = 0.35 + spring(sp, "ez2", -hj * 0.012, 110, 6, c.dt);
  R.whisk.forEach((wp, i) => wp.rotation.z = wp.userData.rz + spring(sp, "wh" + i, -hj * 0.02 + sniff * (i % 2 ? 2 : -2), 260, 6, c.dt));
  R.stuff.forEach((s, i) => s.position.y = -0.02 + (i % 3 - 1) * 0.02 + breath * 0.004);
  for (const s of [-1, 1]) {
    const ph = p + (s > 0 ? 0 : Math.PI), bad = s < 0;
    R["hip" + s].rotation.x = -S(ph) * (bad ? 0.3 : 0.5) * (W.walk + W.run * 1.4) - 0.5 * W.sneak - W.attack * (s > 0 ? A.strike * 0.5 : -A.strike * 0.2) + W.attack * A.ant * 0.35 + bend * 0.3;
    R["kn" + s].rotation.x = (bad ? 0.12 : Math.max(0, C(ph)) * (0.8 * W.walk + 1.3 * W.run + 0.6 * W.sneak)) + 0.6 * W.sneak + W.attack * A.ant * 0.6;
    R["an" + s].rotation.x = -Math.max(0, C(ph)) * 0.25 * mv - (bad ? 0.25 * mv : 0) - W.attack * A.ant * 0.3 - bend * 0.2;
    if (s < 0) { // slappe arm slingert na
      R["sh-1"].rotation.x = spring(sp, "dangle", -bj * 0.04 + bend * 0.6 - W.attack * 1.1 * A.strike - W.sneak * 0.3 - W.run * 0.4, 30, 3.2, c.dt);
      R["sh-1"].rotation.z = -0.08 + spring(sp, "danglez", -R.hips.rotation.z * 1.2 - R.torso.rotation.z, 26, 3, c.dt);
      R["el-1"].rotation.x = -0.1 - spring(sp, "dangleE", Math.max(0, -bj * 0.02), 40, 4, c.dt);
    } else {
      R["sh1"].rotation.x = S(ph) * (0.35 * W.walk + 0.9 * W.run) - W.sneak * 0.75 - W.idle * sn.hand * 0.4 - W.look * 0.2 - W.attack * (A.ant * 0.6 + A.strike * 1.8) + bend * 0.5;
      R["sh1"].rotation.z = 0.08 + W.attack * A.ant * 0.5 + 0.03 * S(t * 1.6);
      R["el1"].rotation.x = -(0.15 + 0.3 * W.run + 0.55 * W.sneak + W.idle * sn.hand * 0.9 + W.attack * (A.ant * 1.1 + A.strike * 0.1) + Math.max(0, S(ph)) * 0.25 * W.walk);
    }
    R["wr" + s].rotation.x = s > 0 ? W.sneak * 0.4 + W.attack * A.ant * 0.3 : spring(sp, "wrd", -bj * 0.02, 60, 4, c.dt);
    R["fing" + s].forEach((segs, f) => { const tw = Math.max(0, S(t * 2.1 + f * 1.3 + s)) ** 6; const curl = 0.2 + (s > 0 ? (0.6 * tw * (W.idle + W.look) + W.sneak * (0.5 + 0.4 * S(t * 3 + f)) + W.attack * (A.ant * 1.0 - A.hit * 0.3)) : 0.35); segs[0].rotation.x = curl; segs[1].rotation.x = curl * 1.3; segs[0].rotation.z = (f - 1.5) * (0.05 + 0.15 * W.attack * A.strike); });
  }
  // staart sleept over de grond en zwiept na
  const tj = jolt(c, "tail", R.hips.rotation.z * 2 + R.torso.rotation.y * 2 + S(p) * mv * 0.3);
  const rest = R.tail.map((_, i) => i === 0 ? -0.95 - bend * 0.3 : 0.075 + S(t * 1.1 - i * 0.5) * 0.04 * (1 + W.look));
  chain(c, sp, "tail", R.tail, rest, bj * 2, tj * 3 + S(t * 0.9) * 2 * W.idle, 60, 4, "y");
  R.pup.material.emissiveIntensity = 2.5 + 3 * W.attack * A.strike + S(t * 7) * 0.5 + W.look * 1;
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
  const R = c.R, W = w, mix = MIX(W), sp = c.sp || (c.sp = {}), mv = W.walk + W.run + W.sneak;
  // houding: liggend op zijn onderarmen met het hoofd omhoog (sfinx) ↔ trekken met de armen
  const H = mix({ idle: 0.22, look: 0.26, walk: 0.2, sneak: 0.13, run: 0.22, attack: 0.3 });
  const P = mix({ idle: 1.2, look: 0.95, walk: 1.18, sneak: 1.38, run: 1.12, attack: 0.85 });
  const stride = mix({ walk: 0.24, sneak: 0.3, run: 0.32 }), lift = mix({ walk: 0.12, sneak: 0.05, run: 0.18 }), rate = mix({ walk: 0.5, sneak: 0.3, run: 1.05 });
  const reach = mix({ idle: 0.3, look: 0.12, walk: 0.2, sneak: 0.38, run: 0.22, attack: 0.3 }), headUp = mix({ idle: 0.75, look: 0.8, walk: 0.35, sneak: 0.1, run: 0.2, attack: 0.85 }), spread = mix({ idle: 0.35, look: 0.25, walk: 0.28, sneak: 0.45, run: 0.25, attack: 0.3 });
  c.cyc = (c.cyc || 0) + c.dt * rate; const u = c.cyc, A = atkCycle(t, 1.8), breath = Math.sin(t * (W.idle > 0.5 ? 2.6 : 1.8));
  const sn = snapper(c, "s", t, 0.8, 2.4, () => ({ tw: rnd(-0.6, 0.6), tl: rnd(-0.4, 0.4), flinch: Math.random() < 0.25 ? 1 : 0, cough: Math.random() < 0.25 ? 1 : 0 }));
  const snap = spring(sp, "tw", sn.tw, 450, 22, c.dt), tl = spring(sp, "tl", sn.tl, 450, 22, c.dt);
  const pull = Math.max(0, Math.sin(u * Math.PI * 4)) * mv;
  c.root.position.z = W.attack * (A.strike * 0.45 - A.ant * 0.08) + (pull - 0.5 * mv) * 0.06 * stride / 0.25;
  const cough = sn.cough * W.idle * Math.max(0, S(t * 14)) * (t % 2.4 < 0.6 ? 1 : 0);
  R.hips.position.y = H + pull * 0.015 + breath * 0.006 * W.idle + W.attack * A.ant * 0.05;
  R.hips.rotation.z = Math.sin(u * Math.PI * 2) * 0.08 * mv; R.hips.rotation.y = Math.sin(u * Math.PI * 2) * 0.12 * mv;
  const Pt = P - W.attack * (A.ant * -0.1 + A.strike * 0.35) + breath * 0.02 * (W.idle + W.look) - pull * 0.05 + cough * 0.06;
  R.torso.rotation.x = Pt; R.torso.rotation.z = -Math.sin(u * Math.PI * 2) * 0.12 * mv; R.torso.rotation.y = -Math.sin(u * Math.PI * 2) * 0.08 * mv;
  R.torso.scale.set(1 + breath * 0.025 * W.idle, 1, 1 + breath * 0.035 * W.idle);
  R.neck.rotation.x = -Pt + 0.25 - headUp * 0.85 - sn.flinch * W.idle * 0.3 + cough * 0.25 + Math.sin(u * Math.PI * 4) * 0.06 * mv;
  R.neck.rotation.y = W.look * snap * 1.2 + Math.sin(u * Math.PI * 2) * 0.2 * mv + W.idle * snap * 0.45;
  R.neck.rotation.z = W.look * tl * 0.6 + (0.25 + tl * 0.3) * W.idle;
  R.jaw.rotation.x = 0.1 + W.attack * (A.ant * 0.15 + A.strike * 0.75) + 0.3 * W.run + 0.2 * pull + 0.15 * W.idle * Math.max(0, breath) + cough * 0.5;
  { const hj = jolt(c, "hd", R.neck.rotation.z + R.neck.rotation.y + R.torso.rotation.z); R.hat.rotation.z = -0.25 + spring(sp, "hat", Math.sin(u * Math.PI * 4) * 0.06 * mv - hj * 0.02, 120, 5, c.dt); R.hat.rotation.x = -0.1 + spring(sp, "hatx", -hj * 0.012 - cough * 0.2, 120, 5, c.dt); }
  // armen: IK met handen op de grond; in rust plat op de onderarmen (sfinx)
  const shy = 0.66, sY = R.hips.position.y + Math.cos(Pt) * shy, sZ = Math.sin(Pt) * shy;
  for (const s of [-1, 1]) {
    let [ly, lz] = stepCycle(u + (s > 0 ? 0 : 0.5), stride, lift);
    if (W.attack > 0.01) { ly += W.attack * A.strike * (0.45 + 0.1 * s); lz += W.attack * (A.strike * 0.45 - A.ant * 0.1); }
    if (W.idle > 0.01) ly += W.idle * (s > 0 && (t % 5) > 4.1 ? 0.07 * Math.sin(((t % 5) - 4.1) / 0.9 * Math.PI) : 0);
    const [f1, f2] = ik2(sY, sZ, 0.07 + ly, sZ + reach + lz, 0.58, 0.56, true);
    R["sh" + s].rotation.x = f1 - Pt; R["el" + s].rotation.x = f2 - f1; R["sh" + s].rotation.z = s * spread;
    R["wr" + s].rotation.x = -Math.PI / 2 - f2 + 0.3 + ly * 2.5;
    const dig = ly < 0.01 ? 1 : 0;
    for (let f = 0; f < 4; f++) R["c" + s + f].rotation.x = 0.35 + 0.6 * dig * mv + W.attack * (A.ant * 0.8 + A.hit * -0.2) + W.idle * 0.25 * Math.max(0, Math.sin(t * 1.3 + f + s));
    R["pup" + s].material.emissiveIntensity = 2.5 + 3 * W.attack * A.strike + noise1(t * 4 + s) * 0.8;
  }
  // benen slepen
  const hY = R.hips.position.y;
  for (const s of [-1, 1]) {
    const slide = Math.sin(u * Math.PI * 2 + (s > 0 ? 0.6 : 2.2)) * 0.05 * mv + (0.5 * mv - pull) * 0.04;
    const side = Math.sin(t * 0.7 + s * 1.7) * 0.02 + Math.sin(u * Math.PI * 2 + s) * 0.06 * mv;
    const [f1, f2] = ik2(hY, 0, 0.065, -0.98 + slide + (s < 0 ? -0.05 : 0), 0.55, 0.55, true);
    R["hip" + s].rotation.x = f1; R["kn" + s].rotation.x = f2 - f1; R["hip" + s].rotation.z = s * (0.14 + 0.05 * W.idle) + side; R["hip" + s].rotation.y = s * 0.15;
    R["an" + s].rotation.x = 1.25 + 0.15 * Math.sin(u * Math.PI * 2 + s) * mv;
  }
  // staart-hand: ketting-fysica; in rust 'tikt' de hand ongeduldig, bij aanval slaat hij toe
  const n = R.tail.length, bj = jolt(c, "body", R.hips.position.y * 6 + R.torso.rotation.x + c.root.position.z * 3), tj = jolt(c, "tw", R.hips.rotation.y + R.torso.rotation.z);
  const strike = W.attack * A.strike, coil = W.attack * A.ant;
  const rest = R.tail.map((_, i) => i === 0 ? -2.3 + strike * 0.6 - coil * 0.3 : 0.16 + 0.05 * Math.sin(t * 1.5 - i * 0.4) + strike * 0.04 + coil * 0.06);
  chain(c, sp, "tail", R.tail, rest, bj * 2, tj * 3 + Math.sin(t * 1.3) * 2 * (1 + mv), 70, 4.5);
  const tap = W.idle * Math.max(0, Math.sin(t * 6)) ** 4;
  const grab = Math.max(0, Math.sin(t * 1.7)) * 0.5 * (1 - W.attack) + W.attack * (A.ant * 0.1 + A.hit * 1) + tap * 0.4;
  for (let f = 0; f < 4; f++) R["h" + f].rotation.x = -0.2 - grab * (1.1 + f * 0.05) - (W.idle * Math.max(0, Math.sin(t * 6 - f * 0.6)) ** 6) * 0.6;
  c.root.traverse(o => { if (o.isMesh && o.material.emissiveMap && !o.userData.shell) o.material.emissiveIntensity = 1.2 + 0.6 * noise1(t * 2.5) + W.attack * A.strike; });
  for (const s of R.smoke) { s.userData.t += c.dt * (0.35 + cough * 1.5); if (s.userData.t > 1) { s.userData.t = 0; s.userData.x = rnd(-0.15, 0.15); s.userData.z = rnd(-0.12, 0.05); } const v = s.userData.t;
    s.position.set((s.userData.x || 0) + Math.sin(v * 6 + s.id) * 0.05, 0.55 + v * 0.9, s.userData.z || 0); s.scale.setScalar(0.12 + v * 0.4); s.material.opacity = 0.45 * Math.sin(v * Math.PI); }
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
  const GL = cloth("#d8cfbd");
  const TT = new THREE.MeshPhysicalMaterial({ map: grimeTex("#d8cfb4", 1, 30), roughness: 0.35, clearcoat: 0.6 }), THREAD = plastic("#1a120d", 0.8);
  const COAT = cloth("#6e1410"); COAT.side = THREE.DoubleSide;
  const SACK = burlap("#9c8460");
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
function addMarionet(c) {
  const R = c.R, root = c.root, WOODP = new THREE.MeshStandardMaterial({ map: grimeTex("#a8784a", 2, 30), roughness: 0.6 }), FACE = new THREE.MeshPhysicalMaterial({ map: canvasTex(256, 128, (g, w, h) => { g.fillStyle = "#c8946a"; g.fillRect(0, 0, w, h); const cx = w * 0.25; g.fillStyle = "#111"; for (const s of [-1, 1]) { g.beginPath(); g.arc(cx + s * 14, 56, 6, 0, 7); g.fill(); } g.strokeStyle = "#5a0a0a"; g.lineWidth = 3; g.beginPath(); g.arc(cx, 72, 14, 0.2, Math.PI - 0.2); g.stroke(); g.fillStyle = "rgba(200,60,60,.5)"; for (const s of [-1, 1]) { g.beginPath(); g.arc(cx + s * 24, 70, 7, 0, 7); g.fill(); } }), roughness: 0.4, clearcoat: 0.6 });
  // houten kruis (bediening) in de rechterhand
  const ctrl = R.ctrl = pivot(R["wr1"], 0, -0.3, 0.03);
  ctrl.add(rot(M(new THREE.BoxGeometry(0.03, 0.03, 0.34), WOODP), "x", 0)); ctrl.add(M(new THREE.BoxGeometry(0.3, 0.025, 0.025), WOODP, 0, 0, 0.06));
  R.ctrlPts = [[0, 0, 0.17], [0, 0, -0.17], [0.15, 0, 0.06], [-0.15, 0, 0.06]].map(([x, y, z]) => { const p = pivot(ctrl, x, y, z); p.add(M(SPH(0.012, 6), WOODP)); return p; });
  // de pop: hangt aan draden
  const pup = R.pup = new THREE.Group(); root.add(pup);
  const pb = R.pBody = pivot(pup, 0, 0, 0); pb.add(M(CAP(0.05, 0.1, 10), cloth("#3a5a8a"), 0, 0, 0)); pb.add(M(new THREE.CylinderGeometry(0.075, 0.05, 0.08, 12), cloth("#8a1414"), 0, -0.08, 0));
  const ph = R.pHead = pivot(pb, 0, 0.1, 0); ph.add(M(SPH(0.055, 20), FACE, 0, 0.04, 0)); ph.add(M(SPH(0.058, 16, 8), fur("#2a1a10", "#000", "#4a3020", 1, 0.008), 0, 0.06, -0.01, 1, 0.7, 1));
  R.pArms = []; R.pLegs = [];
  for (const s of [-1, 1]) { const a = pivot(pb, s * 0.065, 0.05, 0); limb(a, 0.014, 0.1, WOODP); a.add(M(SPH(0.018, 8), WOODP, 0, -0.13, 0)); R.pArms.push(a);
    const l = pivot(pb, s * 0.03, -0.11, 0); limb(l, 0.017, 0.13, WOODP); l.add(M(SPH(0.024, 8), plastic("#1a1010"), 0, -0.16, 0.01, 1, 0.7, 1.3)); R.pLegs.push(l); }
  // draden (lijnen), elk frame bijgewerkt
  const g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.Float32BufferAttribute(new Float32Array(4 * 2 * 3), 3));
  R.strings = new THREE.LineSegments(g, new THREE.LineBasicMaterial({ color: "#d8d2c0", transparent: true, opacity: 0.7 })); root.add(R.strings);
  // vingerdraden van de handschoenen niet meer nodig
  for (const s of [-1, 1]) R["fg" + s].forEach(segs => segs[3].visible = false);
}
function animDraad(c, t, st, w) {
  const R = c.R, W = w, mix = MIX(W), sp = c.sp || (c.sp = {}), mv = W.walk + W.run + W.sneak;
  if (!R.ctrl) addMarionet(c);
  c.cyc = (c.cyc || 0) + c.dt * mix({ walk: 0.55, run: 1.05, sneak: 0.4 }); const p = c.cyc * Math.PI * 2, A = atkCycle(t, 2.0), breath = S(t * 1.3);
  const sn = snapper(c, "s", t, 1.2, 3.2, () => ({ tilt: rnd(-0.5, 0.5), yaw: rnd(-0.5, 0.5), trick: ["dance", "bow", "wave", "shake"][(Math.random() * 4) | 0] }));
  const tilt = spring(sp, "tilt", sn.tilt, 380, 22, c.dt), yaw = spring(sp, "yaw", sn.yaw, 380, 22, c.dt);
  R.hips.position.y = 1.3 - 0.13 * W.sneak - 0.04 * W.run + Math.abs(S(p)) * 0.045 * mv + breath * 0.008 + W.attack * (A.ant * 0.1 - A.strike * 0.05);
  c.root.position.z = W.attack * A.strike * 0.3;
  R.torso.rotation.x = 0.15 + 0.08 * W.walk + 0.4 * W.run + 0.45 * W.sneak + W.attack * (-A.ant * 0.3 + A.strike * 0.5) + breath * 0.012;
  R.torso.rotation.z = S(p) * 0.07 * mv + 0.04 * W.idle * S(t * 0.4);
  R.torso.rotation.y = S(p) * 0.12 * mv - 0.25 * W.idle;
  // hoofd: kijkt naar zijn pop (in rust), knakt opzij, draait om bij rondkijken
  const turn = (t % 7) / 7, look180 = turn < 0.5 ? ease(turn / 0.5) * 1.8 : turn < 0.62 ? 1.8 : 1.8 * (1 - ease((turn - 0.62) / 0.06));
  R.neck.rotation.z = W.idle * (0.3 + tilt * 0.4) + W.look * (0.2 + tilt * 0.3) + W.walk * (0.12 + tilt * 0.15) + W.sneak * 0.45 + W.run * S(t * 25) * 0.06 + W.attack * (A.ant * 0.6 + A.strike * 0.15);
  R.neck.rotation.y = W.idle * (yaw * 0.3 + 0.45) + W.look * look180 * (Math.floor(t / 7) % 2 ? 1 : -1) + W.walk * yaw * 0.2 - S(p) * 0.08 * mv;
  R.neck.rotation.x = -0.1 + 0.25 * W.idle - 0.3 * W.run - 0.4 * W.sneak - W.attack * A.strike * 0.3;
  const hj = jolt(c, "head", R.neck.rotation.z + R.torso.rotation.z + R.torso.rotation.x);
  R.eyeHang.rotation.z = spring(sp, "eyeZ", -(R.neck.rotation.z + R.torso.rotation.z) - hj * 0.02, 40, 2.5, c.dt);
  R.eyeHang.rotation.x = spring(sp, "eyeX", -(R.neck.rotation.x + R.torso.rotation.x) * 0.8, 40, 2.5, c.dt);
  R.mouth.scale.y = 1 + W.attack * A.strike * 0.7 + W.idle * Math.max(0, S(t * 0.9)) * 0.15;
  // de trucjes met de pop
  const tr = sn.trick, play = 1;
  let cx = 0, cz = 0, cy = 0;
  if (tr === "dance") { cx = S(t * 5) * 0.35; cz = S(t * 2.5) * 0.25; cy = Math.abs(S(t * 5)) * 0.06; }
  else if (tr === "bow") { cx = 0.6 * Math.max(0, S(t * 1.5)); }
  else if (tr === "wave") { cz = S(t * 7) * 0.4; }
  else { cx = S(t * 22) * 0.12; cz = S(t * 19) * 0.12; }
  for (const s of [-1, 1]) { const ph = p + (s > 0 ? 0 : Math.PI);
    R["hip" + s].rotation.x = -S(ph) * (0.5 * W.walk + 0.85 * W.run + 0.35 * W.sneak) - 0.4 * W.sneak - W.attack * A.strike * (s > 0 ? 0.6 : -0.2);
    R["kn" + s].rotation.x = Math.max(0, C(ph)) * (0.85 * W.walk + 1.35 * W.run + 0.7 * W.sneak) + 0.5 * W.sneak + W.attack * A.ant * 0.2;
    R["an" + s].rotation.x = -Math.max(0, C(ph)) * 0.22 * mv; }
  // rechterarm houdt het kruis vast (de pop danst eronder); linkerarm klauwt
  R["sh1"].rotation.x = -0.85 - 0.25 * W.run - 0.2 * W.sneak - W.attack * (A.ant * 0.9 + A.strike * 0.5) + cy * -2 + S(t * 1.3) * 0.03 + S(p) * 0.08 * mv;
  R["sh1"].rotation.z = 0.22 + W.attack * A.ant * 0.3; R["sh1"].rotation.y = -0.2 * play;
  R["el1"].rotation.x = -(0.8 + 0.2 * W.run + 0.3 * W.sneak + W.attack * 0.2);
  R["wr1"].rotation.x = 1.6 * play + cx * 0.6 - 0.3 * W.attack; R["wr1"].rotation.z = cz;
  R["sh-1"].rotation.x = -0.3 * W.idle - 0.4 * W.look + S(p) * (0.3 * W.walk + 0.6 * W.run) - 0.75 * W.sneak - W.attack * (A.ant * 2.2 + A.strike * 1.3) + S(t * 1.1) * 0.05;
  R["sh-1"].rotation.z = -(0.18 + 0.05 * S(t * 1.1) + W.attack * (A.ant * 0.6 - A.strike * 0.4));
  R["el-1"].rotation.x = -(0.5 * W.idle + 0.5 * W.look + 0.3 * W.walk + 0.5 * W.run + 0.85 * W.sneak + W.attack * A.ant * 0.2);
  R["wr-1"].rotation.x = 0.3 * W.idle + 0.5 * W.sneak - 0.3 * W.attack * A.strike;
  for (const s of [-1, 1]) R["fg" + s].forEach((segs, f) => { const pull = s > 0 ? 0.9 : Math.max(0, S(t * 3.2 + f * 1.3)) ** 2 * (W.idle + W.look + W.sneak) * 0.7;
    const grab = W.attack * (A.ant * -0.3 + A.hit * (1.3 + 0.1 * S(t * 30 + f)));
    segs[0].rotation.x = 0.25 + pull + grab; segs[1].rotation.x = 0.3 + pull * 0.8 + grab * 0.8; segs[2].rotation.x = 0.25 + pull * 0.5 + grab * 0.5; segs[0].rotation.z = (f - 1.5) * (0.08 + 0.25 * W.attack * A.ant); });
  const tj = jolt(c, "coat", R.torso.rotation.x + R.hips.position.y * 3);
  R.tails.forEach((tp, i) => { tp.rotation.x = spring(sp, "tail" + i, 0.25 + R.torso.rotation.x * -0.4 + W.run * 0.5 + W.walk * 0.15 - tj * 0.03, 55, 4, c.dt); tp.rotation.z = spring(sp, "tailz" + i, -R.torso.rotation.z * 1.2, 45, 4, c.dt); });
  // pop: hangt onder het kruis, slingert na met veren; armen en benen bungelen
  c.root.updateMatrixWorld(true);
  const cw = new THREE.Vector3(); R.ctrl.getWorldPosition(cw); c.root.worldToLocal(cw);
  const target = new THREE.Vector3(cw.x, Math.max(0.45, cw.y - 0.62), cw.z);
  const P = R.pup.position; if (!c.pupInit) { P.copy(target); c.pupInit = 1; }
  P.x = spring(sp, "px", target.x, 14, 1.6, c.dt); P.y = spring(sp, "py", target.y, 30, 2.5, c.dt); P.z = spring(sp, "pz", target.z, 14, 1.6, c.dt);
  const vx = sp.pxv || 0, vz = sp.pzv || 0;
  R.pBody.rotation.z = spring(sp, "pbz", -vx * 0.6 + cz * 0.8, 60, 4, c.dt); R.pBody.rotation.x = spring(sp, "pbx", vz * 0.6 + cx * 0.8, 60, 4, c.dt);
  R.pHead.rotation.z = spring(sp, "phz", -R.pBody.rotation.z * 0.8 + S(t * 3) * 0.15 * play, 80, 4, c.dt);
  R.pArms.forEach((a, i) => { a.rotation.z = (i ? 1 : -1) * 0.2 + spring(sp, "pa" + i, -vx * 1.2 + (i ? 1 : -1) * (cz * 2 + Math.max(0, cy) * 8), 50, 2.5, c.dt); a.rotation.x = spring(sp, "pax" + i, vz * 1.2 - (tr === "wave" && i ? 2.2 * play : 0), 50, 2.5, c.dt); });
  R.pLegs.forEach((l, i) => { l.rotation.x = spring(sp, "pl" + i, vz * 1.0 + (tr === "dance" ? S(t * 10 + i * Math.PI) * 0.6 * play : 0), 45, 2.4, c.dt); l.rotation.z = spring(sp, "plz" + i, -vx * 0.8, 45, 2.4, c.dt); });
  // draden van het kruis naar hoofd, handen en romp van de pop
  const ends = [R.pHead, R.pArms[1], R.pArms[0], R.pBody].map((o, i) => { const v = new THREE.Vector3(0, i === 0 ? 0.1 : i < 3 ? -0.13 : 0.0, 0); o.localToWorld(v); return c.root.worldToLocal(v); });
  const arr = R.strings.geometry.attributes.position.array;
  R.ctrlPts.forEach((cp, i) => { const a = new THREE.Vector3(); cp.getWorldPosition(a); c.root.worldToLocal(a); arr.set([a.x, a.y, a.z, ends[i].x, ends[i].y, ends[i].z], i * 6); });
  R.strings.geometry.attributes.position.needsUpdate = true; R.strings.geometry.computeBoundingSphere();
}

/* ======================= DOLLY (naar de schets): porseleinen pop in een lange bloemenjurk =======================
   Alleen zwart, rood, wit en oranje. */
const DCOL = { k: "#111014", r: "#b3121a", w: "#f1ede6", o: "#f0701a" };
// bol in stukken knippen: alleen de driehoeken waarvan het midden aan 'keep(richting)' voldoet
function sphereCut(r, ws, hs, keep) { const g = new THREE.SphereGeometry(r, ws, hs).toNonIndexed(), P = g.attributes.position, U = g.attributes.uv, N = g.attributes.normal, outP = [], outU = [], outN = [], v = new THREE.Vector3();
  for (let i = 0; i < P.count; i += 3) { v.set(0, 0, 0); for (let k = 0; k < 3; k++) v.x += P.getX(i + k), v.y += P.getY(i + k), v.z += P.getZ(i + k); v.normalize();
    if (!keep(v)) continue; for (let k = 0; k < 3; k++) { outP.push(P.getX(i + k), P.getY(i + k), P.getZ(i + k)); outU.push(U.getX(i + k), U.getY(i + k)); outN.push(N.getX(i + k), N.getY(i + k), N.getZ(i + k)); } }
  const o = new THREE.BufferGeometry(); o.setAttribute("position", new THREE.Float32BufferAttribute(outP, 3)); o.setAttribute("uv", new THREE.Float32BufferAttribute(outU, 2)); o.setAttribute("normal", new THREE.Float32BufferAttribute(outN, 3)); return o; }
// het gat in haar hoofd (rechtsboven), met een grillige rand
const HOLE = new THREE.Vector3(0.62, 0.66, 0.42).normalize();
const inHole = (v) => { const ang = v.angleTo(HOLE), ref = Math.abs(HOLE.y) < 0.9 ? new THREE.Vector3(0, 1, 0) : new THREE.Vector3(1, 0, 0), a = new THREE.Vector3().crossVectors(HOLE, ref).normalize(), b = new THREE.Vector3().crossVectors(HOLE, a), p = v.clone().sub(HOLE.clone().multiplyScalar(v.dot(HOLE))), th = Math.atan2(p.dot(b), p.dot(a));
  return ang < 0.4 + 0.09 * Math.sin(th * 5) + 0.05 * Math.sin(th * 11 + 1) + 0.03 * Math.sin(th * 23); };
// algemene 'knip'-shader: per pixel weggooien wat niet bij dit onderdeel hoort (gladde randen i.p.v. trapjes)
const GLSL_HOLE = `float holeLim(vec3 hv){ vec3 hp = hv - uHole * dot(hv, uHole); float hth = atan(dot(hp, uB), dot(hp, uA)); return 0.4 + 0.09 * sin(hth * 5.) + 0.05 * sin(hth * 11. + 1.) + 0.03 * sin(hth * 23.) + 0.014 * sin(hth * 61.) + 0.008 * sin(hth * 97.); }
bool inHoleG(vec3 hv, float shrink){ return acos(clamp(dot(hv, uHole), -1., 1.)) < holeLim(hv) - shrink; }
bool inJawG(vec3 hv){ if (hv.z < 0.5) return false; float th = acos(clamp(hv.y, -1., 1.)), ph = atan(hv.x, hv.z); float top = 1.95 + 0.025 * sin(ph * 30.); return th > top && th < 2.55 && abs(ph) < 0.42 - (th - 1.95) * 0.2; }`;
function maskMat(mat, key, offset, body) { const [A, B] = holeBasis();
  mat.onBeforeCompile = sh => { Object.assign(sh.uniforms, { uHole: { value: HOLE }, uA: { value: A }, uB: { value: B }, uOff: { value: offset || new THREE.Vector3() } });
    sh.vertexShader = "varying vec3 vOP;\n" + sh.vertexShader.replace("#include <begin_vertex>", "#include <begin_vertex>\nvOP = position;");
    sh.fragmentShader = "varying vec3 vOP; uniform vec3 uHole; uniform vec3 uA; uniform vec3 uB; uniform vec3 uOff;\n" + GLSL_HOLE + "\n" + sh.fragmentShader.replace("void main() {", "void main() {\n vec3 hv = normalize(vOP - uOff);\n " + body); };
  mat.customProgramCacheKey = () => "mask" + key; return mat; }
function holeBasis() { const ref = new THREE.Vector3(0, 1, 0), a = new THREE.Vector3().crossVectors(HOLE, ref).normalize(), b = new THREE.Vector3().crossVectors(HOLE, a); return [a, b]; }
function holeMat(mat, shrink) { const [A, B] = holeBasis();
  mat.onBeforeCompile = sh => { sh.uniforms.uHole = { value: HOLE }; sh.uniforms.uA = { value: A }; sh.uniforms.uB = { value: B }; sh.uniforms.uShrink = { value: shrink };
    sh.vertexShader = "varying vec3 vOP;\n" + sh.vertexShader.replace("#include <begin_vertex>", "#include <begin_vertex>\nvOP = position;");
    sh.fragmentShader = "varying vec3 vOP; uniform vec3 uHole; uniform vec3 uA; uniform vec3 uB; uniform float uShrink;\n" + sh.fragmentShader.replace("void main() {", `void main() {
      vec3 hv = normalize(vOP); float hang = acos(clamp(dot(hv, uHole), -1., 1.)); vec3 hp = hv - uHole * dot(hv, uHole); float hth = atan(dot(hp, uB), dot(hp, uA));
      float hlim = 0.4 + 0.09 * sin(hth * 5.) + 0.05 * sin(hth * 11. + 1.) + 0.03 * sin(hth * 23.) + 0.014 * sin(hth * 61.) + 0.008 * sin(hth * 97.) - uShrink;
      if (hang < hlim) discard;`); };
  mat.customProgramCacheKey = () => "hole" + shrink; return mat; }
// de kaak: onderste deel van het gezicht, scharniert open zoals bij een marionet
const inJaw = (v) => { if (v.z < 0.55) return false; const th = Math.acos(v.y), ph = Math.atan2(v.x, v.z); return th > 1.95 && th < 2.55 && Math.abs(ph) < 0.42 - (th - 1.95) * 0.2; };
function buildLola() {
  const root = new THREE.Group(), R = {};
  const PS = porcelainSet("#e6dfd3");
  const P = new THREE.MeshPhysicalMaterial({ map: PS.map, normalMap: PS.normal, normalScale: new THREE.Vector2(0.5, 0.5), roughnessMap: PS.rough, roughness: 1, clearcoat: 0.9, clearcoatRoughness: 0.08 });
  const BISQUE = new THREE.MeshStandardMaterial({ map: grimeTex("#cfc7ba", 2), roughness: 1, side: THREE.BackSide }); // ongeglazuurde binnenkant
  // jurk met bloemen (schets), geweven stof
  const flower = (g, x, y, r, col, line) => { for (let k = 0; k < 5; k++) { const a = k / 5 * Math.PI * 2; g.fillStyle = col; g.beginPath(); g.arc(x + C(a) * r * 0.62, y + S(a) * r * 0.62, r * 0.5, 0, 7); g.fill(); g.strokeStyle = line; g.lineWidth = r * 0.08; g.stroke(); } g.fillStyle = line; g.beginPath(); g.arc(x, y, r * 0.25, 0, 7); g.fill(); };
  const dressT = canvasTex(1024, 512, (g, w, h) => { g.fillStyle = "#e2dbcf"; g.fillRect(0, 0, w, h);
    for (let i = 0; i < 150; i++) { const col = [DCOL.r, DCOL.o, DCOL.w, DCOL.k][(Math.random() * 4) | 0]; flower(g, Math.random() * w, Math.random() * h, rnd(10, 26), col, col === DCOL.k ? DCOL.r : DCOL.k); }
    for (let i = 0; i < 40; i++) { g.fillStyle = `rgba(60,40,30,${rnd(0.03, 0.1)})`; g.beginPath(); g.ellipse(Math.random() * w, Math.random() * h, rnd(10, 50), rnd(6, 25), 0, 0, 7); g.fill(); }
    const gr = g.createLinearGradient(0, 0, 0, h); gr.addColorStop(0, "rgba(0,0,0,0)"); gr.addColorStop(0.75, "rgba(0,0,0,0)"); gr.addColorStop(1, "rgba(40,25,15,.35)"); g.fillStyle = gr; g.fillRect(0, 0, w, h); });
  const DR = new THREE.MeshPhysicalMaterial({ map: dressT, normalMap: fabricSet("#ffffff", 6).normal, normalScale: new THREE.Vector2(0.6, 0.6), roughness: 0.85, sheen: 0.4, sheenRoughness: 0.7, sheenColor: new THREE.Color("#ffffff"), side: THREE.DoubleSide });
  const LACE = new THREE.MeshStandardMaterial({ map: canvasTex(256, 64, (g, w, h) => { g.fillStyle = DCOL.w; g.fillRect(0, 0, w, h); g.fillStyle = DCOL.k; for (let x = 0; x < w; x += 16) for (let y = 6; y < h; y += 16) { g.beginPath(); g.arc(x + 8, y + 4, 3, 0, 7); g.fill(); } g.strokeStyle = DCOL.k; g.lineWidth = 2; for (let x = 0; x < w; x += 16) { g.beginPath(); g.arc(x + 8, h, 8, Math.PI, 0); g.stroke(); } }), roughness: 0.8, side: THREE.DoubleSide });
  // rood krullend haar
  const HS = furSet("#7a0a10", "#2a0204", "#a8201a"), CURL = new THREE.MeshPhysicalMaterial({ map: HS.map, normalMap: HS.normal, normalScale: new THREE.Vector2(1, 1), roughness: 0.55, sheen: 0.8, sheenRoughness: 0.4, sheenColor: new THREE.Color("#8a1010") });
  const HAIR = fur("#6e0a0e", "#2a0204", "#9a1a16", 2, 0.008); HAIR.userData.furLen = 0; const HAIRB = fur("#6e0a0e", "#2a0204", "#9a1a16", 2, 0.008); HAIRB.userData.furLen = 0.016;
  const BOW = new THREE.MeshPhysicalMaterial({ map: fabricSet(DCOL.k, 6, 0.1).map, color: "#ffffff", roughness: 0.4, sheen: 0.8, sheenColor: new THREE.Color("#444"), side: THREE.DoubleSide }), BLK = new THREE.MeshPhysicalMaterial({ color: DCOL.k, roughness: 0.25, clearcoat: 1 });
  const hips = R.hips = pivot(root, 0, 0.72, 0), torso = R.torso = pivot(hips, 0, 0, 0);
  // jurk (draaivorm) met kanten zoom; hangt aan een eigen scharnier zodat hij kan zwieren
  const dpv = R.dress = pivot(hips, 0, 0.0, 0);
  const pts = []; for (let i = 0; i <= 18; i++) { const y = i / 18; pts.push(new THREE.Vector2(0.13 + Math.pow(1 - y, 1.4) * 0.34 + S(y * 50) * 0.004, y * 0.98 - 0.7)); }
  const dgeo = new THREE.LatheGeometry(pts, 72), dp = dgeo.attributes.position; for (let i = 0; i < dp.count; i++) { const y = dp.getY(i); if (y < -0.3) { const a = Math.atan2(dp.getZ(i), dp.getX(i)), f = (-0.3 - y) * 0.06; dp.setX(i, dp.getX(i) + C(a) * S(a * 9) * f); dp.setZ(i, dp.getZ(i) + S(a) * S(a * 9) * f); } } dgeo.computeVertexNormals(); // plooien
  const dress = M(dgeo, DR); dpv.add(dress); R.dressMesh = dress;
  { const hem = new THREE.CylinderGeometry(0.48, 0.51, 0.07, 72, 1, true), hp = hem.attributes.position; for (let i = 0; i < hp.count; i++) { const a = Math.atan2(hp.getZ(i), hp.getX(i)); if (hp.getY(i) < 0) hp.setY(i, hp.getY(i) + S(a * 24) * 0.012); } dpv.add(M(hem, LACE, 0, -0.69, 0)); }
  torso.add(M(CAP(0.12, 0.2), DR, 0, 0.42, 0, 1, 1, 0.78));
  const chestF = pivot(torso, 0, 0.42, 0.1); for (let k = 0; k < 5; k++) { const a = k / 5 * Math.PI * 2; chestF.add(M(SPH(0.035, 14), new THREE.MeshPhysicalMaterial({ color: DCOL.r, roughness: 0.5, sheen: 1, sheenColor: new THREE.Color("#ff5040") }), C(a) * 0.035, S(a) * 0.035, 0, 1, 1, 0.4)); } chestF.add(M(SPH(0.02, 10), BLK, 0, 0, 0.01));
  for (let i = 0; i < 18; i++) { const a = i / 18 * Math.PI * 2; torso.add(M(SPH(0.03, 8), LACE, C(a) * 0.115, 0.6, S(a) * 0.1, 1.2, 0.6, 1.2)); }
  // ---- hoofd ----
  const neck = R.neck = pivot(torso, 0, 0.64, 0); neck.add(M(CAP(0.035, 0.06), P, 0, 0.05, 0)); { const col = new THREE.CylinderGeometry(0.06, 0.12, 0.07, 32, 1, true), cp2 = col.attributes.position; for (let i = 0; i < cp2.count; i++) if (cp2.getY(i) < 0) { const a = Math.atan2(cp2.getZ(i), cp2.getX(i)); cp2.setY(i, cp2.getY(i) + S(a * 16) * 0.008); } torso.add(M(col, LACE, 0, 0.64, 0)); }
  const head = R.head = pivot(neck, 0, 0.21, 0); const hs = pivot(head, 0, 0, 0); hs.scale.set(1, 1.05, 0.97);
  const face = faceTex((g, w, h) => { const PSi = PS.map.image; g.drawImage(PSi, 0, 0, w, h); g.fillStyle = "rgba(241,237,230,.55)"; g.fillRect(0, 0, w, h); const cx = w * 0.25, cy = h * 0.52;
    for (const s of [-1, 1]) { g.fillStyle = "rgba(240,112,26,.32)"; g.beginPath(); g.ellipse(cx + s * 72, cy + 42, 36, 20, 0, 0, 7); g.fill();
      g.strokeStyle = DCOL.k; g.lineWidth = 3; for (let k = 0; k < 7; k++) { g.beginPath(); g.moveTo(cx + s * (30 + k * 8), cy - 40); g.lineTo(cx + s * (27 + k * 9), cy - 56); g.stroke(); }
      g.lineWidth = 4; g.beginPath(); g.arc(cx + s * 55, cy - 64, 24, Math.PI * 1.15, Math.PI * 1.85); g.stroke();
      // donkere oogkassen
      const eg = g.createRadialGradient(cx + s * 55, cy - 15, 10, cx + s * 55, cy - 15, 40); eg.addColorStop(0, "rgba(17,16,20,.9)"); eg.addColorStop(1, "rgba(17,16,20,0)"); g.fillStyle = eg; g.beginPath(); g.arc(cx + s * 55, cy - 15, 40, 0, 7); g.fill(); }
    // rode lippen (boven- en onderlip vallen netjes op hoofd en kaak)
    g.fillStyle = DCOL.r; g.beginPath(); g.moveTo(cx - 32, cy + 60); g.quadraticCurveTo(cx - 12, cy + 48, cx, cy + 55); g.quadraticCurveTo(cx + 12, cy + 48, cx + 32, cy + 60); g.quadraticCurveTo(cx, cy + 86, cx - 32, cy + 60); g.fill();
    g.strokeStyle = DCOL.k; g.lineWidth = 2; for (const s of [-1, 1]) for (let k = 0; k < 4; k++) { const x = cx + s * (38 + k * 12), y = cy + 62 - k * 6; g.beginPath(); g.moveTo(x - 5, y - 6); g.lineTo(x + 5, y + 6); g.stroke(); }
    // barsten, ook vanuit het gat in het hoofd
    const crack = (x, y, a, l, dp) => { if (dp <= 0) return; const x2 = x + C(a) * l, y2 = y + S(a) * l; g.lineWidth = dp * 0.6; g.beginPath(); g.moveTo(x, y); g.lineTo(x2, y2); g.stroke(); crack(x2, y2, a + rnd(-0.6, 0.6), l * 0.75, dp - 1); if (Math.random() < 0.5) crack(x2, y2, a + rnd(0.6, 1.2), l * 0.5, dp - 2); };
    for (let k = 0; k < 7; k++) crack(430 + rnd(-30, 30), 150 + rnd(-20, 30), rnd(0, 6.3), 40, 6);
    crack(cx - 90, cy + 20, 0.4, 32, 5); crack(cx + 40, cy - 120, 1.5, 40, 6); });
  const FM = new THREE.MeshPhysicalMaterial({ map: face, normalMap: PS.normal, normalScale: new THREE.Vector2(0.35, 0.35), roughnessMap: PS.rough, roughness: 1, clearcoat: 0.95, clearcoatRoughness: 0.08 });
  maskMat(FM, "face", null, "if (inHoleG(hv, 0.) || inJawG(hv)) discard;"); hs.add(M(SPH(0.25, 128), FM));
  maskMat(BISQUE, "inner", null, "if (inHoleG(hv, 0.035) || inJawG(hv)) discard;"); hs.add(M(SPH(0.238, 128), BISQUE));
  { const BI2 = new THREE.MeshStandardMaterial({ map: grimeTex("#bfb6a8", 2), roughness: 1 }); maskMat(BI2, "inner2", null, "if (inHoleG(hv, 0.035) || inJawG(hv)) discard;"); hs.add(M(SPH(0.2385, 128), BI2)); } // dikte van het porselein + binnenkant zichtbaar door het gat
  hs.add(M(SPH(0.2, 24), plastic("#050405", 1), 0, -0.02, 0)); // donker binnenin
  // losse scherfjes op de rand van het gat
  for (let i = 0; i < 6; i++) { const d = HOLE.clone().applyAxisAngle(new THREE.Vector3(rnd(-1, 1), rnd(-1, 1), rnd(-1, 1)).normalize(), 0.42).multiplyScalar(0.252); const sh = M(new THREE.TetrahedronGeometry(rnd(0.012, 0.022)), P, d.x, d.y, d.z); sh.rotation.set(rnd(0, 6), rnd(0, 6), rnd(0, 6)); hs.add(sh); }
  // kaak
  const jaw = R.jaw = pivot(hs, 0, -0.085, 0.02); { const off = new THREE.Vector3(0, 0.085, -0.02); const FJ = FM.clone(); maskMat(FJ, "jaw", off, "if (!inJawG(hv)) discard;"); const jg = new THREE.SphereGeometry(0.25, 128, 96); jg.translate(0, 0.085, -0.02); jaw.add(M(jg, FJ));
    const BJ = BISQUE.clone(); maskMat(BJ, "jawin", off, "if (!inJawG(hv)) discard;"); const ji = new THREE.SphereGeometry(0.238, 128, 96); ji.translate(0, 0.085, -0.02); jaw.add(M(ji, BJ)); }
  for (let i = 0; i < 8; i++) hs.add(M(new THREE.ConeGeometry(0.008, 0.02, 5), new THREE.MeshPhysicalMaterial({ color: DCOL.w, roughness: 0.3, clearcoat: 1 }), -0.035 + i * 0.01, -0.098, 0.215 - Math.abs(i - 3.5) * 0.004)).children; // tandjes
  hs.children.slice(-8).forEach(o => o.rotation.x = Math.PI);
  // glazen ogen in de kassen
  for (const s of [-1, 1]) { const ex = s * 0.08, ey = 0.022, ez = 0.228; const e = M(SPH(0.042, 32), new THREE.MeshPhysicalMaterial({ color: "#060608", roughness: 0.04, clearcoat: 1, clearcoatRoughness: 0.02 }), ex, ey, ez - 0.012, 1, 1, 0.75); hs.add(e);
    const ir = M(new THREE.CircleGeometry(0.016, 24), new THREE.MeshStandardMaterial({ color: "#3a0306", emissive: "#a0060c", emissiveIntensity: 0.4, transparent: true, opacity: 0.85 }), ex, ey, ez + 0.0185); R["iris" + s] = ir; hs.add(ir);
    hs.add(rot(M(new THREE.TorusGeometry(0.045, 0.006, 8, 24, Math.PI), P, ex, ey + 0.004, ez - 0.004), "z", 0)); }
  // rood krulhaar: een kapje (niet over het gezicht en niet over het gat), knotten en hangende pijpenkrullen
  maskMat(HAIR, "cap", null, "{ float ph = atan(hv.x, hv.z); if (acos(clamp(dot(hv, uHole), -1., 1.)) < holeLim(hv) + 0.1 || (hv.z > 0.2 && hv.y < 0.6 + 0.05 * sin(ph * 17.) + 0.03 * sin(ph * 41.))) discard; }"); const cap = M(SPH(0.262, 96), HAIR); hs.add(cap);
    for (let i = 0; i < 70; i++) { const d = new THREE.Vector3(rnd(-1, 1), rnd(-0.2, 1), rnd(-1, 0.35)).normalize(); if (d.angleTo(HOLE) < 0.58 || (d.z > 0.25 && d.y < 0.62)) continue; const pos = d.clone().multiplyScalar(0.268), ring = M(new THREE.TorusGeometry(rnd(0.018, 0.028), rnd(0.008, 0.011), 8, 18), CURL, pos.x, pos.y, pos.z); ring.lookAt(pos.clone().multiplyScalar(3)); ring.rotateX(rnd(-1.2, 1.2)); ring.rotateY(rnd(-1, 1)); hs.add(ring); }
  for (const s of [-1, 1]) { const bun = R["bun" + s] = pivot(hs, s * 0.27, 0.06, -0.03); bun.add(M(SPH(0.075, 20), HAIRB)); for (let i = 0; i < 30; i++) { const d = new THREE.Vector3(rnd(-1, 1), rnd(-1, 1), rnd(-1, 1)).normalize(), pos = d.clone().multiplyScalar(0.08), ring = M(new THREE.TorusGeometry(rnd(0.016, 0.024), 0.009, 8, 16), CURL, pos.x, pos.y, pos.z); ring.lookAt(pos.clone().multiplyScalar(3)); ring.rotateX(rnd(-1, 1)); bun.add(ring); } }
  // pijpenkrullen: spiraalbuizen die als veren meebewegen
  R.curls = [];
  const curlGeo = (len, rad) => { const pts2 = []; for (let i = 0; i <= 60; i++) { const k = i / 60, a = k * Math.PI * 2 * 4.5, rr = rad * (1 - k * 0.3); pts2.push(new THREE.Vector3(C(a) * rr, -k * len, S(a) * rr)); } return new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts2), 120, 0.011, 7); };
  const spots = [[-0.27, -0.02, -0.05], [-0.24, -0.05, -0.12], [-0.2, -0.05, -0.18], [0.27, -0.02, -0.05], [0.24, -0.05, -0.12], [0.2, -0.05, -0.18], [-0.1, -0.08, -0.22], [0.1, -0.08, -0.22], [0, -0.1, -0.24]];
  for (const [x, y, z] of spots) { const cp = pivot(hs, x, y, z), L = rnd(0.22, 0.34); cp.add(M(curlGeo(L, rnd(0.022, 0.03)), CURL)); cp.userData.v = 0; cp.userData.a = 0; cp.userData.vz = 0; cp.userData.az = 0; R.curls.push(cp); }
  // grote zwarte strik
  const bow = R.bow = pivot(hs, -0.12, 0.25, 0.06); bow.rotation.z = 0.4; bow.rotation.x = -0.3;
  const RIB = new THREE.MeshPhysicalMaterial({ map: fabricSet(DCOL.r, 8, 0.15).map, normalMap: fabricSet(DCOL.r, 8, 0.15).normal, roughness: 0.45, sheen: 0.8, sheenRoughness: 0.4, sheenColor: new THREE.Color("#ff3a30"), side: THREE.DoubleSide });
  for (const s of [-1, 1]) { const loop = M(new THREE.TorusGeometry(0.055, 0.016, 10, 28), RIB, s * 0.07, 0.005, 0); loop.scale.set(1.35, 0.95, 0.45); loop.rotation.z = s * 0.15; bow.add(loop);
    const edge = M(new THREE.TorusGeometry(0.055, 0.004, 6, 28), BLK, s * 0.07, 0.005, 0.008); edge.scale.set(1.38, 0.98, 0.45); edge.rotation.z = s * 0.15; bow.add(edge);
    const tail = M(new THREE.BoxGeometry(0.03, 0.15, 0.006), RIB, s * 0.035, -0.08, -0.005); tail.rotation.z = s * 0.4; bow.add(tail); }
  bow.add(M(SPH(0.026, 16), RIB, 0, 0.005, 0.005, 1, 1.1, 0.7));
  // ---- armen: klokmouwen met kant, porseleinen handjes met kogelpols en echte vingers ----
  for (const s of [-1, 1]) {
    const sh = R["sh" + s] = pivot(torso, s * 0.14, 0.55, 0); sh.add(M(SPH(0.05), DR)); limb(sh, 0.045, 0.2, DR);
    const el = R["el" + s] = pivot(sh, 0, -0.26, 0); el.add(M(SPH(0.05), DR));
    const sl = R["sl" + s] = pivot(el, 0, 0, 0); sl.add(M(new THREE.CylinderGeometry(0.05, 0.1, 0.24, 28, 1, true), DR, 0, -0.12, 0)); sl.add(M(new THREE.CylinderGeometry(0.1, 0.115, 0.05, 28, 1, true), LACE, 0, -0.26, 0));
    const wr = R["wr" + s] = pivot(el, 0, -0.24, 0); wr.add(M(CAP(0.022, 0.05), P, 0, -0.02, 0)); wr.add(M(SPH(0.026), P, 0, -0.06, 0));
    const hand = pivot(wr, 0, -0.065, 0); hand.add(M(SPH(0.036, 20), P, 0, -0.03, 0, 1, 1.15, 0.55));
    R["fing" + s] = [];
    for (let f = 0; f < 4; f++) { const L = [0.028, 0.022].map(v => v * (f === 1 || f === 2 ? 1.15 : f === 3 ? 0.85 : 1)); let pv = pivot(hand, (f - 1.5) * 0.017, -0.068, 0.004); const segs = [];
      for (let k = 0; k < 2; k++) { const sg = pivot(pv, 0, 0, 0); segs.push(sg); sg.add(M(CAP(0.0075 - k * 0.001, L[k], 6), P, 0, -L[k] / 2 - 0.004, 0)); pv = pivot(sg, 0, -L[k] - 0.008, 0); }
      R["fing" + s].push(segs); }
    const th = R["th" + s] = pivot(hand, -s * 0.028, -0.03, 0.012); th.rotation.z = s * 0.7; th.add(M(CAP(0.008, 0.025, 6), P, 0, -0.018, 0));
  }
  // beentjes en lakschoentjes
  for (const s of [-1, 1]) { const hp = R["hip" + s] = pivot(hips, s * 0.07, -0.15, 0); limb(hp, 0.04, 0.24, P);
    const kn = R["kn" + s] = pivot(hp, 0, -0.3, 0); limb(kn, 0.035, 0.18, P); const an = R["an" + s] = pivot(kn, 0, -0.25, 0);
    an.add(M(SPH(0.06), BLK, 0, -0.01, 0.03, 0.9, 0.6, 1.5)); an.add(rot(M(new THREE.TorusGeometry(0.035, 0.006, 6, 12), BLK, 0, 0.02, 0.02), "x", Math.PI / 2)); an.add(M(SPH(0.01), new THREE.MeshPhysicalMaterial({ color: DCOL.w, roughness: 0.2, clearcoat: 1 }), s * 0.035, 0.015, 0.035)); }
  return { root, R, height: 1.55, labels: { idle: "🧍 Stilstaan", look: "👀 Hoofd draaien", walk: "🚶 Lopen", sneak: "🩰 Op tenen sluipen", run: "🏃 Rennen", attack: "😱 Aanval" } };
}
// ---------------- animaties van Dolly ----------------
// een veer die een doelwaarde achterna loopt (voor jurk, krullen en strik): geeft natuurlijk na-zwiepen
function spring(o, key, target, k, d, dt) { const n = Math.max(1, Math.ceil(dt * 240)), h = dt / n; let v = o[key + "v"] || 0, x = o[key] || 0; for (let s = 0; s < n; s++) { v += ((target - x) * k - v * d) * h; x += v * h; } o[key + "v"] = v; o[key] = x; return x; }
const ease = (x) => x < 0 ? 0 : x > 1 ? 1 : x * x * (3 - 2 * x);
function buildDollyLief() {
  const root = new THREE.Group(), R = {};
  const PS = cleanPorcelainSet("#eee6da");
  const P = new THREE.MeshPhysicalMaterial({ map: PS.map, normalMap: PS.normal, normalScale: new THREE.Vector2(0.5, 0.5), roughnessMap: PS.rough, roughness: 1, clearcoat: 0.9, clearcoatRoughness: 0.08 });
  const BISQUE = new THREE.MeshStandardMaterial({ map: grimeTex("#cfc7ba", 2), roughness: 1, side: THREE.BackSide }); // ongeglazuurde binnenkant
  // jurk met bloemen (schets), geweven stof
  const flower = (g, x, y, r, col, line) => { for (let k = 0; k < 5; k++) { const a = k / 5 * Math.PI * 2; g.fillStyle = col; g.beginPath(); g.arc(x + C(a) * r * 0.62, y + S(a) * r * 0.62, r * 0.5, 0, 7); g.fill(); g.strokeStyle = line; g.lineWidth = r * 0.08; g.stroke(); } g.fillStyle = line; g.beginPath(); g.arc(x, y, r * 0.25, 0, 7); g.fill(); };
  const dressT = canvasTex(1024, 512, (g, w, h) => { g.fillStyle = "#e2dbcf"; g.fillRect(0, 0, w, h);
    for (let i = 0; i < 150; i++) { const col = [DCOL.r, DCOL.o, DCOL.w, DCOL.k][(Math.random() * 4) | 0]; flower(g, Math.random() * w, Math.random() * h, rnd(10, 26), col, col === DCOL.k ? DCOL.r : DCOL.k); }
    for (let i = 0; i < 0; i++) { g.fillStyle = `rgba(60,40,30,${rnd(0.03, 0.1)})`; g.beginPath(); g.ellipse(Math.random() * w, Math.random() * h, rnd(10, 50), rnd(6, 25), 0, 0, 7); g.fill(); }
    const gr = g.createLinearGradient(0, 0, 0, h); gr.addColorStop(0, "rgba(0,0,0,0)"); gr.addColorStop(0.75, "rgba(0,0,0,0)"); gr.addColorStop(1, "rgba(40,25,15,0)"); g.fillStyle = gr; g.fillRect(0, 0, w, h); });
  const DR = new THREE.MeshPhysicalMaterial({ map: dressT, normalMap: fabricSet("#ffffff", 6).normal, normalScale: new THREE.Vector2(0.6, 0.6), roughness: 0.85, sheen: 0.4, sheenRoughness: 0.7, sheenColor: new THREE.Color("#ffffff"), side: THREE.DoubleSide });
  const LACE = new THREE.MeshStandardMaterial({ map: canvasTex(256, 64, (g, w, h) => { g.fillStyle = DCOL.w; g.fillRect(0, 0, w, h); g.fillStyle = DCOL.k; for (let x = 0; x < w; x += 16) for (let y = 6; y < h; y += 16) { g.beginPath(); g.arc(x + 8, y + 4, 3, 0, 7); g.fill(); } g.strokeStyle = DCOL.k; g.lineWidth = 2; for (let x = 0; x < w; x += 16) { g.beginPath(); g.arc(x + 8, h, 8, Math.PI, 0); g.stroke(); } }), roughness: 0.8, side: THREE.DoubleSide });
  // rood krullend haar
  const HS = furSet("#7a0a10", "#2a0204", "#a8201a"), CURL = new THREE.MeshPhysicalMaterial({ map: HS.map, normalMap: HS.normal, normalScale: new THREE.Vector2(1, 1), roughness: 0.55, sheen: 0.8, sheenRoughness: 0.4, sheenColor: new THREE.Color("#8a1010") });
  const HAIR = fur("#6e0a0e", "#2a0204", "#9a1a16", 2, 0.008); HAIR.userData.furLen = 0; const HAIRB = fur("#6e0a0e", "#2a0204", "#9a1a16", 2, 0.008); HAIRB.userData.furLen = 0.016;
  const BOW = new THREE.MeshPhysicalMaterial({ map: fabricSet(DCOL.k, 6, 0.1).map, color: "#ffffff", roughness: 0.4, sheen: 0.8, sheenColor: new THREE.Color("#444"), side: THREE.DoubleSide }), BLK = new THREE.MeshPhysicalMaterial({ color: DCOL.k, roughness: 0.25, clearcoat: 1 });
  const hips = R.hips = pivot(root, 0, 0.72, 0), torso = R.torso = pivot(hips, 0, 0, 0);
  // jurk (draaivorm) met kanten zoom; hangt aan een eigen scharnier zodat hij kan zwieren
  const dpv = R.dress = pivot(hips, 0, 0.0, 0);
  const pts = []; for (let i = 0; i <= 18; i++) { const y = i / 18; pts.push(new THREE.Vector2(0.13 + Math.pow(1 - y, 1.4) * 0.34 + S(y * 50) * 0.004, y * 0.98 - 0.7)); }
  const dgeo = new THREE.LatheGeometry(pts, 72), dp = dgeo.attributes.position; for (let i = 0; i < dp.count; i++) { const y = dp.getY(i); if (y < -0.3) { const a = Math.atan2(dp.getZ(i), dp.getX(i)), f = (-0.3 - y) * 0.06; dp.setX(i, dp.getX(i) + C(a) * S(a * 9) * f); dp.setZ(i, dp.getZ(i) + S(a) * S(a * 9) * f); } } dgeo.computeVertexNormals(); // plooien
  const dress = M(dgeo, DR); dpv.add(dress); R.dressMesh = dress;
  { const hem = new THREE.CylinderGeometry(0.48, 0.51, 0.07, 72, 1, true), hp = hem.attributes.position; for (let i = 0; i < hp.count; i++) { const a = Math.atan2(hp.getZ(i), hp.getX(i)); if (hp.getY(i) < 0) hp.setY(i, hp.getY(i) + S(a * 24) * 0.012); } dpv.add(M(hem, LACE, 0, -0.69, 0)); }
  torso.add(M(CAP(0.12, 0.2), DR, 0, 0.42, 0, 1, 1, 0.78));
  const chestF = pivot(torso, 0, 0.42, 0.1); for (let k = 0; k < 5; k++) { const a = k / 5 * Math.PI * 2; chestF.add(M(SPH(0.035, 14), new THREE.MeshPhysicalMaterial({ color: DCOL.r, roughness: 0.5, sheen: 1, sheenColor: new THREE.Color("#ff5040") }), C(a) * 0.035, S(a) * 0.035, 0, 1, 1, 0.4)); } chestF.add(M(SPH(0.02, 10), BLK, 0, 0, 0.01));
  for (let i = 0; i < 18; i++) { const a = i / 18 * Math.PI * 2; torso.add(M(SPH(0.03, 8), LACE, C(a) * 0.115, 0.6, S(a) * 0.1, 1.2, 0.6, 1.2)); }
  // ---- hoofd ----
  const neck = R.neck = pivot(torso, 0, 0.64, 0); neck.add(M(CAP(0.035, 0.06), P, 0, 0.05, 0)); { const col = new THREE.CylinderGeometry(0.06, 0.12, 0.07, 32, 1, true), cp2 = col.attributes.position; for (let i = 0; i < cp2.count; i++) if (cp2.getY(i) < 0) { const a = Math.atan2(cp2.getZ(i), cp2.getX(i)); cp2.setY(i, cp2.getY(i) + S(a * 16) * 0.008); } torso.add(M(col, LACE, 0, 0.64, 0)); }
  const head = R.head = pivot(neck, 0, 0.21, 0); const hs = pivot(head, 0, 0, 0); hs.scale.set(1, 1.05, 0.97);
  const face = faceTex((g, w, h) => { const PSi = PS.map.image; g.drawImage(PSi, 0, 0, w, h); const cx = w * 0.25, cy = h * 0.52;
    for (const s of [-1, 1]) {
      // blosjes
      const bl = g.createRadialGradient(cx + s * 74, cy + 38, 2, cx + s * 74, cy + 38, 40); bl.addColorStop(0, "rgba(240,112,26,.45)"); bl.addColorStop(1, "rgba(240,112,26,0)"); g.fillStyle = bl; g.beginPath(); g.arc(cx + s * 74, cy + 38, 40, 0, 7); g.fill();
      // zachte oogschaduw en wimpers die omhoog krullen
      const eg = g.createRadialGradient(cx + s * 55, cy - 15, 18, cx + s * 55, cy - 15, 38); eg.addColorStop(0, "rgba(200,150,140,.25)"); eg.addColorStop(1, "rgba(200,150,140,0)"); g.fillStyle = eg; g.beginPath(); g.arc(cx + s * 55, cy - 15, 38, 0, 7); g.fill();
      g.strokeStyle = DCOL.k; g.lineWidth = 3; g.lineCap = "round"; g.beginPath(); g.arc(cx + s * 55, cy - 12, 31, Math.PI * 1.12, Math.PI * 1.88); g.stroke(); for (let k = 0; k < 3; k++) { const a = Math.PI * (s > 0 ? 1.78 + k * 0.05 : 1.22 - k * 0.05); g.beginPath(); g.moveTo(cx + s * 55 + Math.cos(a) * 31, cy - 12 + Math.sin(a) * 31); g.lineTo(cx + s * 55 + Math.cos(a) * 41, cy - 12 + Math.sin(a) * 39 - 3); g.stroke(); }
      // zachte, blije wenkbrauwen
      g.strokeStyle = "rgba(140,20,20,.85)"; g.lineWidth = 4; g.beginPath(); g.arc(cx + s * 55, cy - 40, 30, Math.PI * (s > 0 ? 1.25 : 1.25), Math.PI * (s > 0 ? 1.75 : 1.75)); g.stroke();
      // sproetjes
      g.fillStyle = "rgba(200,90,30,.45)"; for (let k = 0; k < 6; k++) { g.beginPath(); g.arc(cx + s * (50 + Math.random() * 40), cy + 18 + Math.random() * 25, 1.8, 0, 7); g.fill(); } }
    // lachende rode mond (mondhoeken omhoog)
    g.fillStyle = DCOL.r; g.beginPath(); g.moveTo(cx - 34, cy + 54); g.quadraticCurveTo(cx - 14, cy + 50, cx, cy + 56); g.quadraticCurveTo(cx + 14, cy + 50, cx + 34, cy + 54); g.quadraticCurveTo(cx, cy + 90, cx - 34, cy + 54); g.fill();
    g.strokeStyle = "rgba(120,10,10,.8)"; g.lineWidth = 2; g.beginPath(); g.moveTo(cx - 34, cy + 54); g.quadraticCurveTo(cx, cy + 68, cx + 34, cy + 54); g.stroke();
    g.fillStyle = "rgba(255,255,255,.5)"; g.beginPath(); g.ellipse(cx + 8, cy + 72, 8, 3, 0, 0, 7); g.fill();
    // kuiltjes
    g.strokeStyle = "rgba(160,60,40,.5)"; g.lineWidth = 2; for (const s of [-1, 1]) { g.beginPath(); g.arc(cx + s * 40, cy + 52, 6, s > 0 ? -0.5 : Math.PI - 1.2, s > 0 ? 1.2 : Math.PI + 0.5); g.stroke(); } });
  const FM = new THREE.MeshPhysicalMaterial({ map: face, normalMap: PS.normal, normalScale: new THREE.Vector2(0.35, 0.35), roughnessMap: PS.rough, roughness: 1, clearcoat: 0.95, clearcoatRoughness: 0.08 });
  hs.add(M(SPH(0.25, 128), FM));
  
  hs.add(M(SPH(0.2, 24), plastic("#050405", 1), 0, -0.02, 0)); // donker binnenin
  // losse scherfjes op de rand van het gat
  // kaak
  R.jaw = pivot(hs, 0, 0, 0);
  // glazen ogen in de kassen
  for (const s of [-1, 1]) { const ex = s * 0.08, ey = 0.022, ez = 0.228; const e = M(SPH(0.042, 32), new THREE.MeshPhysicalMaterial({ color: "#f4efe6", roughness: 0.1, clearcoat: 1, clearcoatRoughness: 0.02 }), ex, ey, ez - 0.008, 1, 1, 0.55); hs.add(e);
    const ir = M(new THREE.CircleGeometry(0.02, 28), new THREE.MeshStandardMaterial({ color: "#8a3a0c", roughness: 0.3, transparent: true, opacity: 0.92 }), ex, ey, ez + 0.0158); R["iris" + s] = ir; hs.add(ir); hs.add(M(new THREE.CircleGeometry(0.009, 20), new THREE.MeshBasicMaterial({ color: "#000" }), ex, ey, ez + 0.0162)); hs.add(M(new THREE.CircleGeometry(0.005, 12), new THREE.MeshBasicMaterial({ color: "#fff" }), ex - 0.008, ey + 0.008, ez + 0.0166));
    const lid = R["lid" + s] = pivot(hs, ex, ey, ez - 0.008); lid.add(M(new THREE.SphereGeometry(0.045, 24, 12, 0, Math.PI * 2, 0, Math.PI / 2), P, 0, 0, 0, 1, 1, 0.62)); lid.rotation.x = -1.8;
    hs.add(rot(M(new THREE.TorusGeometry(0.045, 0.006, 8, 24, Math.PI), P, ex, ey + 0.004, ez - 0.004), "z", 0)); }
  // rood krulhaar: een kapje (niet over het gezicht en niet over het gat), knotten en hangende pijpenkrullen
  maskMat(HAIR, "lcap", null, "{ float ph = atan(hv.x, hv.z); if ((hv.z > 0.2 && hv.y < 0.6 + 0.05 * sin(ph * 17.) + 0.03 * sin(ph * 41.))) discard; }"); const cap = M(SPH(0.262, 96), HAIR); hs.add(cap);
    for (let i = 0; i < 70; i++) { const d = new THREE.Vector3(rnd(-1, 1), rnd(-0.2, 1), rnd(-1, 0.35)).normalize(); if (d.z > 0.25 && d.y < 0.62) continue; const pos = d.clone().multiplyScalar(0.268), ring = M(new THREE.TorusGeometry(rnd(0.018, 0.028), rnd(0.008, 0.011), 8, 18), CURL, pos.x, pos.y, pos.z); ring.lookAt(pos.clone().multiplyScalar(3)); ring.rotateX(rnd(-1.2, 1.2)); ring.rotateY(rnd(-1, 1)); hs.add(ring); }
  for (let i = 0; i < 16; i++) { const a = rnd(-0.55, 0.55), y = rnd(0.5, 0.72), d = new THREE.Vector3(Math.sin(a) * Math.sqrt(1 - y * y), y, Math.cos(a) * Math.sqrt(1 - y * y)), pos = d.clone().multiplyScalar(0.262), ring = M(new THREE.TorusGeometry(rnd(0.02, 0.028), 0.01, 8, 18), CURL, pos.x, pos.y, pos.z); ring.lookAt(pos.clone().multiplyScalar(3)); ring.rotateX(rnd(-1, 1)); hs.add(ring); }
  for (const s of [-1, 1]) { const bun = R["bun" + s] = pivot(hs, s * 0.27, 0.06, -0.03); bun.add(M(SPH(0.075, 20), HAIRB)); for (let i = 0; i < 30; i++) { const d = new THREE.Vector3(rnd(-1, 1), rnd(-1, 1), rnd(-1, 1)).normalize(), pos = d.clone().multiplyScalar(0.08), ring = M(new THREE.TorusGeometry(rnd(0.016, 0.024), 0.009, 8, 16), CURL, pos.x, pos.y, pos.z); ring.lookAt(pos.clone().multiplyScalar(3)); ring.rotateX(rnd(-1, 1)); bun.add(ring); } }
  // pijpenkrullen: spiraalbuizen die als veren meebewegen
  R.curls = [];
  const curlGeo = (len, rad) => { const pts2 = []; for (let i = 0; i <= 60; i++) { const k = i / 60, a = k * Math.PI * 2 * 4.5, rr = rad * (1 - k * 0.3); pts2.push(new THREE.Vector3(C(a) * rr, -k * len, S(a) * rr)); } return new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts2), 120, 0.011, 7); };
  const spots = [[-0.27, -0.02, -0.05], [-0.24, -0.05, -0.12], [-0.2, -0.05, -0.18], [0.27, -0.02, -0.05], [0.24, -0.05, -0.12], [0.2, -0.05, -0.18], [-0.1, -0.08, -0.22], [0.1, -0.08, -0.22], [0, -0.1, -0.24]];
  for (const [x, y, z] of spots) { const cp = pivot(hs, x, y, z), L = rnd(0.22, 0.34); cp.add(M(curlGeo(L, rnd(0.022, 0.03)), CURL)); cp.userData.v = 0; cp.userData.a = 0; cp.userData.vz = 0; cp.userData.az = 0; R.curls.push(cp); }
  // grote zwarte strik
  const bow = R.bow = pivot(hs, -0.12, 0.25, 0.06); bow.rotation.z = 0.4; bow.rotation.x = -0.3;
  const RIB = new THREE.MeshPhysicalMaterial({ map: fabricSet(DCOL.r, 8, 0.15).map, normalMap: fabricSet(DCOL.r, 8, 0.15).normal, roughness: 0.45, sheen: 0.8, sheenRoughness: 0.4, sheenColor: new THREE.Color("#ff3a30"), side: THREE.DoubleSide });
  for (const s of [-1, 1]) { const loop = M(new THREE.TorusGeometry(0.055, 0.016, 10, 28), RIB, s * 0.07, 0.005, 0); loop.scale.set(1.35, 0.95, 0.45); loop.rotation.z = s * 0.15; bow.add(loop);
    const edge = M(new THREE.TorusGeometry(0.055, 0.004, 6, 28), BLK, s * 0.07, 0.005, 0.008); edge.scale.set(1.38, 0.98, 0.45); edge.rotation.z = s * 0.15; bow.add(edge);
    const tail = M(new THREE.BoxGeometry(0.03, 0.15, 0.006), RIB, s * 0.035, -0.08, -0.005); tail.rotation.z = s * 0.4; bow.add(tail); }
  bow.add(M(SPH(0.026, 16), RIB, 0, 0.005, 0.005, 1, 1.1, 0.7));
  // ---- armen: klokmouwen met kant, porseleinen handjes met kogelpols en echte vingers ----
  for (const s of [-1, 1]) {
    const sh = R["sh" + s] = pivot(torso, s * 0.14, 0.55, 0); sh.add(M(SPH(0.05), DR)); limb(sh, 0.045, 0.2, DR);
    const el = R["el" + s] = pivot(sh, 0, -0.26, 0); el.add(M(SPH(0.05), DR));
    const sl = R["sl" + s] = pivot(el, 0, 0, 0); sl.add(M(new THREE.CylinderGeometry(0.05, 0.1, 0.24, 28, 1, true), DR, 0, -0.12, 0)); sl.add(M(new THREE.CylinderGeometry(0.1, 0.115, 0.05, 28, 1, true), LACE, 0, -0.26, 0));
    const wr = R["wr" + s] = pivot(el, 0, -0.24, 0); wr.add(M(CAP(0.022, 0.05), P, 0, -0.02, 0)); wr.add(M(SPH(0.026), P, 0, -0.06, 0));
    const hand = pivot(wr, 0, -0.065, 0); hand.add(M(SPH(0.036, 20), P, 0, -0.03, 0, 1, 1.15, 0.55));
    R["fing" + s] = [];
    for (let f = 0; f < 4; f++) { const L = [0.028, 0.022].map(v => v * (f === 1 || f === 2 ? 1.15 : f === 3 ? 0.85 : 1)); let pv = pivot(hand, (f - 1.5) * 0.017, -0.068, 0.004); const segs = [];
      for (let k = 0; k < 2; k++) { const sg = pivot(pv, 0, 0, 0); segs.push(sg); sg.add(M(CAP(0.0075 - k * 0.001, L[k], 6), P, 0, -L[k] / 2 - 0.004, 0)); pv = pivot(sg, 0, -L[k] - 0.008, 0); }
      R["fing" + s].push(segs); }
    const th = R["th" + s] = pivot(hand, -s * 0.028, -0.03, 0.012); th.rotation.z = s * 0.7; th.add(M(CAP(0.008, 0.025, 6), P, 0, -0.018, 0));
  }
  // beentjes en lakschoentjes
  for (const s of [-1, 1]) { const hp = R["hip" + s] = pivot(hips, s * 0.07, -0.15, 0); limb(hp, 0.04, 0.24, P);
    const kn = R["kn" + s] = pivot(hp, 0, -0.3, 0); limb(kn, 0.035, 0.18, P); const an = R["an" + s] = pivot(kn, 0, -0.25, 0);
    an.add(M(SPH(0.06), BLK, 0, -0.01, 0.03, 0.9, 0.6, 1.5)); an.add(rot(M(new THREE.TorusGeometry(0.035, 0.006, 6, 12), BLK, 0, 0.02, 0.02), "x", Math.PI / 2)); an.add(M(SPH(0.01), new THREE.MeshPhysicalMaterial({ color: DCOL.w, roughness: 0.2, clearcoat: 1 }), s * 0.035, 0.015, 0.035)); }
  return { root, R, height: 1.55, labels: { idle: "🙂 Stilstaan", look: "👀 Nieuwsgierig", walk: "💃 Huppelen", sneak: "🤫 Verstoppertje", run: "🏃 Rennen", attack: "💃 Dansen" } };
}

// schoon porselein: glad, zonder barstjes
function cleanPorcelainSet(base) { const N = 512, [R0, G0, B0] = hex(base), n1 = fbm(N, 3, 5);
  return pbrSet("cpor" + base, N, 1, (x, y, i, o) => { const v = n1[i] * 0.05; o[0] = R0 * (1 - v); o[1] = G0 * (1 - v); o[2] = B0 * (1 - v * 1.5); o[3] = n1[i] * 0.04; o[4] = 0.12 + 0.1 * n1[i]; o[5] = 0; }, 2); }
function animDollyLief(c, t, st, w) {
  const R = c.R, W = w, mix = MIX(W), sp = c.sp || (c.sp = {}), mv = W.walk + W.sneak + W.run;
  c.cyc = (c.cyc || 0) + c.dt * mix({ walk: 1.7, sneak: 0.9, run: 2.4 }); const u = c.cyc * Math.PI * 2, breath = S(t * 1.8);
  // gewoontes in rust: zwaaien, een kniks maken of verlegen haar rok vasthouden
  const sn = snapper(c, "s", t, 2.6, 4.5, () => ({ act: ["wave", "curtsy", "shy", "none"][(Math.random() * 4) | 0], tilt: rnd(-0.3, 0.3), yaw: rnd(-0.4, 0.4), start: t }));
  const actT = (t - sn.start), act = (a) => W.idle * (sn.act === a ? ease(Math.min(1, actT / 0.5)) * (1 - ease(Math.max(0, (actT - 2.2) / 0.4))) : 0);
  const curtsy = act("curtsy"), wave = act("wave"), shy = act("shy");
  // dansen: rondje draaien met wijd uitwaaiende jurk
  const dance = W.attack, spin = (c.spin = (c.spin || 0) + c.dt * dance * 3.2);
  c.root.rotation.y = dance > 0.01 ? spin : spring(sp, "ry", 0, 40, 9, c.dt);
  // huppelen: twee kleine sprongetjes per pas
  const hop = Math.abs(S(u)) * (0.06 * W.walk + 0.07 * W.run) + Math.max(0, S(t * 6.4)) * 0.04 * dance;
  R.hips.position.y = 0.72 + hop + breath * 0.004 - curtsy * 0.1 - 0.03 * W.sneak;
  R.hips.rotation.z = S(u) * (0.07 * W.walk + 0.08 * W.run) + S(t * 3.2) * 0.06 * dance + 0.03 * W.idle * S(t * 0.6);
  R.torso.rotation.x = 0.05 * W.run + 0.15 * W.sneak + curtsy * 0.25 - shy * 0.05 + breath * 0.01;
  R.torso.rotation.z = -S(u) * 0.06 * mv - S(t * 3.2) * 0.08 * dance;
  R.torso.rotation.y = S(t * 0.7) * 0.05 * W.idle;
  for (const s of [-1, 1]) { const ph = u + (s > 0 ? 0 : Math.PI), up = Math.max(0, C(ph));
    R["hip" + s].rotation.x = -S(ph) * (0.35 * W.walk + 0.6 * W.run + 0.2 * W.sneak) + curtsy * (s > 0 ? -0.2 : 0.6) - dance * Math.max(0, S(t * 3.2 + (s > 0 ? 0 : Math.PI))) * 0.3;
    R["kn" + s].rotation.x = up * (0.6 * W.walk + 0.9 * W.run + 0.3 * W.sneak) + curtsy * 0.6 + dance * Math.max(0, S(t * 3.2 + (s > 0 ? 0 : Math.PI))) * 0.5;
    R["an" + s].rotation.x = -0.5 * W.sneak - up * 0.25 * mv; }
  // jurk zwiert, wijd uitwaaieren bij het draaien
  const hv = jolt(c, "hz", R.hips.rotation.z);
  R.dress.rotation.z = spring(sp, "dz", -R.hips.rotation.z * 0.6 - hv * 0.02, 60, 6, c.dt);
  R.dress.rotation.x = spring(sp, "dx", -R.torso.rotation.x * 0.25 - 0.05 * W.run, 50, 6, c.dt);
  const flare = 1 + spring(sp, "fl", dance * 0.22 + 0.04 * W.run * Math.abs(S(u)) + 0.03 * W.walk * Math.abs(S(u)), 40, 5, c.dt); R.dressMesh.scale.set(flare, 1 - (flare - 1) * 0.3, flare);
  // hoofd: lief schuin, nieuwsgierig rondkijken, verlegen omlaag
  const tilt = spring(sp, "tilt", sn.tilt, 120, 12, c.dt), yaw = spring(sp, "yaw", sn.yaw, 120, 12, c.dt);
  R.neck.rotation.z = W.idle * (0.12 + tilt * 0.6) + W.look * (0.35 * S(t * 0.9) + tilt * 0.3) + W.walk * S(u) * 0.12 + W.run * 0.1 + W.sneak * 0.25 + dance * 0.25 * S(t * 3.2) + shy * 0.25;
  R.neck.rotation.y = W.idle * yaw * 0.6 + W.look * S(t * 0.6) * 0.9 + W.sneak * S(t * 0.8) * 0.5 + shy * 0.3;
  R.neck.rotation.x = -0.05 * W.run + 0.1 * W.sneak + shy * 0.3 + curtsy * 0.15 - W.look * 0.1;
  // lachen: kaakje gaat een beetje open bij huppelen, dansen en zwaaien
  R.jaw.rotation.x = 0;
  // knipperen
  const blink = ((t + 0.3) % 3.4) < 0.13 || (((t + 1.1) % 7.3) < 0.13) ? 1 : 0, lid = -1.8 + spring(sp, "lid", blink * 3.1 + shy * 0.5 + W.sneak * 0.3, 900, 30, c.dt);
  for (const s of [-1, 1]) R["lid" + s].rotation.x = lid;
  // armen
  for (const s of [-1, 1]) { const ph = u + (s > 0 ? Math.PI : 0), sw = S(ph), wv = s > 0 ? wave : 0, hush = W.sneak * (s > 0 ? 1 : 0.3);
    const dArm = dance * (S(t * 3.2 + (s > 0 ? 0 : Math.PI)) * 0.6);
    R["sh" + s].rotation.x = sw * (0.35 * W.walk + 0.4 * W.run) - W.run * 0.2 - hush * 1.6 - wv * 2.7 - shy * 0.5 - W.look * 0.25 - dance * 0.9 + dArm + curtsy * 0.25;
    R["sh" + s].rotation.z = s * (0.15 + 0.05 * S(t * 1.1) + dance * 0.75 + W.run * 0.5 + curtsy * 0.35) + wv * s * (0.2 + 0.35 * S(t * 8)) - shy * s * 0.15;
    R["el" + s].rotation.x = -(0.15 * W.idle + 0.2 * W.walk + 0.1 * W.run + hush * 1.5 + wv * 0.4 + shy * 0.9 + W.look * 0.6 + dance * (0.7 + dArm * 0.6));
    R["wr" + s].rotation.x = W.look * 0.3 + shy * 0.4 + dance * 0.4; R["wr" + s].rotation.z = wv * S(t * 8) * 0.4 * s + dance * S(t * 6.4 + s) * 0.5;
    R["sl" + s].rotation.x = spring(sp, "sl" + s, -R["sh" + s].rotation.x * 0.12 - sw * 0.1 * W.walk, 80, 7, c.dt);
    R["fing" + s].forEach((segs, f) => { const curl = 0.2 + shy * 0.6 + hush * 0.4 + curtsy * 0.5 + 0.1 * Math.max(0, S(t * 1.5 + f)); segs[0].rotation.x = curl; segs[1].rotation.x = curl * 1.2; segs[0].rotation.z = (f - 1.5) * (0.06 + 0.12 * wv); });
    R["th" + s].rotation.x = 0.3; }
  // krullen, knotten en strik veren na
  const headTilt = R.neck.rotation.z + R.torso.rotation.z + R.hips.rotation.z, headPitch = R.neck.rotation.x + R.torso.rotation.x;
  const j2 = jolt(c, "tilt", headTilt), spinV = dance * 3.2;
  R.curls.forEach((cp, i) => { const ud = cp.userData; cp.rotation.z = spring(ud, "z", -headTilt - j2 * 0.03 + S(u * 2 + i) * 0.08 * mv + (cp.position.x > 0 ? 1 : -1) * spinV * 0.12, 90 + i * 6, 5, c.dt); cp.rotation.x = spring(ud, "x", -headPitch * 0.9 + Math.abs(S(u)) * 0.1 * mv + 0.1 - (cp.position.z < -0.15 ? spinV * 0.1 : 0), 90 + i * 5, 5, c.dt); });
  for (const s of [-1, 1]) R["bun" + s].rotation.z = spring(sp, "bun" + s, -j2 * 0.01, 200, 10, c.dt);
  R.bow.rotation.x = -0.3 + spring(sp, "bow", -j2 * 0.006 + Math.abs(S(u)) * 0.06 * mv, 160, 9, c.dt);
}
function animLola(c, t, st, w) {
  const R = c.R, W = w, mix = (o) => W.idle * o.idle + W.look * o.look + W.walk * o.walk + W.sneak * o.sneak + W.run * o.run + W.attack * o.attack, sp = c.sp || (c.sp = {});
  const rate = mix({ idle: 0, look: 0, walk: 1.5, sneak: 0.8, run: 2.6, attack: 0 }); c.cyc = (c.cyc || 0) + c.dt * rate; const u = c.cyc * Math.PI * 2, mv = W.walk + W.sneak + W.run;
  // pop-schokjes: om de zoveel tijd verspringt een doelhouding in één klap (en blijft dan even staan)
  if (!c.snapT || t > c.snapT) { c.snapT = t + rnd(1.2, 3.2); c.snapTilt = rnd(-0.5, 0.5); c.snapYaw = rnd(-0.6, 0.6); c.snapJaw = Math.random() < 0.3 ? rnd(0.05, 0.25) : 0; c.snapArm = Math.random() < 0.4 ? rnd(-0.5, 0.2) : 0; }
  const snapTilt = spring(sp, "tilt", c.snapTilt, 380, 22, c.dt), snapYaw = spring(sp, "yaw", c.snapYaw, 380, 22, c.dt);
  // hoofd 180 graden omdraaien (rondkijken): langzaam ver omdraaien, dan in één ruk terug
  const lk = (t % 6) / 6, turn = lk < 0.55 ? ease(lk / 0.55) * 2.6 : lk < 0.7 ? 2.6 : 2.6 * (1 - ease((lk - 0.7) / 0.06)), turnDir = Math.floor(t / 6) % 2 ? 1 : -1;
  // aanval (cyclus 1.7 s): verstijven → hoofd knakt → uitval met open kaak → terug
  const ap = (t % 1.7) / 1.7, atkLunge = ap < 0.25 ? -0.05 * ease(ap / 0.25) : ap < 0.45 ? -0.05 + 0.4 * ease((ap - 0.25) / 0.2) : 0.35 * (1 - ease((ap - 0.45) / 0.55)), atkOpen = ap > 0.22 && ap < 0.8 ? 1 : 0;
  const breath = S(t * 2.1);
  // ---- lijf en voeten ----
  const step = S(u), bounce = Math.abs(S(u));
  c.root.position.z = W.attack * atkLunge;
  R.hips.position.y = 0.72 + bounce * (0.025 * W.walk + 0.05 * W.run) + 0.045 * W.sneak + breath * 0.004 * W.idle + W.attack * (ap > 0.25 && ap < 0.45 ? 0.04 : 0);
  R.hips.rotation.z = step * (0.06 * W.walk + 0.1 * W.run + 0.04 * W.sneak) + 0.03 * W.idle * S(t * 0.5);
  R.hips.rotation.y = step * (0.1 * W.walk + 0.15 * W.run);
  R.torso.rotation.x = 0.04 * W.walk + 0.22 * W.run + 0.18 * W.sneak + W.attack * (0.1 + Math.max(0, atkLunge) * 0.8) + breath * 0.01;
  R.torso.rotation.z = -step * (0.05 * W.walk + 0.08 * W.run) + 0.04 * W.idle * S(t * 0.5 + 1);
  R.torso.rotation.y = -step * 0.08 * (W.walk + W.run);
  for (const s of [-1, 1]) { const ph = u + (s > 0 ? 0 : Math.PI), sw = S(ph), lift = Math.max(0, C(ph));
    R["hip" + s].rotation.x = -sw * (0.32 * W.walk + 0.65 * W.run + 0.2 * W.sneak) - W.attack * (s > 0 ? 0.3 : -0.15) * ease(ap / 0.4);
    R["kn" + s].rotation.x = lift * (0.45 * W.walk + 0.9 * W.run + 0.3 * W.sneak);
    R["an" + s].rotation.x = -0.6 * W.sneak - lift * 0.2 * mv; // op de tenen bij sluipen
  }
  // ---- jurk: zwiert na met veren ----
  const hv = (R.hips.rotation.z - (c.lastHz || 0)) / Math.max(1e-3, c.dt); c.lastHz = R.hips.rotation.z;
  R.dress.rotation.z = spring(sp, "dz", -R.hips.rotation.z * 0.6 - hv * 0.02, 60, 6, c.dt);
  R.dress.rotation.x = spring(sp, "dx", -R.torso.rotation.x * 0.25 - 0.05 * W.run - Math.max(0, atkLunge) * 0.15 * W.attack, 50, 6, c.dt);
  const flare = 1 + 0.06 * W.run * Math.abs(S(u)) + 0.03 * W.walk * Math.abs(S(u)); R.dressMesh.scale.set(flare, 1, flare);
  // ---- hoofd ----
  const neck = R.neck;
  neck.rotation.z = W.idle * (0.18 + snapTilt * 0.5) + W.walk * (0.15 + snapTilt * 0.2 + S(u * 0.5) * 0.12) + W.sneak * 0.55 + W.run * (snapTilt * 0.4 + S(t * 31) * 0.05) + W.look * (0.15 + snapTilt * 0.25) + W.attack * (ap < 0.25 ? 0 : 0.9 + S(t * 40) * 0.06);
  neck.rotation.y = W.idle * snapYaw * 0.5 + W.look * turn * turnDir + W.walk * snapYaw * 0.25 + W.sneak * 0.3 * S(t * 0.6) + W.attack * 0.15;
  neck.rotation.x = -0.08 * W.idle + 0.15 * W.sneak - 0.25 * W.run + W.attack * (ap < 0.25 ? 0.25 : -0.35) + breath * 0.01;
  R.jaw.rotation.x = Math.max(0, W.idle * (c.snapJaw + Math.max(0, S(t * 9)) * c.snapJaw * 0.3) + W.look * (lk > 0.5 && lk < 0.7 ? 0.35 + 0.1 * S(t * 25) : 0.04) + W.run * (0.2 + 0.08 * S(t * 18)) + W.sneak * 0.06 + W.attack * atkOpen * (0.55 + 0.08 * S(t * 32)) + W.walk * 0.03 * Math.max(0, S(t * 5)));
  for (const s of [-1, 1]) { const ir = R["iris" + s]; ir.material.emissiveIntensity = 0.3 + 2.2 * W.attack * atkOpen + 0.8 * W.look * (lk > 0.5 ? 1 : 0); }
  // ---- armen en handen ----
  for (const s of [-1, 1]) { const ph = u + (s > 0 ? Math.PI : 0), sw = S(ph);
    R["sh" + s].rotation.x = sw * (0.28 * W.walk) + W.idle * (0.05 + (s > 0 ? c.snapArm : 0) * 0.4) - W.run * (1.45 + S(t * 23 + s) * 0.05) - W.sneak * (0.9 + 0.08 * S(t * 1.3 + s)) - W.attack * (ap < 0.25 ? 0.2 : 1.7 + 0.1 * S(t * 30 + s)) - W.look * 0.05;
    R["sh" + s].rotation.z = s * (0.12 + 0.12 * W.run + 0.1 * W.attack + 0.03 * S(t * 1.1)) + W.idle * s * 0.02;
    R["el" + s].rotation.x = -(0.12 * W.idle + 0.15 * W.walk + 0.05 * W.run + 0.7 * W.sneak + (ap < 0.25 ? 0.6 : 0.1) * W.attack + 0.1 * W.look);
    R["wr" + s].rotation.x = 0.4 * W.sneak + 0.2 * W.idle - 0.2 * W.attack; R["wr" + s].rotation.z = -s * 0.15 * W.sneak;
    // mouw zwiept na
    R["sl" + s].rotation.x = spring(sp, "sl" + s, -R["sh" + s].rotation.x * 0.12 - sw * 0.1 * W.walk, 80, 7, c.dt);
    R["fing" + s].forEach((segs, f) => { const tw = Math.max(0, S(t * 2.3 + f * 1.1 + s * 2)) ** 4; // vingertjes kriebelen
      const curl = 0.25 + 0.5 * tw * (W.idle + W.look) + 0.9 * W.sneak * (0.5 + 0.5 * S(t * 3 + f * 0.8)) + W.attack * (ap < 0.25 ? 1.2 : 0.1) + W.run * 0.15;
      segs[0].rotation.x = curl; segs[1].rotation.x = curl * 1.2; segs[0].rotation.z = (f - 1.5) * (0.06 + 0.15 * W.attack); });
    R["th" + s].rotation.x = 0.3 + 0.5 * W.sneak; }
  // ---- haar: krullen hangen naar beneden en veren na ----
  const headTilt = neck.rotation.z + R.torso.rotation.z + R.hips.rotation.z, headPitch = neck.rotation.x + R.torso.rotation.x;
  const jolt = (headTilt - (c.lastTilt || 0)) / Math.max(1e-3, c.dt); c.lastTilt = headTilt;
  R.curls.forEach((cp, i) => { const ud = cp.userData;
    cp.rotation.z = spring(ud, "z", -headTilt - jolt * 0.04 + S(u * 2 + i) * 0.08 * mv, 90 + i * 6, 5, c.dt);
    cp.rotation.x = spring(ud, "x", -headPitch * 0.9 + bounce * 0.1 * mv + 0.1, 90 + i * 5, 5, c.dt); });
  for (const s of [-1, 1]) R["bun" + s].rotation.z = spring(sp, "bun" + s, -jolt * 0.01, 200, 10, c.dt);
  R.bow.rotation.x = spring(sp, "bow", -jolt * 0.006 + bounce * 0.05 * mv, 160, 9, c.dt);
}

/* ======================= TIKKIE (opwindsoldaat) ======================= */
function buildTin() {
  const root = new THREE.Group(), R = {};
  const BL = tin("#2c4f8f"), RD = tin("#9e1b24"), GD = new THREE.MeshStandardMaterial({ color: "#d4a93c", metalness: 1, roughness: 0.25 }), BK = tin("#111", 0.4), WH = tin("#dcd6c8", 0.5), SKIN = tin("#e0b08a", 0.35);
  const hips = R.hips = pivot(root, 0, 1.0, 0); hips.add(M(new THREE.CylinderGeometry(0.2, 0.22, 0.16, 28), BL, 0, -0.02, 0));
  const torso = R.torso = pivot(hips, 0, 0, 0);
  torso.add(M(new THREE.CylinderGeometry(0.24, 0.27, 0.62, 28), BL, 0, 0.34, 0));
  torso.add(M(new THREE.CylinderGeometry(0.275, 0.275, 0.08, 28), WH, 0, 0.06, 0));
  for (const s of [-1, 1]) { const b = M(new THREE.BoxGeometry(0.06, 0.72, 0.03), WH, 0, 0.36, 0.25); b.rotation.z = s * 0.62; torso.add(b); }
  for (let i = 0; i < 4; i++) torso.add(M(SPH(0.025, 10), GD, 0.07, 0.18 + i * 0.12, 0.255));
  for (const s of [-1, 1]) { torso.add(M(new THREE.CylinderGeometry(0.11, 0.09, 0.05, 20), GD, s * 0.27, 0.64, 0)); for (let i = 0; i < 10; i++) { const a = i / 10 * Math.PI * 2; torso.add(M(new THREE.CylinderGeometry(0.008, 0.008, 0.07, 5), GD, s * 0.27 + C(a) * 0.1, 0.6, S(a) * 0.1)); } }
  // opwindsleutel
  const key = R.key = pivot(torso, 0, 0.4, -0.28); key.rotation.x = Math.PI / 2;
  key.add(M(new THREE.CylinderGeometry(0.025, 0.025, 0.16, 10), GD, 0, 0.08, 0));
  for (const s of [-1, 1]) key.add(M(new THREE.TorusGeometry(0.07, 0.022, 10, 24), GD, s * 0.08, 0.18, 0));
  // trommel voor de buik, aan een riem
  const drum = R.drum = pivot(hips, 0, 0.0, 0.3); drum.rotation.x = 0.25;
  const DT = canvasTex(512, 128, (g, w, h) => { g.fillStyle = "#c8c0ae"; g.fillRect(0, 0, w, h); g.fillStyle = "#9e1b24"; for (let x = 0; x < w; x += 64) { g.beginPath(); g.moveTo(x, 10); g.lineTo(x + 32, h - 10); g.lineTo(x + 64, 10); g.lineTo(x + 54, 10); g.lineTo(x + 32, h - 34); g.lineTo(x + 10, 10); g.fill(); } g.fillStyle = "rgba(60,40,20,.25)"; for (let i = 0; i < 30; i++) { g.beginPath(); g.arc(Math.random() * w, Math.random() * h, rnd(3, 12), 0, 7); g.fill(); } });
  drum.add(M(new THREE.CylinderGeometry(0.2, 0.2, 0.2, 32, 1, true), new THREE.MeshStandardMaterial({ map: DT, metalness: 0.4, roughness: 0.4, side: THREE.DoubleSide })));
  for (const y of [0.1, -0.1]) { drum.add(M(new THREE.TorusGeometry(0.2, 0.014, 8, 32), RD, 0, y, 0)).children; drum.children[drum.children.length - 1].rotation.x = Math.PI / 2; }
  R.skin = M(new THREE.CircleGeometry(0.195, 32), new THREE.MeshStandardMaterial({ map: grimeTex("#e8e0c8", 1), roughness: 0.8 }), 0, 0.1, 0); R.skin.rotation.x = -Math.PI / 2; drum.add(R.skin);
  { const strap = M(new THREE.TorusGeometry(0.32, 0.015, 6, 40, Math.PI), WH, 0, 0.2, -0.25); strap.rotation.y = Math.PI / 2; strap.rotation.z = 0.9; drum.add(strap); }
  // hoofd: geschilderd gezicht, snor, notenkrakerskaak die open klapt
  const neck = R.neck = pivot(torso, 0, 0.7, 0), head = R.head = pivot(neck, 0, 0.14, 0);
  const face = canvasTex(1024, 256, (g, w, h) => { g.fillStyle = "#e3b48f"; g.fillRect(0, 0, w, h); const cx = w * 0.75;
    for (const s of [-1, 1]) { g.fillStyle = "#1a0e08"; g.beginPath(); g.ellipse(cx + s * 42, 92, 33, 27, 0, 0, 7); g.fill(); g.fillStyle = "#fff"; g.beginPath(); g.ellipse(cx + s * 42, 92, 29, 23, 0, 0, 7); g.fill(); g.fillStyle = "#1a0606"; g.beginPath(); g.arc(cx + s * 40, 95, 14, 0, 7); g.fill(); g.fillStyle = "#c01010"; g.beginPath(); g.arc(cx + s * 40, 95, 6, 0, 7); g.fill(); g.fillStyle = "#fff"; g.beginPath(); g.arc(cx + s * 36, 90, 3, 0, 7); g.fill();
      g.fillStyle = "#1a0e08"; g.beginPath(); g.moveTo(cx + s * 12, 62); g.lineTo(cx + s * 72, 48); g.lineTo(cx + s * 74, 58); g.lineTo(cx + s * 14, 72); g.fill(); g.fillStyle = "rgba(220,60,60,.5)"; g.beginPath(); g.arc(cx + s * 62, 130, 16, 0, 7); g.fill(); }
    for (let i = 0; i < 40; i++) { g.fillStyle = `rgba(120,60,20,${rnd(0.1, 0.35)})`; g.beginPath(); g.arc(Math.random() * w, Math.random() * h, rnd(2, 10), 0, 7); g.fill(); } });
  face.wrapS = THREE.RepeatWrapping; face.offset.x = 0.75;
  head.add(M(new THREE.CylinderGeometry(0.15, 0.155, 0.27, 32), new THREE.MeshStandardMaterial({ map: face, metalness: 0.5, roughness: 0.35 }), 0, 0.09, 0));
  // snor
  const MOU = fur("#2a1a10", "#000", "#5a3a20", 1, 0.008); R.must = []; for (const s of [-1, 1]) { const mp = pivot(head, s * 0.01, -0.02, 0.152); R.must.push(mp); for (let i = 0; i < 9; i++) { const k = i / 8, x = s * (0.012 + k * 0.1), y = -0.01 - Math.sin(k * Math.PI * 0.8) * 0.025 + k * k * 0.04; mp.add(M(SPH(0.024 * (1 - k * 0.7), 10), MOU, x, y, -k * k * 0.03)); } }
  // kaak (hangt aan een scharnier achterin, zoals een notenkraker)
  const jaw = R.jaw = pivot(head, 0, -0.04, -0.1);
  jaw.add(M(new THREE.CylinderGeometry(0.155, 0.15, 0.13, 32), SKIN, 0, -0.065, 0.1));
  jaw.add(M(new THREE.BoxGeometry(0.2, 0.02, 0.05), WH, 0, -0.005, 0.22)); // tanden onder
  head.add(M(new THREE.BoxGeometry(0.2, 0.02, 0.05), WH, 0, -0.045, 0.12)); // tanden boven
  head.add(M(new THREE.CylinderGeometry(0.13, 0.13, 0.02, 24), plastic("#120606", 1), 0, -0.035, 0)); // donkere mondholte
  head.add(M(CAP(0.19, 0.32), fur("#0d0c0e", "#000", "#2c2a30", 2, 0.03), 0, 0.58, 0, 1, 1, 0.95));
  const pl = R.plume = pivot(head, 0.14, 0.62, 0.05); pl.rotation.z = -0.3; { const PF = fur("#b01e1e", "#6e0c0c", "#e04a3a", 1, 0.03); for (let i = 0; i < 6; i++) pl.add(M(SPH(0.045 - i * 0.004, 12), PF, 0, i * 0.05, 0)); }
  head.add(rot(M(new THREE.TorusGeometry(0.155, 0.012, 8, 24), GD, 0, 0.26, 0), "x", Math.PI / 2));
  // armen: schouder, elleboog, witte handschoen met trommelstok
  for (const s of [-1, 1]) { const sh = R["sh" + s] = pivot(torso, s * 0.31, 0.6, 0); sh.add(M(SPH(0.075), BL)); limb(sh, 0.065, 0.28, BL, 0.06);
    const el = R["el" + s] = pivot(sh, 0, -0.32, 0); el.add(M(SPH(0.06), GD)); limb(el, 0.058, 0.26, BL, 0.055); el.add(M(new THREE.CylinderGeometry(0.065, 0.06, 0.05, 16), RD, 0, -0.27, 0));
    const hd = R["hd" + s] = pivot(el, 0, -0.33, 0); hd.add(M(SPH(0.065), WH, 0, -0.03, 0, 1, 1.1, 0.9));
    const stick = R["stk" + s] = pivot(hd, 0, -0.04, 0.04); stick.rotation.x = 1.4; stick.add(M(new THREE.CylinderGeometry(0.009, 0.011, 0.36, 8), tin("#c8a060", 0.5), 0, 0.15, 0)); stick.add(M(SPH(0.022, 10), WH, 0, 0.33, 0)); }
  // benen: heup, knie (blik-scharnier), laars
  for (const s of [-1, 1]) { const hp = R["hip" + s] = pivot(hips, s * 0.12, -0.04, 0); limb(hp, 0.085, 0.38, BL, 0.08); hp.add(M(new THREE.BoxGeometry(0.02, 0.4, 0.02), RD, s * 0.082, -0.22, 0));
    const kn = R["kn" + s] = pivot(hp, 0, -0.44, 0); kn.add(rot(M(new THREE.CylinderGeometry(0.06, 0.06, 0.19, 14), GD, 0, 0, 0), "z", Math.PI / 2)); limb(kn, 0.08, 0.3, BK, 0.085);
    const an = R["an" + s] = pivot(kn, 0, -0.42, 0); an.add(M(new THREE.CylinderGeometry(0.09, 0.1, 0.1, 20), BK, 0, 0.02, 0)); an.add(M(SPH(0.1), BK, 0, -0.04, 0.06, 1, 0.5, 1.5)); }
  return { root, R, height: 2.05, labels: { idle: "🥁 Trommelen", look: "👀 Tik-tak rondkijken", walk: "🚶 Marcheren", sneak: "🐾 Sluipen", run: "🏃 Rennen", attack: "😱 Aanval" } };
}
function animTin(c, t, st, w) {
  const R = c.R, W = w, mix = MIX(W), sp = c.sp || (c.sp = {}), mv = W.walk + W.run + W.sneak;
  // opwindmechaniek: alles loopt langzaam leeg en krijgt dan een nieuwe ruk
  const wind = (t % 7) / 7, run_down = W.idle * (wind > 0.55 && wind < 0.9 ? (wind - 0.55) / 0.35 : 0), rewind = wind > 0.9 ? 1 : 0;
  c.cyc = (c.cyc || 0) + c.dt * mix({ walk: 0.85, run: 1.5, sneak: 0.45 }); const raw = c.cyc * Math.PI * 2, p = raw + S(raw * 4) * 0.12;
  const A = atkCycle(t, 1.5), tick = (x, n) => Math.round(x * n) / n; // tandwiel-stapjes
  const sn = snapper(c, "s", t, 0.45, 1.2, () => ({ yaw: (Math.floor(Math.random() * 5) - 2) * 0.38, tilt: Math.random() < 0.3 ? rnd(-0.3, 0.3) : 0, jaw: Math.random() < 0.4 ? 1 : 0 }));
  R.key.rotation.y = (c.key = (c.key || 0) + c.dt * (1.5 + 6 * W.run + 4 * W.walk + 30 * rewind * W.idle) * (1 - run_down));
  if (rewind && !c.kicked) { c.kicked = 1; c.kick = 1; } if (!rewind) c.kicked = 0; c.kick = Math.max(0, (c.kick || 0) - c.dt * 2.5);
  // marcheren: knieën hoog, lijf veert recht op en neer
  const lift = (s) => Math.max(0, S(p + (s > 0 ? 0 : Math.PI)));
  R.hips.position.y = 1.0 + (lift(1) + lift(-1)) * 0.025 * W.walk + Math.abs(S(p)) * 0.05 * W.run - 0.1 * W.sneak - run_down * 0.08 + spring(sp, "kick", c.kick * 0.06, 250, 7, c.dt) - W.attack * A.ant * 0.08;
  R.hips.rotation.y = S(p) * 0.08 * mv;
  R.torso.rotation.x = W.run * 0.18 + W.sneak * 0.2 + W.attack * (-A.ant * 0.2 + A.strike * 0.35) + run_down * 0.35 + spring(sp, "bob", -c.kick * 0.25, 260, 7, c.dt);
  R.torso.rotation.z = run_down * 0.12 + spring(sp, "tz", -S(p) * 0.04 * mv, 300, 10, c.dt);
  R.torso.rotation.y = -S(p) * 0.06 * mv;
  // hoofd: klik-klik in vaste stapjes; bij rondkijken draait het rond als een klok
  const clock = W.look * tick((t * 0.5) % 1, 12) * Math.PI * 2;
  R.neck.rotation.y = spring(sp, "hy", W.idle * sn.yaw * 0.6 + W.sneak * sn.yaw * 0.4 + W.walk * sn.yaw * 0.2, 700, 12, c.dt) + clock;
  R.neck.rotation.z = spring(sp, "hz", sn.tilt * (W.idle + W.look) + run_down * 0.3, 600, 12, c.dt);
  R.neck.rotation.x = run_down * 0.5 - W.attack * A.strike * 0.25 + spring(sp, "nx", c.kick * 0.2, 300, 8, c.dt);
  // notenkrakerskaak: klakt bij het trommelen en marcheren, wijd open bij de aanval
  const clack = Math.max(0, S(t * 9)) > 0.7 ? 1 : 0;
  R.jaw.rotation.x = Math.max(0, W.idle * sn.jaw * clack * 0.25 + W.walk * (Math.max(0, S(p * 2)) * 0.12) + W.run * 0.25 + W.look * clack * 0.15 + W.attack * (A.ant * 0.1 + A.strike * (0.65 + 0.1 * S(t * 30))) + run_down * 0.3);
  R.must.forEach((m, i) => m.rotation.z = (i ? -1 : 1) * spring(sp, "mu" + i, R.jaw.rotation.x * 0.6 + Math.max(0, S(t * 9)) * 0.05 * W.idle, 200, 8, c.dt));
  R.plume.rotation.z = -0.3 + spring(sp, "pl", -jolt(c, "hd", R.neck.rotation.y + R.hips.position.y * 5 + R.torso.rotation.x) * 0.02, 90, 4, c.dt);
  R.plume.rotation.x = spring(sp, "plx", -R.torso.rotation.x * 0.5 + c.kick * 0.3, 90, 4, c.dt);
  // trommel: wiebelt mee met de pas, vel trilt bij een slag
  R.drum.rotation.x = 0.25 + spring(sp, "dr", -R.torso.rotation.x * 0.3 + Math.abs(S(p)) * 0.05 * mv, 120, 6, c.dt);
  const roll = W.idle * (1 - run_down) * (1 - rewind), drumL = Math.max(0, S(t * 14)), drumR = Math.max(0, S(t * 14 + Math.PI));
  R.skin.position.y = 0.1 - (drumL + drumR) * 0.002 * roll;
  for (const s of [-1, 1]) { const ph = p + (s > 0 ? 0 : Math.PI), up = Math.max(0, S(ph)), hit = s > 0 ? drumR : drumL;
    R["hip" + s].rotation.x = -(S(ph) * 0.55 + up * 0.35) * W.walk - S(ph) * 0.85 * W.run - S(ph) * 0.3 * W.sneak - 0.35 * W.sneak - W.attack * A.strike * (s > 0 ? 0.5 : -0.1) + run_down * 0.15;
    R["kn" + s].rotation.x = up * (0.9 * W.walk + 1.2 * W.run + 0.4 * W.sneak) + 0.45 * W.sneak + W.attack * A.ant * 0.4 + run_down * 0.4;
    R["an" + s].rotation.x = -up * 0.25 * mv;
    // armen: trommelen (idle), stijf zwaaien (marcheren), stokken omhoog en hakken (aanval)
    R["sh" + s].rotation.x = -roll * (0.55 + hit * 0.12) + S(ph + Math.PI) * (0.55 * W.walk + 0.9 * W.run) - W.sneak * 0.6 - W.look * 0.3 - W.attack * (A.ant * (2.6) - A.strike * 1.5) + run_down * 0.35;
    R["sh" + s].rotation.z = s * (0.12 + 0.05 * roll + W.attack * A.ant * 0.25);
    R["el" + s].rotation.x = -(roll * (1.25 - hit * 0.45) + 0.15 * W.walk + 0.4 * W.run + 0.8 * W.sneak + W.look * 0.6 + W.attack * (A.ant * 0.6 + A.strike * 0.2)) + run_down * 0.6;
    R["hd" + s].rotation.x = roll * (0.3 + hit * 0.6) - W.attack * A.strike * 0.4;
    R["stk" + s].rotation.x = 1.4 + roll * hit * 0.3; }
}

/* ======================= SPRINGVEER ======================= */
function buildVeer() {
  const root = new THREE.Group(), R = {};
  const WOOD = new THREE.MeshStandardMaterial({ map: canvasTex(512, 512, (g, w, h) => { g.fillStyle = "#4e2c14"; g.fillRect(0, 0, w, h); for (let i = 0; i < 120; i++) { g.strokeStyle = `rgba(20,10,4,${rnd(0.2, 0.5)})`; g.lineWidth = rnd(1, 3); g.beginPath(); g.moveTo(0, i * 4.3 + rnd(-2, 2)); g.bezierCurveTo(w * 0.3, i * 4.3 + rnd(-5, 5), w * 0.6, i * 4.3 + rnd(-5, 5), w, i * 4.3); g.stroke(); }
    // geschilderd paneel: paarse ruit met gele sterren, afgebladderd
    g.fillStyle = "#3a1650"; g.beginPath(); g.moveTo(w / 2, 40); g.lineTo(w - 40, h / 2); g.lineTo(w / 2, h - 40); g.lineTo(40, h / 2); g.fill();
    g.fillStyle = "#e0b03a"; for (let i = 0; i < 5; i++) { const x = w / 2 + C(i * 1.26) * 110, y = h / 2 + S(i * 1.26) * 110; g.beginPath(); for (let k = 0; k < 10; k++) { const r = k % 2 ? 12 : 28, a = k / 10 * Math.PI * 2 - Math.PI / 2; g.lineTo(x + C(a) * r, y + S(a) * r); } g.fill(); }
    g.fillStyle = "#e8d8b0"; g.font = "bold 60px Georgia"; g.textAlign = "center"; g.fillText("?", w / 2, h / 2 + 22);
    g.globalCompositeOperation = "destination-out"; for (let i = 0; i < 40; i++) { g.fillStyle = `rgba(0,0,0,${rnd(0.3, 0.8)})`; g.beginPath(); g.ellipse(Math.random() * w, Math.random() * h, rnd(5, 25), rnd(3, 10), rnd(0, 3), 0, 7); g.fill(); } g.globalCompositeOperation = "destination-over"; g.fillStyle = "#4e2c14"; g.fillRect(0, 0, w, h); }), roughness: 0.65 });
  const GD = new THREE.MeshStandardMaterial({ color: "#c9a032", metalness: 1, roughness: 0.3 }), PURP = cloth("#4a1870"), BLK = cloth("#16121a"), WHT = cloth("#ece6da");
  const box = R.box = pivot(root, 0, 0, 0);
  box.add(M(new THREE.BoxGeometry(0.7, 0.62, 0.7), WOOD, 0, 0.31, 0));
  box.add(M(new THREE.BoxGeometry(0.64, 0.02, 0.64), plastic("#0a0608", 1), 0, 0.615, 0));
  for (const x of [-1, 1]) for (const z of [-1, 1]) { box.add(M(new THREE.BoxGeometry(0.06, 0.64, 0.06), GD, x * 0.35, 0.31, z * 0.35)); for (const y of [0, 0.62]) box.add(M(SPH(0.045, 12), GD, x * 0.35, y, z * 0.35)); }
  for (let i = 0; i < 4; i++) box.add(M(SPH(0.04, 10), plastic("#2a1a0c"), (i % 2 - 0.5) * 0.56, 0.0, ((i >> 1) - 0.5) * 0.56)); // pootjes
  const lid = R.lid = pivot(box, 0, 0.625, -0.35); lid.add(M(new THREE.BoxGeometry(0.72, 0.04, 0.72), WOOD, 0, 0, 0.36)); lid.add(M(SPH(0.04, 12), GD, 0, 0.03, 0.66));
  const crank = R.crank = pivot(box, 0.37, 0.33, 0); crank.add(rot(M(new THREE.CylinderGeometry(0.02, 0.02, 0.1, 8), GD, 0.05, 0, 0), "z", Math.PI / 2)); crank.add(M(new THREE.BoxGeometry(0.02, 0.18, 0.025), GD, 0.1, -0.08, 0)); crank.add(rot(M(new THREE.CylinderGeometry(0.025, 0.025, 0.07, 10), plastic("#a01818", 0.4), 0.13, -0.17, 0), "z", Math.PI / 2));
  R.springMat = new THREE.MeshStandardMaterial({ color: "#b8b8c0", metalness: 1, roughness: 0.25 }); R.spring = null; R.springTop = pivot(box, 0, 0.6, 0);
  const top = R.top = pivot(box, 0, 1.3, 0);
  // geplooide kraag (wit) en punt-kraag (paars/zwart)
  for (let i = 0; i < 18; i++) { const a = i / 18 * Math.PI * 2; top.add(M(SPH(0.05, 10), WHT, C(a) * 0.12, 0.02, S(a) * 0.12, 1.3, 0.5, 1.3)); }
  R.collar = []; for (let i = 0; i < 8; i++) { const a = i / 8 * Math.PI * 2, cp = pivot(top, C(a) * 0.13, -0.01, S(a) * 0.13); cp.rotation.set(S(a) * 1.35, 0, -C(a) * 1.35); cp.add(M(new THREE.ConeGeometry(0.075, 0.26, 12), i % 2 ? PURP : BLK, 0, 0.12, 0)); cp.add(M(SPH(0.022, 10), GD, 0, 0.25, 0)); R.collar.push(cp); }
  // armpjes: slappe stoffen mouwen met witte handschoentjes
  R.arms = [];
  for (const s of [-1, 1]) { let pv = pivot(top, s * 0.12, 0.0, 0.02); const segs = [];
    for (let k = 0; k < 3; k++) { const sg = pivot(pv, 0, 0, 0); segs.push(sg); sg.add(M(CAP(0.04 - k * 0.004, 0.13, 10), k % 2 ? PURP : BLK, 0, -0.08, 0)); pv = pivot(sg, 0, -0.17, 0); }
    pv.add(M(SPH(0.05, 16), WHT, 0, -0.03, 0, 1, 0.9, 0.6)); for (let f = 0; f < 4; f++) pv.add(M(CAP(0.012, 0.035, 6), WHT, (f - 1.5) * 0.02, -0.08, 0.01));
    R.arms.push({ segs, s }); }
  // hoofd
  const head = R.head = pivot(top, 0, 0.23, 0);
  const face = faceTex((g, w, h) => { g.fillStyle = "#efe7da"; g.fillRect(0, 0, w, h); const cx = w * 0.25, cy = h * 0.52;
    for (const s of [-1, 1]) { g.fillStyle = "#2a0f3a"; g.beginPath(); g.moveTo(cx + s * 52, cy - 95); g.lineTo(cx + s * 82, cy - 25); g.lineTo(cx + s * 52, cy + 45); g.lineTo(cx + s * 22, cy - 25); g.fill(); g.fillStyle = "#000"; g.beginPath(); g.ellipse(cx + s * 52, cy - 25, 22, 17, 0, 0, 7); g.fill(); g.fillStyle = "#f6c94a"; g.beginPath(); g.arc(cx + s * 52, cy - 25, 11, 0, 7); g.fill(); g.fillStyle = "#000"; g.beginPath(); g.ellipse(cx + s * 52, cy - 25, 3, 9, 0, 0, 7); g.fill();
      g.strokeStyle = "#2a0f3a"; g.lineWidth = 5; g.beginPath(); g.moveTo(cx + s * 20, cy - 60); g.lineTo(cx + s * 80, cy - 78); g.stroke();
      const bl = g.createRadialGradient(cx + s * 95, cy + 30, 2, cx + s * 95, cy + 30, 30); bl.addColorStop(0, "rgba(200,30,40,.6)"); bl.addColorStop(1, "rgba(200,30,40,0)"); g.fillStyle = bl; g.fillRect(cx + s * 95 - 30, cy, 60, 60); }
    g.fillStyle = "#1a0406"; g.beginPath(); g.moveTo(cx - 105, cy + 30); g.quadraticCurveTo(cx, cy + 150, cx + 105, cy + 30); g.quadraticCurveTo(cx, cy + 85, cx - 105, cy + 30); g.fill();
    g.fillStyle = "#efe2c0"; for (let i = 0; i < 14; i++) { const k = i / 13, x = cx - 92 + k * 184, y = cy + 40 + Math.sin(k * Math.PI) * 42; g.beginPath(); g.moveTo(x - 6, y); g.lineTo(x, y + 18); g.lineTo(x + 6, y); g.fill(); }
    g.strokeStyle = "#7a0a10"; g.lineWidth = 5; g.beginPath(); g.moveTo(cx - 105, cy + 30); g.quadraticCurveTo(cx, cy + 150, cx + 105, cy + 30); g.stroke();
    g.strokeStyle = "#3a2a22"; g.lineWidth = 2; g.beginPath(); g.moveTo(cx - 30, cy - 130); g.lineTo(cx - 10, cy - 95); g.lineTo(cx - 22, cy - 70); g.stroke(); });
  head.add(M(SPH(0.2, 48), new THREE.MeshPhysicalMaterial({ map: face, roughness: 0.22, clearcoat: 0.9 }), 0, 0, 0, 1, 1.05, 1));
  head.add(M(SPH(0.042, 20), new THREE.MeshPhysicalMaterial({ color: "#c41818", roughness: 0.15, clearcoat: 1 }), 0, -0.005, 0.2));
  head.add(M(SPH(0.21, 32, 16), PURP, 0, 0.06, -0.03, 1, 0.55, 1));
  // muts met drie slappe punten en belletjes (ketting)
  R.horns = []; const BELL = new THREE.MeshStandardMaterial({ color: "#d4a93c", metalness: 1, roughness: 0.2 });
  for (const [ang, col] of [[-0.9, PURP], [0, BLK], [0.9, PURP]]) { let pv = pivot(head, S(ang) * 0.13, 0.13, -0.03 + (ang === 0 ? -0.05 : 0)); pv.rotation.z = -ang * 0.9; if (!ang) pv.rotation.x = -0.4; const segs = [];
    for (let k = 0; k < 4; k++) { const sg = pivot(pv, 0, 0, 0); segs.push(sg); sg.add(M(new THREE.CylinderGeometry(0.018 + (3 - k) * 0.016, 0.03 + (3 - k) * 0.016, 0.1, 14), col, 0, 0.05, 0)); pv = pivot(sg, 0, 0.1, 0); }
    pv.add(M(SPH(0.032, 14), BELL, 0, 0.02, 0)); pv.add(M(new THREE.TorusGeometry(0.01, 0.004, 4, 8), BELL, 0, 0.055, 0));
    R.horns.push({ segs, ang }); }
  return { root, R, height: 1.95, labels: { idle: "🎁 In en uit de doos", look: "👀 Gluren", walk: "🦘 Hupsen", sneak: "🫣 Loeren", run: "💨 Springen", attack: "😱 BOING" } };
}
function animVeer(c, t, st, w) {
  const R = c.R, W = w, mix = MIX(W), sp = c.sp || (c.sp = {}), mv = W.walk + W.run + W.sneak;
  c.cyc = (c.cyc || 0) + c.dt * mix({ walk: 0.75, run: 1.3, sneak: 0.4 }); const p = c.cyc * Math.PI * 2, A = atkCycle(t, 1.6);
  // in rust: draait aan de slinger (muziekje), kruipt weg ... en BOING!
  const hide = (t % 6) / 6, inBox = W.idle * (hide > 0.45 && hide < 0.75 ? 1 : 0), peek = W.sneak;
  const want = 0.72 - inBox * 0.7 - peek * 0.55 + W.look * 0.12 + W.attack * (A.ant * -0.5 + A.strike * 0.85) + W.run * 0.1 + (W.idle && hide > 0.75 && hide < 0.8 ? 0.35 : 0);
  const ext = spring(sp, "ext", want, inBox > 0.5 ? 160 : 260, inBox > 0.5 ? 18 : 5.5, c.dt);
  const e = Math.max(0.05, ext);
  // doos hupt; landt met een knik
  const hopP = Math.max(0, S(p)), hop = hopP * (0.14 * W.walk + 0.26 * W.run);
  R.box.position.y = hop; R.box.rotation.x = spring(sp, "bx", -C(p) * 0.08 * (W.walk + W.run), 200, 8, c.dt); R.box.rotation.z = S(p * 0.5) * 0.05 * (W.walk + W.run);
  R.box.scale.y = 1 - spring(sp, "squash", hopP < 0.1 && (W.walk + W.run) > 0.5 ? 0.06 : 0, 400, 12, c.dt);
  R.crank.rotation.x = (c.cr = (c.cr || 0) + c.dt * (1 + 5 * W.idle * (hide < 0.45 ? 1 : 0.2) + 3 * mv));
  R.lid.rotation.x = -2.1 + spring(sp, "lid", (0.72 - e) * 2.2 - (hop > 0.02 ? 0.2 : 0), 160, 6, c.dt);
  const turns = 9, pts = []; for (let i = 0; i <= turns * 16; i++) { const a = i / 16 * Math.PI * 2, y = i / (turns * 16) * e; pts.push(new THREE.Vector3(C(a) * 0.09, y, S(a) * 0.09)); }
  if (R.spring) { R.springTop.remove(R.spring); R.spring.geometry.dispose(); }
  R.spring = M(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), turns * 16, 0.016, 6), R.springMat); R.springTop.add(R.spring);
  const bj = jolt(c, "ext", e + R.box.position.y);
  R.top.position.y = 0.6 + e; R.top.position.z = W.attack * A.strike * 0.3;
  R.top.rotation.z = spring(sp, "tz", S(t * 1.7) * 0.25 * W.idle + S(p) * 0.18 * mv + noise1(t * 3) * 0.25 * W.look, 70, 3.5, c.dt);
  R.top.rotation.x = spring(sp, "tx", W.attack * (A.strike * 0.5 - A.ant * 0.2) - bj * 0.025 + peek * 0.2, 70, 3.5, c.dt);
  const sn = snapper(c, "s", t, 0.7, 2, () => ({ yaw: rnd(-1, 1), tilt: rnd(-0.45, 0.45) }));
  R.head.rotation.y = spring(sp, "hy", W.look * sn.yaw * 1.3 + W.idle * sn.yaw * 0.35 + peek * sn.yaw * 0.6, 420, 20, c.dt);
  R.head.rotation.z = spring(sp, "hz", sn.tilt * (W.idle + W.look + peek) + W.attack * A.strike * 0.35, 420, 20, c.dt);
  const hj = jolt(c, "head", R.head.rotation.z + R.top.rotation.z + R.top.rotation.x);
  // muts-punten en kraag zwiepen na
  R.horns.forEach((h, i) => chain(c, sp, "horn" + i, h.segs, [0.15, 0.25, 0.35, 0.4].map(v => v * (i === 1 ? -1 : 1) * 0.6), bj * 1.5 + (i === 1 ? hj : 0), hj * 1.5 * (i === 1 ? 0.5 : 1), 90, 3.5));
  R.collar.forEach((cp, i) => { cp.scale.setScalar(1 + spring(sp, "co" + i, -bj * 0.004, 200, 6, c.dt)); });
  // armpjes: slap, flapperen na; bij de aanval grijpen ze naar voren; in rust zwaaien ze soms
  const wave = W.idle * (hide < 0.4 && Math.floor(t / 6) % 2 ? 1 : 0);
  R.arms.forEach(({ segs, s }) => {
    const reach = W.attack * A.strike, base = -0.3 - reach * 1.6 - W.look * 0.3 - wave * (s > 0 ? 2.4 : 0);
    segs[0].rotation.x = spring(sp, "a0" + s, base - bj * 0.03, 70, 3, c.dt);
    segs[0].rotation.z = spring(sp, "a0z" + s, s * (0.5 + reach * 0.2 + peek * 0.6) - hj * 0.02 + (wave && s > 0 ? S(t * 9) * 0.5 : 0), 70, 3, c.dt);
    segs[1].rotation.x = spring(sp, "a1" + s, -0.2 - reach * 0.2 - bj * 0.04, 60, 2.8, c.dt);
    segs[2].rotation.x = spring(sp, "a2" + s, -0.2 + reach * 0.4 - bj * 0.05, 55, 2.6, c.dt);
    segs[1].rotation.z = spring(sp, "a1z" + s, -hj * 0.02, 60, 2.8, c.dt); });
}

/* ======================= NAALDSPIN (eigen idee) =======================
   Een spin gemaakt van naaigerei: het lijf is een houten garenklos met rood garen, de kop een speldenkussen
   vol spelden met zes knoopogen, en acht poten van lange naainaalden. Hij laat een draad achter zich aan slepen. */
function ik2d(D, dy, L1, L2) { const d = Math.min(L1 + L2 - 1e-3, Math.max(Math.abs(L1 - L2) + 1e-3, Math.hypot(D, dy))), base = Math.atan2(dy, D), a1 = Math.acos(Math.max(-1, Math.min(1, (L1 * L1 + d * d - L2 * L2) / (2 * L1 * d))));
  const f = base + a1, kx = Math.cos(f) * L1, ky = Math.sin(f) * L1, s = d / Math.hypot(D, dy || 1e-6), fx = D * Math.min(1, s), fy = dy * Math.min(1, s); return [f, Math.atan2(fy - ky, fx - kx) - f]; }
function buildSpin() {
  const root = new THREE.Group(), R = {};
  const WOOD = (() => { const s = pbrSet("woodspool", 256, 1, (() => { const n = fbm(256, 4, 4); return (x, y, i, o) => { const ring = Math.sin((y + n[i] * 30) * 0.35) * 0.5 + 0.5, k = 0.65 + 0.3 * ring + (Math.random() - 0.5) * 0.08; o[0] = 150 * k; o[1] = 98 * k; o[2] = 52 * k; o[3] = ring * 0.4; o[4] = 0.6 + 0.2 * ring; o[5] = 0; }; })(), 4);
    return new THREE.MeshStandardMaterial({ map: s.map, normalMap: s.normal, roughnessMap: s.rough, roughness: 1 }); })();
  const THREADT = pbrSet("thread", 256, 1, (x, y, i, o) => { const st = Math.sin(y * 1.6 + Math.sin(x * 0.05) * 2) * 0.5 + 0.5, k = 0.55 + 0.45 * st + (Math.random() - 0.5) * 0.1; o[0] = 175 * k; o[1] = 22 * k; o[2] = 28 * k; o[3] = st; o[4] = 0.75; o[5] = 0; }, 8);
  const THR = new THREE.MeshPhysicalMaterial({ map: THREADT.map, normalMap: THREADT.normal, roughness: 0.75, sheen: 1, sheenRoughness: 0.4, sheenColor: new THREE.Color("#ff5a50") });
  const STEEL = new THREE.MeshStandardMaterial({ color: "#c9ccd2", metalness: 1, roughness: 0.18 }), BRASS = new THREE.MeshStandardMaterial({ color: "#b8902c", metalness: 1, roughness: 0.3 });
  const CUSH = cloth("#7d1018"), BTN = new THREE.MeshPhysicalMaterial({ color: "#0b0a0c", roughness: 0.15, clearcoat: 1 });
  const body = R.body = pivot(root, 0, 0.55, 0);
  // garenklos (achterlijf)
  const spool = R.spool = pivot(body, 0, 0.05, -0.32);
  spool.add(rot(M(new THREE.CylinderGeometry(0.17, 0.17, 0.3, 40), THR), "z", Math.PI / 2));
  for (const s of [-1, 1]) { spool.add(rot(M(new THREE.CylinderGeometry(0.22, 0.22, 0.045, 40), WOOD, s * 0.17, 0, 0), "z", Math.PI / 2)); spool.add(rot(M(new THREE.CylinderGeometry(0.05, 0.05, 0.05, 16), plastic("#120c08", 0.9), s * 0.19, 0, 0), "z", Math.PI / 2)); }
  // losse draad die van de klos naar de grond slingert
  { const pts = [new THREE.Vector3(0.05, -0.17, -0.05), new THREE.Vector3(0.1, -0.35, -0.3), new THREE.Vector3(-0.05, -0.5, -0.6), new THREE.Vector3(0.15, -0.58, -1.0)]; spool.add(M(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 40, 0.006, 5), THR)); }
  // speldenkussen-kop met spelden
  const head = R.head = pivot(body, 0, 0.02, 0.1);
  head.add(M(SPH(0.19, 40), CUSH, 0, 0, 0, 1.1, 0.85, 1));
  for (let i = 0; i < 6; i++) { const a = i / 6 * Math.PI * 2; head.add(M(new THREE.TorusGeometry(0.17, 0.004, 4, 40, 0.9), THREAD_DARK(), 0, 0, 0)).children; } // naden
  head.children.slice(-6).forEach((m, i) => { m.rotation.y = i / 6 * Math.PI; m.scale.set(1.1, 0.85, 1); });
  R.pins = [];
  for (let i = 0; i < 22; i++) { const d = new THREE.Vector3(rnd(-1, 1), rnd(0.1, 1), rnd(-0.8, 0.5)).normalize(); const pin = pivot(head, d.x * 0.2, d.y * 0.16, d.z * 0.19); pin.lookAt(pin.position.clone().multiplyScalar(5)); pin.rotateX(Math.PI / 2 + rnd(-0.3, 0.3));
    pin.add(M(new THREE.CylinderGeometry(0.0035, 0.0035, 0.11, 5), STEEL, 0, 0.03, 0)); pin.add(M(SPH(0.014, 10), new THREE.MeshPhysicalMaterial({ color: ["#e8e2d4", "#c01818", "#111", "#e07a1a"][i % 4], roughness: 0.15, clearcoat: 1 }), 0, 0.085, 0)); R.pins.push(pin); }
  // zes knoopogen met rode gloed
  R.eyes = [];
  for (const [x, y, r] of [[-0.07, 0.06, 0.035], [0.07, 0.06, 0.035], [-0.13, 0.02, 0.025], [0.13, 0.02, 0.025], [-0.04, 0.12, 0.02], [0.04, 0.12, 0.02]]) { const e = pivot(head, x, y, 0.17 + (0.035 - r)); e.add(rot(M(new THREE.CylinderGeometry(r, r, 0.012, 20), BTN), "x", Math.PI / 2));
    for (const [hx, hy] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) e.add(M(SPH(r * 0.16, 6), glow("#ff2a10", 2), hx * r * 0.3, hy * r * 0.3, 0.008)); R.eyes.push(e); }
  // kaken: twee scharen-bladen
  R.fang = [];
  for (const s of [-1, 1]) { const fp = pivot(head, s * 0.05, -0.1, 0.13); fp.add(rot(M(new THREE.ConeGeometry(0.018, 0.12, 6), STEEL, 0, -0.05, 0.02), "x", Math.PI + 0.4)); R.fang.push(fp); }
  // acht naaldpoten
  R.legs = [];
  const yaws = [0.55, 1.05, 1.75, 2.35];
  for (const s of [-1, 1]) for (let i = 0; i < 4; i++) {
    const hip = pivot(body, s * 0.15, 0.0, 0.12 - i * 0.1);
    const r0 = yaws[i] - Math.PI / 2, yawBase = s > 0 ? r0 : Math.PI - r0;
    hip.add(M(SPH(0.025, 12), BRASS));
    const fem = pivot(hip, 0, 0, 0); const L1 = 0.42, L2 = 0.55;
    fem.add(rot(M(new THREE.CylinderGeometry(0.009, 0.011, L1, 8), STEEL, L1 / 2, 0, 0), "z", Math.PI / 2));
    // het oog van de naald (gaatje) bij de knie, met een stukje draad erdoor
    fem.add(rot(M(new THREE.TorusGeometry(0.012, 0.004, 6, 12), STEEL, L1 - 0.02, 0, 0), "y", Math.PI / 2));
    const kn = pivot(fem, L1, 0, 0); kn.add(M(SPH(0.018, 10), BRASS));
    kn.add(rot(M(new THREE.CylinderGeometry(0.003, 0.009, L2, 8), STEEL, L2 / 2, 0, 0), "z", Math.PI / 2));
    R.legs.push({ hip, fem, kn, s, i, yawBase, L1, L2, grp: (i + (s > 0 ? 0 : 1)) % 2 });
  }
  return { root, R, height: 1.1, labels: { idle: "🕷️ Afwachten", look: "👀 Voelen", walk: "🚶 Lopen", sneak: "🐾 Sluipen", run: "🏃 Rennen", attack: "😱 Steken" } };
}
const _TD = {}; function THREAD_DARK() { return _TD.m || (_TD.m = plastic("#2a0608", 0.8)); }
function animSpin(c, t, st, w) {
  const R = c.R, W = w, mix = (o) => W.idle * o.idle + W.look * o.look + W.walk * o.walk + W.sneak * o.sneak + W.run * o.run + W.attack * o.attack;
  const H = mix({ idle: 0.5, look: 0.55, walk: 0.55, sneak: 0.32, run: 0.62, attack: 0.6 }), reach = mix({ idle: 0.62, look: 0.6, walk: 0.62, sneak: 0.72, run: 0.6, attack: 0.55 });
  const rate = mix({ idle: 0, look: 0, walk: 1.6, sneak: 0.8, run: 3.4, attack: 0 }), stride = mix({ idle: 0, look: 0, walk: 0.22, sneak: 0.2, run: 0.3, attack: 0 }), lift = mix({ idle: 0, look: 0, walk: 0.12, sneak: 0.05, run: 0.16, attack: 0 });
  c.cyc = (c.cyc || 0) + c.dt * rate; const u = c.cyc, mv = W.walk + W.sneak + W.run;
  const ap = (t % 1.2) / 1.2;
  const sp = c.sp || (c.sp = {}), sn = snapper(c, "s", t, 0.8, 2.4, () => ({ yaw: rnd(-0.7, 0.7), twitch: Math.random() < 0.4 ? 1 : 0 }));
  R.body.position.y = H + spring(sp, "by", Math.abs(Math.sin(u * Math.PI * 2)) * 0.03 * mv - sn.twitch * 0.04 * W.idle, 220, 9, c.dt) + Math.sin(t * 2) * 0.01 * W.idle;
  R.body.rotation.x = -W.attack * (0.45 + 0.05 * Math.sin(t * 20)) + W.look * 0.1 * Math.sin(t * 0.8);
  R.body.rotation.y = spring(sp, "yaw", W.look * sn.yaw * 1.3 + W.idle * sn.yaw * 0.3, 260, 16, c.dt) + Math.sin(u * Math.PI * 2) * 0.05 * mv;
  R.body.rotation.z = Math.sin(u * Math.PI * 4) * 0.04 * mv;
  R.spool.rotation.x = (c.spin = (c.spin || 0) + c.dt * (2 * mv + 0.2));
  { const bj = jolt(c, "body", R.body.position.y * 10 + R.body.rotation.y); R.pins.forEach((p, i) => { p.rotation.z = spring(sp, "pin" + i, -bj * 0.01 * (1 + (i % 3) * 0.3), 300 + i * 10, 6, c.dt); }); }
  R.eyes.forEach((e, i) => { e.scale.setScalar(((t + i * 0.37) % 3.1) < 0.08 ? 0.2 : 1); e.children.slice(1).forEach(g => g.material.emissiveIntensity = 1.5 + 3 * W.attack); });
  R.fang.forEach((f, i) => f.rotation.z = (i ? -1 : 1) * (0.1 + (W.attack + W.look * 0.3) * Math.max(0, Math.sin(t * 14)) * 0.5));
  for (const L of R.legs) {
    // tetrapod-gang: twee groepen poten om de beurt
    const ph = u + L.grp * 0.5, [ly, lz] = stepCycle(ph, stride, lift);
    let yaw = L.yawBase + (L.s > 0 ? -1 : 1) * lz * 0.9, D = reach + (L.i === 0 || L.i === 3 ? 0.06 : 0), dy = -R.body.position.y + ly;
    // tikken in rust; voelen met de voorpoten; steken bij de aanval
    if (W.idle > 0.01) { const tap = Math.max(0, Math.sin(t * 3 + L.i * 1.7 + L.s)) ** 8; dy += W.idle * tap * 0.1; }
    if (L.i === 0 && (W.look + W.attack) > 0.01) { const raise = W.look * (0.3 + 0.15 * Math.sin(t * 2.5 + L.s)) + W.attack * (ap < 0.5 ? 0.7 * Math.sin(ap / 0.5 * Math.PI / 2) : 0.7 * (1 - (ap - 0.5) / 0.5)); dy += raise; D += W.attack * 0.1; }
    if (L.i === 1 && W.attack > 0.01) dy += W.attack * 0.35 * Math.max(0, Math.sin(t * 7 + L.s));
    const [f, k] = ik2d(D, dy, L.L1, L.L2);
    L.hip.rotation.y = yaw; L.fem.rotation.z = f; L.kn.rotation.z = k;
  }
}
/* ======================= MOEDER MOT (eigen idee) =======================
   Een enorme, oude knuffelmot van vilt. Haar vleugels zijn gerafeld en vol motgaten, met twee nep-ogen die je aanstaren.
   Ze zweeft rond en laat stof van haar vleugels vallen. */
function mothWingTex(fore) { return canvasTex(512, 512, (g, w, h) => {
  g.clearRect(0, 0, w, h); const P = new Path2D();
  if (fore) { P.moveTo(20, 250); P.bezierCurveTo(120, 60, 360, 20, 495, 70); P.bezierCurveTo(470, 200, 430, 330, 300, 420); P.bezierCurveTo(200, 440, 90, 380, 20, 270); }
  else { P.moveTo(20, 150); P.bezierCurveTo(160, 120, 330, 200, 400, 330); P.bezierCurveTo(380, 460, 220, 500, 120, 450); P.bezierCurveTo(60, 380, 30, 260, 20, 160); }
  g.save(); g.clip(P);
  const gr = g.createLinearGradient(0, 0, w, h); gr.addColorStop(0, "#8a7a66"); gr.addColorStop(0.5, "#6a5b4a"); gr.addColorStop(1, "#4a3e32"); g.fillStyle = gr; g.fillRect(0, 0, w, h);
  for (let i = 0; i < 4000; i++) { g.fillStyle = `rgba(${Math.random() < 0.5 ? "30,22,15" : "220,205,180"},${rnd(0.03, 0.12)})`; g.fillRect(Math.random() * w, Math.random() * h, rnd(1, 3), rnd(1, 3)); }
  // nep-oog (oogvlek) dat je aanstaart
  const ex = fore ? 300 : 230, ey = fore ? 210 : 330, er = fore ? 62 : 48;
  for (const [r, col] of [[er, "#1a120c"], [er * 0.8, "#e0702a"], [er * 0.55, "#0c0806"], [er * 0.18, "#f4ecd8"]]) { g.fillStyle = col; g.beginPath(); g.arc(ex - (r === er * 0.18 ? er * 0.18 : 0), ey - (r === er * 0.18 ? er * 0.18 : 0), r, 0, 7); g.fill(); }
  // nerven (gestikt)
  g.strokeStyle = "rgba(25,18,12,.75)"; g.lineWidth = 3; g.setLineDash([10, 6]); for (let k = 0; k < 6; k++) { g.beginPath(); g.moveTo(25, fore ? 250 : 160); g.quadraticCurveTo(200, 120 + k * 50, (fore ? 470 : 380) - k * 30, (fore ? 70 : 300) + k * 55); g.stroke(); } g.setLineDash([]);
  // franjes langs de rand
  g.restore(); g.strokeStyle = "#5a4c3c"; g.lineWidth = 2; for (let i = 0; i < 200; i++) { const a = Math.random(); g.save(); g.clip(P); g.restore(); }
  g.save(); g.lineWidth = 14; g.strokeStyle = "rgba(40,30,22,.85)"; g.stroke(P); g.restore();
  // motgaten en rafels: transparant maken
  g.globalCompositeOperation = "destination-out";
  for (let i = 0; i < 26; i++) { const x = rnd(60, 470), y = rnd(60, 450); if (Math.hypot(x - ex, y - ey) < er + 8) continue; g.beginPath(); for (let k = 0; k < 9; k++) { const a = k / 9 * Math.PI * 2, r = rnd(4, 16); g.lineTo(x + Math.cos(a) * r, y + Math.sin(a) * r); } g.fill(); }
  for (let i = 0; i < 18; i++) { const a = rnd(0, 6.28), x = fore ? 300 + Math.cos(a) * 210 : 230 + Math.cos(a) * 180, y = fore ? 230 + Math.sin(a) * 200 : 320 + Math.sin(a) * 170; g.beginPath(); g.moveTo(x, y); g.lineTo(x + rnd(-30, 30), y + rnd(-30, 30)); g.lineTo(x + rnd(-30, 30), y + rnd(-30, 30)); g.fill(); }
  g.globalCompositeOperation = "source-over"; }); }
function buildMot() {
  const root = new THREE.Group(), R = {};
  const FUR = fur("#b4a083", "#5e4c38", "#e8dcc4", 2, 0.035), FURD = fur("#6e5c48", "#3a2c20", "#a89478", 2, 0.03);
  const EYE = new THREE.MeshPhysicalMaterial({ color: "#060506", roughness: 0.1, clearcoat: 1, clearcoatRoughness: 0.05 });
  const body = R.body = pivot(root, 0, 1.2, 0);
  body.add(M(SPH(0.17, 32), FUR, 0, 0, 0, 1, 1.05, 1.15)); // borststuk
  // achterlijf: ringen die naar achteren en beneden hangen
  const abd = R.abd = pivot(body, 0, -0.05, -0.12); let prev = abd; R.abdSeg = [];
  for (let i = 0; i < 5; i++) { const sg = pivot(prev, 0, -0.02, -0.11); sg.add(M(SPH(0.14 - i * 0.02, 24), i % 2 ? FURD : FUR, 0, 0, 0, 1, 0.95, 1.1)); R.abdSeg.push(sg); prev = sg; }
  // kop met grote zwarte facetogen
  const head = R.head = pivot(body, 0, 0.06, 0.18); head.add(M(SPH(0.11, 28), FUR));
  for (const s of [-1, 1]) { head.add(M(SPH(0.075, 32), EYE, s * 0.075, 0.02, 0.06, 1, 1.15, 1)); head.add(M(SPH(0.02, 10), glow("#ff3a1a", 1.2), s * 0.09, 0.05, 0.12)); }
  // pluimvormige voelsprieten
  R.ant = [];
  for (const s of [-1, 1]) { const ap = pivot(head, s * 0.05, 0.09, 0.06); ap.rotation.z = -s * 0.35; ap.rotation.x = -0.4; const pts = []; for (let i = 0; i <= 12; i++) pts.push(new THREE.Vector3(s * Math.sin(i / 12) * 0.08, i / 12 * 0.3, -Math.sin(i / 12 * 2) * 0.05));
    const curve = new THREE.CatmullRomCurve3(pts); ap.add(M(new THREE.TubeGeometry(curve, 24, 0.005, 5), FURD));
    for (let i = 2; i < 24; i++) { const p0 = curve.getPoint(i / 24); for (const sd of [-1, 1]) { const b = M(new THREE.CylinderGeometry(0.002, 0.001, 0.05 * (1 - i / 30), 3), FURD, p0.x + sd * 0.012, p0.y, p0.z); b.rotation.z = sd * 1.1; ap.add(b); } } R.ant.push(ap); }
  // pootjes (zes), dun en harig
  R.legs = [];
  for (const s of [-1, 1]) for (let i = 0; i < 3; i++) { const lp = pivot(body, s * 0.1, -0.12, 0.08 - i * 0.08); lp.rotation.z = s * 0.4; limb(lp, 0.012, 0.18, FURD); const k2 = pivot(lp, 0, -0.2, 0); k2.rotation.x = 0.6; limb(k2, 0.009, 0.16, FURD); R.legs.push({ lp, k2, s, i }); }
  // vleugels
  const fwT = mothWingTex(true), hwT = mothWingTex(false);
  const wmat = (tex) => { const m = new THREE.MeshStandardMaterial({ map: tex, alphaTest: 0.5, side: THREE.DoubleSide, roughness: 0.95 }); return m; };
  const FW = wmat(fwT), HW = wmat(hwT);
  R.wings = [];
  for (const s of [-1, 1]) {
    const fwp = pivot(body, s * 0.1, 0.06, 0.02); const fg = new THREE.PlaneGeometry(1.1, 1.1, 12, 12); fg.translate(0.55, 0, 0); if (s < 0) fg.scale(-1, 1, 1);
    // vilt hangt een beetje door: kromming
    const pp = fg.attributes.position; for (let i = 0; i < pp.count; i++) { const x = Math.abs(pp.getX(i)); pp.setZ(i, -x * x * 0.12); } fg.computeVertexNormals();
    const fwm = M(fg, FW); fwm.rotation.x = -Math.PI / 2; fwm.rotation.z = s * 0.25; fwp.add(fwm); fwm.position.z = 0.15;
    const hwp = pivot(body, s * 0.08, 0.02, -0.08); const hg = new THREE.PlaneGeometry(0.8, 0.8, 10, 10); hg.translate(0.4, 0, 0); if (s < 0) hg.scale(-1, 1, 1);
    const hm = M(hg, HW); hm.rotation.x = -Math.PI / 2; hm.rotation.z = -s * 0.35; hm.position.z = -0.12; hwp.add(hm);
    R.wings.push({ fwp, hwp, s }); }
  // stofjes
  const dustT = canvasTex(32, 32, (g) => { const gr = g.createRadialGradient(16, 16, 0, 16, 16, 16); gr.addColorStop(0, "rgba(230,210,170,.9)"); gr.addColorStop(1, "rgba(230,210,170,0)"); g.fillStyle = gr; g.fillRect(0, 0, 32, 32); });
  R.dust = []; for (let i = 0; i < 40; i++) { const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: dustT, transparent: true, depthWrite: false, opacity: 0 })); sp.scale.setScalar(0.025); root.add(sp); sp.userData = { life: 1.01 + Math.random() * 0.5, v: new THREE.Vector3() }; R.dust.push(sp); }
  return { root, R, height: 1.6, labels: { idle: "🦋 Zweven", look: "👀 Rondkijken", walk: "🪽 Vliegen", sneak: "🌫️ Laag glijden", run: "💨 Fladderen", attack: "😱 Duikvlucht" } };
}
function animMot(c, t, st, w) {
  const R = c.R, W = w, mix = (o) => W.idle * o.idle + W.look * o.look + W.walk * o.walk + W.sneak * o.sneak + W.run * o.run + W.attack * o.attack;
  const freq = mix({ idle: 1.3, look: 1.1, walk: 2.6, sneak: 0.5, run: 6, attack: 3.5 }), amp = mix({ idle: 0.55, look: 0.45, walk: 0.75, sneak: 0.25, run: 0.9, attack: 0.5 });
  c.wp = (c.wp || 0) + c.dt * freq * Math.PI * 2; const wp = c.wp, flap = Math.sin(wp);
  const ap = (t % 2) / 2, dive = W.attack * (ap < 0.3 ? -0.15 * (ap / 0.3) : ap < 0.5 ? -0.15 + 0.75 * ((ap - 0.3) / 0.2) : 0.6 * (1 - (ap - 0.5) / 0.5));
  // zweven: lijf gaat op en neer met de vleugelslag (omhoog bij neerslag)
  const y = mix({ idle: 1.2, look: 1.25, walk: 1.3, sneak: 0.55, run: 1.4, attack: 1.0 }) - flap * 0.04 * amp + Math.sin(t * 0.7) * 0.05 + (W.run * Math.sin(t * 9) * 0.04);
  R.body.position.set(Math.sin(t * 0.5) * 0.06 * (W.idle + W.look) + W.run * Math.sin(t * 5.3) * 0.08, y - Math.max(0, dive) * 0.4, dive);
  R.body.rotation.x = 0.15 * W.walk + 0.3 * W.run + 0.1 * W.sneak + W.attack * (0.5 + Math.max(0, dive) * 0.6) - flap * 0.05;
  R.body.rotation.y = W.look * Math.sin(t * 0.5) * 0.9 + W.idle * Math.sin(t * 0.3) * 0.2;
  R.body.rotation.z = Math.sin(t * 0.8) * 0.06 + W.run * Math.sin(t * 4) * 0.15;
  for (const wg of R.wings) { const s = wg.s; // voorvleugel leidt, achtervleugel volgt iets later
    const spread = W.attack * (ap > 0.2 && ap < 0.75 ? 1 : 0) + W.sneak * 0.4;
    const fa = flap * amp * (1 - spread * 0.7) + spread * 0.15 + 0.15, ha = Math.sin(wp - 0.6) * amp * 0.85 * (1 - spread * 0.7) + spread * 0.1 + 0.1;
    wg.fwp.rotation.z = s * fa; wg.hwp.rotation.z = s * ha;
    // bij de aanval: vleugels wijd naar voren gevouwen om de oogvlekken te tonen
    wg.fwp.rotation.y = -s * (spread * 0.6 + 0.05 * Math.sin(wp * 2)); wg.hwp.rotation.y = -s * spread * 0.3;
    wg.fwp.rotation.x = Math.cos(wp) * 0.15 * amp; }
  R.abdSeg.forEach((sg, i) => { sg.rotation.x = 0.12 + Math.sin(wp - i * 0.6) * 0.06 + Math.sin(t * 1.3 - i) * 0.05; });
  const sp = c.sp || (c.sp = {}), sn = snapper(c, "s", t, 0.7, 2, () => ({ yaw: rnd(-0.6, 0.6), tilt: rnd(-0.4, 0.4) }));
  R.head.rotation.y = spring(sp, "hy", sn.yaw * (W.look + W.idle * 0.5), 350, 18, c.dt); R.head.rotation.z = spring(sp, "hz", sn.tilt * (W.look + W.idle * 0.4), 350, 18, c.dt); R.head.rotation.x = -W.attack * 0.3;
  { const hj = jolt(c, "h", R.head.rotation.y + R.body.position.y * 4); R.ant.forEach((a, i) => { a.rotation.x = -0.4 + spring(sp, "ax" + i, -hj * 0.03 + Math.sin(t * 2.3 + i) * 0.1, 110, 5, c.dt); a.rotation.z = (i ? -1 : 1) * 0.35 + spring(sp, "az" + i, -R.head.rotation.y * 0.5 + W.look * Math.sin(t * 5 + i * 2) * 0.2, 110, 5, c.dt); }); }
  R.legs.forEach(L => { L.lp.rotation.x = Math.sin(t * 3 + L.i + L.s) * 0.15 + W.attack * (ap > 0.3 && ap < 0.7 ? -1.2 : -0.3) - W.walk * 0.3 - W.run * 0.6; L.k2.rotation.x = 0.6 + W.attack * (ap > 0.3 && ap < 0.7 ? -0.5 : 0.4) + Math.sin(t * 4 + L.i) * 0.1; });
  // stof van de vleugels
  const emit = 0.3 + mix({ idle: 0.4, look: 0.3, walk: 1, sneak: 0.2, run: 3, attack: 2 });
  for (const d of R.dust) { const u = d.userData; u.life += c.dt * 0.4 * emit; if (u.life > 1) { u.life = 0; const wg = R.wings[(Math.random() * 2) | 0], p = new THREE.Vector3(wg.s * rnd(0.2, 0.9), 0, rnd(-0.2, 0.5)); wg.fwp.localToWorld(p); c.root.worldToLocal(p); d.position.copy(p); u.v = new THREE.Vector3(rnd(-0.05, 0.05), rnd(-0.15, -0.05), rnd(-0.05, 0.05)); }
    d.position.addScaledVector(u.v, c.dt); d.material.opacity = Math.sin(u.life * Math.PI) * 0.7; }
}

/* ======================= SOKKEL: een reuzensok die als een slang kronkelt (eigen idee) ======================= */
function buildSok() {
  const root = new THREE.Group(), R = {};
  const st = pbrSet("sockstripes", 256, 1, (() => { const n = fbm(256, 4, 4); return (x, y, i, o) => { const band = Math.floor(y / 32) % 2, knit = Math.abs(Math.sin(x * 0.8)) * 0.5 + Math.abs(Math.sin(y * 0.8 + (x >> 3))) * 0.5, k = (0.7 + 0.3 * knit) * (0.85 + 0.25 * n[i]);
    const [r0, g0, b0] = band ? [168, 22, 28] : [220, 210, 190]; o[0] = r0 * k; o[1] = g0 * k; o[2] = b0 * k; o[3] = knit; o[4] = 0.95; o[5] = 0; }; })(), 6);
  const SOCK = new THREE.MeshPhysicalMaterial({ map: st.map, normalMap: st.normal, normalScale: new THREE.Vector2(1, 1), roughness: 0.95, sheen: 0.6, sheenRoughness: 0.8, sheenColor: new THREE.Color("#ffffff") });
  const FELT = cloth("#1a1012"), TONGUE = new THREE.MeshPhysicalMaterial({ color: "#a8141c", roughness: 0.5, sheen: 1, sheenColor: new THREE.Color("#ff5050") }), PATCH = cloth("#3a5a8a"), THREAD = plastic("#15100d", 0.8);
  const base = R.base = pivot(root, 0, 0.13, -1.2);
  R.segs = []; let pv = base; const N = 14, L = 0.14;
  for (let i = 0; i < N; i++) { const sg = pivot(pv, 0, 0, 0), r = 0.08 + Math.sin(i / (N - 1) * Math.PI * 0.85) * 0.06;
    sg.add(rot(M(CAP(r, L * 0.75, 12), SOCK, 0, 0, L / 2, 1, 1, 1), "x", Math.PI / 2)); R.segs.push(sg); pv = pivot(sg, 0, 0, L); }
  // gat met een lapje en een rafel in het midden
  R.segs[5].add(M(new THREE.BoxGeometry(0.1, 0.09, 0.01), PATCH, 0.0, 0.135, 0.07)).children; R.segs[5].children[R.segs[5].children.length - 1].rotation.x = -Math.PI / 2;
  for (let i = 0; i < 4; i++) R.segs[5].add(rot(M(new THREE.CylinderGeometry(0.003, 0.003, 0.04, 4), THREAD, -0.04 + i * 0.027, 0.137, 0.07), "x", 0));
  // kop: de teen van de sok
  const head = R.head = pivot(pv, 0, 0, 0.02);
  head.add(M(SPH(0.15, 32), SOCK, 0, 0.02, 0.08, 1, 0.85, 1.25));
  // mond: vilten muil die open klapt
  head.add(M(SPH(0.12, 24), plastic("#1a0406", 1), 0, -0.02, 0.12, 1, 0.3, 1.05));
  const jaw = R.jaw = pivot(head, 0, -0.03, -0.02); jaw.add(M(SPH(0.14, 28), SOCK, 0, -0.03, 0.12, 0.98, 0.42, 1.15)); jaw.add(M(SPH(0.09, 20), TONGUE, 0, 0.0, 0.14, 0.8, 0.2, 1));
  const tongue = R.tongue = pivot(jaw, 0, 0.005, 0.22); tongue.add(M(new THREE.BoxGeometry(0.06, 0.01, 0.14), TONGUE, 0, 0, 0.07)); tongue.add(M(SPH(0.03, 10), TONGUE, 0, 0, 0.14, 1, 0.3, 1));
  for (const s of [-1, 1]) for (let i = 0; i < 4; i++) head.add(rot(M(new THREE.ConeGeometry(0.012, 0.04, 5), new THREE.MeshPhysicalMaterial({ color: "#e8e0c8", roughness: 0.3 }), s * (0.03 + i * 0.025), -0.03, 0.22 - i * 0.03), "x", Math.PI));
  // knoopogen: één groot, één klein, scheef aangenaaid
  const BTN = (col) => new THREE.MeshPhysicalMaterial({ color: col, roughness: 0.2, clearcoat: 1 });
  R.eyes = [];
  for (const [x, rr, col] of [[-0.07, 0.042, "#111"], [0.08, 0.03, "#e07a1a"]]) { const e = pivot(head, x, 0.1, 0.15); e.rotation.x = -0.6; e.add(M(new THREE.CylinderGeometry(rr, rr, 0.014, 22), BTN(col)));
    for (const [hx, hz] of [[-1, -1], [1, 1], [-1, 1], [1, -1]]) e.add(M(SPH(rr * 0.15, 6), plastic("#0a0a0a"), hx * rr * 0.32, 0.008, hz * rr * 0.32)); R.eyes.push(e); }
  R.glow = []; for (const [x, rr] of [[-0.07, 0.042], [0.08, 0.03]]) { const g = M(SPH(rr * 0.35, 8), glow("#ff3010", 0), x, 0.11, 0.17); head.add(g); R.glow.push(g); }
  return { root, R, height: 1.3, labels: { idle: "🐍 Opgerold loeren", look: "👀 Rondkijken", walk: "〰️ Kronkelen", sneak: "🤫 Plat sluipen", run: "💨 Snel kronkelen", attack: "😱 Uithalen" } };
}
function animSok(c, t, st, w) {
  const R = c.R, W = w, mix = MIX(W), sp = c.sp || (c.sp = {}), mv = W.walk + W.run + W.sneak, A = atkCycle(t, 1.7), N = R.segs.length;
  c.cyc = (c.cyc || 0) + c.dt * mix({ idle: 0.15, look: 0.1, walk: 0.9, sneak: 0.6, run: 1.7 }); const p = c.cyc * Math.PI * 2;
  const amp = mix({ idle: 0.32, look: 0.25, walk: 0.45, sneak: 0.38, run: 0.55, attack: 0.15 });
  // hoe hoog de kop opgericht is (als een cobra)
  const lift = mix({ idle: 0.9, look: 1.15, walk: 0.3, sneak: 0.05, run: 0.2, attack: 0.9 }) + W.attack * (A.ant * 0.35 - A.strike * 0.6);
  const sn = snapper(c, "s", t, 0.7, 2, () => ({ yaw: rnd(-0.8, 0.8), tilt: rnd(-0.4, 0.4) }));
  R.base.position.z = -1.2 + W.attack * A.strike * 0.45;
  R.segs.forEach((sg, i) => { const k = i / (N - 1), neck = i >= N - 5 ? 1 : 0;
    // kronkelgolf die van kop naar staart loopt
    sg.rotation.y = S(p - i * 0.55) * amp * (0.4 + 0.6 * (1 - k * 0.5)) * (1 - neck * 0.6 * (W.idle + W.look + W.attack));
    // oprichten: laatste stukken buigen omhoog
    sg.rotation.x = spring(sp, "lx" + i, neck ? -lift * 0.38 : (i === N - 6 ? -lift * 0.1 : 0), 160, 12, c.dt);
    sg.scale.x = 1 + S(t * 2 - i * 0.6) * 0.04 * (W.idle + W.look); });
  // kop houdt zich horizontaal, schokt naar nieuwe kanten, slaat uit bij de aanval
  R.head.rotation.x = spring(sp, "hx", lift * 1.5 - W.attack * A.ant * 0.3, 260, 14, c.dt);
  R.head.rotation.y = spring(sp, "hy", sn.yaw * (W.look * 1.1 + W.idle * 0.4), 380, 20, c.dt) - S(p - N * 0.55) * amp * 0.5 * mv;
  R.head.rotation.z = spring(sp, "hz", sn.tilt * (W.idle + W.look), 380, 20, c.dt);
  R.jaw.rotation.x = Math.max(0, W.idle * 0.08 * Math.max(0, S(t * 1.5)) + W.look * 0.1 + W.run * 0.25 + W.attack * (A.ant * 0.25 + A.strike * 0.9) + W.walk * 0.05);
  R.tongue.rotation.x = spring(sp, "tg", -0.2 + S(t * 13) * 0.4 * (W.look + W.sneak + W.idle * (t % 3 < 0.6 ? 1 : 0)) - W.attack * A.strike * 0.4, 300, 9, c.dt);
  R.tongue.scale.z = 1 + (W.look + W.idle * (t % 3 < 0.6 ? 1 : 0)) * 0.5 * Math.max(0, S(t * 13));
  const hj = jolt(c, "h", R.head.rotation.y + R.head.rotation.x);
  R.eyes.forEach((e, i) => e.rotation.z = spring(sp, "ey" + i, -hj * 0.03 * (i ? 1.5 : 1), 120, 4, c.dt)); // los knoopoog wiebelt
  R.glow.forEach(g => g.material.emissiveIntensity = W.attack * A.strike * 4 + W.look * 1.5);
}

/* ======================= BALLONHOND: een opgeblazen ballondier dat zweeft (eigen idee) ======================= */
function buildBallon() {
  const root = new THREE.Group(), R = {};
  const LATEX = new THREE.MeshPhysicalMaterial({ color: "#c8141c", roughness: 0.12, clearcoat: 1, clearcoatRoughness: 0.05, sheen: 0.4, sheenColor: new THREE.Color("#ff6040"), transmission: 0.0 });
  const LATEX2 = LATEX.clone(); LATEX2.color = new THREE.Color("#e8701a");
  const KNOT = new THREE.MeshPhysicalMaterial({ color: "#8a0a10", roughness: 0.3, clearcoat: 0.8 }), INK = plastic("#0a0a0a", 0.6);
  const sausage = (p, len, r, mat, dir = "z") => { const m = M(CAP(r, len, 18), mat, 0, 0, 0); if (dir === "z") { m.rotation.x = Math.PI / 2; m.position.z = len / 2 + r * 0.8; } else { m.position.y = -(len / 2 + r * 0.8); } p.add(m); return m; };
  const body = R.body = pivot(root, 0, 1.0, 0);
  const torso = R.torso = pivot(body, 0, 0, -0.3); R.torsoM = sausage(torso, 0.42, 0.12, LATEX); torso.add(M(SPH(0.04, 10), KNOT, 0, 0, 0)); torso.add(M(SPH(0.04, 10), KNOT, 0, 0, 0.75));
  // nek en kop
  const neck = R.neck = pivot(torso, 0, 0.02, 0.73); neck.rotation.x = -0.75; sausage(neck, 0.18, 0.1, LATEX);
  const head = R.head = pivot(neck, 0, 0, 0.42); head.rotation.x = 0.75; head.add(M(SPH(0.04, 10), KNOT));
  const snout = R.snout = M(CAP(0.11, 0.2, 18), LATEX, 0, 0, 0.22); snout.rotation.x = Math.PI / 2; head.add(snout);
  // met stift getekend gezicht op de punt van de snuit: kruisjes als ogen en een brede scheve grijns
  const FT = canvasTex(256, 256, (g, w, h) => { g.clearRect(0, 0, w, h); g.strokeStyle = "#0a0a0a"; g.lineCap = "round"; g.lineWidth = 9;
    for (const x of [78, 178]) { g.beginPath(); g.moveTo(x - 20, 60); g.lineTo(x + 20, 100); g.moveTo(x + 20, 60); g.lineTo(x - 20, 100); g.stroke(); }
    g.lineWidth = 7; g.beginPath(); g.moveTo(40, 150); g.quadraticCurveTo(128, 235, 220, 140); g.stroke();
    g.lineWidth = 5; for (let i = 0; i < 7; i++) { const k = i / 6, x = 55 + k * 150, y = 160 + Math.sin(k * Math.PI) * 40; g.beginPath(); g.moveTo(x, y - 14); g.lineTo(x, y + 12); g.stroke(); } });
  head.add(M(new THREE.SphereGeometry(0.1135, 24, 16, Math.PI / 2 - 0.95, 1.9, Math.PI / 2 - 0.9, 1.8), new THREE.MeshPhysicalMaterial({ map: FT, transparent: true, roughness: 0.12, clearcoat: 1, depthWrite: false }), 0, 0, 0.32));
  R.ears = []; for (const s of [-1, 1]) { const ep = pivot(head, s * 0.06, 0.05, -0.02); ep.rotation.set(-0.5, 0, s * 0.6); sausage(ep, 0.16, 0.06, LATEX2, "y"); ep.rotation.z = s * (Math.PI - 0.6); R.ears.push(ep); }
  // pootjes (4) en staart
  R.legs = [];
  for (const [x, z] of [[-1, 0.62], [1, 0.62], [-1, 0.08], [1, 0.08]]) { const lp = pivot(torso, x * 0.07, -0.07, z); lp.add(M(SPH(0.035, 10), KNOT)); sausage(lp, 0.26, 0.075, LATEX, "y"); R.legs.push({ lp, x, z }); }
  const tail = R.tail = pivot(torso, 0, 0.05, 0.0); tail.rotation.x = 2.3; sausage(tail, 0.14, 0.06, LATEX2, "y");
  // touwtje naar de grond
  const g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.Float32BufferAttribute(new Float32Array(13 * 3), 3));
  R.string = new THREE.Line(g, new THREE.LineBasicMaterial({ color: "#e8e0d0" })); root.add(R.string);
  return { root, R, height: 2.1, labels: { idle: "🎈 Zweven", look: "👀 Rondkijken", walk: "🐕 Door de lucht lopen", sneak: "🤫 Laag zweven", run: "💨 Racen", attack: "😱 Opblazen" } };
}
function animBallon(c, t, st, w) {
  const R = c.R, W = w, mix = MIX(W), sp = c.sp || (c.sp = {}), mv = W.walk + W.run + W.sneak, A = atkCycle(t, 2);
  c.cyc = (c.cyc || 0) + c.dt * mix({ walk: 1.4, run: 2.6, sneak: 0.8 }); const p = c.cyc * Math.PI * 2;
  const sn = snapper(c, "s", t, 0.8, 2.4, () => ({ yaw: rnd(-0.9, 0.9), tilt: rnd(-0.4, 0.4) }));
  // zweven: traag op en neer, wiebelen in een onzichtbare tocht
  const h = mix({ idle: 1.0, look: 1.05, walk: 1.0, sneak: 0.55, run: 1.1, attack: 1.15 });
  R.body.position.y = spring(sp, "by", h + S(t * 1.1) * 0.06 + Math.abs(S(p)) * 0.05 * mv, 20, 3, c.dt);
  R.body.rotation.z = spring(sp, "bz", S(t * 0.7) * 0.08 + S(p) * 0.06 * mv, 25, 2.5, c.dt);
  R.body.rotation.x = spring(sp, "bx", 0.1 * W.run - W.attack * (A.ant * 0.2 - A.strike * 0.25) + S(t * 0.9) * 0.04, 25, 2.5, c.dt);
  R.body.rotation.y = spring(sp, "byaw", sn.yaw * 0.3 * W.idle, 15, 3, c.dt);
  c.root.position.z = W.attack * A.strike * 0.5;
  // opblazen bij de aanval: zwelt op, en 'piept' (snelle trilling) voor hij uithaalt
  const puff = 1 + spring(sp, "puff", W.attack * (A.ant * 0.45 + A.strike * 0.25) + S(t * 1.6) * 0.03 * W.idle, 120, 6, c.dt);
  const squeak = W.attack * A.ant * S(t * 60) * 0.02 + (W.look * (t % 2.2 < 0.25 ? 1 : 0)) * S(t * 70) * 0.03;
  R.torso.scale.set(puff + squeak, puff - squeak, 1 + (puff - 1) * 0.6);
  // kop: draait met een piepende ruk
  R.neck.rotation.y = spring(sp, "ny", sn.yaw * (W.look + W.idle * 0.5), 300, 12, c.dt);
  R.neck.rotation.x = -0.75 + spring(sp, "nx", -0.2 * W.run + W.attack * (A.ant * -0.3 + A.strike * 0.4), 200, 10, c.dt);
  R.head.rotation.z = spring(sp, "hz", sn.tilt * (W.look + W.idle), 300, 12, c.dt);
  R.head.scale.setScalar(1 + (puff - 1) * 0.8);
  const hj = jolt(c, "h", R.neck.rotation.y + R.head.rotation.z + R.body.position.y * 3);
  R.ears.forEach((e, i) => e.rotation.x = -0.5 + spring(sp, "ear" + i, -hj * 0.03 + S(t * 3 + i) * 0.05, 90, 3, c.dt));
  // pootjes: 'lopen' in de lucht (alsof hij zwemt); in rust bungelen ze
  R.legs.forEach((L, i) => { const ph = p + (i % 2 ? Math.PI : 0) + (i > 1 ? Math.PI : 0);
    L.lp.rotation.x = spring(sp, "lx" + i, S(ph) * (0.7 * W.walk + 1.0 * W.run + 0.4 * W.sneak) + W.attack * A.strike * (i < 2 ? -1.2 : 0.4) + 0.15 * W.idle * S(t * 1.3 + i), 120, 6, c.dt);
    L.lp.rotation.z = L.x * spring(sp, "lz" + i, 0.15 + 0.1 * W.idle + W.attack * A.ant * 0.4, 80, 5, c.dt); });
  R.tail.rotation.z = S(t * (W.idle ? 6 : 10)) * (0.4 + 0.3 * mv);
  // touwtje hangt van de buik naar de vloer en sleept mee
  c.root.updateMatrixWorld(true);
  const a = new THREE.Vector3(0, -0.08, 0.35); R.torso.localToWorld(a); c.root.worldToLocal(a);
  const fx = a.x + spring(sp, "sx", -S(p) * 0.1 * mv, 6, 1.5, c.dt), fz = a.z - 0.25 - 0.3 * mv, arr = R.string.geometry.attributes.position.array;
  for (let i = 0; i <= 12; i++) { const k = i / 12, y = Math.max(0.005, a.y * (1 - k) - Math.sin(k * Math.PI) * 0.05), x = a.x + (fx - a.x) * k * k + S(t * 2 + k * 5) * 0.02 * k, z = a.z + (fz - a.z) * k * k; arr.set([x, y, z], i * 3); }
  R.string.geometry.attributes.position.needsUpdate = true; R.string.geometry.computeBoundingSphere();
}

/* ======================= BEKKIE: opwindkonijn met bekkens (eigen idee) ======================= */
function buildBekkie() {
  const root = new THREE.Group(), R = {};
  const F = fur("#cfc6b6", "#8a8072", "#efe8da", 3, 0.025), FI = fur("#e8b0b8", "#b07880", "#ffd0d8", 1, 0.012), VEST = cloth("#8a1414"), GD = new THREE.MeshStandardMaterial({ color: "#d4a93c", metalness: 1, roughness: 0.22 });
  const BRASS = new THREE.MeshStandardMaterial({ color: "#c9a032", metalness: 1, roughness: 0.18 }), TT = new THREE.MeshPhysicalMaterial({ color: "#efe6cc", roughness: 0.25, clearcoat: 0.8 });
  const hips = R.hips = pivot(root, 0, 0.62, 0); hips.add(M(SPH(0.2), F, 0, 0, -0.02, 1.1, 0.85, 1));
  hips.add(M(SPH(0.07, 14), fur("#ffffff", "#ccc", "#fff", 1, 0.03), 0, 0.02, -0.2)); // staartje
  const torso = R.torso = pivot(hips, 0, 0.04, 0);
  torso.add(M(SPH(0.2), F, 0, 0.2, 0, 1, 1.25, 0.9)); torso.add(M(SPH(0.205), VEST, 0, 0.22, -0.005, 1.02, 1.2, 0.92));
  torso.add(M(SPH(0.12, 20), F, 0, 0.2, 0.09, 0.8, 1.45, 0.75)); // buik zichtbaar tussen het vestje
  for (let i = 0; i < 3; i++) torso.add(M(SPH(0.016, 8), GD, 0.07, 0.1 + i * 0.08, 0.17));
  const key = R.key = pivot(torso, 0, 0.24, -0.2); key.add(rot(M(new THREE.CylinderGeometry(0.018, 0.018, 0.1, 8), GD, 0, 0, -0.05), "x", Math.PI / 2)); for (const s of [-1, 1]) key.add(rot(M(new THREE.TorusGeometry(0.045, 0.014, 8, 18), GD, s * 0.05, 0, -0.12), "y", Math.PI / 2));
  // kop
  const neck = R.neck = pivot(torso, 0, 0.44, 0), head = R.head = pivot(neck, 0, 0.12, 0);
  head.add(M(SPH(0.16, 32), F, 0, 0, 0, 1, 0.95, 1));
  const snout = pivot(head, 0, -0.05, 0.12); snout.add(M(SPH(0.075), F, -0.035, 0, 0, 1, 0.8, 1)); snout.add(M(SPH(0.075), F, 0.035, 0, 0, 1, 0.8, 1));
  snout.add(M(SPH(0.025, 12), new THREE.MeshPhysicalMaterial({ color: "#c45d72", roughness: 0.2, clearcoat: 1 }), 0, 0.035, 0.065));
  // grote voortanden (één afgebroken)
  R.teeth = pivot(snout, 0, -0.04, 0.05); R.teeth.add(M(new THREE.BoxGeometry(0.028, 0.06, 0.012), TT, -0.016, -0.03, 0)); R.teeth.add(M(new THREE.BoxGeometry(0.028, 0.035, 0.012), TT, 0.016, -0.018, 0));
  const jaw = R.jaw = pivot(snout, 0, -0.05, -0.02); jaw.add(M(SPH(0.05), F, 0, -0.02, 0.03, 1, 0.6, 1)); jaw.add(M(SPH(0.03), plastic("#2a0608"), 0, 0.0, 0.05, 1, 0.4, 1));
  for (const s of [-1, 1]) { head.add(M(SPH(0.045, 24), new THREE.MeshPhysicalMaterial({ color: "#1a0606", roughness: 0.05, clearcoat: 1 }), s * 0.075, 0.04, 0.12, 1, 1.1, 0.7)); head.add(M(SPH(0.014, 8), glow("#ff6a10", 1.5), s * 0.075, 0.045, 0.152)); }
  // lange oren: ketting, het rechteroor is geknakt
  R.ears = [];
  for (const s of [-1, 1]) { let pv = pivot(head, s * 0.07, 0.12, -0.02); pv.rotation.z = -s * 0.2; const segs = [];
    for (let k = 0; k < 4; k++) { const sg = pivot(pv, 0, 0, 0); segs.push(sg); sg.add(M(SPH(0.06, 16), F, 0, 0.06, 0, 0.85, 1.25, 0.38)); sg.add(M(SPH(0.04, 12), FI, 0, 0.06, 0.018, 0.8, 1.2, 0.2)); pv = pivot(sg, 0, 0.12, 0); }
    R.ears.push({ segs, s }); }
  // armen met bekkens
  R.cym = [];
  for (const s of [-1, 1]) { const sh = R["sh" + s] = pivot(torso, s * 0.19, 0.36, 0); sh.add(M(SPH(0.06), VEST)); limb(sh, 0.05, 0.16, F);
    const el = R["el" + s] = pivot(sh, 0, -0.22, 0); limb(el, 0.045, 0.14, F);
    const hd = R["hd" + s] = pivot(el, 0, -0.2, 0); hd.add(M(SPH(0.05), F));
    const cy = pivot(hd, 0, -0.02, 0); cy.rotation.z = s * Math.PI / 2; // bekken naar binnen gericht
    const disc = new THREE.CylinderGeometry(0.16, 0.16, 0.012, 40); const pa = disc.attributes.position; for (let i = 0; i < pa.count; i++) { const r = Math.hypot(pa.getX(i), pa.getZ(i)); pa.setY(i, pa.getY(i) - (1 - r / 0.16) * 0.03 * 0 + (r < 0.05 ? 0.02 : 0)); } disc.computeVertexNormals();
    cy.add(M(disc, BRASS, 0, -s * 0.03, 0)); cy.add(M(SPH(0.03, 10), BRASS, 0, -s * 0.045, 0)); R.cym.push(cy); }
  // benen: lange konijnenvoeten
  for (const s of [-1, 1]) { const hp = R["hip" + s] = pivot(hips, s * 0.11, -0.05, 0.02); hp.add(M(SPH(0.11), F, 0, -0.06, 0.03, 0.9, 1.1, 1.2));
    const kn = R["kn" + s] = pivot(hp, 0, -0.2, 0.05); limb(kn, 0.05, 0.22, F);
    const an = R["an" + s] = pivot(kn, 0, -0.3, 0); an.add(M(SPH(0.07, 16), F, 0, -0.02, 0.12, 0.85, 0.5, 2.1)); an.add(M(SPH(0.04, 10), FI, 0, -0.045, 0.2, 1, 0.3, 1.6)); }
  return { root, R, height: 1.35, labels: { idle: "🥁 Bekkens slaan", look: "👀 Oren spitsen", walk: "🐇 Huppen", sneak: "🐾 Sluipen", run: "💨 Springen", attack: "😱 KLENG!" } };
}
function animBekkie(c, t, st, w) {
  const R = c.R, W = w, mix = MIX(W), sp = c.sp || (c.sp = {}), mv = W.walk + W.run + W.sneak, A = atkCycle(t, 1.2);
  c.cyc = (c.cyc || 0) + c.dt * mix({ walk: 1.1, run: 1.6, sneak: 0.6 }); const u = (c.cyc % 1), hopping = W.walk + W.run;
  // opwinden: slaat steeds trager, valt stil, en schiet dan weer aan
  const wind = (t % 8) / 8, slow = W.idle * (wind > 0.6 && wind < 0.92 ? (wind - 0.6) / 0.32 : 0), rewind = W.idle * (wind > 0.92 ? 1 : 0);
  c.clap = (c.clap || 0) + c.dt * (2.6 * (1 - slow) + 6 * rewind) * W.idle; const clapP = Math.max(0, S(c.clap * Math.PI * 2));
  R.key.rotation.z = (c.kr = (c.kr || 0) + c.dt * (1 + 3 * mv + 20 * rewind) * (1 - slow * 0.8));
  // hupsen: ineengedoken → afzetten → zweven → landen
  const air = hopping * (u > 0.25 && u < 0.75 ? S((u - 0.25) / 0.5 * Math.PI) : 0), crouch = hopping * (u < 0.25 ? S(u / 0.25 * Math.PI) : u > 0.75 ? S((u - 0.75) / 0.25 * Math.PI) : 0);
  R.hips.position.y = 0.62 + air * (0.22 * W.walk + 0.4 * W.run) / Math.max(0.01, hopping) * hopping - crouch * 0.08 - 0.12 * W.sneak - slow * 0.06 + W.attack * (A.ant * -0.06 + A.strike * 0.12);
  c.root.position.z = W.attack * A.strike * 0.3;
  R.torso.rotation.x = 0.1 * W.sneak + air * 0.2 - crouch * 0.15 + slow * 0.4 + W.attack * (A.strike * 0.25) + spring(sp, "kick", -rewind * 0.4, 200, 6, c.dt);
  R.torso.rotation.z = slow * 0.15;
  const sn = snapper(c, "s", t, 0.6, 1.8, () => ({ yaw: rnd(-0.8, 0.8), tilt: rnd(-0.35, 0.35) }));
  R.neck.rotation.y = spring(sp, "ny", sn.yaw * (W.look + W.idle * 0.3 + W.sneak * 0.5), 400, 18, c.dt);
  R.neck.rotation.z = spring(sp, "nz", sn.tilt * (W.look + W.idle * 0.5) + slow * 0.4, 400, 18, c.dt);
  R.neck.rotation.x = slow * 0.5 - W.attack * A.strike * 0.2 + crouch * 0.1;
  // tanden klapperen bij elke klap en bij de aanval
  const chat = W.attack * A.strike * Math.max(0, S(t * 40)) + W.idle * clapP * 0.4 + W.run * 0.3;
  R.jaw.rotation.x = 0.05 + chat * 0.35;
  // bekkens: in rust klappen ze tegen elkaar, bij lopen zwaaien ze, bij de aanval vlak voor je gezicht
  const clash = W.attack * (A.strike > 0.3 ? Math.max(0, S(t * 18)) : 0);
  for (const s of [-1, 1]) {
    const open = W.idle * (1 - clapP) * (1 - slow * 0.5) + W.look * 0.5 + hopping * 0.6 + W.sneak * 0.3 + W.attack * (A.ant * 1 + (1 - clash) * A.strike * 0.4);
    R["sh" + s].rotation.x = -0.9 * (W.idle + W.look) - 0.5 * hopping - 0.6 * W.sneak - W.attack * (1.2 + A.strike * 0.4) + slow * 0.6 + air * 0.4;
    R["sh" + s].rotation.z = s * (0.15 + open * 0.75);
    R["el" + s].rotation.x = -(0.6 * (W.idle + W.look) + 0.4 * hopping + 0.7 * W.sneak + W.attack * 0.4) + slow * 0.3;
    R["el" + s].rotation.z = -s * open * 0.3;
  }
  // oren: ketting-fysica; spitsen bij rondkijken, het rechteroor blijft geknakt
  const hj = jolt(c, "h", R.hips.position.y * 6 + R.neck.rotation.y + R.torso.rotation.x);
  R.ears.forEach(({ segs, s }, i) => { const perk = W.look * 0.6 + W.attack * 0.4;
    const rest = s > 0 ? [-0.1 * (1 - perk), 0.15 - perk * 0.1, 1.3 - perk * 0.6, 0.2] : [-0.05 * (1 - perk), 0.1, 0.08 + 0.2 * (1 - perk), 0.08];
    chain(c, sp, "ear" + i, segs, rest.map(v => v + slow * 0.3), hj * 2 + air * 30, (R.neck.rotation.y + sn.tilt) * 20, 70, 3); });
  for (const s of [-1, 1]) {
    R["hip" + s].rotation.x = -crouch * 0.7 + air * 0.5 - 0.5 * W.sneak - 0.25 + slow * 0.2;
    R["kn" + s].rotation.x = crouch * 1.0 + 0.5 + 0.6 * W.sneak - air * 0.4;
    R["an" + s].rotation.x = -crouch * 0.4 - 0.25 + air * 0.6;
  }
}

/* ======================= KNUF ======================= */
function buildKnuf() {
  const root = new THREE.Group(), R = {}, F = fur("#6b4423", "#3e2511", "#9a6c46", 3, 0.03), MU = fur("#d9bf96", "#a88560", "#efe0c3", 2, 0.02);
  const hips = R.hips = pivot(root, 0, 0.72, 0); hips.add(M(SPH(0.36), F, 0, 0.02, 0, 1.1, 0.75, 0.95));
  const torso = R.torso = pivot(hips, 0, 0, 0);
  const belly = R.belly = pivot(torso, 0, 0.35, 0); belly.add(M(SPH(0.48), F, 0, 0, 0, 1, 1.1, 0.9)); belly.add(M(SPH(0.32), MU, 0, -0.05, 0.2, 1, 1.05, 0.55));
  belly.add(M(new THREE.BoxGeometry(0.16, 0.14, 0.02), cloth("#4f7fa8"), 0.12, -0.07, 0.4));
  for (let i = 0; i < 6; i++) belly.add(rot(M(new THREE.CylinderGeometry(0.004, 0.004, 0.03, 4), plastic("#2a1a0e", 0.9), -0.15 + i * 0.03, 0.1 - i * 0.04, 0.37), "z", 0.8));
  torso.add(rot(M(new THREE.TorusGeometry(0.3, 0.07, 12, 32), cloth("#a8291f", 0.7), 0, 0.78, 0, 1, 1, 0.9), "x", Math.PI / 2));
  const scarf = R.scarf = pivot(torso, 0.12, 0.74, 0.25); scarf.add(M(new THREE.BoxGeometry(0.1, 0.32, 0.03), cloth("#a8291f", 0.7), 0, -0.15, 0));
  const neck = R.neck = pivot(torso, 0, 0.85, 0), head = R.head = pivot(neck, 0, 0.26, 0);
  head.add(M(SPH(0.34), F, 0, 0, 0, 1, 0.92, 0.9));
  const snout = pivot(head, 0, -0.08, 0.26); snout.add(M(SPH(0.15), MU, 0, 0, 0, 1.2, 0.85, 0.7));
  snout.add(M(SPH(0.05), new THREE.MeshPhysicalMaterial({ color: "#1a1010", clearcoat: 1, roughness: 0.2 }), 0, 0.05, 0.11, 1.3, 0.9, 1));
  // gestikte mond + kaakje dat open kan
  const jaw = R.jaw = pivot(snout, 0, -0.04, 0.02); jaw.add(M(SPH(0.1), MU, 0, -0.03, 0.03, 1.1, 0.5, 0.8)); jaw.add(M(SPH(0.07), plastic("#3a1414", 0.9), 0, 0.0, 0.05, 1, 0.3, 0.6));
  for (const s of [-1, 1]) { const ml = M(new THREE.TorusGeometry(0.04, 0.005, 5, 12, Math.PI * 0.7), plastic("#2a1a0e", 0.9), s * 0.035, -0.03, 0.12); ml.rotation.z = Math.PI * 1.15 + (s > 0 ? 0.2 : -0.2); snout.add(ml); }
  head.add(M(SPH(0.05), new THREE.MeshPhysicalMaterial({ color: "#050303", clearcoat: 1, roughness: 0.05 }), -0.12, 0.07, 0.29));
  head.add(rot(M(new THREE.CylinderGeometry(0.055, 0.055, 0.025, 20), plastic("#3577b0", 0.3), 0.12, 0.07, 0.3), "x", Math.PI / 2));
  for (const [x, y] of [[0.1, 0.09], [0.14, 0.09], [0.1, 0.05], [0.14, 0.05]]) head.add(M(SPH(0.008, 6), plastic("#0c2238", 0.5), x, y, 0.315));
  R.brow = []; for (const s of [-1, 1]) { const b = M(new THREE.BoxGeometry(0.09, 0.02, 0.02), MU, s * 0.12, 0.16, 0.28); head.add(b); R.brow.push(b); }
  for (const s of [-1, 1]) { const ear = R["ear" + s] = pivot(head, s * 0.24, 0.24, -0.02); ear.add(M(SPH(0.11), F, 0, 0, 0, 1, 1, 0.5)); ear.add(M(SPH(0.065), MU, 0, 0, 0.04, 1, 1, 0.3));
    // armen: dikke bovenarm, elleboog, onderarm, poot met zooltje
    const sh = R["sh" + s] = pivot(torso, s * 0.4, 0.62, 0); sh.add(M(SPH(0.13), F)); sh.add(M(CAP(0.115, 0.16), F, 0, -0.14, 0));
    const el = R["el" + s] = pivot(sh, 0, -0.27, 0); el.add(M(CAP(0.105, 0.14), F, 0, -0.1, 0));
    const paw = R["paw" + s] = pivot(el, 0, -0.22, 0); paw.add(M(SPH(0.1), F, 0, 0, 0, 1, 0.85, 0.9)); paw.add(M(SPH(0.065), MU, 0, -0.02, 0.06, 1, 0.9, 0.35));
    // benen: dij, knie, voet met grote zool
    const hp = R["hip" + s] = pivot(hips, s * 0.2, -0.05, 0.03); hp.add(M(CAP(0.15, 0.12, 16), F, 0, -0.12, 0));
    const kn = R["kn" + s] = pivot(hp, 0, -0.26, 0); kn.add(M(CAP(0.13, 0.1, 16), F, 0, -0.1, 0));
    const an = R["an" + s] = pivot(kn, 0, -0.22, 0); an.add(M(SPH(0.14), F, 0, -0.02, 0.06, 1, 0.6, 1.4)); an.add(M(SPH(0.1), MU, 0, -0.02, 0.24, 0.9, 0.85, 0.3)); }
  return { root, R, height: 1.9, labels: { idle: "🧸 Stilstaan", look: "👀 Rondkijken", walk: "🚶 Waggelen", sneak: "🐾 Sluipen", run: "🏃 Rennen", attack: "🛡️ Beschermen" } };
}
function animKnuf(c, t, st, w) {
  const R = c.R, W = w, mix = MIX(W), sp = c.sp || (c.sp = {}), mv = W.walk + W.run + W.sneak;
  c.cyc = (c.cyc || 0) + c.dt * mix({ walk: 0.55, run: 0.95, sneak: 0.38 }); const p = c.cyc * Math.PI * 2, A = atkCycle(t, 2.4), breath = S(t * 1.3);
  // een paar 'gewoontes' die hij af en toe doet: zwaaien, achter zijn oor krabben, op zijn buik kloppen
  const sn = snapper(c, "s", t, 2.2, 4, () => ({ act: ["wave", "scratch", "pat", "none"][(Math.random() * 4) | 0], tilt: rnd(-0.35, 0.35), yaw: rnd(-0.5, 0.5), start: t }));
  const actT = Math.min(1, (t - sn.start) / 0.4), act = (a) => W.idle * (sn.act === a ? Math.max(0, Math.min(1, actT)) : 0);
  // waggelen: zwaar gewicht van been naar been, buik deint na
  const sway = S(p), stepLift = (s) => Math.max(0, S(p + (s > 0 ? 0 : Math.PI)));
  R.hips.position.y = 0.72 + Math.abs(S(p)) * (0.04 * W.walk + 0.08 * W.run) - 0.08 * W.sneak + breath * 0.008 + W.attack * (A.ant * 0.06 + A.strike * 0.08);
  R.hips.position.x = sway * 0.05 * (W.walk + W.run); R.hips.rotation.z = -sway * 0.12 * mv;
  c.root.position.z = W.attack * (A.strike * 0.2 - A.ant * 0.05);
  R.torso.rotation.z = spring(sp, "tz", sway * 0.16 * mv + S(t * 0.9) * 0.03 * W.idle, 45, 5, c.dt);
  R.torso.rotation.x = 0.12 * W.sneak + 0.12 * W.run + W.attack * (-A.ant * 0.15 + A.strike * 0.08) + breath * 0.01 - act("pat") * 0.05;
  const bj = jolt(c, "hips", R.hips.position.y * 8 + R.hips.rotation.z * 3);
  const jig = spring(sp, "belly", -bj * 0.004, 180, 6, c.dt);
  R.belly.scale.set(1 + breath * 0.015 - jig * 0.6, 1 + breath * 0.02 + jig + W.attack * A.ant * 0.04, 1 + breath * 0.015 - jig * 0.6);
  // hoofd: schuin, lieve blik; brul bij beschermen
  R.neck.rotation.z = spring(sp, "nz", sn.tilt * (W.idle + W.look) + 0.2 * W.sneak - sway * 0.08 * mv + act("scratch") * 0.3, 90, 9, c.dt);
  R.neck.rotation.y = spring(sp, "ny", sn.yaw * W.idle * 0.6 + W.look * S(t * 0.55) * 0.9, 70, 9, c.dt);
  R.neck.rotation.x = W.attack * (A.ant * 0.2 - A.strike * 0.35) + 0.12 * W.sneak - act("pat") * 0.15;
  R.jaw.rotation.x = Math.max(0, W.attack * (A.strike * (0.5 + 0.05 * S(t * 30))) + W.run * 0.15 + act("wave") * 0.08 + W.idle * 0.02);
  R.brow.forEach((b, i) => { b.rotation.z = (i ? -1 : 1) * (0.15 - W.attack * A.strike * 0.5); b.position.y = 0.16 - W.attack * A.strike * 0.015; });
  const hj = jolt(c, "head", R.neck.rotation.z + R.torso.rotation.z);
  R.scarf.rotation.z = spring(sp, "scz", -R.torso.rotation.z * 1.5 - hj * 0.01, 50, 3.5, c.dt); R.scarf.rotation.x = spring(sp, "scx", -0.1 - 0.3 * W.run - W.attack * A.strike * 0.3, 50, 3.5, c.dt);
  for (const s of [-1, 1]) { const ph = p + (s > 0 ? 0 : Math.PI), up = stepLift(s);
    R["hip" + s].rotation.x = -S(ph) * (0.42 * W.walk + 0.7 * W.run + 0.25 * W.sneak) - 0.35 * W.sneak - W.attack * A.strike * (s > 0 ? 0.25 : 0);
    R["hip" + s].rotation.z = s * (0.08 + up * 0.08 * mv);
    R["kn" + s].rotation.x = up * (0.55 * W.walk + 0.9 * W.run + 0.4 * W.sneak) + 0.4 * W.sneak + W.attack * A.ant * 0.3;
    R["an" + s].rotation.x = -up * 0.3 * mv;
    // armen
    const wave = s > 0 ? act("wave") : 0, scratch = s < 0 ? act("scratch") : 0, pat = s > 0 ? act("pat") : 0;
    R["sh" + s].rotation.x = S(ph + Math.PI) * (0.35 * W.walk + 0.6 * W.run) - W.sneak * 0.9 - W.look * 0.15 - W.attack * (A.ant * 0.3 + A.strike * 0.6) - wave * 2.6 - scratch * 2.2 - pat * 0.4;
    R["sh" + s].rotation.z = s * (0.35 + 0.05 * breath + W.attack * (A.ant * 0.2 + A.strike * 1.05)) + wave * s * (0.25 + 0.3 * S(t * 7)) - s * scratch * 0.6 + s * (W.look * 0.1);
    R["el" + s].rotation.x = -(0.25 + 0.3 * W.run + 0.9 * W.sneak + W.attack * A.ant * 0.5 + scratch * (1.4 + 0.25 * S(t * 16)) + pat * 1.6 + wave * 0.3);
    R["paw" + s].rotation.x = W.sneak * 0.6 - pat * (0.4 + 0.25 * Math.max(0, S(t * 9))) + wave * 0.3;
    R["ear" + s].rotation.z = spring(sp, "ear" + s, -hj * 0.02 + S(t * 2 + s) * 0.04 + (scratch && s < 0 ? S(t * 16) * 0.1 : 0), 140, 7, c.dt); }
}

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
function animBolt(c, t, st, w) {
  const R = c.R, W = w, mix = MIX(W), sp = c.sp || (c.sp = {}), mv = W.walk + W.run + W.sneak;
  c.phase += c.dt * (6 * W.walk + 10 * W.run + 3 * W.sneak); const A = atkCycle(t, 1.4);
  // servo-hoofd: verspringt in stapjes, veert een tikje door
  const sn = snapper(c, "s", t, 0.5, 1.6, () => ({ yaw: (Math.round(rnd(-2, 2))) * 0.35, tilt: Math.random() < 0.3 ? rnd(-0.3, 0.3) : 0 }));
  const acc = jolt(c, "v", mv);
  R.body.position.y = 0.22 + Math.abs(S(c.phase * 2)) * 0.015 * mv + S(t * 3) * 0.005 + W.attack * A.hit * 0.03;
  R.body.rotation.x = spring(sp, "lean", 0.12 * W.run + 0.05 * W.walk - acc * 0.05 - W.attack * A.ant * 0.1, 120, 8, c.dt);
  R.body.rotation.z = S(c.phase) * 0.04 * mv;
  R.head.rotation.y = spring(sp, "hy", sn.yaw * (W.idle + W.look * 1.5), 600, 16, c.dt);
  R.head.rotation.z = spring(sp, "hz", sn.tilt * (W.idle + W.look) + W.attack * A.strike * 0.2 * S(t * 18), 600, 16, c.dt);
  R.head.position.y = 0.6 + spring(sp, "hpy", -acc * 0.01, 200, 6, c.dt);
  for (const s of [-1, 1]) { R["wh" + s].rotation.x = c.phase; R["arm" + s].rotation.x = S(c.phase + (s > 0 ? 0 : 3)) * 0.4 * mv - W.attack * (A.ant * 0.8 + A.strike * 2.4) + W.idle * (s > 0 && sn.tilt ? -0.6 : 0); R["eye" + s].scale.y = (t % 3.2 < 0.12 ? 0.15 : 1.2); }
  R.key.rotation.z = t * 3;
  const alarm = W.attack > 0.5; R.ant.material.color.set(alarm ? ((t * 6 | 0) % 2 ? "#ff3030" : "#600") : "#3dff7a"); R.ant.material.emissive.copy(R.ant.material.color);
}


/* ======================= FRANK DE TANDENFEE: een zwerm van 32 rotte kiezen met vleugels (ontwerp van de zoon) ======================= */
function mergeNI(parts) { // [geo, matrix] -> één geometrie
  const P = [], N = [], U = [];
  for (const [g0, m] of parts) { const g = (g0.index ? g0.toNonIndexed() : g0.clone()).applyMatrix4(m); P.push(g.attributes.position.array); N.push(g.attributes.normal.array); U.push(g.attributes.uv ? g.attributes.uv.array : new Float32Array(g.attributes.position.count * 2)); }
  const cat = (L) => { const n = L.reduce((a, b) => a + b.length, 0), o = new Float32Array(n); let k = 0; for (const a of L) { o.set(a, k); k += a.length; } return o; };
  const out = new THREE.BufferGeometry(); out.setAttribute("position", new THREE.BufferAttribute(cat(P), 3)); out.setAttribute("normal", new THREE.BufferAttribute(cat(N), 3)); out.setAttribute("uv", new THREE.BufferAttribute(cat(U), 2)); return out;
}
const MAT4 = (x, y, z, sx = 1, sy = 1, sz = 1, rx = 0, ry = 0, rz = 0) => new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz)), new THREE.Vector3(sx, sy, sz));
function toothWingTex(fore) { return canvasTex(256, 256, (g, w, h) => {
  g.clearRect(0, 0, w, h); const P = new Path2D();
  if (fore) { P.moveTo(6, 150); P.bezierCurveTo(40, 40, 170, 6, 250, 30); P.bezierCurveTo(250, 90, 200, 150, 120, 175); P.lineTo(100, 168); P.lineTo(92, 182); P.bezierCurveTo(50, 186, 20, 176, 6, 160); }
  else { P.moveTo(6, 110); P.bezierCurveTo(70, 100, 180, 140, 215, 205); P.bezierCurveTo(200, 245, 130, 252, 80, 230); P.lineTo(70, 214); P.lineTo(58, 222); P.bezierCurveTo(25, 190, 8, 150, 6, 120); }
  g.save(); g.clip(P);
  const gr = g.createLinearGradient(0, 0, w, 0); gr.addColorStop(0, "rgba(40,30,26,.92)"); gr.addColorStop(0.35, "rgba(70,60,52,.55)"); gr.addColorStop(1, "rgba(120,112,100,.35)"); g.fillStyle = gr; g.fillRect(0, 0, w, h);
  for (let i = 0; i < 900; i++) { g.fillStyle = `rgba(20,14,10,${rnd(0.05, 0.25)})`; g.fillRect(Math.random() * w, Math.random() * h, rnd(1, 4), rnd(1, 3)); }
  // aderen
  g.strokeStyle = "rgba(18,12,8,.9)"; g.lineCap = "round";
  for (let i = 0; i < 7; i++) { const a = (fore ? -0.55 : 0.15) + i * 0.13; g.lineWidth = 3 - i * 0.25; g.beginPath(); g.moveTo(6, fore ? 150 : 115); let x = 6, y = fore ? 150 : 115; for (let k = 0; k < 9; k++) { x += Math.cos(a) * 30 + rnd(-4, 4); y += Math.sin(a) * 30 + rnd(-4, 4); g.lineTo(x, y); } g.stroke(); }
  g.lineWidth = 1; for (let i = 0; i < 60; i++) { const x = rnd(30, 240), y = rnd(10, 240); g.beginPath(); g.moveTo(x, y); g.lineTo(x + rnd(-14, 14), y + rnd(-14, 14)); g.stroke(); }
  // gaatjes
  for (let i = 0; i < 6; i++) { g.globalCompositeOperation = "destination-out"; g.beginPath(); g.arc(rnd(80, 230), rnd(30, 220), rnd(3, 9), 0, 7); g.fill(); g.globalCompositeOperation = "source-over"; }
  g.restore(); g.strokeStyle = "rgba(15,10,8,.95)"; g.lineWidth = 3; g.stroke(P);
}); }
function buildFrank() {
  const root = new THREE.Group(), R = {};
  const n1 = fbm(256, 4, 5), n2 = fbm(256, 14, 3), ce = cellEdges(256, 40);
  const ts = pbrSet("rottooth", 256, 1, (x, y, i, o) => { const top = 1 - y / 256, en = Math.max(0, Math.min(1, (n1[i] - 0.45) * 3 + top * 0.6)), hole = n2[i] > 0.72 ? 1 : 0, crack = ce[i] < 0.02 ? 1 : 0;
    const r = lerp(38, 150, en), gg = lerp(30, 132, en), b = lerp(26, 100, en), k = (1 - hole * 0.75) * (1 - crack * 0.6) * (0.85 + n2[i] * 0.3);
    o[0] = r * k; o[1] = gg * k; o[2] = b * k; o[3] = n1[i] * 0.6 - hole * 0.5 - crack * 0.4; o[4] = 0.25 + (1 - en) * 0.5 + hole * 0.2; o[5] = 0; }, 5);
  const TOOTH = new THREE.MeshPhysicalMaterial({ map: ts.map, normalMap: ts.normal, normalScale: new THREE.Vector2(0.9, 0.9), roughnessMap: ts.rough, roughness: 1, clearcoat: 0.7, clearcoatRoughness: 0.15 });
  const EYE = new THREE.MeshPhysicalMaterial({ color: "#040304", roughness: 0.05, clearcoat: 1, clearcoatRoughness: 0.02 });
  const RIM = new THREE.MeshPhysicalMaterial({ color: "#6f6150", roughness: 0.45, clearcoat: 0.6 }), SPARK = glow("#fff4c8", 2.2);
  const GUM = new THREE.MeshPhysicalMaterial({ color: "#2a0507", roughness: 0.35, clearcoat: 0.9, sheen: 0.5, sheenColor: new THREE.Color("#ff4040") }), MINI = new THREE.MeshPhysicalMaterial({ color: "#e8e0c8", roughness: 0.25, clearcoat: 1 });
  const WF = new THREE.MeshStandardMaterial({ map: toothWingTex(true), transparent: true, side: THREE.DoubleSide, depthWrite: false, roughness: 0.6 }), WH = new THREE.MeshStandardMaterial({ map: toothWingTex(false), transparent: true, side: THREE.DoubleSide, depthWrite: false, roughness: 0.6 });
  // één kies: kroon met vier knobbels, twee wortels als pootjes
  const body = mergeNI([[SPH(0.13, 36), MAT4(0, 0, 0, 1.12, 0.86, 0.98)],
    ...[[-1, -1], [1, -1], [-1, 1], [1, 1]].map(([a, b]) => [SPH(0.058, 20), MAT4(a * 0.055, 0.075, b * 0.045, 1, 0.8, 1)]),
    ...[-1, 1].map(s => [new THREE.CylinderGeometry(0.05, 0.014, 0.21, 18, 4), MAT4(s * 0.058, -0.155, -0.005, 1, 1, 0.85, 0, 0, s * 0.22)]),
    ...[-1, 1].map(s => [SPH(0.016, 10), MAT4(s * 0.083, -0.255, -0.005)])]);
  const eyes = mergeNI([-1, 1].map(s => [SPH(0.05, 28), MAT4(s * 0.056, 0.045, 0.098, 1, 1.05, 0.8)]));
  const rims = mergeNI([-1, 1].map(s => [new THREE.TorusGeometry(0.054, 0.009, 8, 28), MAT4(s * 0.056, 0.045, 0.11, 1, 1.05, 1, -0.15, s * 0.35, 0)]));
  const sparks = mergeNI([-1, 1].map(s => [SPH(0.009, 8), MAT4(s * 0.05, 0.063, 0.14)]));
  const ARC = Math.PI * 0.86, MY = 0.01, mouth = mergeNI([[new THREE.TorusGeometry(0.105, 0.021, 10, 36, ARC), MAT4(0, MY, 0.1, 1.08, 0.62, 0.55, 0.32, 0, -Math.PI / 2 - ARC / 2)]]);
  const minis = []; for (let k = 0; k < 11; k++) { const a = -Math.PI / 2 - ARC / 2 + 0.22 + (ARC - 0.44) * k / 10; minis.push([new THREE.ConeGeometry(0.011, 0.026, 5), MAT4(Math.cos(a) * 0.113, MY + Math.sin(a) * 0.065 + 0.014, 0.125 - Math.abs(Math.cos(a)) * 0.035, 1, 1, 1, 0, 0, Math.PI)]); }
  const miniG = mergeNI(minis);
  const fwG = new THREE.PlaneGeometry(0.34, 0.34); fwG.translate(0.17, 0.09, 0); const hwG = new THREE.PlaneGeometry(0.28, 0.28); hwG.translate(0.14, -0.06, 0);
  R.f = [];
  for (let i = 0; i < 32; i++) {
    const g = pivot(root, 0, 1.2, 0), inner = pivot(g); const sc = rnd(0.85, 1.15); g.scale.setScalar(sc);
    inner.add(M(body, TOOTH), M(eyes, EYE), M(rims, RIM), M(sparks, SPARK), M(mouth, GUM), M(miniG, MINI));
    const wings = [];
    for (const s of [-1, 1]) { const wp = pivot(inner, s * 0.07, 0.06, -0.07); const a = M(fwG, WF), b = M(hwG, WH); a.castShadow = b.castShadow = false; if (s < 0) { a.scale.x = -1; b.scale.x = -1; } wp.add(a, b); wings.push({ wp, s, a, b }); }
    const gold = (i * 2.39996) % (Math.PI * 2), h = (i + 0.5) / 32;
    R.f.push({ g, inner, wings, i, ph: rnd(0, 6.28), fr: rnd(0.9, 1.15), gold, h, r: rnd(0.55, 1), p: new THREE.Vector3((Math.random() - 0.5) * 2, 0.8 + Math.random(), (Math.random() - 0.5)), v: new THREE.Vector3(), yaw: 0, sp: {} });
  }
  return { root, R, height: 2.1, labels: { idle: "🦷 Zwermen", look: "👀 Allemaal staren", walk: "🪽 Zwerm vliegt", sneak: "🦶 Lopen op wortels", run: "🌪️ Tandentornado", attack: "😬 Het Gebit (32 tanden)" } };
}
function animFrank(c, t, st, W) {
  const R = c.R, dt = Math.min(0.05, c.dt), mix = MIX(W), T = new THREE.Vector3(), tmp = new THREE.Vector3();
  const ap = (t % 1.6) / 1.6, open = ap < 0.55 ? ease(ap / 0.55) : ap < 0.68 ? 1 - ease((ap - 0.55) / 0.13) : 0, lunge = ap > 0.55 && ap < 0.8 ? Math.sin((ap - 0.55) / 0.25 * Math.PI) : 0;
  const sync = snapper(c, "tilt", t, 1.4, 3.2, () => rnd(-0.5, 0.5)); // alle koppen kantelen tegelijk bij staren
  for (const F of R.f) {
    const i = F.i;
    // ---- doelposities per animatie ----
    const a0 = F.gold + t * 0.35 * (i % 2 ? 1 : -1);
    const idle = [Math.cos(a0) * 0.95 * F.r, 1.25 + Math.sin(F.gold * 3 + t * 0.8) * 0.35 * F.r + noise1(t * 0.6 + i) * 0.08, Math.sin(a0) * 0.55 * F.r];
    const col = i % 8, row = (i / 8) | 0, look = [(col - 3.5) * 0.27 + Math.sin(t * 0.7 + row) * 0.02, 1.85 - row * 0.3 + Math.sin(t * 1.1 + col) * 0.015, 0.25 - Math.abs(col - 3.5) * 0.04];
    const u = (i / 32 + t * 0.12) % 1, walk = [Math.sin(u * 6.283) * 1.25, 1.25 + Math.sin(u * 18.85) * 0.22, Math.sin(u * 12.566) * 0.55];
    const sx = (i % 6) - 2.5, sz = ((i / 6) | 0) - 2.5, march = ((t * 0.25 + 3) % 6) - 3, sneak = [sx * 0.3 + Math.sin(t + i) * 0.03, 0.24 * F.g.scale.x + Math.abs(Math.sin(t * 5 + i * 1.7)) * 0.05, sz * 0.26 + march * 0.15];
    const ra = F.gold + t * 4.5, rh = F.h, run = [Math.cos(ra) * (0.18 + rh * 0.75), 0.25 + rh * 2.0, Math.sin(ra) * (0.18 + rh * 0.75)];
    const up = i < 16, k = up ? i : i - 16, aa = -1.25 + 2.5 * (k / 15), att = [Math.sin(aa) * 0.95, up ? 1.55 + open * 0.42 : 1.05 - open * 0.42, Math.cos(aa) * 0.55 - 0.15 + lunge * 0.9];
    for (let d = 0; d < 3; d++) T.setComponent(d, W.idle * idle[d] + W.look * look[d] + W.walk * walk[d] + W.sneak * sneak[d] + W.run * run[d] + W.attack * att[d]);
    // ---- veer-demper naar het doel (in kleine stapjes, stabiel bij lage framerate) ----
    const kk = mix({ idle: 30, look: 60, walk: 45, sneak: 70, run: 55, attack: 160 }), dd = Math.sqrt(kk) * 1.6, n = Math.max(1, Math.ceil(dt * 240)), h = dt / n;
    for (let s = 0; s < n; s++) { tmp.copy(T).sub(F.p).multiplyScalar(kk).addScaledVector(F.v, -dd); F.v.addScaledVector(tmp, h); F.p.addScaledVector(F.v, h); }
    // trillen in de lucht
    const jit = mix({ idle: 0.02, look: 0.006, walk: 0.015, sneak: 0, run: 0.03, attack: 0.01 });
    F.g.position.set(F.p.x + noise1(t * 7 + i) * jit, F.p.y + noise1(t * 6 + i * 3) * jit, F.p.z + noise1(t * 5 + i * 2) * jit);
    // ---- draaien: in de vlucht naar de bewegingsrichting, anders naar jou ----
    const spd = Math.hypot(F.v.x, F.v.z), fly = Math.min(1, spd / 0.8) * (W.walk + W.run + W.idle * 0.6), wantYaw = Math.atan2(F.v.x, F.v.z);
    let dy = wantYaw * fly + 0 * (1 - fly) - F.yaw; dy = Math.atan2(Math.sin(dy), Math.cos(dy)); F.yaw += dy * Math.min(1, dt * 8);
    F.g.rotation.y = F.yaw * (1 - W.look - W.attack) + W.attack * (-Math.sin(aa) * 0.6);
    F.g.rotation.z = W.attack * (up ? Math.PI : 0) + W.look * sync * (0.6 + 0.4 * Math.sin(i)) - F.v.x * 0.15 * (W.walk + W.run) + W.sneak * Math.sin(t * 5 + i * 1.7) * 0.25;
    F.g.rotation.x = spring(F.sp, "rx", F.v.z * 0.25 * (W.walk + W.run + W.idle) + W.attack * (up ? -0.25 : 0.25) * open, 200, 16, dt);
    F.inner.position.y = W.sneak * Math.abs(Math.sin(t * 5 + i * 1.7)) * 0.02;
    // ---- vleugels: snel zoemend, ingevouwen bij lopen ----
    const freq = mix({ idle: 7, look: 5, walk: 9, sneak: 0.6, run: 12, attack: 10 }) * F.fr; F.ph += dt * freq * 6.283;
    const amp = mix({ idle: 0.75, look: 0.45, walk: 0.85, sneak: 0.08, run: 0.95, attack: 0.8 }), fold = W.sneak * 1.1;
    for (const wg of F.wings) { wg.wp.rotation.y = -wg.s * (0.35 + fold + Math.sin(F.ph) * amp); wg.wp.rotation.z = wg.s * (0.15 + Math.cos(F.ph) * 0.12 * amp - W.sneak * 0.3); wg.b.rotation.y = wg.s * Math.sin(F.ph - 0.7) * 0.25 * amp; }
  }
}

// ---------- register ----------
export const CHARS3D = {
  muis: { naam: "Meneer Muizel", build: buildMuis, anim: animMuis },
  burnerd: { naam: "Burnerd", build: buildBurnerd, anim: animBurnerd },
  draad: { naam: "Meester Draad", build: buildDraad, anim: animDraad },
  spin: { naam: "Naaldspin", build: buildSpin, anim: animSpin },
  mot: { naam: "Moeder Mot", build: buildMot, anim: animMot },
  sok: { naam: "Sokkel", build: buildSok, anim: animSok },
  ballon: { naam: "Ballonhond", build: buildBallon, anim: animBallon },
  bekkie: { naam: "Bekkie", build: buildBekkie, anim: animBekkie },
  lola: { naam: "Dolly", build: buildLola, anim: animLola },
  dollylief: { naam: "Lieve Dolly", build: buildDollyLief, anim: animDollyLief },
  tin: { naam: "Tikkie", build: buildTin, anim: animTin },
  veer: { naam: "Springveer", build: buildVeer, anim: animVeer },
  knuf: { naam: "Knuf", build: buildKnuf, anim: animKnuf },
  bolt: { naam: "Bolt", build: buildBolt, anim: animBolt },
  frank: { naam: "Frank de Tandenfee", build: buildFrank, anim: animFrank }
};
export const ANIMS = ["idle", "look", "walk", "sneak", "run", "attack"];
// maak een personage met vloeiende overgangen tussen animaties
export function makeChar(k) {
  const def = CHARS3D[k], b = def.build();
  realify(b.root); shade(b.root); enrich(b.root); furShells(b.root, 12); const c = { k, labels: b.labels || {}, root: b.root, R: b.R, height: b.height, phase: 0, dt: 0, state: "idle", w: { idle: 1, look: 0, walk: 0, sneak: 0, run: 0, attack: 0 } };
  c.root.traverse(o => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
  c.update = (t, dt) => { c.dt = dt; for (const a of ANIMS) { const target = c.state === a ? 1 : 0; c.w[a] += (target - c.w[a]) * Math.min(1, dt * 6); } def.anim(c, t, c.state, c.w); };
  return c;
}
