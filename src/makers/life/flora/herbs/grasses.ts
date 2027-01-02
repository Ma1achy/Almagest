import * as det from '../../../../core/math/det';
import { type Mesh, type Rand, TAU, type Vector3, add, along, basis, cross, mad, mix, scale, unit } from '../kit';
import { blade } from '../leaf';
import type { Want } from './index';
import { type Mats, UP_DIRECTION, ring, stalk, tuft } from './plants';

type Metres = number;
type Span = readonly [least: Metres, most: Metres];
interface Head {
  readonly form: 'open' | 'clusters' | 'plume' | 'spike';
  readonly longM: Span; readonly wideM: Metres; readonly spikeletM: Metres; readonly spikelets: number; readonly awnM?: Metres;
  readonly colour: readonly [number, number, number];
}
interface TallGrass {
  readonly culmM: Span; readonly culms: number; readonly leafM: Span; readonly leafWideM: Metres; readonly leaves: number;
  readonly plots: readonly number[]; readonly wet: readonly [middle: number, bears: number]; readonly patchM: Metres; readonly head: Head;
}
// source: heights, blades, heads and spikelets from Kew, GrassBase (Clayton, Vorontsova, Harman and Williamson), imp00904, imp02702, imp10609, imp00367 and imp04840, and for Holcus Flora of New Zealand, Gramineae; OURS, of each range its middle half, for what stands in flower
// source: how many of the 39 plots of nutrient-rich hay meadow, for Alopecurus of the 27 of wet meadow, have each class of cover, from none over r, +, 1, 2a, 2b, 3 and 4 to 5: Willner and others (2013), Tuexenia 33, 421 to 458, table 7
// source: wet by the order of moisture F of Hill and others (1999), ECOFACT 2, where 4 is the 0.42 of this table, 5 is 0.5 and 6 is 0.58; Alopecurus by the plots, where it covers ten times as much of the wet meadow
// source: Braun-Blanquet, the middle of each of those classes of cover
const CLASS_COVER = [0, 0.001, 0.005, 0.025, 0.0875, 0.1875, 0.375, 0.625, 0.875] as const;
// source: ESTIMATE, culms and leaves to a tuft, and the colours of the heads; Scotton and others (2009), Grass and Forage Science 64, 208 to 218, count 811 culms of grasses in flower to a square metre of such a meadow, many times what stands here
export const TALL_GRASSES: Readonly<Record<string, TallGrass>> = {
  'oat-grass': { culmM: [0.82, 1.48], culms: 9, leafM: [0.17, 0.33], leafWideM: 0.007, leaves: 30, plots: [2, 0, 2, 7, 8, 8, 12, 0, 0], wet: [0.5, 0.13], patchM: 6, head: { form: 'open', longM: [0.15, 0.25], wideM: 0.045, spikeletM: 0.009, spikelets: 70, awnM: 0.012, colour: [0.46, 0.43, 0.27] } },
  cocksfoot: { culmM: [0.46, 1.09], culms: 8, leafM: [0.19, 0.36], leafWideM: 0.008, leaves: 34, plots: [0, 0, 5, 10, 11, 9, 4, 0, 0], wet: [0.5, 0.16], patchM: 4, head: { form: 'clusters', longM: [0.09, 0.23], wideM: 0.05, spikeletM: 0.007, spikelets: 90, colour: [0.34, 0.36, 0.22] } },
  'yorkshire-fog': { culmM: [0.54, 0.91], culms: 12, leafM: [0.07, 0.13], leafWideM: 0.0065, leaves: 30, plots: [25, 0, 1, 3, 6, 3, 1, 0, 0], wet: [0.58, 0.14], patchM: 4, head: { form: 'plume', longM: [0.075, 0.145], wideM: 0.022, spikeletM: 0.0046, spikelets: 150, colour: [0.50, 0.41, 0.37] } },
  'yellow-oat-grass': { culmM: [0.35, 0.65], culms: 8, leafM: [0.056, 0.10], leafWideM: 0.0035, leaves: 26, plots: [10, 0, 1, 6, 13, 3, 3, 3, 0], wet: [0.42, 0.14], patchM: 4, head: { form: 'open', longM: [0.09, 0.13], wideM: 0.021, spikeletM: 0.006, spikelets: 90, awnM: 0.007, colour: [0.56, 0.47, 0.19] } },
  'meadow-foxtail': { culmM: [0.52, 0.98], culms: 9, leafM: [0.14, 0.31], leafWideM: 0.0065, leaves: 24, plots: [3, 0, 0, 5, 7, 2, 6, 4, 0], wet: [0.64, 0.08], patchM: 7, head: { form: 'spike', longM: [0.05, 0.10], wideM: 0.004, spikeletM: 0.005, spikelets: 130, awnM: 0.008, colour: [0.38, 0.38, 0.27] } },
  'red-fescue': { culmM: [0.34, 0.71], culms: 10, leafM: [0.12, 0.31], leafWideM: 0.0009, leaves: 70, plots: [32, 0, 1, 1, 4, 0, 1, 0, 0], wet: [0.5, 0.17], patchM: 4, head: { form: 'open', longM: [0.065, 0.135], wideM: 0.016, spikeletM: 0.009, spikelets: 26, colour: [0.44, 0.33, 0.25] } },
};
const FOOT_M = 0.04;
// source: ESTIMATE, a tuft hides the ground as far as its blades lean out
const LEANS_OUT = 0.6;
// source: sites/caused.ts and sites/grown.ts, so many more are sown than stand where a kind has all it wants
const SOWN = 1.25;
export function wantOf({ leafM: [least, most], plots, wet: [middle, bears], patchM }: TallGrass): Want {
  const reachM = FOOT_M + LEANS_OUT * (least + most) / 2, covers = plots.flatMap((count, at) => Array<number>(count).fill(CLASS_COVER[at]!)), best = covers.at(-1)!;
  return { n: best / (Math.PI * (reachM * reachM)) / SOWN, wet: [middle, bears], light: [1, 0.3], T: [10, 6], patch: patchM, plots: covers.map(cover => cover / best) };
}

function spikelet(M: Mesh, R: Rand, at: Vector3, way: Vector3, side: Vector3, { spikeletM, awnM }: Head, mat: number): void {
  const tone = 0.75 + 0.4 * R.u(), hue = R.u(), colour: Vector3 = [tone * (0.95 + 0.25 * hue), tone * (1 - 0.14 * hue), tone * (0.95 - 0.2 * hue)];
  for (const turn of [-0.2, 0.2]) blade(M, { shape: 'lance', L: spikeletM * (0.85 + 0.3 * R.u()), W: 0.28 * spikeletM, curl: 0.3 }, along(unit(mad(way, cross(way, side), turn)), side, at), mat, colour, 2);
  if (awnM && R.u() < 0.5) blade(M, { shape: 'linear', L: awnM, W: 0.0004, curl: 0.5 }, along(unit(mad(way, side, 0.25)), side, mad(at, way, 0.6 * spikeletM)), mat, colour, 1);
}

function head(M: Mesh, R: Rand, culm: readonly { p: Vector3; d: Vector3 }[], fromShare: number, grass: Head, mat: number, stem: number): void {
  const one = basis(culm.at(-1)!.d)[0], face = R.u() * TAU;
  const at = (t: number) => { const x = Math.min((fromShare + (1 - fromShare) * t) * (culm.length - 1), culm.length - 1.001), i = Math.floor(x); return { p: mad(culm[i]!.p, add(culm[i + 1]!.p, scale(culm[i]!.p, -1)), x - i), d: culm[i]!.d }; };
  const out = (d: Vector3, turn: number) => { const [a, b] = basis(d); return mad(scale(a, det.cos(turn)), b, det.sin(turn)); };
  const branch = (p: Vector3, way: Vector3, reachM: Metres, droop: number): Vector3 => { const tip = add(mad(p, way, reachM), [0, 0, -droop * reachM]); blade(M, { shape: 'linear', L: det.hypot(...[0, 1, 2].map(k => tip[k]! - p[k]!)), W: 0.0005 }, along(unit([tip[0] - p[0], tip[1] - p[1], tip[2] - p[2]]), one, p), stem, [1, 1, 1], 1); return tip; };
  const { form, wideM, spikelets } = grass;
  if (form === 'clusters') {
    // source: Kew, GrassBase imp02702, the panicle of Dactylis is one-sided, broken below and gathered in bundles; the lowest branches are bare up to theirs
    const bundles = 7, each = Math.ceil(spikelets / bundles);
    for (let i = 0; i < bundles; i++) {
      const t = det.pow((i / bundles), 0.8), { p, d } = at(t), way = unit(add(out(d, face + 0.5 * (R.u() - 0.5)), scale(d, 1.1))), end = branch(p, way, wideM * det.pow((1 - t), 1.3), 0.1);
      for (let k = 0; k < each; k++) { const turn = k * 2.4, side = out(way, turn), q = Math.sqrt((k + 0.5) / each); spikelet(M, R, mad(mad(end, side, 0.007 * q), way, 0.014 * (1 - q)), unit(mad(way, side, 0.7 * q)), side, grass, mat); }
    }
    return;
  }
  for (let i = 0; i < spikelets; i++) {
    const t = (i + R.u()) / spikelets, { p, d } = at(t), turn = i * 2.39996, side = out(d, turn);
    if (form === 'spike') { spikelet(M, R, mad(p, side, 0.6 * wideM), unit(mad(d, side, 0.45)), side, grass, mat); continue; }
    const taper = form === 'plume' ? det.sin(Math.PI * (0.12 + 0.86 * t)) : (1 - 0.85 * t), reachM = wideM * taper * (0.25 + 0.75 * Math.sqrt(R.u())), way = unit(mad(d, side, form === 'plume' ? 0.8 : 1.3));
    const end = form === 'open' && i % 3 === 0 ? branch(p, way, reachM, 0.25) : add(mad(p, way, reachM), [0, 0, form === 'open' ? -0.25 * reachM : 0]);
    spikelet(M, R, end, unit(add(way, [0, 0, form === 'open' ? -0.3 : 0.4])), side, grass, mat);
  }
}

export function tallGrass({ culmM, culms, leafM, leafWideM, leaves, head: of }: TallGrass, name: string) {
  return (M: Mesh, R: Rand, m: Mats, far: number): void => {
    tuft(M, R, far, { n: leaves, h: [leafM[0], leafM[1]], w: leafWideM, r: FOOT_M, lean: 0.55, curl: [0.5, 1.8], mat: m.green, dead: 0.16, deadMat: m.straw });
    const mat = m.petal('head-' + name, [of.colour[0], of.colour[1], of.colour[2]], 0.5);
    for (let i = 0; i < culms / far; i++) {
      const long = mix(culmM[0], culmM[1], R.u()), headM = mix(of.longM[0], of.longM[1], R.u()), foot = scale(ring(R.u() * TAU), FOOT_M * Math.sqrt(R.u())), ripe = R.u() < 0.45;
      const culm = stalk(M, R, foot, ring(R.u() * TAU, 1.32 + 0.2 * R.u()), long, 0.0011, ripe ? m.straw : m.pale, 0.3, 3);
      for (let leaf = 0; leaf < 2; leaf++) { const { p, d } = culm[2 + 2 * leaf]!; blade(M, { shape: 'linear', L: 0.6 * mix(leafM[0], leafM[1], R.u()), W: 0.7 * leafWideM, curl: 1.3 }, along(unit(mad(d, ring(R.u() * TAU), 0.7)), UP_DIRECTION, p), ripe ? m.straw : m.green, [1, 1, 1], 4); }
      head(M, R, culm, 1 - headM / long, of, mat, ripe ? m.straw : m.pale);
    }
  };
}
