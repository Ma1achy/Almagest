import { gridKnots, drawWhole, nebulaRows, type Knot } from '../../../nebulae/planetary/map';
import { nebulaMap, octDir, sliceVolumes, type Nebula } from '../../../../../makers/cosmos/galaxy/physics/planetary/shape';

// source: shaders/filled.wgsl neb_globules
export const GLOBULE_SIDE = 24;
const COARSE_N = 16, COARSE_M = 20, PICTURE = 24, BRIGHT = .9;
const FLOATS_A_GLOBULE = 8, CUTS = 3;

export interface FilledAsk { readonly seed: number; readonly oxygenOverHBeta?: number; readonly n: number; readonly m: number }
export interface FilledGas {
  readonly seed: number;
  readonly n: number;
  readonly m: number;
  readonly rows: number;
  readonly stamps: number;
  // source: tools/studies/planetary/pn.cpp Nebula::rOut over the radius of the catalogue
  readonly reach: number;
  readonly hot: number;
  readonly nitrogen: number;
  readonly own: Float32Array<ArrayBuffer>;
  readonly globules: { readonly count: number; readonly data: Uint32Array<ArrayBuffer> };
}

// source: tools/studies/planetary/pn.cpp main(), the hydrogen light that a tenth of the picture exceeds; here on a coarse grid
function skinOf(N: Nebula): number {
  const { light, totals } = nebulaMap(N, COARSE_N, COARSE_M), holds = sliceVolumes(COARSE_M), sky = new Float64Array(PICTURE ** 2), cell = 2 * N.rOut / PICTURE;
  for (let c = 0; c < COARSE_N ** 2; c++) {
    const d = octDir((c % COARSE_N + .5) / COARSE_N, (Math.floor(c / COARSE_N) + .5) / COARSE_N);
    for (let k = 0; k < COARSE_M; k++) {
      const r = ((k + .5) / COARSE_M) ** 1.3, at = (x: number) => Math.min(PICTURE - 1, Math.floor((x * r * .5 + .5) * PICTURE));
      sky[at(d[1]) * PICTURE + at(d[2])]! += light[4 * (k * COARSE_N ** 2 + c) + 1]! * totals[1] * holds[k]! * N.rOut ** 3 / COARSE_N ** 2 / cell ** 2;
    }
  }
  return sky.sort()[Math.floor(BRIGHT * sky.length)]!;
}

// source: tools/studies/planetary/pn.cpp shine(), of every four photons of [O III] three are at 5007
const AT_5007 = .749, ZONES = [1e-4, 10] as const, HALVINGS = 9;
// source: OURS, the light of [O III] is the catalogue's; the zone of O2+ grows or shrinks until it gives it, so that the zone of He2+ within keeps its own
export function zonesFor(N: Nebula, oxygenOverHBeta: number): Nebula {
  let [low, high] = ZONES.map(Math.log) as [number, number];
  for (let i = 0; i < HALVINGS; i++) {
    const middle = (low + high) / 2, { totals: [oxygen, hydrogen] } = nebulaMap({ ...N, uLow: Math.exp(middle) }, COARSE_N, COARSE_M);
    if (oxygen * AT_5007 / hydrogen > oxygenOverHBeta) low = middle; else high = middle;
  }
  return { ...N, uLow: Math.exp((low + high) / 2) };
}

function globuleCells(knots: readonly Knot[], reach: number, peak: number): FilledGas['globules'] {
  const n = GLOBULE_SIDE, cells: number[][] = Array.from({ length: n ** 3 }, () => []), cell = (x: number) => Math.min(n - 1, Math.max(0, Math.floor((x * .5 + .5) * n)));
  knots.forEach(({ dir, r, size, tail }, i) => {
    const from = r / reach, to = (r + tail) / reach, room = CUTS * size / reach, seen = new Set<number>(), steps = Math.ceil((to - from) * n) + 1;
    for (let s = 0; s <= steps; s++) {
      const at = dir.map(x => x * (from + (to - from) * s / steps)), low = at.map(x => cell(x - room)), high = at.map(x => cell(x + room));
      for (let z = low[2]!; z <= high[2]!; z++) for (let y = low[1]!; y <= high[1]!; y++) for (let x = low[0]!; x <= high[0]!; x++) seen.add((z * n + y) * n + x);
    }
    for (const c of seen) cells[c]!.push(i);
  });
  const listed = cells.reduce((sum, list) => sum + list.length, 0), lists = 4 * Math.ceil((n ** 3 + listed) / 4);
  const data = new Uint32Array(lists + FLOATS_A_GLOBULE * knots.length), floats = new Float32Array(data.buffer);
  let at = n ** 3;
  cells.forEach((list, c) => { data[c] = at << 10 | Math.min(list.length, 1023); for (const i of list) data[at++] = i; });
  knots.forEach((k, i) => floats.set([...k.dir.map(x => x * k.r / reach), k.size / reach, k.tail / reach, k.peak * peak * Math.max(k.r, .3) ** -1, 0, 0], lists + FLOATS_A_GLOBULE * i));
  return { count: knots.length, data };
}

export function makeFilledGas({ seed, n, m, oxygenOverHBeta }: FilledAsk): FilledGas {
  const drawn = drawWhole(seed), N = oxygenOverHBeta === undefined ? drawn.N : zonesFor(drawn.N, oxygenOverHBeta), W = { ...drawn, N }, rows = nebulaRows(W, 0, 0), stamped = gridKnots(W, n), holds = Float32Array.from(sliceVolumes(m));
  const knots = W.knots.flatMap(knot => { const left = N.rOut - knot.r - CUTS * knot.size; return left > 0 ? [{ ...knot, tail: Math.min(knot.tail, left) }] : []; }), own = new Float32Array(rows.length + stamped.length + 4 * Math.ceil(m / 4));
  own.set(rows);
  own.set(stamped, rows.length);
  own.set(holds, rows.length + stamped.length);
  return { seed: N.seed, n, m, rows: rows.length / 4, stamps: stamped.length / FLOATS_A_GLOBULE, reach: N.rOut / N.edge, hot: N.hot, nitrogen: N.nitrogen, own,
    globules: globuleCells(knots, N.rOut, knots.length ? skinOf(N) / N.rOut : 0) };
}
