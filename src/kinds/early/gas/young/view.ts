/**
 * Close views of early galaxies (cloud/early-universe scenes.py, _close and _ages): a record, an eye and an exposure each. The records are those the old program found in its own census
 * (young.json, tools/early/young-numbers.py); a record of any other galaxy goes the same way (young.ts, setUp).
 */
import PAIR from '../pair.json';
import OLD from './stars.json';
import { HOME } from '../../web/flight';
import { clusters, fields, setUp, type Afar, type Young, type YoungRecord } from './stars';

type Triple = [number, number, number];
/** Degrees from the pole and round it; `width`: kpc across the picture, absent: 10.5 lengths of the disc. */
export interface Close { label: string; words: string; g: YoungRecord; incl: number; az: number; width?: number; exposure: number; behind: number[][] }
export const YOUNG = OLD as unknown as Readonly<Record<YoungName, Close>>;
export type YoungName = keyof typeof OLD;
/** Those, and the galaxy the flight outward leaves (flight.ts). */
export type CloseName = YoungName | 'home' | `${'eye' | 'camera'} ${PairZ}`;
/** Redshifts of the row by eye and by camera (scenes.py, _eye): the same galaxy seen from here, with the bands of the eye, and with bands that follow its redshift; one exposure for both. */
export type PairZ = keyof typeof PAIR;
export const PAIRS = Object.keys(PAIR).map(Number).sort((a, b) => a - b);
const pairOf = (name: CloseName): { afar: Afar | undefined; close: Close } | null => { const [how, z] = name.split(' ') as ['eye' | 'camera', PairZ | undefined]; if (!z) return null; const p = PAIR[z], g = p.g as YoungRecord; return { afar: how === 'eye' ? { z: g.z, neutral: p.neutral } : undefined, close: { label: '', words: '', g, incl: 40, az: 20, width: 10.5 * g.re / 1.68 * SHAPE, exposure: p.exposure, behind: [] } }; };
export const closeOf = (name: CloseName): Close => name === 'home' ? HOME : pairOf(name)?.close ?? YOUNG[name as YoungName];
/** The ages one and the same galaxy is seen at (one_galaxy_ten_ages.png), Gyr. */
export const AGES = Object.keys(OLD).flatMap(k => k.startsWith('age-') ? [Number(k.slice(4))] : []).sort((a, b) => a - b);
/** Those that stand by themselves in the list. */
export const CLOSE = Object.fromEntries(Object.entries(YOUNG).filter(([k]) => !k.startsWith('age-'))) as Readonly<Record<string, Close>>;
/** The close view an observation asks for: one of the list, or the one galaxy at the age nearest to the one asked for. */
export function youngOf(o: { web?: unknown; webAge?: number; webMoment?: number; webRedshift?: number }): CloseName | null { if (o.web === 'by-eye' || o.web === 'by-camera') { const z = o.webRedshift ?? 1.6; return `${o.web === 'by-eye' ? 'eye' : 'camera'} ${PAIRS.reduce((a, b) => Math.abs(b - z) < Math.abs(a - z) ? b : a)}` as CloseName; } if (o.web === 'flight') return (o.webMoment ?? 0) < 0 ? 'home' : null; if (o.web === 'one-galaxy') { const t = o.webAge ?? 13.7; return `age-${AGES.reduce((a, b) => Math.abs(b - t) < Math.abs(a - t) ? b : a)}` as YoungName; } return typeof o.web === 'string' && Object.hasOwn(CLOSE, o.web) ? o.web as YoungName : null; }
const FOV = 26 * Math.PI / 180, SHAPE = 16 / 9, STEPS = 170;
/** Floats of struct Young of young.wgsl, and where the first row made now is told. */
export const YOUNG_FLOATS = 4 * 67, YOUNG_ROW = 56;
/** What the page needs of one view: all floats of the march but the picture's own size and row; and the points of light, as shares of the picture 16 by 9: star clusters and the nucleus, dimmed by the dust before them. */
export interface CloseMade { row: Float32Array<ArrayBuffer>; points: Float32Array<ArrayBuffer> }
export function camera(c: Close, Rd: number) {
  const i = c.incl * Math.PI / 180, a = c.az * Math.PI / 180, tan = Math.tan(FOV / 2), dist = (c.width ?? 10.5 * Rd) / 2 / (tan * SHAPE), out: Triple = [Math.sin(i) * Math.cos(a), Math.sin(i) * Math.sin(a), Math.cos(i)], ahead = out.map(v => -v) as Triple, l = Math.hypot(ahead[1], ahead[0]), right: Triple = [ahead[1] / l, -ahead[0] / l, 0];
  const up: Triple = [right[1] * ahead[2] - right[2] * ahead[1], right[2] * ahead[0] - right[0] * ahead[2], right[0] * ahead[1] - right[1] * ahead[0]]; return { eye: out.map(v => v * dist) as Triple, right, up, ahead, tan, dist };
}
/** Optical depth of the dust between a place and the eye. */
export function depthTo(pt: readonly number[], eye: Triple, s: Young, zmax: number, rmax: number): number {
  const d = [0, 1, 2].map(a => eye[a]! - pt[a]!), L0 = Math.hypot(...d), w = d.map(v => v / L0), L = Math.min(L0, 2 * rmax, zmax * 2 / Math.max(Math.abs(w[2]!), .05)), o = new Float64Array(5); let sum = 0;
  for (let j = 0; j < 70; j++) { const f = (j + .5) / 70, t = L * f * f; fields(pt[0]! + w[0]! * t, pt[1]! + w[1]! * t, pt[2]! + w[2]! * t, s.p, s.c, 5, s.seed, o); sum += o[3]! * 2 * f * L / 70; }
  return sum / s.nrm[3]! * s.kap[1];
}
export function closeUp(name: CloseName): CloseMade {
  const c = closeOf(name), s = setUp(c.g, 96, pairOf(name)?.afar), { eye, right, up, ahead, tan } = camera(c, s.Rd), Rd = s.Rd, p = s.p, rmax = 6 * Rd, zmax = Math.max(Math.min(6 * p[1]!, 2.4), 2.5 * p[6]! + .6) * Rd, X = c.exposure, E = s.E.map((e, i) => [...e.map(v => v * X), 1 / s.nrm[i === 3 ? 4 : i]!]);
  const row = Float32Array.from([...eye, STEPS, ...right, 0, ...up, 0, ...ahead, tan, ...E.flat(), ...s.kap, 1 / s.nrm[3]!, ...s.J0.map(v => v * X), rmax, p[0]!, p[1]!, p[2]!, p[3]!, p[4]!, p[5]!, p[6]!, p[7]!, p[8]!, p[9]!, p[10]!, p[11]!, p[12]!, zmax, .42 * Rd, s.seed, 0, 0, 0, 0, ...s.c.flatMap(q => [...q, 0, 0])]);
  // Light over the area of a pixel of the old picture, 900 high.
  const points = [...clusters(c.g, s), [0, 0, 0, -1]].flatMap(q => { const d = [0, 1, 2].map(a => q[a]! - eye[a]!), on = (v: Triple) => d[0]! * v[0] + d[1]! * v[1] + d[2]! * v[2], z = on(ahead), tau = depthTo(q, eye, s, zmax, rmax), area = (2 * z * tan / 900) ** 2, core = q[3]! < 0; return [(on(right) / z / (tan * SHAPE) + 1) / 2, (1 - on(up) / z / tan) / 2, ...[0, 1, 2].map(a => (core ? s.nuc[a]! : q[3]! * s.stars[a]!) * Math.exp(-tau * s.kap[a]! / s.kap[1]) / area * X)]; });
  return { row, points: Float32Array.from(points) };
}
/** The march's floats for a picture w by h whose rows are made from `first` on. A narrower one shows as much from side to side. */
export function youngRow(base: Float32Array, w: number, h: number, first: number): Float32Array<ArrayBuffer> { const f = Float32Array.from(base); f[7] = w; f[11] = h; f[15] = base[15]! * SHAPE * h / w; f[YOUNG_ROW] = first; return f; }
