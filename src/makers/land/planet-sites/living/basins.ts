export interface Nodes { same: Int32Array; near(i: number): number[] }
export interface Basins {
  shut: Uint8Array;
  at: Uint16Array; lift: Float32Array;
  level: number[]; salt: boolean[];
  low: number[][];
}
// source: oceanic crust thickness limit (12 km) and inland sea share threshold (OLD-port-rock/basins.ts)
const THIN = 12, SEA_SHARE = .003, SALT_FLAT = 6;

export function settle(h: Float32Array, thickKm: Float32Array, { same, near }: Nodes): Basins {
  const n = h.length, seen = new Uint8Array(n), all: number[][] = [], shut = new Uint8Array(n); let count = 0;
  for (let i = 0; i < n; i++) if (same[i] === i) count++;
  for (let i = 0; i < n; i++) if (same[i] === i && !seen[i] && h[i]! <= 0) { const l = [i]; seen[i] = 1; for (let k = 0; k < l.length; k++) for (const j of near(l[k]!)) if (!seen[j] && h[j]! <= 0) { seen[j] = 1; l.push(j); } all.push(l); }
  all.sort((a, b) => b.length - a.length);
  const low = all.filter((l, k) => k > 0 && !(l.length > SEA_SHARE * count && l.some(i => thickKm[i]! < THIN)));
  for (const l of low) for (const i of l) shut[i] = 1; for (let i = 0; i < n; i++) shut[i] = shut[same[i]!]!;
  return { shut, at: new Uint16Array(n), lift: new Float32Array(n), level: [-1], salt: [false], low };
}

export interface Ways { h: Float32Array; ground(i: number): number; fill: Float32Array; /** How high water must stand to run off to the sea over the land as it is drawn. */ spill: Float32Array; to: Int32Array; flow: Float64Array; order: number[]; needs(i: number): number; runs: Float64Array; keeps: Float64Array; sea(i: number): boolean; step(i: number): number }
export function balance(b: Basins, { same, near }: Nodes, w: Ways): Uint8Array {
  const { h, fill, spill, to, flow } = w, n = h.length, wet = new Uint8Array(n), least = (l: number[]) => l.reduce((a, i) => fill[i]! < fill[a]! ? i : a, l[0]!), brim = (l: number[]) => l.reduce((a, i) => Math.min(a, spill[i]!), Infinity), owner = new Uint16Array(n);
  for (const low of [...b.low].sort((x, y) => brim(y) - brim(x))) {
    const first = least(low), S = brim(low); if (owner[first]) continue;
    const id = b.level.length, D = [...low], inD = new Set(D); for (let k = 0; k < D.length; k++) for (const j of near(D[k]!)) if (!inD.has(j) && !w.sea(j) && !owner[j] && h[j]! < S) { inD.add(j); D.push(j); }
    const way: number[] = [first]; while (inD.has(way[way.length - 1]!) && way.length < n) { const j = to[way[way.length - 1]!]!; if (j < 0) break; way.push(j); }
    const rim = way[way.length - 1]!, comes = flow[way[Math.max(way.length - 2, 0)]!]!, takes = D.reduce((a, i) => a + w.needs(i), 0), over = takes <= comes && !inD.has(rim); let level = -1; for (const i of D) owner[i] = id;
    if (over) { level = Math.max(Math.min(S, 12 + .1 * S), 10); for (const i of D) if (h[i]! < level) wet[i] = 1; }
    else {
      const down = [...D].sort((x, y) => h[x]! - h[y]!); let used = 0, k = 0; while (k < down.length && used + w.needs(down[k]!) <= comes) used += w.needs(down[k++]!);
      const floor = h[down[0]!]!, top = 150, lifted = (x: number) => x >= top ? x : SALT_FLAT + (x - floor) / (top - floor) * (top - SALT_FLAT);
      if (k > 1) { level = lifted(h[down[k - 1]!]!) + .5; for (let q = 0; q < k; q++) wet[down[q]!] = 1; }
      const edge = new Set(D); let ring = D; for (let q = 0; q < 2; q++) { const next: number[] = []; for (const i of ring) for (const j of near(i)) if (!edge.has(j) && !w.sea(j) && !owner[j]) { edge.add(j); next.push(j); } ring = next; }
      for (const i of edge) b.lift[i] = Math.max(lifted(Math.max(h[i]!, floor)) - h[i]!, 0);
      for (let i = to[rim]! < 0 ? -1 : rim, q = 0; i >= 0 && q < n; i = to[i]!, q++) flow[i] = Math.max(flow[i]! - comes, 0);
    }
    b.level.push(level); b.salt.push(!over);
    for (const i of D) { b.at[i] = id; for (const j of near(i)) if (!owner[j] && !w.sea(j) && h[j]! >= level) b.at[j] = id; }
    const last = over ? way.reduce((a, i, k) => wet[i] ? k : a, 0) : -1, out = new Set(over ? way.slice(last + 1) : []), seeds = D.filter(i => wet[i]); if (!seeds.length) seeds.push(D.reduce((a, i) => h[i]! < h[a]! ? i : a, D[0]!));
    const up = (i: number) => w.ground(i) + b.lift[i]!, done = new Set(seeds), rows: number[] = []; for (const i of seeds) { fill[i] = Math.max(level, up(i)); to[i] = over ? way[last + 1] ?? rim : -1; rows.push(i); }
    while (rows.length) { let m = 0; for (let k = 1; k < rows.length; k++) if (fill[rows[k]!]! < fill[rows[m]!]!) m = k; const i = rows[m]!; rows[m] = rows[rows.length - 1]!; rows.pop(); for (const j of near(i)) if (inD.has(j) && !done.has(j) && !out.has(j)) { done.add(j); to[j] = i; fill[j] = Math.max(up(j), fill[i]! + w.step(j)); rows.push(j); } }
    if (over) { wet[way[last]!] = 2; let z = level; for (let i = way[last + 1] ?? rim, q = 0; i >= 0 && !w.sea(i) && q < n; i = to[i]!, q++) { if (fill[i]! <= z && !out.has(i)) break; fill[i] = z = Math.max(z - .4, .5); } }
  }
  if (b.level.length > 1) {
    flow.fill(0);
    const waits = new Int32Array(n), ready: number[] = []; for (const i of w.order) { if (to[i]! >= 0) waits[to[i]!]!++; } for (const i of w.order) if (!waits[i]) ready.push(i);
    while (ready.length) { const i = ready.pop()!, j = to[i]!; flow[i]! += w.runs[i]!; if (j < 0) continue; flow[j]! += flow[i]! * w.keeps[i]!; if (!--waits[j]! && !w.sea(j)) ready.push(j); }
  }
  for (let i = 0; i < n; i++) { const s = same[i]!; b.at[i] = b.at[s]!; b.lift[i] = b.lift[s]!; }
  return wet;
}
