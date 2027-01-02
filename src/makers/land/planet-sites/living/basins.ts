import { NEIGHBOURS_PER_NODE, netOf, basinAt, isShutAt, readAt, type Net } from './net';
import { smoothAt } from './crust';

type Nodes = Pick<Net, 'same'> & { near(i: number): Iterable<number> };
type PackedNodes = Pick<Net, 'same' | 'beside'>;
export interface Basins {
  shut: Uint8Array;
  at: Uint16Array; readonly drains: Uint8Array; readonly lift: Float32Array;
  level: number[]; salt: boolean[];
  low: number[][];
  full: boolean[];
}
// source: oceanic crust thickness limit (12 km) and inland sea share threshold (OLD-port-rock/basins.ts)
// source: OURS, no lake stands over the pass that it runs out by; one whose pass lies at the sea's own level stands a hand over it, for a level under nought means no water
const LEAST_LEVEL_M = 0.5;
const THIN = 12, SEA_SHARE = .003, SALT_FLAT = 6;

function pools(h: Float32Array, { same, beside }: PackedNodes, isIn: (i: number) => boolean): Uint32Array[] {
  const seen = new Uint8Array(h.length), queue = new Uint32Array(h.length), all: Uint32Array[] = [];
  let end = 0;
  for (let i = 0; i < h.length; i++) if (same[i] === i && !seen[i] && isIn(i)) {
    const start = end;
    queue[end++] = i;
    seen[i] = 1;
    for (let k = start; k < end; k++) {
      const from = NEIGHBOURS_PER_NODE * queue[k]!;
      for (let q = from; q < from + NEIGHBOURS_PER_NODE; q++) {
        const j = beside[q]!;
        if (j < 0) break;
        if (!seen[j] && isIn(j)) { seen[j] = 1; queue[end++] = j; }
      }
    }
    all.push(queue.subarray(start, end));
  }
  return all;
}

export function settle(h: Float32Array, thickKm: Float32Array, net: PackedNodes): { shut: Uint8Array; low: number[][] } {
  const n = h.length, { same } = net, shut = new Uint8Array(n);
  let count = 0;
  for (let i = 0; i < n; i++) if (same[i] === i) count++;
  const all = pools(h, net, i => h[i]! <= 0).sort((a, b) => b.length - a.length);
  const low = all.filter((l, k) => k > 0 && !(l.length > SEA_SHARE * count && l.some(i => thickKm[i]! < THIN)));
  for (const l of low) for (const i of l) shut[i] = 1;
  for (let i = 0; i < n; i++) shut[i] = shut[same[i]!]!;
  return { shut, low: low.map(pool => Array.from(pool)) };
}

const DRY_M = 150, RINGS = 2;
export function raised(h: Float32Array, low: readonly number[][], fill: Float32Array, shut: Uint8Array, { same, beside }: PackedNodes): Float32Array {
  const lift = new Float32Array(h.length), owned = new Uint8Array(h.length), inside = new Uint32Array(h.length);
  const isSea = (i: number) => h[i]! <= 0 && !shut[i];
  const rims = Float32Array.from(low, pool => pool.reduce((least, i) => Math.min(least, fill[i]!), Infinity));
  const bySpill = Uint32Array.from(low, (_, i) => i).sort((a, b) => rims[b]! - rims[a]!);
  const all = new Uint32Array(h.length);
  for (const basin of bySpill) {
    const pool = low[basin]!, rim = rims[basin]!;
    if (owned[pool[0]!]) continue;
    const mark = basin + 1;
    all.set(pool);
    let count = pool.length;
    for (const i of pool) inside[i] = mark;
    for (let k = 0; k < count; k++) {
      const from = NEIGHBOURS_PER_NODE * all[k]!;
      for (let q = from; q < from + NEIGHBOURS_PER_NODE; q++) {
        const j = beside[q]!;
        if (j < 0) break;
        if (inside[j] !== mark && !isSea(j) && !owned[j] && h[j]! < rim) {
          inside[j] = mark;
          all[count++] = j;
        }
      }
    }
    const floorCount = count;
    let floor = Infinity;
    for (let k = 0; k < floorCount; k++) floor = Math.min(floor, h[all[k]!]!);
    for (let ring = 0, start = 0; ring < RINGS; ring++) {
      const end = count;
      for (let k = start; k < end; k++) {
        const from = NEIGHBOURS_PER_NODE * all[k]!;
        for (let q = from; q < from + NEIGHBOURS_PER_NODE; q++) {
          const j = beside[q]!;
          if (j < 0) break;
          if (inside[j] !== mark && !isSea(j) && !owned[j]) {
            inside[j] = mark;
            all[count++] = j;
          }
        }
      }
      start = end;
    }
    for (let k = 0; k < count; k++) {
      const i = all[k]!, x = h[i]!;
      if (x < DRY_M) lift[i] = Math.max(SALT_FLAT + (Math.max(x, floor) - floor) / (DRY_M - floor) * (DRY_M - SALT_FLAT) - x, 0);
    }
    for (let k = 0; k < floorCount; k++) owned[all[k]!] = 1;
  }
  for (let i = 0; i < lift.length; i++) lift[i] = lift[same[i]!]!;
  return lift;
}

export function basinsOf(h: Float32Array, { shut: shutAt, h: crustM }: { readonly shut: Uint8Array; readonly h: Float32Array }, n: number, lift: Float32Array | undefined, net: Net): Basins {
  const { same } = net, shut = new Uint8Array(h.length), own = new Float32Array(h.length);
  const open: number[] = [], waits = new Uint8Array(h.length);
  for (let i = 0; i < h.length; i++) if (same[i] === i && h[i]! <= 0) {
    const isShut = isShutAt(shutAt, crustM, n, net.dir(i));
    waits[i] = Number(isShut === undefined);
    shut[i] = Number(isShut !== false);
    if (isShut === false) open.push(i);
  }
  // source: OURS, low ground that the crust says nothing of belongs to the sea that it touches
  for (const i of open) for (const j of net.near(i)) if (waits[j]) { waits[j] = shut[j] = 0; open.push(j); }
  if (lift) for (let i = 0; i < h.length; i++) own[i] = same[i] === i ? Math.max(0, smoothAt(lift, n, net.dir(i), readAt)) : 0;
  for (let i = 0; i < h.length; i++) { shut[i] = shut[same[i]!]!; own[i] = own[same[i]!]!; }
  return { shut, at: new Uint16Array(h.length), drains: new Uint8Array(h.length), lift: own, level: [-1], salt: [false], full: [false], low: pools(h, net, i => !!shut[i]).map(pool => Array.from(pool)) };
}

export function settledLift(lift: Float32Array, h: Float32Array, n: number, { at, drains, full, level }: Basins, { side }: Net): Float32Array {
  const net = netOf(n);
  return lift.map((x, i) => {
    const id = x && basinAt({ at, drains }, side, net.dir(i));
    return id && full[id] && h[i]! < level[id]! ? 0 : x;
  });
}

export interface Ways { h: Float32Array; ground(i: number): number; fill: Float32Array; spill: Float32Array; to: Int32Array; flow: Float64Array; order: ArrayLike<number> & Iterable<number>; needs(i: number): number; runs: Float64Array; keeps: Float64Array; sea(i: number): boolean; step(i: number): number }
export function balance(b: Basins, { same, near }: Nodes, w: Ways): Uint8Array {
  const { h, fill, spill, to, flow } = w, n = h.length, wet = new Uint8Array(n), least = (l: number[]) => l.reduce((a, i) => fill[i]! < fill[a]! ? i : a, l[0]!), brim = (l: number[]) => l.reduce((a, i) => Math.min(a, spill[i]!), Infinity), owner = new Uint16Array(n);
  for (const low of [...b.low].sort((x, y) => brim(y) - brim(x))) {
    const first = least(low), S = brim(low); if (owner[first]) continue;
    const id = b.level.length, D = [...low], inD = new Set(D); for (let k = 0; k < D.length; k++) for (const j of near(D[k]!)) if (!inD.has(j) && !w.sea(j) && !owner[j] && h[j]! < S) { inD.add(j); D.push(j); }
    const way: number[] = [first]; while (inD.has(way[way.length - 1]!) && way.length < n) { const j = to[way[way.length - 1]!]!; if (j < 0) break; way.push(j); }
    const rim = way[way.length - 1]!, comes = flow[way[Math.max(way.length - 2, 0)]!]!, takes = D.reduce((a, i) => a + w.needs(i), 0), over = takes <= comes && !inD.has(rim); let level = -1; for (const i of D) owner[i] = id;
    if (over) { level = Math.max(Math.min(S, 12 + .1 * S), LEAST_LEVEL_M); for (const i of D) if (h[i]! < level) wet[i] = 1; }
    else {
      const bedM = (i: number) => h[i]! + b.lift[i]!;
      const down = [...D].sort((a, b) => bedM(a) - bedM(b));
      let used = 0, k = 0;
      while (k < down.length && used + w.needs(down[k]!) <= comes) used += w.needs(down[k++]!);
      if (k > 1) {
        // source: ESTIMATE, the last submerged node lies at most half a metre beneath the surface, bounded by the next dry bed.
        const shoreM = k < down.length ? bedM(down[k]!) : Infinity;
        level = Math.min(bedM(down[k - 1]!) + 0.5, shoreM);
        for (const i of down) if (bedM(i) < level) wet[i] = 1;
      }
      for (let i = to[rim]! < 0 ? -1 : rim, q = 0; i >= 0 && q < n; i = to[i]!, q++) flow[i] = Math.max(flow[i]! - comes, 0);
    }
    b.level.push(level); b.salt.push(!over); b.full.push(over);
    for (const i of D) { b.at[i] = id; for (const j of near(i)) if (!owner[j] && !w.sea(j) && h[j]! >= level) b.at[j] = id; }
    const last = over ? way.reduce((a, i, k) => wet[i] ? k : a, 0) : -1, out = new Set(over ? way.slice(last + 1) : []), seeds = D.filter(i => wet[i]); if (!seeds.length) seeds.push(D.reduce((a, i) => h[i]! < h[a]! ? i : a, D[0]!));
    const up = (i: number) => w.ground(i) + (over ? 0 : b.lift[i]!), done = new Set(seeds), rows: number[] = []; for (const i of seeds) { fill[i] = Math.max(level, up(i)); to[i] = over ? way[last + 1] ?? rim : -1; rows.push(i); }
    while (rows.length) { let m = 0; for (let k = 1; k < rows.length; k++) if (fill[rows[k]!]! < fill[rows[m]!]!) m = k; const i = rows[m]!; rows[m] = rows[rows.length - 1]!; rows.pop(); for (const j of near(i)) if (inD.has(j) && !done.has(j) && !out.has(j)) { done.add(j); to[j] = i; fill[j] = Math.max(up(j), fill[i]! + w.step(j)); rows.push(j); } }
    if (over) { wet[way[last]!] = 2; let z = level; for (let i = way[last + 1] ?? rim, q = 0; i >= 0 && !w.sea(i) && q < n; i = to[i]!, q++) { if (fill[i]! <= z && !out.has(i)) break; fill[i] = z = Math.max(z - .4, .5); } }
  }
  if (b.level.length > 1) {
    flow.fill(0);
    const waits = new Int32Array(n), ready: number[] = []; for (const i of w.order) { if (to[i]! >= 0) waits[to[i]!]!++; } for (const i of w.order) if (!waits[i]) ready.push(i);
    while (ready.length) { const i = ready.pop()!, j = to[i]!; flow[i]! += w.runs[i]!; if (j < 0) continue; flow[j]! += flow[i]! * w.keeps[i]!; if (!--waits[j]! && !w.sea(j)) ready.push(j); }
  }
  for (let i = 0; i < n; i++) { const id = b.at[i]!; if (id) for (const j of near(i)) if (!b.at[j] && (w.sea(j) || h[j]! < b.level[id]!)) b.drains[j] = 1; }
  for (let i = 0; i < n; i++) { const s = same[i]!; b.at[i] = b.at[s]!; b.drains[i] = b.drains[s]!; }
  return wet;
}
