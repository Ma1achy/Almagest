import { Rand, clamp, mix, sat, smooth } from '../plans/kit';
import { type Genome, type Home, LAWS } from '../../alien/life-core/genome';

type UnitShare = number;
export interface Reach {
  n: number;
  rows: number;
  from: number;
  to: number;
  rise: number;
  L: number;
  r: number;
  taper: number;
  segs: number;
  upper: number;
  splay: number;
  bend: number;
  way: number;
  load: UnitShare;
  web: UnitShare;
  grip: UnitShare;
  head: UnitShare;
  carry: number;
  hang: number;
  toes: number;
  foot: number;
  claw: number;
  meat: number;
}
export interface Form {
  core: {   radial: number;   girth: number[]; deep: number; arch: number; pitch: number; hump: number; humpAt: number;   bands: number; band: number; keel: number; sag: number };
  reach: Reach[];
  face: { snout: number; jaw: number; beak: number; eyes: number; eye: number; stalk: number;   pupil: number; iris: number; ears: number; horn: number; hornN: number; hornBend: number; lip: number; vents: number;   palps: number; palp: number;   frill: number };
  hide: {
    scale: number; scaly: number; plate: number; crease: number; slack: number;
    fur: number; furL: number; gloss: number; wet: number; dark: number; warm: number; cool: number;
    layer: number; pale: number; mark: number; feed: number; kill: number; stretch: number; size: number; counter: number;
    socks: UnitShare; saddle: UnitShare; mask: UnitShare; run: number;
  };
  ways: {   hop: number; roll: number; bag: number; wing: number;   sit: number; herd: number;   colony: number };
  back: {   h: number; n: number; skin: number; from: number; to: number; leaf: number };
  shell: { cover: number; ridge: number; spike: number }; lamps: number }
declare module '../../alien/life-core/genome' { interface Genome { form?: Form } }

const pick = <T>(R: Rand, l: readonly T[]): T => l[Math.min(l.length - 1, Math.floor(R.u() * l.length))]!;
const leg = (o: Partial<Reach>): Reach => ({ n: 2, rows: 1, from: 0.15, to: 0.85, rise: -0.35, L: 0.9, r: 0.05, taper: 0.45, segs: 3, upper: 0.38, splay: 0.15, bend: 0.5, way: 1, load: 1, web: 0, grip: 0, head: 0, carry: -0.3, hang: -0.6, toes: 3, foot: 1, claw: 0.4, meat: 0.5, ...o });
export function form(h: Home, seed: number): Form {
  const R = new Rand((seed * 40503 + 977) >>> 0); for (let i = 0; i < 6; i++) R.u(); const u = () => R.u(), low = smooth(1.3, 0.5, h.g), thick = smooth(0.8, 2.5, h.air);
  const m = u(), pBag = 0.09 + 0.10 * thick, pWing = 0.13 + 0.10 * thick * low, bag = m < pBag ? 1 : 0, wing = !bag && m < pBag + pWing ? 1 : 0, walks = !bag && !wing, ring = u() < (bag ? 0.5 : wing ? 0.12 : 0.27), radial = ring ? pick(R, [3, 4, 5, 5, 6, 7]) : 1;
  const armour = u() < 0.30 * (walks ? 1 : 0.2) ? 0.5 + 0.5 * u() : 0, sits = walks && u() < 0.16 ? 0.7 + 0.3 * u() : 0, hop = walks && !armour && !ring && !sits && u() < 0.14 + 0.18 * low ? 1 : 0, roll = walks && !ring && !hop && armour > 0 && u() < 0.4 ? 1 : 0;
  const many = u(), rows = !walks ? (wing && u() < 0.6 ? 1 : 0) : ring ? 1 : hop ? 1 : roll ? 5 + Math.floor(5 * u()) : many < 0.40 ? 2 : many < 0.62 ? 3 : many < 0.78 ? 4 : 5 + Math.floor(5 * u()), long = 1 / (1 + 0.16 * Math.max(0, rows - 2));
  const fat = (0.080 + 0.125 * u() ** 1.3) * (ring ? 1.7 : 1) * (armour ? 1.2 : 1) * mix(1, 0.75, wing), g0 = [0.55 + 0.3 * u(), 0.85 + 0.35 * u(), 0.95 + 0.35 * u(), 0.95 + 0.4 * u(), 0.8 + 0.4 * u(), 0.35 + 0.35 * u()], w = Math.floor(6 * u()); g0[w]! *= 1.15 + 0.35 * u();
  const slim = 0.05, base = (ring ? 0.95 + 0.8 * u() : 0.62 + 0.72 * u()) * h.g ** -0.22 * mix(1, 0.62, armour) * (0.55 + 0.45 * long), splay = ring ? 0.45 + 0.5 * u() : rows > 3 ? 0.35 + 0.5 * u() : 0.10 + 0.5 * u() ** 2.2, reach: Reach[] = [];
  if (rows) { const segs = u() < 0.16 ? 7 : u() < 0.5 && rows > 1 ? 3 : pick(R, [2, 3, 4]); reach.push(leg({ n: ring ? radial : 2, rows, from: hop ? 0.62 : wing ? 0.58 : 0.12 + 0.08 * u(), to: hop ? 0.62 : wing ? 0.58 : 0.80 + 0.08 * u(), L: base * (hop ? 1.35 : wing ? 0.45 : sits ? 0.5 : 1), r: slim, taper: 0.32 + 0.35 * u(), segs: hop ? 3 : segs, upper: hop ? 0.30 : 0.28 + 0.2 * u(), splay: hop ? 0.12 : splay, bend: hop ? 1.05 : 0.18 + 0.62 * u(), way: u() < 0.5 ? 1 : -1, toes: pick(R, [0, 1, 2, 3, 3, 4, 5]), foot: 0.7 + 0.8 * u(), claw: u(), meat: hop ? 0.8 + 0.2 * u() : 0.35 + 0.65 * u(), rise: ring ? -0.15 : -0.30 - 0.3 * u() })); }
  if (wing) { const pairs = u() < 0.3 ? 2 : 1; reach.push(leg({ n: ring ? radial : 2, rows: pairs, from: 0.24, to: 0.5, rise: 0.45, L: 1.3 + 0.7 * u(), r: 0.026, taper: 0.3, segs: 3, upper: 0.26, splay: 1, bend: 0.4, load: 0, web: 0.65 + 0.35 * u(), carry: 0.10, hang: -0.15, toes: 2 + Math.floor(3 * u()), foot: 0.4, claw: 0.3, meat: 0.9 })); }
  const heads = ring ? (u() < 0.3 ? 1 : 0) : bag ? 0 : u() < 0.10 ? 0 : u() < 0.22 ? 2 + Math.floor(3 * u()) : 1, H = 0.095 + 0.105 * u() ** 1.2;
  if (heads) reach.push(leg({ n: heads, rows: 1, from: ring ? 0.5 : 0.03, to: 0.03, rise: heads > 1 ? 0.25 : 0.55, L: ring ? 0.7 + 0.7 * u() : (heads > 1 ? 0.45 : 0.12) + 0.65 * u() ** (heads > 1 ? 0.8 : 1.4), r: 0.09, taper: 0.55 + 0.25 * u(), segs: 8, upper: 0.125, load: 0, head: heads > 1 ? H * 0.75 : H * (0.75 + 1.9 * fat), carry: ring ? 1.3 : 0.05 + 1.05 * u(), hang: -0.15 - 0.4 * u(), splay: 0.3, meat: 0.3 }));
  if (!bag && !ring && u() < 0.30) reach.push(leg({ n: 2, rows: 1 + Math.floor(1.5 * u()), from: 0.05, to: 0.14, rise: -0.2, L: 0.30 + 0.5 * u(), r: 0.045, taper: 0.4, segs: u() < 0.5 ? 3 : 8, load: 0, grip: 1, carry: -0.1, hang: -1.1, toes: 2 + Math.floor(2 * u()), foot: 0.7, claw: 0.5, meat: 0.2, splay: 0.35 }));
  if (bag) reach.push(leg({ n: ring ? radial : 4 + Math.floor(5 * u()), rows: ring ? 1 : 2, from: 0.40, to: 0.62, rise: -0.7, L: 0.7 + 1.0 * u(), r: 0.018, taper: 0.25, segs: 10, load: 0, grip: u() < 0.6 ? 0.6 : 0, carry: -1.3, hang: -1.5, toes: 0, foot: 0, claw: 0, meat: 0, splay: 0.3 }));
  if (!ring && !bag && u() < 0.82) reach.push(leg({ n: 1, rows: 1, from: 0.98, to: 0.98, rise: 0.15, L: hop ? 0.75 + 0.3 * u() : 0.14 + 0.85 * u() ** 1.3, r: 0.09, taper: 0.08 + 0.25 * u(), segs: 10, load: 0, carry: -0.25 + 0.6 * u(), hang: -0.7 + 0.9 * u(), web: 0, toes: 0, foot: 0, claw: 0, meat: 0, splay: 0 }));
  const dim = LAWS.eye(h.light), cold = smooth(16, 2, h.T), fur = !armour && !bag && u() < 0.25 + 0.45 * cold ? 0.4 + 0.6 * u() : 0, smoothSkin = !fur && u() < 0.3;
  const f: Form = {
    core: { radial, girth: bag ? (() => { const nose = 0.10 + 0.20 * u(), at = 0.8 + 2.4 * u(), tail = 0.03 + 0.14 * u(), fatb = 0.19 + 0.15 * u(); return [0, 1, 2, 3, 4, 5].map(i => Math.max(i ? tail : nose, fatb * Math.exp(-(((i - at) / (i < at ? 1.9 : 2.3)) ** 2)) * (0.92 + 0.16 * u()))); })() : g0.map(v => v * fat), deep: ring ? 0.55 + 0.6 * u() : bag ? 0.65 + 0.65 * u() : 0.95 + 0.55 * u(), arch: ring ? 0 : (u() - 0.3) * 0.28, pitch: hop ? 0.45 + 0.3 * u() : rows >= 2 && rows < 5 && u() < 0.5 ? (u() - 0.3) * 0.9 : 0.08 * (u() - 0.5), hump: u() < 0.35 ? 0.25 + 0.75 * u() : 0, humpAt: 0.15 + 0.6 * u(), bands: rows > 3 || armour ? 7 + Math.floor(8 * u()) : 0, band: 0.3 + 0.7 * u(), keel: 0.5 * u(), sag: 0.2 + 0.7 * u() },
    reach, face: { snout: 0.6 + 1.5 * u(), jaw: 0.35 + 0.6 * u(), beak: u() < 0.35 ? 0.6 + 0.4 * u() : 0, eyes: pick(R, [1, 1, 1, 2, 2, 3]), eye: (0.13 + 0.10 * u()) * dim, stalk: u() < 0.16 ? 0.4 + 0.8 * u() : 0, pupil: pick(R, [0.28, 0.35, 1, 1, 3, 4]), iris: u(), ears: u() < 0.22 ? 0.5 + 0.9 * u() : 0, horn: u() < 0.38 ? 0.4 + 0.9 * u() : 0, hornN: pick(R, [1, 2, 2, 2, 4]), hornBend: (u() - 0.4) * 2, lip: u(), vents: u() < 0.4 ? 2 + Math.floor(5 * u()) : 0, palps: u() < 0.34 ? 2 + 2 * Math.floor(3 * u()) : 0, palp: 0.35 + 0.9 * u(), frill: u() < 0.24 ? 0.5 + 0.7 * u() : 0 },
    hide: { scale: 0.010 + 0.022 * u() ** 1.6, scaly: fur || bag ? 0 : smoothSkin ? 0.15 * u() : 0.5 + 0.5 * u(), plate: armour, crease: smoothSkin ? 0.4 + 0.3 * u() : 0.35 + 0.65 * u(), slack: 0.2 + 0.8 * u() ** 1.3, fur, furL: 0.018 + 0.05 * u() ** 1.5, gloss: smoothSkin ? 0.65 + 0.3 * u() : 0.2 + 0.4 * u(), wet: smoothSkin && h.wet > 0.6 ? 0.3 + 0.5 * u() : 0.08 * u(), dark: 0.08 + 1.1 * u() ** 1.2, warm: u() < 0.55 ? 0.35 + 1.4 * u() : 0.2 * u(), cool: u() < 0.42 ? 0.35 + 0.65 * u() : 0, layer: u(), pale: 0.3 + 0.7 * u(), mark: u() < 0.12 ? 0.1 * u() : 0.6 + 0.4 * u(), feed: 0.028 + 0.030 * u(), kill: 0.0565 + 0.0065 * u(), stretch: 0.5 + 1.8 * u(), size: 0.6 + 1.2 * u(), counter: 0.3 + 0.6 * u(), socks: u() < 0.4 ? 0.4 + 0.6 * u() : 0, saddle: u() < 0.35 ? 0.4 + 0.6 * u() : 0, mask: u() < 0.4 ? 0.5 + 0.5 * u() : 0, run: u() < 0.4 ? 2 * u() - 1 : 0 },
    ways: { hop, roll, bag, wing, sit: sits, herd: sits ? 0.1 : u(), colony: 0 }, back: { h: sits ? 0.30 + 0.35 * u() : u() < 0.34 ? 0.06 + 0.22 * u() : 0, n: sits ? 60 + Math.floor(70 * u()) : 9 + Math.floor(14 * u()), skin: sits ? 0 : u() < 0.6 ? 0.9 : 0, from: 0.05 + 0.2 * u(), to: 0.7 + 0.28 * u(), leaf: sits ? 1 : 0 },
    shell: { cover: armour, ridge: u(), spike: u() < 0.5 ? u() : 0 }, lamps: h.light < 0.3 && u() < 0.5 ? 3 + Math.floor(8 * u()) : 0 };
  // source: Banks et al. 2015 pupil orientation
  if (sits) f.face.pupil = 3.4; else if (f.ways.herd > 0.5) f.face.pupil = 0.32; return f;
}
export function bear(f0: Form, size: number, h: Home): { f: Form; mass: number; notes: string[] } {
  const f = structuredClone(f0), notes: string[] = [], c = f.core, flesh = c.radial > 1 ? 4 / 3 * Math.PI * 0.5 * 0.42 * c.girth[2]! * c.deep * 1.4 : c.girth.reduce((s, r) => s + Math.PI * r * r * c.deep / 6, 0), mass = Math.max(1e-4, (f.ways.bag ? 14 : 1020) * flesh * size ** 3 * (1 + 0.4 * f.shell.cover)), legs = f.reach.filter(l => l.load > 0.5), n = legs.reduce((s, l) => s + l.n * l.rows, 0);
  for (const l of legs) { const need = LAWS.leg(mass, h.g, l.L * size, n * (f.ways.hop ? 0.4 : 0.7)) / (l.L * size); l.r = clamp(need, 0.022, 0.15); if (l.segs > 5) l.r = clamp(l.r * 1.35, 0.05, 0.15); if (l.rows > 2 && c.radial < 2) {   const gap = (l.to - l.from) / (l.rows - 1), wide = 2.1 * l.r * l.L * (1.25 + 1.5 * l.meat); if (wide > 0.95 * gap) { l.meat = clamp((0.95 * gap / (2.1 * l.r * l.L) - 1.25) / 1.5, 0.05, 1); const w2 = 2.1 * l.r * l.L * (1.25 + 1.5 * l.meat); if (w2 > 1.05 * gap) l.r *= 1.05 * gap / w2; } } }
  const area = f.reach.filter(l => l.web > 0.5); if (area.length) { const v = LAWS.glide(mass, h.g, h.air), S = LAWS.wing(mass, h.g, h.air, v) / size ** 2, have = area.reduce((s, l) => s + l.n * l.rows * l.L * l.L * 0.30 * l.web, 0), k = clamp(Math.sqrt(S / have), 0.8, 1.7); area.forEach(l => { l.L *= k; }); if (Math.abs(k - 1) > 0.05) notes.push(`wings ${k.toFixed(2)}`); }
  if (f.ways.bag) { const V = LAWS.bag(mass, h.air) / size ** 3, k = Math.sqrt(V / flesh); if (k > 1) { c.girth = c.girth.map(v => Math.min(0.5, v * k)); notes.push(`bag ${k.toFixed(2)}`); } }
  // source: Howland et al. 2004, ESTIMATE (eye ~ mass^0.2)
  f.face.eye *= clamp(size ** -0.38, 0.34, 1.35) * 0.95;
  const hip = hipOf(f), neck = f.reach.find(l => l.head > 0), arms = f.reach.some(l => l.grip > 0.5); if (neck && legs.length && neck.n === 1 && !arms && c.radial < 2 && !f.ways.hop) { const front = hip + 0.35 * c.pitch, need = (front - 0.04) * 0.82 - 1.3 * neck.head; if (neck.L < need) { neck.L = Math.min(need, 1.5); notes.push('neck reaches the ground'); } }
  return { f, mass, notes };
}
export const hipOf = (f: Form): number => { const l = f.reach.filter(q => q.load > 0.5); if (!l.length) return 0; return Math.max(...l.map(q => q.L * (1 - 0.13 * q.bend) * mix(0.97, q.segs > 5 ? 0.62 : 0.66, sat(q.splay)))); };
const jit = (v: number, R: Rand, s: number) => v * Math.exp(1.6 * s * (R.u() - 0.5)), sh = (v: number, R: Rand, s: number, a = 0, b = 1) => clamp(v + s * (R.u() - 0.5), a, b);
export function drift(f0: Form, seed: number, s: number): Form {
  const f = structuredClone(f0), R = new Rand((seed * 7331 + 13) >>> 0); for (let i = 0; i < 5; i++) R.u(); const c = f.core, big = () => R.u() < 0.22 * s;
  c.girth = c.girth.map(v => clamp(jit(v, R, 0.35 * s), 0.02, 0.6)); c.deep = jit(c.deep, R, 0.25 * s); c.arch = sh(c.arch, R, 0.2 * s, -0.2, 0.3); c.pitch = sh(c.pitch, R, 0.25 * s, -0.2, 0.8); c.hump = big() ? 0.6 * R.u() : sh(c.hump, R, 0.4 * s); c.sag = sh(c.sag, R, 0.4 * s); const all = jit(1, R, 0.4 * s);
  for (const l of f.reach) { l.L = clamp(l.L * all * jit(1, R, 0.3 * s), 0.08, 2.6); l.bend = sh(l.bend, R, 0.4 * s, 0.1, 1.2); l.splay = sh(l.splay, R, 0.3 * s, 0.03, 1); l.taper = sh(l.taper, R, 0.2 * s, 0.06, 0.9); l.carry = sh(l.carry, R, 0.5 * s, -1.4, 1.4); l.hang = sh(l.hang, R, 0.5 * s, -1.5, 0.6); l.meat = sh(l.meat, R, 0.4 * s); l.foot = clamp(jit(l.foot, R, 0.4 * s), 0, 2); if (l.head) l.head = clamp(jit(l.head, R, 0.3 * s), 0.04, 0.2); if (big() && l.load > 0.5 && c.radial < 2 && !f.ways.hop && !f.ways.wing) l.rows = clamp(l.rows + (R.u() < 0.5 ? 1 : -1), 2, 10); if (big() && l.toes) l.toes = clamp(l.toes + (R.u() < 0.5 ? 1 : -1), 1, 5); }
  const a = f.face; a.snout = clamp(jit(a.snout, R, 0.5 * s), 0.4, 2.6); a.eye = clamp(jit(a.eye, R, 0.3 * s), 0.06, 0.4); a.horn = big() ? (a.horn ? 0 : 0.7) : jit(a.horn, R, 0.6 * s); a.hornBend = sh(a.hornBend, R, 0.8 * s, -1.2, 1.4); a.ears = big() ? (a.ears ? 0 : 0.8) : a.ears; a.iris = sh(a.iris, R, 0.3 * s);
  const k = f.hide; k.dark = sh(k.dark, R, 0.6 * s, 0.05, 1.3); k.warm = sh(k.warm, R, 0.7 * s, 0, 1.6); k.cool = sh(k.cool, R, 0.3 * s); k.layer = sh(k.layer, R, 0.25 * s); k.mark = sh(k.mark, R, 0.5 * s); k.feed = clamp(k.feed + 0.012 * s * (R.u() - 0.5), 0.028, 0.058); k.stretch = clamp(jit(k.stretch, R, 0.7 * s), 0.4, 2.6); k.size = clamp(jit(k.size, R, 0.5 * s), 0.4, 2.2); k.slack = sh(k.slack, R, 0.4 * s); k.crease = sh(k.crease, R, 0.3 * s); k.scale = clamp(jit(k.scale, R, 0.5 * s), 0.007, 0.05); f.back.h = big() ? (f.back.h ? 0 : 0.15) : jit(f.back.h, R, 0.5 * s); return f;
}
export function person(f0: Form, seed: number, age: number, sex: number): Form {
  const f = drift(f0, seed, 0.10), y = sat(1 - age); f.face.eye *= 1 + 0.45 * y; f.face.snout *= 1 - 0.35 * y; f.face.horn *= sex ? sat(age * 1.2 - 0.15) : 0.35 * sat(age - 0.3); f.back.h *= f.back.leaf ? 1 : (1 - 0.6 * y) * (sex ? 1.2 : 0.7); f.hide.mark *= 1 - 0.35 * y; f.hide.slack = clamp(f.hide.slack * (0.35 + 0.65 * Math.min(1, age)) + 0.5 * Math.max(0, age - 1), 0, 1); f.hide.dark *= sex ? 1.12 : 0.92; f.shell.spike *= 1 - 0.7 * y; f.core.hump *= 1 - 0.8 * y; f.core.sag *= 1 - 0.5 * y;
  for (const l of f.reach) { if (l.head) { l.head *= 1 + 0.5 * y; l.L *= 1 - 0.35 * y; } else if (l.load > 0.5) { l.L *= 1 + 0.16 * y; l.foot *= 1 + 0.25 * y; } else if (!l.web) l.L *= 1 - 0.3 * y; } return f;
}
export function formed(h: Home, seed: number, size?: number): Genome & { form: Form; mass: number; notes: string[] } { const R = new Rand((seed * 6007 + 3) >>> 0); for (let i = 0; i < 4; i++) R.u(); const f = form(h, seed), s = size ?? clamp(0.3 * Math.exp(3.0 * R.u()) * h.g ** -0.25 * (f.ways.wing ? 0.5 : 1), 0.12, 8), b = bear(f, s, h); return { id: `f${seed}`, line: `f${seed}`, seed, kind: 'beast', size: s, form: b.f, mass: b.mass, notes: b.notes }; }
export { mix };
