/**
 * One growth of a sea taken apart, to be set out anew in every square of a world: windows some ten metres wide, each with all that stands, sits and swims in it. Rock that runs on past a window is let down into the
 * loose floor along its edge, with what sits on it, so that every window is a mound of its own and can lie anywhere, turned anyhow.
 */
import type { Laid } from '../craft/laid/kind';
import type { LaidMesh, LaidScene } from '../craft/laid/scene';

/** Metres between the middles of windows; the width over which rock runs down at an edge; how far under the floor it ends there. */
export const PITCH = 10.4, EDGE = 2.6, UNDER = 0.7;
/** Farther than this from a middle nothing belongs to it, m. */
const FAR = 0.95 * PITCH;
/** What is higher than this over the loose floor, m, stands on rock or swims. */
const LOOSE = 0.25;

/** 0 to 1 from whole numbers, the same everywhere. */
export function luck(...n: number[]): number { let h = 0x9e3779b9; for (const v of n) { h = Math.imul(h ^ (v | 0), 0x85ebca6b); h = Math.imul(h ^ h >>> 13, 0xc2b2ae35); h ^= h >>> 16; } return (h >>> 0) / 4294967296; }

export interface Box { x: readonly [number, number]; y: readonly [number, number] }
export type Spot = readonly [number, number];
export interface Net { i0: number; j0: number; ni: number; nj: number; at: readonly Spot[] }
/** Middles of the windows over a box: a net whose knots are pushed about. */
export function netOver({ x, y }: Box): Net {
  const i0 = Math.floor(x[0] / PITCH), j0 = Math.floor(y[0] / PITCH), ni = Math.floor(x[1] / PITCH) - i0 + 1, nj = Math.floor(y[1] / PITCH) - j0 + 1, at: Spot[] = [];
  for (let j = 0; j < nj; j++) for (let i = 0; i < ni; i++) at.push([(i0 + i + 0.5 + 0.5 * (luck(i, j, 1) - 0.5)) * PITCH, (j0 + j + 0.5 + 0.5 * (luck(i, j, 2) - 0.5)) * PITCH]);
  return { i0, j0, ni, nj, at };
}
/** 0 to 1, smooth over the unit square. */
const smooth2 = (seed: number, x: number, y: number): number => { const i = Math.floor(x), j = Math.floor(y), u = x - i, v = y - j, a = u * u * (3 - 2 * u), b = v * v * (3 - 2 * v); return (luck(seed, i, j) * (1 - a) + luck(seed, i + 1, j) * a) * (1 - b) + (luck(seed, i, j + 1) * (1 - a) + luck(seed, i + 1, j + 1) * a) * b; };
/** Windows have no straight edges: a spot is asked for a little way off, m along each axis at most, in bays some three metres long. */
export const BEND = 1.3;
const bend = (x: number, y: number): Spot => [x + BEND * (2 * smooth2(3, x / 3.1, y / 3.1) - 1), y + BEND * (2 * smooth2(4, x / 3.1, y / 3.1) - 1)];
/** Its window and how far it is from that window's edge, m; -1: none. */
export function windowAt(net: Net, x0: number, y0: number): { k: number; inside: number } {
  const [x, y] = bend(x0, y0), i = Math.floor(x / PITCH) - net.i0, j = Math.floor(y / PITCH) - net.j0; let k = -1, d = Infinity, next = Infinity;
  for (let b = j - 2; b <= j + 2; b++) for (let a = i - 2; a <= i + 2; a++) { if (a < 0 || b < 0 || a >= net.ni || b >= net.nj) continue; const c = b * net.ni + a, m = net.at[c]!, l = Math.hypot(x - m[0], y - m[1]); if (l < d) { next = d; d = l; k = c; } else if (l < next) next = l; }
  return d < FAR ? { k, inside: Math.min((next - d) / 2, FAR - d) } : { k: -1, inside: 0 };
}
/** The same for one window, also from outside of it, where it is negative. */
const insideOf = (net: Net, k: number, x0: number, y0: number): number => { const [x, y] = bend(x0, y0), m = net.at[k]!, d = Math.hypot(x - m[0], y - m[1]); let next = Infinity; const a0 = k % net.ni, b0 = Math.floor(k / net.ni); for (let b = Math.max(0, b0 - 2); b <= Math.min(net.nj - 1, b0 + 2); b++) for (let a = Math.max(0, a0 - 2); a <= Math.min(net.ni - 1, a0 + 2); a++) { const c = b * net.ni + a; if (c !== k) next = Math.min(next, Math.hypot(x - net.at[c]![0], y - net.at[c]![1])); } return Math.min((next - d) / 2, FAR - d); };
/** 0 inside of a window, 1 at its edge. */
export const downAt = (inside: number): number => { const e = Math.min(Math.max(1 - inside / EDGE, 0), 1); return e * e * (3 - 2 * e); };
/** Height over the loose floor of what was `z` over it, m. */
export const letDown = (z: number, e: number): number => z - e * (Math.max(z, 0) + UNDER);

/** The rock of each window as one mesh about the window's middle, up from the loose floor; `of`: its window. */
export function heapsOf(rock: LaidScene, net: Net, high: (x: number, y: number) => number): LaidScene & { of: readonly number[] } {
  const meshes: LaidMesh[] = [], of: number[] = [], parts = new Map<number, { M: LaidMesh; tris: number[] }[]>();
  for (const M of rock.meshes) {
    const own = new Int32Array(M.corners); for (let i = 0; i < M.corners; i++) own[i] = windowAt(net, M.p[3 * i]!, M.p[3 * i + 1]!).k;
    const by = new Map<number, number[]>(); for (let t = 0; t < M.triangles; t++) for (const k of new Set([own[M.f[3 * t]!]!, own[M.f[3 * t + 1]!]!, own[M.f[3 * t + 2]!]!])) if (k >= 0) (by.get(k) ?? by.set(k, []).get(k)!).push(t);
    for (const [k, tris] of by) (parts.get(k) ?? parts.set(k, []).get(k)!).push({ M, tris });
  }
  for (const k of [...parts.keys()].sort((a, b) => a - b)) {
    const m = net.at[k]!, p: number[] = [], n: number[] = [], t: number[] = [], c: number[] = [], bent: boolean[] = [], f: number[] = [], spots = new Map<string, number>();
    for (const { M, tris } of parts.get(k)!) for (const q of tris) {
      const corner = [0, 1, 2].map(a => {
        const i = M.f[3 * q + a]!, [x, y, z] = [M.p[3 * i]!, M.p[3 * i + 1]!, M.p[3 * i + 2]!], key = `${Math.round(500 * x)},${Math.round(500 * y)},${Math.round(500 * z)}`; let at = spots.get(key);
        if (at === undefined) { const e = downAt(insideOf(net, k, x, y)); spots.set(key, at = bent.length); bent.push(e > 0.001); p.push(x - m[0], y - m[1], letDown(z - high(x, y), e)); for (let r = 0; r < 3; r++) { n.push(M.n[3 * i + r]!); t.push(M.t![3 * i + r]!); c.push(M.c![3 * i + r]!); } }
        return at;
      }) as [number, number, number];
      if (corner[0] !== corner[1] && corner[1] !== corner[2] && corner[0] !== corner[2] && corner.some(i => p[3 * i + 2]! > -0.45)) f.push(...corner);
    }
    // Nothing of it looks out of the sand.
    if (!f.length || !f.some(i => p[3 * i + 2]! > 0.05)) continue;
    // Where it was let down it faces otherwise.
    const face = new Float64Array(n.length); for (let q = 0; q < f.length; q += 3) { const [a, b, d] = [3 * f[q]!, 3 * f[q + 1]!, 3 * f[q + 2]!], u = [0, 1, 2].map(r => p[b + r]! - p[a + r]!), v = [0, 1, 2].map(r => p[d + r]! - p[a + r]!), w = [u[1]! * v[2]! - u[2]! * v[1]!, u[2]! * v[0]! - u[0]! * v[2]!, u[0]! * v[1]! - u[1]! * v[0]!]; for (const o of [a, b, d]) for (let r = 0; r < 3; r++) face[o + r]! += w[r]!; }
    // The makers' triangles may turn either way: the side that agrees with their own faces is out.
    let agree = 0; for (let i = 0; i < bent.length; i++) if (!bent[i]) agree += Math.sign(face[3 * i]! * n[3 * i]! + face[3 * i + 1]! * n[3 * i + 1]! + face[3 * i + 2]! * n[3 * i + 2]!);
    bent.forEach((b, i) => { const l = Math.hypot(face[3 * i]!, face[3 * i + 1]!, face[3 * i + 2]!) * (agree < 0 ? -1 : 1); if (b && l) for (let r = 0; r < 3; r++) n[3 * i + r] = face[3 * i + r]! / l; });
    of.push(k); meshes.push({ corners: bent.length, triangles: f.length / 3, p: Float32Array.from(p), n: Float32Array.from(n), t: Float32Array.from(t), c: Float32Array.from(c), f: Uint32Array.from(f), m: new Uint32Array(f.length / 3) });
  }
  return { meshes, materials: rock.materials, of, copies: meshes.map((_, mesh) => ({ mesh, m: [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0], tint: [1, 1, 1] })) };
}

/** A copy in a window: its shape, its middle from the window's, m, and over the loose floor, and whether it stands on loose ground itself. */
export interface Member { shape: number; copy: number; at: Spot; up: number; loose: boolean }
export interface Heap { of: readonly Member[]; lamps: readonly { lamp: number; at: Spot; up: number }[]; /** Its share of the lot. */ share: number }
/** `stood`: all shapes with the loose floor under each copy; the windows' own rock is already about their middles (`rock`: the window of a shape). The makers drew finely near their `eye`: windows close to it come more often. */
export function heapsFrom(net: Net, stood: readonly { laid: Laid; high: ArrayLike<number>; rock?: number }[], middle: (l: Laid, m: readonly number[]) => readonly number[], lamps: readonly { p: readonly number[]; high: number }[], eye: Spot, sink = true): Heap[] {
  const of = net.at.map(() => ({ of: [] as Member[], lamps: [] as { lamp: number; at: Spot; up: number }[] }));
  stood.forEach(({ laid, high, rock }, shape) => laid.copies.forEach((c, copy) => {
    const p = middle(laid, c.m); if (rock !== undefined) { of[rock]!.of.push({ shape, copy, at: [p[0]!, p[1]!], up: p[2]!, loose: false }); return; }
    const { k, inside } = windowAt(net, p[0]!, p[1]!); if (k < 0) return;
    const m = net.at[k]!, up = p[2]! - high[copy]!, half = [0, 1, 2].reduce((s, r) => s + Math.abs(c.m[8 + r]!) * laid.shape.half[r]!, 0), low = up - half, loose = low < LOOSE, e = sink && !loose ? downAt(inside) : 0;
    // What sat on the rock at an edge goes down with it; what would end in the sand is left out.
    if (e > 0.6) return;
    // What stands on the loose floor grows thinner towards an edge.
    if (sink && loose && luck(shape, copy, 9) > 1.1 - downAt(inside)) return; of[k]!.of.push({ shape, copy, at: [p[0]! - m[0], p[1]! - m[1]], up: up - e * (Math.max(low, 0) + UNDER), loose });
  }));
  lamps.forEach(({ p, high }, lamp) => { const { k } = windowAt(net, p[0]!, p[1]!); if (k >= 0) of[k]!.lamps.push({ lamp, at: [p[0]! - net.at[k]![0], p[1]! - net.at[k]![1]], up: p[2]! - high }); });
  const out = of.flatMap((h, k) => h.of.length ? [{ ...h, share: 1 / (1 + (Math.hypot(net.at[k]![0] - eye[0], net.at[k]![1] - eye[1]) / 30) ** 2) }] : []), all = out.reduce((s, h) => s + h.share, 0);
  return out.map(h => ({ ...h, share: h.share / all }));
}
/** The window that a chance of 0 to 1 falls on. */
export function heapFor(heaps: readonly Heap[], chance: number): number { let k = 0, left = chance; while (k < heaps.length - 1 && (left -= heaps[k]!.share) > 0) k++; return k; }

/** Thick and thin places, 0 to 1: smooth over some `wide` metres in space, so that it goes on over the seams between squares. */
export function patchy(seed: number, p: readonly number[], wide: number): number {
  const q = p.map(v => v / wide), i = q.map(Math.floor), f = q.map((v, k) => { const u = v - i[k]!; return u * u * (3 - 2 * u); }); let s = 0;
  for (let k = 0; k < 8; k++) { const b = [k & 1, k >> 1 & 1, k >> 2]; s += b.reduce((w, v, a) => w * (v ? f[a]! : 1 - f[a]!), 1) * luck(seed, i[0]! + b[0]!, i[1]! + b[1]!, i[2]! + b[2]!); }
  return s;
}
