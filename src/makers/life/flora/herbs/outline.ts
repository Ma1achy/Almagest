import { Mesh, type Vector3, cross, dot, len, mad, sub, unit } from '../kit';

interface Leaf { corners: number[]; mat: number; areaM2: number }

function leavesOf(m: Mesh): Leaf[] {
  const up = Int32Array.from({ length: m.nv }, (_, i) => i), places = new Map<string, number>();
  const root = (i: number): number => { while (up[i] !== i) i = up[i] = up[up[i]!]!; return i; };
  const same = (i: number, mat: number) => { const key = `${mat},${m.at(i).map(x => Math.round(x * 2e4)).join()}`, had = places.get(key); if (had === undefined) places.set(key, i); else up[root(i)] = root(had); };
  for (let t = 0; t < m.nt; t++) { const [a, b, c] = [0, 1, 2].map(k => m.f.a[3 * t + k]!) as [number, number, number]; for (const v of [a, b, c]) same(v, m.m[t]!); up[root(b)] = root(a); up[root(c)] = root(a); }
  const found = new Map<number, Leaf>();
  for (let t = 0; t < m.nt; t++) {
    const [a, b, c] = [0, 1, 2].map(k => m.f.a[3 * t + k]!) as [number, number, number], key = root(a);
    let leaf = found.get(key);
    if (!leaf) found.set(key, leaf = { corners: [], mat: m.m[t]!, areaM2: 0 });
    leaf.corners.push(a, b, c);
    leaf.areaM2 += len(cross(sub(m.at(b), m.at(a)), sub(m.at(c), m.at(a)))) / 2;
  }
  return [...found.values()].filter(l => l.areaM2 > 0);
}

const farthest = (all: readonly number[], of: (i: number) => number) => all.reduce((best, i) => of(i) > of(best) ? i : best, all[0]!);

// source: OURS, a leaf by five of its own points: its two ends, the two that stand out most beside the line between them, and the one nearest its middle
export function outlined(m: Mesh, most: number): Mesh {
  const leaves = leavesOf(m).sort((a, b) => b.areaM2 - a.areaM2), kept = leaves.slice(0, Math.max(1, Math.floor(most / 4))), out = new Mesh();
  const shares = new Map<number, { all: number; kept: number }>();
  leaves.forEach((l, i) => { const s = shares.get(l.mat) ?? { all: 0, kept: 0 }; s.all += l.areaM2; if (i < kept.length) s.kept += l.areaM2; shares.set(l.mat, s); });
  for (const { corners, mat } of kept) {
    const all = [...new Set(corners)], away = (from: number) => (i: number) => len(sub(m.at(i), m.at(from))), one = farthest(all, away(all[0]!)), two = farthest(all, away(one));
    const [foot, tip] = m.at(one)[2] < m.at(two)[2] ? [one, two] : [two, one], from = m.at(foot), line = sub(m.at(tip), from), longM = len(line), along = unit(line);
    const beside = (i: number) => { const p = sub(m.at(i), from); return mad(p, along, -dot(p, along)); };
    const left = farthest(all, i => len(beside(i)) * (dot(sub(m.at(i), from), along) > 0.15 * longM && dot(sub(m.at(i), from), along) < 0.85 * longM ? 1 : 0.5)), side = beside(left);
    const right = farthest(all, i => -dot(beside(i), side)), middle = farthest(all, i => -Math.abs(dot(sub(m.at(i), from), along) - 0.5 * longM) - len(beside(i)));
    const { all: whole, kept: held } = shares.get(mat)!, grown = Math.sqrt(whole / held), centre = m.at(middle);
    const ids = [foot, left, tip, right, middle].map(i => out.vert(mad(centre, sub(m.at(i), centre), grown) as Vector3, [m.q.a[3 * i]!, m.q.a[3 * i + 1]!, m.q.a[3 * i + 2]!], m.t.a[3 * i]!, m.t.a[3 * i + 1]!, [m.c.a[3 * i]!, m.c.a[3 * i + 1]!, m.c.a[3 * i + 2]!], m.t.a[3 * i + 2]!));
    for (let k = 0; k < 4; k++) out.tri(ids[k]!, ids[(k + 1) % 4]!, ids[4]!, mat);
  }
  return out;
}
