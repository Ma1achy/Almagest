/**
 * Three and more galaxies under gravity: a first, simple solver, worked out where the scene is made (the catalogue worker), then
 * paths on rails. The cores move as softened point masses with friction while their haloes overlap; the track of all of them over
 * the whole time is stored once and read at any moment. Each disc is a cold sheet of test particles in the moving potentials of
 * all galaxies, as in the two-galaxy solver (merger-sim.ts), whose units, potentials and flow lattice it shares; so tails, bridges
 * and gas follow by the same maps (TidalMap, engine/volume/carried.ts).
 *
 * Left out of this first form: haloes are not stripped, gas is not slowed where discs meet, no burst of star formation.
 */
import { randF32 } from '../../../core/random/rng';
import { STREAM_PHOTO_VARIATION } from '../../../core/stream/names';
import { accelFromGalaxy3D, circularSpeed3D, MERGER_TIME_UNIT_MYR, type MergerFlowLattice, type MergerGalFrame } from './merger/sim';

type V3 = [number, number, number];
export interface GroupMember { mass: number; type: 'spiral' | 'lenticular' | 'elliptical'; bulge: number }
/** Step of both integrations (time units of MERGER_TIME_UNIT_MYR), steps between stored cores, and the last moment, 3 Gyr. */
const DT = .025, EVERY = 4, LAST = Math.ceil(3000 / MERGER_TIME_UNIT_MYR);
export const GROUP_LAST_MYR = 3000;
const RINGS = 30, OUTER = 6, PHI = 72;

export interface GroupPaths {
  members: readonly GroupMember[];
  frames: MergerGalFrame[];
  /** Cores and their speeds, 6 numbers a member, every EVERY steps. */
  track: Float64Array;
  /** Step at which each member had sunk into a heavier one (Infinity: never), and which one. */
  sunk: { step: number; into: number }[];
}

const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const unit = (v: V3): V3 => { const l = Math.hypot(...v) || 1; return [v[0] / l, v[1] / l, v[2] / l]; };

/** Sizes and masses by the rules of the two-galaxy solver. */
function frameOf(m: GroupMember, n: V3): MergerGalFrame {
  const size = m.mass ** .33, rd = .37 * size, e1 = unit(cross(Math.abs(n[2]) < .9 ? [0, 0, 1] : [1, 0, 0], n)), e2 = cross(n, e1);
  const bulgeFrac = m.type === 'elliptical' ? .92 : m.type === 'lenticular' ? .48 : Math.min(.46, Math.max(.16, .18 + .34 * m.bulge));
  return { type: m.type, mass: m.mass, bulgeFrac, aBulge: (m.type === 'elliptical' ? .44 : .21) * rd, aDisc: .78 * rd, bDisc: (m.type === 'lenticular' ? .18 : .115) * rd,
    mHalo: 3.15 * m.mass, aHalo: 2.85 * rd, soft: .15 * size, rd, rmax: 2.35 * size, arms: 2, bar: false, spinDeg: 0, nodeDeg: 0, cosSpinOrbit: n[2], n, e1, e2 };
}

/** Mass inside r of a member, haloes included (the solver's own profile). */
const total = (g: MergerGalFrame) => g.mass + g.mHalo;
const soft2 = (a: MergerGalFrame, b: MergerGalFrame) => (a.aHalo + a.aDisc) ** 2 / 2 + (b.aHalo + b.aDisc) ** 2 / 2;

/** Accelerations of all cores; equal and opposite forces, so the group's middle never moves. */
function pull(frames: readonly MergerGalFrame[], x: Float64Array, v: Float64Array, a: Float64Array, friction: number) {
  a.fill(0);
  for (let i = 0; i < frames.length; i++) for (let j = 0; j < i; j++) {
    const A = frames[i]!, B = frames[j]!, d = [0, 1, 2].map(k => x[3 * i + k]! - x[3 * j + k]!), r2 = d[0]! ** 2 + d[1]! ** 2 + d[2]! ** 2;
    const s = r2 + soft2(A, B), Ma = total(A), Mb = total(B), g = 1 / (s * Math.sqrt(s)), mu = Ma * Mb / (Ma + Mb);
    // Friction: the lighter ploughs through the heavier's halo, the more so the nearer their masses, and loses speed in about a crossing.
    const near = Math.exp(-r2 / (2.5 * (A.aHalo + B.aHalo)) ** 2), drag = friction * .9 * Math.sqrt(Math.min(Ma, Mb) / Math.max(Ma, Mb)) * near;
    for (let k = 0; k < 3; k++) {
      const f = -Ma * Mb * g * d[k]! - mu * drag * (v[3 * i + k]! - v[3 * j + k]!);
      a[3 * i + k]! += f / Ma; a[3 * j + k]! -= f / Mb;
    }
  }
}

/** Track of a group. Places and speeds from the seed: inside `radius` (solver units), at `heat` of the speed that would hold it up. */
export function groupPaths(members: readonly GroupMember[], seed: number, radius = 5.5, heat = .45, friction = .5): GroupPaths {
  const n = members.length, u = (i: number, l: number) => randF32(seed >>> 0, STREAM_PHOTO_VARIATION, 15000 + i, l), way = (i: number, l: number): V3 => { const z = 2 * u(i, l) - 1, f = 2 * Math.PI * u(i, l + 1), s = Math.sqrt(1 - z * z); return [s * Math.cos(f), s * Math.sin(f), z]; };
  const frames = members.map((m, i) => frameOf(m, way(i, 0))), x = new Float64Array(3 * n), v = new Float64Array(3 * n), a = new Float64Array(3 * n), all = frames.reduce((t, g) => t + total(g), 0);
  // Round the first, evenly spread in angle with some scatter, so that no two begin inside one another.
  frames.forEach((_, i) => {
    const f = 2 * Math.PI * (i + .5 * u(i, 4)) / n, r = radius * (.55 + .45 * u(i, 5)), z = .5 * radius * (u(i, 6) - .5);
    const at: V3 = [r * Math.cos(f), r * Math.sin(f), z], speed = heat * Math.sqrt(all / radius), d = way(i, 7), turn: V3 = [-Math.sin(f), Math.cos(f), 0];
    for (let k = 0; k < 3; k++) { x[3 * i + k] = at[k]!; v[3 * i + k] = speed * (.75 * turn[k]! + .5 * d[k]!); }
  });
  for (let k = 0; k < 3; k++) {
    let cx = 0, cv = 0;
    frames.forEach((g, i) => { cx += total(g) * x[3 * i + k]! / all; cv += total(g) * v[3 * i + k]! / all; });
    for (let i = 0; i < n; i++) { x[3 * i + k]! -= cx; v[3 * i + k]! -= cv; }
  }
  const steps = Math.round(LAST / DT / EVERY) * EVERY, track = new Float64Array((steps / EVERY + 1) * 6 * n), sunk = members.map(() => ({ step: Infinity, into: -1 }));
  const store = (s: number) => { for (let i = 0; i < n; i++) for (let k = 0; k < 3; k++) { track[(s * n + i) * 6 + k] = x[3 * i + k]!; track[(s * n + i) * 6 + 3 + k] = v[3 * i + k]!; } };
  store(0); pull(frames, x, v, a, friction);
  for (let s = 1; s <= steps; s++) {
    for (let k = 0; k < 3 * n; k++) { v[k]! += .5 * DT * a[k]!; x[k]! += DT * v[k]!; }
    pull(frames, x, v, a, friction);
    for (let k = 0; k < 3 * n; k++) v[k]! += .5 * DT * a[k]!;
    if (s % EVERY) continue;
    store(s / EVERY);
    for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) if (i !== j && sunk[i]!.step === Infinity && (members[i]!.mass < members[j]!.mass || members[i]!.mass === members[j]!.mass && i > j)) {
      const d = Math.hypot(x[3 * i]! - x[3 * j]!, x[3 * i + 1]! - x[3 * j + 1]!, x[3 * i + 2]! - x[3 * j + 2]!), w = Math.hypot(v[3 * i]! - v[3 * j]!, v[3 * i + 1]! - v[3 * j + 1]!, v[3 * i + 2]! - v[3 * j + 2]!);
      if (d < .5 * (frames[i]!.rd + frames[j]!.rd) && w < .5 * Math.sqrt(total(frames[j]!) / frames[j]!.aHalo)) sunk[i] = { step: s, into: j };
    }
  }
  return { members, frames, track, sunk };
}

/** Cores at a time (solver units), by the cubic through places and speeds of the two stored moments round it. */
export function groupCores(p: GroupPaths, time: number): V3[] {
  const n = p.frames.length, last = p.track.length / (6 * n) - 1, h = DT * EVERY, t = Math.min(last - 1e-9, Math.max(0, time / h)), i = Math.floor(t), f = t - i, f2 = f * f, f3 = f2 * f;
  return p.frames.map((_, g) => [0, 1, 2].map(k => {
    const a = (i * n + g) * 6 + k, b = a + 6 * n;
    return (2 * f3 - 3 * f2 + 1) * p.track[a]! + (f3 - 2 * f2 + f) * h * p.track[a + 3]! + (3 * f2 - 2 * f3) * p.track[b]! + (f3 - f2) * h * p.track[b + 3]!;
  }) as V3);
}

/** A disc's test particles after some steps; its places are of that moment, its speeds half a step on. */
interface TideState { step: number; x: Float64Array; v: Float64Array; own: Float64Array; speed: Float64Array; phase: Float64Array; before: Float64Array; psi: Float64Array; material: Float64Array; since: Float64Array }
const copy = (s: TideState): TideState => ({ step: s.step, x: s.x.slice(), v: s.v.slice(), own: s.own.slice(), speed: s.speed.slice(), phase: s.phase.slice(), before: s.before.slice(), psi: s.psi.slice(), material: s.material.slice(), since: s.since.slice() });
/** Moments kept of each disc, by step: one every KEEP, and the last asked for. Any later one goes on from there. 130 KB each. */
const KEEP = Math.round(300 / MERGER_TIME_UNIT_MYR / DT / EVERY) * EVERY, KEPT = new WeakMap<GroupPaths, Map<number, TideState>[]>();

/** What the tides of all others have made of one disc at a time: the lattice the two-galaxy solver makes, for the same map. */
export function groupFlow(p: GroupPaths, member: number, time: number): MergerFlowLattice | null {
  const G = p.frames[member]!;
  if (G.type === 'elliptical') return null;
  const nR = RINGS + OUTER, nodes = nR * PHI, steps = Math.min(Math.round(LAST / DT), Math.floor(time / DT)), n = p.frames.length;
  const r0 = Float64Array.from({ length: nR }, (_, i) => { const f = Math.min(1, i / (RINGS - 1)); return (.06 * G.rd + (1.04 * G.rmax - .06 * G.rd) * (.34 * f + .66 * f ** 1.55)) * 1.12 ** Math.max(0, i - RINGS + 1); });
  let kept = KEPT.get(p);
  if (!kept) KEPT.set(p, kept = p.frames.map(() => new Map()));
  const mine = kept[member]!, had = [...mine.keys()].filter(s => s <= steps).reduce((a, b) => Math.max(a, b), -1);
  const state: TideState = had >= 0 ? copy(mine.get(had)!) : { step: 0, x: new Float64Array(3 * nodes), v: new Float64Array(3 * nodes), own: new Float64Array(2 * nR), speed: new Float64Array(2 * nR),
    phase: new Float64Array(nR), before: new Float64Array(nR), psi: new Float64Array(nR), material: new Float64Array(nR), since: new Float64Array(nR) };
  const { x, v, own, speed, phase, before, psi, material, since } = state, from = groupCores(p, 0), drift = groupCores(p, 1e-3)[member]!.map((c, k) => (c - from[member]![k]!) / 1e-3);
  if (had < 0) for (let i = 0; i < nR; i++) {
    const vc = circularSpeed3D(G, r0[i]!);
    own[2 * i] = r0[i]!; speed[2 * i + 1] = vc;
    for (let j = 0; j < PHI; j++) { const f = 2 * Math.PI * j / PHI, c = Math.cos(f), s = Math.sin(f), o = 3 * (i * PHI + j);
      for (let k = 0; k < 3; k++) { x[o + k] = from[member]![k]! + r0[i]! * (c * G.e1[k]! + s * G.e2[k]!); v[o + k] = drift[k]! + vc * (c * G.e2[k]! - s * G.e1[k]!); } }
  }
  const acc: V3 = [0, 0, 0], away = 1 / (1.35 * G.rmax) ** 2;
  const kick = (t: number, h: number) => {
    const cores = groupCores(p, t), core = cores[member]!;
    // What moves the core moves its disc: the track's own acceleration, less the others' true pull on a point there.
    const e = DT, a = groupCores(p, Math.max(0, t - e))[member]!, b = groupCores(p, t + e)[member]!, lead = [0, 1, 2].map(k => t < e ? 0 : (a[k]! + b[k]! - 2 * core[k]!) / (e * e));
    for (let g = 0; g < n; g++) if (g !== member) { const c = cores[g]!; accelFromGalaxy3D(p.frames[g]!, core[0] - c[0], core[1] - c[1], core[2] - c[2], 1, acc); for (let k = 0; k < 3; k++) lead[k]! -= acc[k]!; }
    for (let q = 0; q < nodes; q++) {
      const o = 3 * q, d2 = (x[o]! - core[0]) ** 2 + (x[o + 1]! - core[1]) ** 2 + (x[o + 2]! - core[2]) ** 2, bound = 1 / (1 + (d2 * away) ** 2);
      let ax = bound * lead[0]!, ay = bound * lead[1]!, az = bound * lead[2]!;
      for (let g = 0; g < n; g++) { const c = cores[g]!; accelFromGalaxy3D(p.frames[g]!, x[o]! - c[0], x[o + 1]! - c[1], x[o + 2]! - c[2], 1, acc); ax += acc[0]; ay += acc[1]; az += acc[2]; }
      v[o]! += h * ax; v[o + 1]! += h * ay; v[o + 2]! += h * az;
    }
    // The same ring alone, in its own plane.
    for (let i = 0; i < nR; i++) {
      const px = own[2 * i]!, py = own[2 * i + 1]!;
      accelFromGalaxy3D(G, px * G.e1[0] + py * G.e2[0], px * G.e1[1] + py * G.e2[1], px * G.e1[2] + py * G.e2[2], 1, acc);
      speed[2 * i]! += h * (acc[0] * G.e1[0] + acc[1] * G.e1[1] + acc[2] * G.e1[2]); speed[2 * i + 1]! += h * (acc[0] * G.e2[0] + acc[1] * G.e2[1] + acc[2] * G.e2[2]);
    }
  };
  const move = (h: number) => {
    for (let k = 0; k < 3 * nodes; k++) x[k]! += h * v[k]!;
    for (let i = 0; i < nR; i++) {
      own[2 * i]! += h * speed[2 * i]!; own[2 * i + 1]! += h * speed[2 * i + 1]!;
      let d = Math.atan2(own[2 * i + 1]!, own[2 * i]!) - before[i]!; d -= 2 * Math.PI * Math.round(d / (2 * Math.PI));
      phase[i]! += d; before[i]! += d;
    }
  };
  const ring = new Float64Array(PHI);
  // Rings the tide has torn move as matter, the others as a pattern (MergerFlowLattice.psi).
  const settle = (t: number) => {
    const core = groupCores(p, t)[member]!, gone = p.sunk[member]!.step * DT, c = Math.min(1, Math.max(0, (t - gone) / .5));
    for (let i = 0; i < nR; i++) {
      for (let j = 0; j < PHI; j++) { const o = 3 * (i * PHI + j); ring[j] = Math.hypot(x[o]! - core[0], x[o + 1]! - core[1], x[o + 2]! - core[2]) / r0[i]!; }
      ring.sort();
      const u = Math.min(1, Math.max(0, (ring[Math.floor(.9 * (PHI - 1))]! - 1.2) / .4)), m = Math.max(material[i]!, u * u * (3 - 2 * u), c * c * (3 - 2 * c));
      psi[i]! += .5 * (m + material[i]!) * (phase[i]! - since[i]!);
      material[i] = m; since[i] = phase[i]!;
    }
  };
  if (had < 0) { settle(0); kick(0, .5 * DT); }
  for (let s = Math.max(0, had) + 1; s <= steps; s++) { move(DT); kick(s * DT, DT); if (s % EVERY === 0) settle(s * DT); if (s % KEEP === 0 && s < steps) mine.set(s, copy({ ...state, step: s })); }
  if (had !== steps) { for (const s of mine.keys()) if (s % KEEP) mine.delete(s); mine.set(steps, copy({ ...state, step: steps })); }
  move(time - steps * DT); settle(time);
  const core = groupCores(p, time)[member]!, disp = new Float32Array(3 * nodes), stretch = new Float32Array(nodes), relax = new Float32Array(nodes);
  const refR = Float64Array.from(r0, (_, i) => Math.hypot(own[2 * i]!, own[2 * i + 1]!)), gone = time - p.sunk[member]!.step * DT;
  for (let i = 0; i < nR; i++) for (let j = 0; j < PHI; j++) {
    const q = i * PHI + j, o = 3 * q, f = 2 * Math.PI * j / PHI + phase[i]!, c = Math.cos(f), s = Math.sin(f);
    let d2 = 0;
    for (let k = 0; k < 3; k++) { const at = x[o + k]! - core[k]!; disp[o + k] = at - refR[i]! * (c * G.e1[k]! + s * G.e2[k]!); d2 += at * at; }
    stretch[q] = Math.sqrt(d2) / r0[i]!;
    if (gone > 0) { const u = Math.min(1, gone * circularSpeed3D(G, r0[i]!) / (2 * Math.PI * r0[i]!)), b = Math.min(1, Math.max(0, (8 - Math.sqrt(d2) / G.rd) / 4)); relax[q] = u * u * (3 - 2 * u) * b * b * (3 - 2 * b); }
  }
  // Rings may not change places, or the radius would have two answers.
  for (let i = 1; i < nR; i++) refR[i] = Math.max(refR[i]!, refR[i - 1]! * 1.0001);
  return { gal: 0, nR, nPhi: PHI, refR, refPhase: phase, refZ: new Float64Array(nR), disp, stretch, psi, relax };
}
