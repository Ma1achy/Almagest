import { Mesh, type Vector3, dot, len, scale, sub } from './kit';
import { holdingCover, patchesOf, type Patch } from './cover';

type Metres = number;
interface Station { readonly corners: number[]; readonly middle: Vector3; readonly wideM: Metres }

function stationsOf(M: Mesh, { corners }: Patch): Station[] {
  const by = new Map<number, number[]>();
  for (const c of corners) { const v = M.t.a[3 * c + 1]!, had = by.get(v); if (had) had.push(c); else by.set(v, [c]); }
  return [...by].sort(([a], [b]) => a - b).map(([, all]) => {
    const middle = [0, 1, 2].map(k => all.reduce((sum, c) => sum + M.p.a[3 * c + k]!, 0) / all.length) as Vector3;
    return { corners: all.sort((a, b) => M.t.a[3 * a]! - M.t.a[3 * b]!), middle, wideM: all.reduce((most, c) => Math.max(most, len(sub(M.at(c), middle))), 0) };
  });
}

const SPIKE = 1.9;
// source: Douglas and Peucker (1973), the points of a line that keep it within a distance, here of a blade's rib and of its half width together
function keptAlong(all: readonly Station[], offM: Metres): boolean[] {
  // source: OURS, a leaf that is narrow at both ends keeps the place where it is widest, or a small petal would be a line from its foot to its tip
  const last = all.length - 1, widest = all.reduce((best, { wideM }, i) => wideM > 1.05 * all[best]!.wideM ? i : best, 0), slim = all[widest]!.wideM > 2 * Math.max(all[0]!.wideM, all[last]!.wideM), kept = all.map((_, i) => i === 0 || i === last || slim && i === widest), open: [number, number][] = slim ? [[0, widest], [widest, last]] : [[0, last]];
  for (let part = open.pop(); part; part = open.pop()) {
    const [from, to] = part, a = all[from]!, b = all[to]!, line = sub(b.middle, a.middle), square = dot(line, line);
    let most = offM, at = -1;
    for (let i = from + 1; i < to; i++) {
      const p = sub(all[i]!.middle, a.middle), t = square > 0 ? Math.min(1, Math.max(0, dot(p, line) / square)) : 0;
      const off = len(sub(p, scale(line, t))) + Math.abs(all[i]!.wideM - a.wideM - t * (b.wideM - a.wideM));
      if (off > most) { most = off; at = i; }
    }
    if (at >= 0) { kept[at] = true; open.push([from, at], [at, to]); }
  }
  // source: OURS, the two ends of a slim leaf are single triangles, and one twice as long as its neighbour is a spike, so the longer part has a station at its middle too
  const far = (a: number, b: number) => len(sub(all[a]!.middle, all[b]!.middle));
  for (let again = slim; again;) {
    const here = kept.flatMap((one, i) => one ? [i] : []);
    again = false;
    for (let k = 0; k + 1 < here.length && !again; k++) {
      const [a, b] = [here[k]!, here[k + 1]!], beside = Math.max(k ? far(here[k - 1]!, a) : 0, k + 2 < here.length ? far(b, here[k + 2]!) : 0);
      if (b - a > 1 && far(a, b) > SPIKE * beside) { kept[Array.from({ length: b - a - 1 }, (_, i) => a + 1 + i).reduce((best, i) => Math.abs(far(a, i) - far(i, b)) < Math.abs(far(a, best) - far(best, b)) ? i : best)] = true; again = true; }
    }
  }
  return kept;
}

const nearest = (M: Mesh, corner: number, at: Vector3, station: Station): number => {
  const turned = (c: number, middle: Vector3): Vector3 => { const d = sub(M.at(c), middle), l = len(d) || 1; return [d[0] / l, d[1] / l, d[2] / l]; }, way = turned(corner, at), u = M.t.a[3 * corner]!;
  let best = station.corners[0]!, least = Infinity;
  for (const c of station.corners) { const off = len(sub(turned(c, station.middle), way)) + 0.01 * Math.abs(M.t.a[3 * c]! - u); if (off < least) { least = off; best = c; } }
  return best;
};

function keptAcross(M: Mesh, { corners, middle, wideM }: Station, offM: Metres): number[] {
  const closed = corners.length > 3 && len(sub(M.at(corners[0]!), M.at(corners.at(-1)!))) < 0.1 * wideM;
  if (closed) return wideM < 2 * offM && corners.length > 4 ? [0, Math.floor((corners.length - 1) / 3), Math.floor(2 * (corners.length - 1) / 3), corners.length - 1].map(i => corners[i]!) : corners;
  const a = M.at(corners[0]!), b = M.at(corners.at(-1)!), chord = sub(b, a), square = dot(chord, chord);
  const off = corners.reduce((most, c) => { const p = sub(M.at(c), a), t = square > 0 ? dot(p, chord) / square : 0; return Math.max(most, len(sub(p, scale(chord, t)))); }, 0);
  return corners.length > 2 && off < offM && len(sub(middle, a)) > 0 ? [corners[0]!, corners.at(-1)!] : corners;
}

// source: Cauchy, a closed outline shows in the mean its length over pi as its width: one of fewer corners is drawn as much larger as its outline is shorter
function rounder(M: Mesh, { corners, middle }: Station, kept: readonly number[]): void {
  if (kept.length < 4) return;
  const round = (all: readonly number[]) => all.reduce((sum, c, i) => i ? sum + len(sub(M.at(c), M.at(all[i - 1]!))) : 0, 0), wider = round(corners) / Math.max(1e-12, round(kept));
  for (const c of kept) for (let k = 0; k < 3; k++) M.p.a[3 * c + k] = middle[k]! + wider * (M.p.a[3 * c + k]! - middle[k]!);
}

// source: OURS, every leaf, petal and stalk stays, with no more points along and across it than keep its outline within a distance
export function simpler(full: Mesh, offM: Metres): Mesh {
  if (!(offM > 0)) return full;
  const M = new Mesh();
  M.add(full, [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0]);
  const goes = Int32Array.from({ length: M.nv }, (_, i) => i);
  for (const patches of patchesOf(M).values()) for (const patch of patches) {
    if (!patch.drawnOut) continue;
    const all = stationsOf(M, patch), along = keptAlong(all, offM), kept = all.flatMap((_, i) => along[i] ? [i] : []);
    for (const i of kept) { const across = keptAcross(M, all[i]!, offM); if (across.length < all[i]!.corners.length) { rounder(M, all[i]!, across); const some = { ...all[i]!, corners: across }; for (const c of all[i]!.corners) if (!across.includes(c)) goes[c] = nearest(M, c, all[i]!.middle, some); } }
    all.forEach((station, i) => {
      if (along[i]) return;
      const to = all[kept.reduce((best, k) => len(sub(all[k]!.middle, station.middle)) < len(sub(all[best]!.middle, station.middle)) ? k : best, kept[0]!)]!;
      for (const c of station.corners) goes[c] = nearest(M, c, station.middle, to);
    });
  }
  const end = (c: number): number => { while (goes[c] !== c) c = goes[c]!; return c; }, out = new Mesh(), ids = new Map<number, number>();
  const put = (c: number) => { let id = ids.get(c); if (id === undefined) { const at = (a: ArrayLike<number>) => [a[3 * c]!, a[3 * c + 1]!, a[3 * c + 2]!] as Vector3; ids.set(c, id = out.vert(at(M.p.a), at(M.q.a), M.t.a[3 * c]!, M.t.a[3 * c + 1]!, at(M.c.a), M.t.a[3 * c + 2]!)); } return id; };
  for (let f = 0; f < M.nt; f++) {
    const [a, b, c] = [0, 1, 2].map(k => end(M.f.a[3 * f + k]!)) as [number, number, number];
    if (a !== b && b !== c && a !== c) out.tri(put(a), put(b), put(c), M.m[f]!);
  }
  return holdingCover(out, full);
}
