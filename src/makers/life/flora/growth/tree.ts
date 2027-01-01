// source: cloud/living-places adea8756b, photoreal/tools/objects/living-ground/tree.ts
// A species made ready: materials, skin, its shoots at each level; and trees put together from them.
import * as det from '../../../../core/math/det';
import { type Affine, Mesh, Rand, Scene, TAU, UNIT, type Vector3, type Part, add, along, basis, cross, frame, mad, noise, resmooth, sat, scale, sub, tube, unit } from './kit';
import { type Place, type Skel, type Species, barkM2, grow, wood } from './grow';
import { coverOf, holdingCover } from './cover';
import { type Shoot, drawShoot, leaf, shoot } from './leaf';
import { leafColour, season } from '../places/light';
import { reader, skin } from './bark';
import { keep, spell } from '../places/keep';
import { plant } from '../herbs/plants';
import '../herbs/index';
type Kelvin = number;
type UnitShare = number;
type Texels = number;
export interface Look {
  autumn?: UnitShare;
  star?: Kelvin;
  bare?: UnitShare;
  skin?: Texels;
  spot?: UnitShare;
  spring?: UnitShare;
  turf?: import('../../../../core/physics/light/colour/pigment').Pigment;
  snow?: UnitShare;
  flower?: boolean;
}
export interface Kit { S: Species; bark: number; leaf: number; stem: number; extra: number; dry: number;   plain: number; read: (u: number, v: number) => number; shoots: Shoot[];   parts: Map<string, number>; look: Look; sc: Scene }
const NV = 6;
// source: ESTIMATE, flower/fruit reflectance
const TIPS: Record<string, [Vector3, number]> = { gorse: [[0.62, 0.42, 0.012], 0.6], hawthorn: [[0.66, 0.63, 0.58], 0.45], apple: [[0.64, 0.50, 0.53], 0.5], rowan: [[0.52, 0.09, 0.015], 0.12], holly: [[0.42, 0.018, 0.012], 0.1], 'sea-buckthorn': [[0.62, 0.25, 0.012], 0.25], elder: [[0.64, 0.63, 0.50], 0.4], 'dog-rose': [[0.62, 0.36, 0.42], 0.55], rhododendron: [[0.42, 0.13, 0.36], 0.6], creosote: [[0.64, 0.50, 0.02], 0.5], ocotillo: [[0.55, 0.055, 0.015], 0.5], tamarisk: [[0.52, 0.33, 0.37], 0.5], lavender: [[0.20, 0.15, 0.40], 0.5], rosemary: [[0.30, 0.31, 0.55], 0.5] };
export function ready(sc: Scene, S0: Species, look: Look = {}): Kit {
  const ex = S0.shoot.extra?.kind, bloomy = ex === 'blossom' || ex === 'rose' || ex === 'posy' || ex === 'umbel' || ex === 'spike' || ex === 'plume' || ex === 'flame' || ex === 'catkin', fall = look.autumn ?? 0, hide = bloomy ? !(look.flower ?? fall < 0.05) : ex === 'berry' ? fall < 0.05 && !S0.evergreen : false, sp = S0.evergreen ? 1 : look.spring ?? 1, S: Species = !hide && sp >= 1 ? S0 : { ...S0, leaf: { ...S0.leaf, L: S0.leaf.L * (0.10 + 0.90 * sp), W: S0.leaf.W * (0.06 + 0.94 * sp), fold: (S0.leaf.fold ?? 0.25) + 0.9 * (1 - sp) }, shoot: { ...S0.shoot, lean: S0.shoot.lean * (0.35 + 0.65 * sp), extra: hide ? undefined : S0.shoot.extra }, pigment: { ...S0.pigment, chl: S0.pigment.chl * (0.30 + 0.70 * sp), ant: S0.pigment.ant + 3 * (1 - sp) } };
  const n = S.name + JSON.stringify(look), a = S.evergreen ? 0 : look.autumn ?? 0, c = leafColour(season(S.pigment, a, S.red ?? 0), look.star), dc = leafColour({ chl: 0.5, car: 2, ant: 2, brown: 0.35 }, look.star), skN = look.skin ?? (S.bark.kind === 'paper' ? 1024 : 512), sk = keep('skin' + spell(S.bark) + skN, () => skin(S.bark, skN)); let t = -1;
  const bark = sc.material('bark ' + n, () => { t = sc.skin(sk); return { kind: 1, refl: [1, 1, 1], rough: S.bark.kind === 'rib' ? 0.5 : S.bark.kind === 'paper' || S.bark.kind === 'peel' ? 0.65 : 0.9, f0: 0.035, tex: t, bump: S.bark.depth * 0.8, moss: S.bark.moss ?? 0, lichen: S.bark.lichen ?? (S.bark.kind === 'rib' || S.bark.kind === 'paper' ? 0.12 : 0.38) }; });
  const veins = S.leaf.shape === 'needle' ? 0 : S.leaf.shape === 'feather' || S.leaf.shape === 'linear' ? 2 : S.leaf.shape === 'fan' ? 3 : 1, lm = sc.material('leaf ' + n, () => ({ kind: 0, refl: c.refl.map((v, i) => v + (S.felt ?? 0) * ([0.30, 0.32, 0.27][i]! - v)) as Vector3, tran: c.tran.map(v => v * (1 - (S.felt ?? 0))) as Vector3, rough: S.gloss ?? 0.45, f0: 0.04, vein: veins, nv: S.leaf.shape === 'linear' ? 3 : S.leaf.shape === 'fan' ? 6 : 9, spot: look.spot ?? 0.24 + 0.35 * a })), wc = S.bark.kind === 'rib' ? S.bark.top : S.bark.top.map((v, i) => 0.6 * v + 0.35 * c.refl[i]! + 0.02) as Vector3;
  const stem = sc.material('stem ' + n, () => ({ kind: 4, refl: wc, rough: 0.7 })), extra = sc.material('extra ' + n, () => { const k = S.shoot.extra?.kind, q = S.tips ?? TIPS[S.name]; if (q) return { kind: 0, refl: q[0], tran: q[0].map(v => v * q[1]) as Vector3, rough: k === 'berry' ? 0.22 : 0.6, f0: 0.035, vein: k === 'berry' ? 0 : 4, nv: 1 }; return k === 'blossom' || k === 'umbel' ? { kind: 0, refl: [0.60, 0.50, 0.53], tran: [0.33, 0.25, 0.28], rough: 0.7, f0: 0.03, vein: 4, nv: 1 } : k === 'thorn' ? { kind: 4, refl: [0.42, 0.36, 0.28], rough: 0.5 } : { kind: 4, refl: [0.20, 0.125, 0.07], rough: 0.7, spot: 0.5 }; }), dry = sc.material('dry ' + n, () => ({ kind: 0, refl: dc.refl, tran: [dc.tran[0] * 0.4, dc.tran[1] * 0.4, dc.tran[2] * 0.4], rough: 0.8 }));
  const plain = sc.material('plain ' + n, () => { const m: Vector3 = [0, 0, 0], c = sk.w * sk.h; for (let i = 0; i < c; i++) for (let a = 0; a < 3; a++) m[a]! += det.whole((sk.d[4 * i + a]! / 255), 2) / c; return { kind: 4, refl: m, rough: 0.9 }; }); return { plain, S, bark, leaf: lm, stem, extra, dry, read: reader(sk), shoots: S.form === 'crown' || S.form === 'whorl' ? Array.from({ length: NV }, (_, i) => shoot(S.shoot, S.leaf, 31 * i + 7)) : [], parts: new Map(), look, sc };
}
export function part(k: Kit, kind: number, level: number): number {
  const S = k.S, v = S.form === 'crown' || S.form === 'whorl' ? kind % NV : kind, key = `${level}/${v}`; let i = k.parts.get(key); if (i !== undefined) return i; let M = new Mesh(); const mats = { leaf: k.leaf, wood: k.stem, extra: k.extra }, sent = (paint: number) => k.sc.mat[paint]!.refl;
  const blade = (detail: number, on = new Mesh()) => { leaf(on, { ...S.leaf, curl: [0.75, 1.15, 1.5, 1.7][v]!, W: S.leaf.W * (v === 3 ? 0.6 : 1), deep: (S.leaf.deep ?? 0.06) }, UNIT, v === 3 ? k.dry : k.leaf, 1, [1, 1, 1], detail, v === 3 ? k.dry : k.leaf); return on; };
  if (S.form === 'palm') M = level ? holdingCover(blade(level === 2 && S.leaf.shape !== 'feather' && S.leaf.shape !== 'fan' ? 1 : level), blade(0), { sharedOutBy: sent }) : blade(0, M);
  else if (S.form === 'fork') { const dead = v === 8, s = shoot(dead ? { ...S.shoot, len: 0.13, r: 0.001, gap: 0.0042, lean: 2.35 } : S.shoot, dead ? { ...S.leaf, L: 0.21 } : S.leaf, 5 + v); if (dead) { s.leaves.forEach(l => { const x = l.m[0]! * 0; void x; }); drawShoot(s, { leaf: k.dry, wood: k.dry }, level, 0, M, sent); } else drawShoot(s, mats, level, 0, M, sent); }
  else M = drawShoot(k.shoots[v]!, mats, level, S.evergreen ? 0 : sat(k.look.bare ?? 0), M, sent);
  i = k.sc.add(M); k.parts.set(key, i); return i;
}
export interface Tree { obj: number; K: Skel; tris: number; shoots: number }
const lightOf = (a: { lit: number }) => 0.80 + 0.26 * a.lit;
const THICK_M = 0.05, size2 = (m: Affine) => det.whole(m[0]!, 2) + det.whole(m[4]!, 2) + det.whole(m[8]!, 2);
function holdingCutWood(k: Kit, K: Skel, standing: Mesh, parts: Part[], level: number): void {
  const thickM = Math.min(THICK_M, 0.1 * K.D), whole = wood(k.S, K, 0, 0, { cut: thickM, cell: k.S.bark.cell }).area(() => true) + barkM2(K, thickM);
  const lostM2 = whole - standing.area(() => true), known = new Map<number, { areaM2: number; sent: Vector3 }>(), sent: Vector3 = [0, 0, 0];
  let areaM2 = 0;
  const shoots = parts.slice(1).map(part => {
    let one = known.get(part.mesh!);
    if (!one) known.set(part.mesh!, one = sentBy(k, k.sc.mesh[part.mesh!]!));
    const by = size2(part.m);
    areaM2 += by * one.areaM2;
    for (let c = 0; c < 3; c++) sent[c]! += by * one.sent[c]! * (part.tint?.[c] ?? 1);
    return part;
  });
  if (!areaM2) return;
  const wantSent: Vector3 = [0, 0, 0], kinds = new Map<number, ReturnType<typeof sentBy>>();
  let shootsM2 = 0;
  for (const a of K.at) {
    let one = kinds.get(a.kind);
    if (!one) kinds.set(a.kind, one = sentBy(k, k.sc.mesh[part(k, a.kind, level)]!));
    const by = size2(a.m), light = lightOf(a);
    shootsM2 += by * one.areaM2;
    for (let c = 0; c < 3; c++) wantSent[c]! += by * one.sent[c]! * a.tint[c]! * light;
  }
  const more = Math.max(lostM2, -0.5 * shootsM2), wider = (shootsM2 + more) / areaM2, bark = k.sc.mat[k.plain]!.refl;
  const tint = sent.map((s, c) => s > 0 ? (wantSent[c]! + more * bark[c]!) / s / wider : 1);
  for (const part of shoots) {
    part.m = part.m.map((v, i) => i % 4 === 3 ? v : v * Math.sqrt(wider));
    part.tint = [0, 1, 2].map(c => (part.tint?.[c] ?? 1) * tint[c]!) as Vector3;
  }
}
function holdingSpines(k: Kit, K: Skel, parts: Part[]): void {
  const spines = parts.splice(1), bark = k.sc.mat[k.plain]!.refl, trunkM2 = wood(k.S, K, 0, 0, { cell: k.S.bark.cell }).area(() => true);
  if (!spines.length) return;
  const one = sentBy(k, k.sc.mesh[spines[0]!.mesh!]!), wider = 1 + spines.length * one.areaM2 / trunkM2;
  parts[0]!.tint = one.sent.map((s, c) => (1 + spines.length * s / (trunkM2 * bark[c]!)) / wider) as Vector3;
}
function sentBy(k: Kit, M: Mesh): { areaM2: number; sent: Vector3 } {
  const sent: Vector3 = [0, 0, 0];
  for (const paint of new Set(M.m)) {
    const of = coverOf(M, paint), { refl } = k.sc.mat[paint]!;
    for (let c = 0; c < 3; c++) sent[c]! += of.tint[c]! * refl[c]!;
  }
  return { areaM2: M.area(() => true), sent };
}
export function tree(k: Kit, E: Place, level = 0, fine = 0, top = 4, K: Skel = grow(k.S, E), pose?: { P: Vector3[]; at: Affine[] }): Tree {
  const M = wood(k.S, K, k.bark, level, { fine, skin: fine ? k.read : undefined, depth: k.S.bark.depth, cell: k.S.bark.cell, P: pose?.P, top }), parts: Part[] = [{ mesh: k.sc.add(M), m: UNIT }]; let tris = M.nt; if (k.S.form === 'column') { spines(k, K, parts, 0); if (level) holdingSpines(k, K, parts); } else if ((k.look.bare ?? 0) < 0.995 || k.S.evergreen) K.at.forEach((a, i) => { const big = level === 3 && k.shoots.length > 0; if (big && i % 4 !== 1) return; const id = part(k, a.kind, level), d = lightOf(a); parts.push({ mesh: id, m: big ? wide(pose ? pose.at[i]! : a.m) : pose ? pose.at[i]! : a.m, tint: [a.tint[0] * d, a.tint[1] * d, a.tint[2] * d] }); tris += k.sc.mesh[id]!.nt; });
  if (level && parts.length > 1) holdingCutWood(k, K, M, parts, level);
  if (k.look.snow && level < 3) snowOn(k, K, parts, level, k.look.snow);
  if (level < 3) hangers(E, K, (n, s, m) => parts.push({ mesh: k.sc.obj[plant(k.sc, n, s, level ? 2 : 1, { star: k.look.star })]![0]!.mesh!, m }), (pts, r) => tube(M, pts, pts.map(() => r), level ? 4 : 7, k.bark, { per: 0.5, col: [0.8, 0.72, 0.62] })); return { obj: k.sc.object(parts), K, tris, shoots: K.at.length };
}
export function hangers(E: Place, K: Skel, put: (name: string, variant: number, m: Affine) => void, rope?: (points: Vector3[], radiusM: number) => void): void {
  const R = new Rand(E.seed * 53 + 3), trunk: number[] = []; for (let i = 0; i < K.n; i++) if (K.ord[i] === 0 && K.r[i]! > 0) trunk.push(i);
  if (E.ivy && trunk.length > 3) { const top = K.base * 0.4 + (K.H * 0.6) * E.ivy, a0 = R.u() * TAU; for (let z = 0.25; z < top; z += 0.24) { let j = 1; while (j < trunk.length - 1 && K.P[trunk[j]!]![2] < z) j++; const a = K.P[trunk[j - 1]!]!, b = K.P[trunk[j]!]!, t = sat((z - a[2]) / Math.max(1e-3, b[2] - a[2])), c = mad(a, sub(b, a), t), r = K.r[trunk[j]!]! * (1 + 0.35 * det.exp(-z / K.D * 2)), n = Math.ceil(TAU * r / 0.17), up = unit(sub(b, a)); for (let q = 0; q < n; q++) { const w = a0 + TAU * (q + 0.6 * R.u()) / n; if (noise(det.cos(w) * 1.1 + E.seed % 90, det.sin(w) * 1.1, z * 0.35, 6) + 0.75 * E.ivy - 1.0 * z / top + 0.15 * det.sin(w) < -0.12) continue; const x: Vector3 = [det.cos(w), det.sin(w), 0], zz = unit(mad(x, up, -(x[0] * up[0] + x[1] * up[1]))); put('ivy', q % 4, frame(up, cross(zz, up), zz, mad(c, zz, r * 1.01), 0.8 + 0.5 * R.u())); } } }
  if (E.epi) { const warm = (E.T ?? 24) > 13, cloud = !warm, kinds = warm ? ['bromeliad', 'nest-fern', 'tree-orchid', 'moss', 'feather-moss', 'fern'] : ['beard-lichen', 'beard-lichen', 'moss', 'feather-moss', 'beard-lichen']; for (let i = 1; i < K.n; i++) { const u = K.up[i]!, r = K.r[i]!; if (u < 0 || r < (cloud ? 0.008 : 0.035) || K.ord[i] === 0) continue; const d = unit(sub(K.P[i]!, K.P[u]!)); if (Math.abs(d[2]) > 0.8 || R.u() > E.epi * (cloud ? 0.35 : 0.5)) continue; const n = kinds[Math.floor(R.u() * kinds.length)]!, w = unit(cross(d, [0, 0, 1])), up = unit(cross(w, d)), hang = n === 'beard-lichen', s = n === 'fern' ? 0.45 : n.includes('moss') ? Math.min(1, r * 7) : 0.6 + 0.6 * R.u(), o = mad(K.P[i]!, up, hang ? -r * 0.6 : r * 0.92); put(n, i % 4, hang ? along([0, 0, 1], d, o, 0.7 + R.u()) : along(unit(mad(up, w, 1.1 * (R.u() - 0.5))), d, o, s)); } }
  if (E.liana) { const high = K.at.filter(a => K.P[a.node]![2] > K.H * 0.45), n = Math.round(E.liana * 7 * (0.5 + R.u())); for (let q = 0; q < n && high.length; q++) { const a = K.P[high[Math.floor(R.u() * high.length)]!.node]!, w = R.u() * TAU, g: Vector3 = [a[0] * 0.75 + det.cos(w) * 1.8, a[1] * 0.75 + det.sin(w) * 1.8, -0.1], r = 0.010 + 0.035 * det.whole(R.u(), 3), pts: Vector3[] = [], loop = R.u() < 0.35, b = loop ? K.P[high[Math.floor(R.u() * high.length)]!.node]! : g, L = det.hypot(...sub(b, a)); for (let j = 0; j <= 40; j++) { const t = j / 40, s = loop ? -0.5 * L * 4 * t * (1 - t) : 0; pts.push(add(mad(a, sub(b, a), t), [0.35 * noise(t * 5, q, 1, E.seed), 0.35 * noise(t * 5, q, 7, E.seed), s])); } if (loop && pts.some(p => p[2] < 0.5)) continue; rope?.(pts, r); if (R.u() < 0.6) for (let j = 1; j < 26; j += 1) if (R.u() < 0.5) put('ivy', j % 4, along(unit([R.u() - 0.5, R.u() - 0.5, 0.2]), [0, 0, 1], pts[j]!, 0.7)); } }
  if (E.snag) for (let i = 1; i < trunk.length; i++) { const p = K.P[trunk[i]!]!, r = K.r[trunk[i]!]!;   if (p[2] < 0.4 || p[2] > 7 || p[2] > K.P[trunk[trunk.length - 1]!]![2] - 0.9 || r < 0.08 || noise(p[2] * 0.7, E.seed % 90, 4) < 0.35) continue; for (let q = 0; q < 2; q++) if (R.u() < 0.55) { const w = -1.57 + (E.seed % 7 - 3) * 0.1 + 2.2 * (R.u() - 0.5), n: Vector3 = [det.cos(w), det.sin(w), 0], y = scale(n, -1); put('bracket', i % 4, frame(cross(y, [0, 0, 1]), y, [0, 0, 1], mad(p, n, r * 0.99), 1 + 0.9 * R.u())); } } void basis;
}
function snowOn(k: Kit, K: Skel, parts: Part[], level: number, much: number): void { const mat = k.sc.material('snowload', () => ({ kind: 4, refl: [0.83, 0.85, 0.88], rough: 0.75, f0: 0.02, spot: 0.06 })), h = (a: number, b: number) => { const x = det.sin(a * 127.1 + b * 311.7) * 43758.5453; return x - Math.floor(x); };
  const pad = (v: number): number => { const key = `snow${level > 1 ? 1 : 0}/${v}`; let id = k.parts.get(key); if (id !== undefined) return id; const M = new Mesh(), n = level > 1 ? 5 : 10, L = 0.5, b = M.nv; for (let j = 0; j <= n; j++) for (let i = 0; i <= 2 * n; i++) { const t = Math.PI * j / n, a = Math.PI * i / n, u: Vector3 = [det.sin(t) * det.cos(a), det.sin(t) * det.sin(a), det.cos(t)], r = 1 + 0.24 * noise(u[0] * 1.9 + v * 5, u[1] * 1.9, u[2] * 1.9, 3) + 0.10 * noise(u[0] * 5 + v, u[1] * 5, u[2] * 5, 4); M.vert([u[0] * L * r, u[1] * 0.24 * r, u[2] > 0 ? u[2] * 0.20 * r : u[2] * 0.045], u, i, j); } for (let j = 0; j < n; j++) for (let i = 0; i < 2 * n; i++) { const p = b + j * (2 * n + 1) + i; M.tri(p, p + 1, p + 2 * n + 2, mat); M.tri(p, p + 2 * n + 2, p + 2 * n + 1, mat); } resmooth(M); id = k.sc.add(M); k.parts.set(key, id); return id; };
  const needles = k.S.leaf.shape === 'needle', l = k.S.shoot.len; if (needles) K.at.forEach((a, i) => { const s = det.hypot(a.m[2]!, a.m[6]!, a.m[10]!) || 1, d: Vector3 = [a.m[2]! / s, a.m[6]! / s, a.m[10]! / s], flat = 1 - Math.abs(d[2]); if (flat < 0.35 || h(i, K.n) > much * (0.35 + 0.6 * a.lit) * (0.5 + 0.7 * noise(i * 0.05, 1, 1, 9)) + 0.25 * much) return; const x = unit([d[0], d[1], d[2] * 0.8]), y = unit(cross([0, 0, 1], x)), z = cross(x, y), w = l * s * (0.75 + 0.45 * h(i, 3)), o: Vector3 = [a.m[3]! + d[0] * l * s * 0.45, a.m[7]! + d[1] * l * s * 0.45, a.m[11]! + d[2] * l * s * 0.45 + 0.012]; parts.push({ mesh: pad(i % 4), m: [x[0] * w, y[0] * w, z[0] * w, o[0], x[1] * w, y[1] * w, z[1] * w, o[1], x[2] * w, y[2] * w, z[2] * w, o[2]] }); });
  const M = new Mesh(); for (let i = 1; i < K.n; i++) { const u = K.up[i]!, r = K.r[i]!; if (u < 0 || r < (level ? 0.012 : 0.004)) continue; const p = K.P[u]!, q = K.P[i]!, d = sub(q, p), L = det.hypot(d[0], d[1], d[2]), lv = 1 - Math.abs(d[2]) / (L + 1e-9); if (lv < 0.30 || L < 0.02 || h(i, 7) > much * 1.1) continue; const t = Math.min(0.045, 0.35 * r + 0.012) * lv * much, up: Vector3 = [0, 0, r * 0.72 + t * 0.35]; tube(M, [add(p, up), add(scale(add(p, q), 0.5), add(up, [0, 0, t * 0.4])), add(q, up)], [t * 0.7 + r * 0.55, t + r * 0.62, t * 0.7 + r * 0.55], level ? 4 : 7, mat); } if (M.nt) parts.push({ mesh: k.sc.add(M), m: UNIT }); }
const wide = (m: Affine): Affine => m.map((v, i) => i % 4 === 3 ? v : 2 * v);
function spines(k: Kit, K: Skel, parts: Part[], level: number): void { const key = `sp${level}`; let id = k.parts.get(key); if (id === undefined) { const M = new Mesh(); for (let i = 0; i < (level ? 5 : 13); i++) { const a = i * 2.4, e = 0.35 + 0.95 * (i / 13); leaf(M, { shape: 'needle', L: 0.032 + 0.02 * ((i * 7) % 3) / 3, W: 0.0016 * (level ? 2 : 1) }, along([det.cos(e), det.sin(e) * det.cos(a), det.sin(e) * det.sin(a)], [0, 0, 1], [0, 0, 0]), k.extra, 1, [2.6, 3.6, 5], 1); } id = k.sc.add(M); k.parts.set(key, id); }
  for (let i = 1; i < K.n; i++) { const u = K.up[i]!; if (u < 0 || K.r[i]! < 0.03) continue; const p = K.P[i]!, q = K.P[u]!, d: Vector3 = [p[0] - q[0], p[1] - q[1], p[2] - q[2]], f = along(d, [1, 0, 0], [0, 0, 0]); for (let s = 0; s < 3; s++) for (let r = 0; r < 16; r++) { const a = Math.PI * 2 * r / 16, x = det.cos(a), y = det.sin(a), t = s / 3, o: Vector3 = [f[0]! * x + f[1]! * y, f[4]! * x + f[5]! * y, f[8]! * x + f[9]! * y], R = (K.r[u]! + (K.r[i]! - K.r[u]!) * t) * 1.03, c: Vector3 = [q[0] + d[0] * t + o[0] * R, q[1] + d[1] * t + o[1] * R, q[2] + d[2] * t + o[2] * R], m = along(d, o, c); parts.push({ mesh: id, m }); } } }
export { grow };
