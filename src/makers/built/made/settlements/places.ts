// source: cloud/settlements d2f53bc62 settlements/places.ts
import { CELL_WIDTH_M, GRID_SIDE, type Region, WIDE, noise, sat, smooth } from './land/index.ts';
import type { People } from '../../../life/alien/town-plans/people.ts';
import type { Point2 } from '../../../life/alien/town-plans/plot.ts';
import { Net } from './land/ways.ts';
export interface Place {
  id: string; at: Point2; cell: number; founded: number; worth: Record<string, number>;
  why: string; land: number; rank: number; port: boolean; bodies: Map<number, number>;
}
export function blur(a: Float32Array, r: number, n = GRID_SIDE): Float32Array {
  const S = new Float64Array((n + 1) * (n + 1)), o = new Float32Array(n * n);
  for (let y = 0; y < n; y++) {
    let s = 0; for (let x = 0; x < n; x++) { s += a[y * n + x]!; S[(y + 1) * (n + 1) + x + 1] = S[y * (n + 1) + x + 1]! + s; }
  }
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    const a0 = Math.max(0, x - r), a1 = Math.min(n, x + r + 1), b0 = Math.max(0, y - r), b1 = Math.min(n, y + r + 1);
    o[y * n + x] = (S[b1 * (n + 1) + a1]! - S[b0 * (n + 1) + a1]! - S[b1 * (n + 1) + a0]! + S[b0 * (n + 1) + a0]!) / ((a1 - a0) * (b1 - b0));
  }
  return o;
}
export interface Worth { water: number; dry: number; soil: number; level: number; shelter: number; crossing: number; harbour: number; defence: number }
const worthMap = (w: Worth): Record<string, number> => ({ ...w });
export class Sites {
  R: Region; soil: Float32Array; mean: Float32Array; boat: Float32Array; ford: Float32Array;
  constructor(R: Region) {
    this.R = R; this.soil = blur(R.soil, 24);
    const h = new Float32Array(GRID_SIDE * GRID_SIDE);
    for (let i = 0; i < GRID_SIDE * GRID_SIDE; i++) h[i] = Math.max(0, R.h[i]!);
    this.mean = blur(h, 12);
    this.ford = new Float32Array(GRID_SIDE * GRID_SIDE);
    for (const s of R.streams) if (s.size > 0) for (let i = 4; i < s.pts.length - 4; i++) {
      const p = s.pts[i]!, w = s.w[i]!, a = s.pts[i - 2]!, b = s.pts[i + 2]!;
      const l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, nx = -(b[1] - a[1]) / l, ny = (b[0] - a[0]) / l;
      let firm = 0;
      for (const q of [-1, 1]) for (const d of [60, 120]) {
        const c = R.cell(p[0] + nx * q * (d + w), p[1] + ny * q * (d + w));
        if (!R.sea[c] && R.over[c]! > 1.2 && R.over[c]! < 14) firm += 0.25;
      }
      const v = firm * smooth(4, 14, w), c = R.cell(p[0], p[1]);
      for (let y = -5; y <= 5; y++) for (let x = -5; x <= 5; x++) {
        const j = c + y * GRID_SIDE + x;
        if (j >= 0 && j < GRID_SIDE * GRID_SIDE) this.ford[j] = Math.max(this.ford[j]!, v * smooth(6.5, 2, Math.hypot(x, y)));
      }
    }
    this.boat = new Float32Array(GRID_SIDE * GRID_SIDE);
    for (let y = 6; y < GRID_SIDE - 6; y += 2) for (let x = 6; x < GRID_SIDE - 6; x += 2) {
      const i = y * GRID_SIDE + x; if (R.sea[i] || R.salt[i]! > 150 || R.h[i]! > 14 || R.slope[i]! > 0.16) continue;
      let deep = 0, sx = 0, sy = 0;
      for (let b = -6; b <= 6; b++) for (let a = -6; a <= 6; a++) {
        const j = i + b * GRID_SIDE + a; if (R.sea[j]) { deep = Math.max(deep, -R.h[j]!); sx += a; sy += b; }
      }
      const l = Math.hypot(sx, sy) || 1, [px, py] = R.at(i), open = R.open(px + sx / l * 260, py + sy / l * 260);
      const v = smooth(4.5, 0.8, open) * smooth(0.8, 5, deep) * (1 + 0.6 * smooth(300, 0, R.fresh[i]!));
      for (const q of [i, i + 1, i + GRID_SIDE, i + GRID_SIDE + 1]) this.boat[q] = v / 1.6;
    }
  }
  worth(i: number, p: People): Worth {
    const R = this.R, f = R.fresh[i]!, w = R.set.climate.wind[1] * Math.PI / 180;
    const x = i % GRID_SIDE, y = (i / GRID_SIDE) | 0;
    const up = Math.min(GRID_SIDE - 1, Math.max(0, Math.round(y + 14 * Math.sin(w)))) * GRID_SIDE
      + Math.min(GRID_SIDE - 1, Math.max(0, Math.round(x + 14 * Math.cos(w))));
    const noon = R.set.climate.latitude > 0 ? -1 : 1; void p;
    return {
      water: smooth(700, 120, f), dry: smooth(0.8, 3.2, R.over[i]!), soil: sat(this.soil[i]! * 1.35),
      level: smooth(0.16 + 0.35 * p.food.paddy, 0.05 + 0.2 * p.food.paddy, R.slope[i]!),
      shelter: sat(0.45 + (R.h[up]! - R.h[i]!) / 70 + 1.8 * R.gy[i]! * -noon * -1),
      crossing: this.ford[i]!, harbour: this.boat[i]!, defence: sat((R.h[i]! - this.mean[i]!) / 25),
    };
  }
  score(v: Worth, p: People): number {
    return v.water * v.dry * v.level
      * (0.1 + 1.0 * v.soil + 0.25 * v.shelter + 0.55 * v.crossing + (0.35 + 2 * p.food.fish) * v.harbour + 0.3 * p.share.war * v.defence);
  }
}
const WORD: Record<string, string> = {
  water: 'fresh water close by', dry: 'above the floods', soil: 'good plough land around',
  level: 'level ground to build on', shelter: 'hills keep the wind off',
  crossing: 'firm banks where the river can be crossed', harbour: 'quiet water where boats can lie',
  defence: 'high ground that sees whoever comes',
};
export const because = (w: Record<string, number>): string => {
  const o = Object.entries(w).filter(([k]) => k !== 'level' && k !== 'dry').sort((a, b) => b[1] - a[1]).slice(0, 3).filter(e => e[1] > 0.3).map(e => WORD[e[0]]!);
  return o.join('; ') || 'land nobody else worked';
};
export function settle(R: Region, net: Net, p: People, most = 90): { places: Place[]; of: Int32Array; sites: Sites } {
  const S = new Sites(R), score = new Float32Array(GRID_SIDE * GRID_SIDE);
  const own = new Int32Array(GRID_SIDE * GRID_SIDE).fill(-1), free = new Float32Array(GRID_SIDE * GRID_SIDE);
  const W: Worth[] = [], cand: number[] = [], places: Place[] = [], ha = CELL_WIDTH_M * CELL_WIDTH_M / 1e4;
  for (let i = 0; i < GRID_SIDE * GRID_SIDE; i++) free[i] = R.sea[i] ? 0 : R.soil[i]!;
  for (let y = 8; y < GRID_SIDE - 8; y++) for (let x = 8; x < GRID_SIDE - 8; x++) {
    const i = y * GRID_SIDE + x; if (R.sea[i] || R.slope[i]! > 0.16 + 0.35 * p.food.paddy) continue;
    const w = S.worth(i, p); score[i] = S.score(w, p) * (1 + 0.10 * noise(x / 9, y / 9, 1, R.set.seed));
    W[i] = w; if (score[i]! > 0.22) cand.push(i);
  }
  const walk = net.ground(0); void walk; let near = blur(free, 26); const need = 300 * p.food.land / 1.1;
  for (let k = 0; k < most; k++) {
    let b = -1, bs = 0;
    for (const i of cand) {
      if (own[i]! >= 0) continue;
      const f = near[i]! * 53 * 53 * ha, w = W[i]!;
      const v = score[i]! * (smooth(60, need * 0.9, f) + 0.5 * w.harbour * p.food.fish * 6 * smooth(20, 100, f));
      if (v > bs) { bs = v; b = i; }
    }
    if (b < 0 || bs < 0.12) break;
    const { d } = net.spread([b], { mover: 'foot', span: 25 }, 2600), cells: number[] = [];
    const x0 = b % GRID_SIDE, y0 = (b / GRID_SIDE) | 0;
    for (let y = Math.max(0, y0 - 90); y < Math.min(GRID_SIDE, y0 + 90); y++) {
      for (let x = Math.max(0, x0 - 90); x < Math.min(GRID_SIDE, x0 + 90); x++) {
        const i = y * GRID_SIDE + x; if (d[i]! < 2600 && own[i]! < 0 && !R.sea[i]) cells.push(i);
      }
    }
    cells.sort((a, c) => d[a]! - d[c]!);
    let got = 0; const id = places.length, w = W[b]!, wm = worthMap(w);
    for (const i of cells) { if (got > need && d[i]! > 500) break; own[i] = id; got += free[i]! * ha; free[i] = 0; }
    near = blur(free, 26); const port = w.harbour > 0.5;
    places.push({
      id: `place-${id + 1}`, at: R.at(b), cell: b,
      founded: Math.round(p.time.came * 0 + 420 + 620 * (k / most) ** 0.8 + 40 * noise(k, 3, 1, R.set.seed)),
      worth: wm, why: because(wm), land: got, rank: got < need * 0.45 ? 0 : 1, port, bodies: new Map(),
    });
  }
  for (let k = 0; k < 9; k++) {
    let b = -1, bs = 0.32;
    for (let i = 0; i < GRID_SIDE * GRID_SIDE; i++) {
      const v = S.boat[i]!; if (v <= bs || R.slope[i]! > 0.13 || R.salt[i]! < 25) continue;
      const pt = R.at(i); if (places.some(q => Math.hypot(q.at[0] - pt[0], q.at[1] - pt[1]) < (q.port ? 2400 : 900))) continue;
      bs = v; b = i;
    }
    if (b < 0) break;
    const w = S.worth(b, p);
    places.push({
      id: `place-${places.length + 1}`, at: R.at(b), cell: b, founded: Math.round(760 + 50 * k),
      worth: worthMap({ ...w, harbour: bs }),
      why: `quiet water where boats can lie, ${R.open(...R.at(b)).toFixed(1)} km of open water on average; too little plough land to live by`,
      land: 40, rank: 0, port: true, bodies: new Map(),
    });
    own[b] = places.length - 1;
  }
  return { places, of: own, sites: S };
}
export { WIDE };
