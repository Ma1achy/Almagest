/** The views of the web in plain numbers: the camera of web_z0.png (scenes.py _web) and the line of the flight outward (flight.py), and what the observation asks of them. */
import { chiAt, zAtChi } from '../universe/cosmology';
import type { Vec3 } from '../universe/interface';
import { BLOCK } from './view-blocks';
import type { LitName } from './first-gas-view';
import type { YoungName } from './young-view';

export interface WebObs {
  /** The web over the picture: from the place of the old pictures, from where the scene is, along the line outward, gas lit from inside (first-gas-view.ts), or one early galaxy from near by (young-view.ts). */ web?: 'picture' | 'here' | 'flight' | 'one-galaxy' | LitName | YoungName;
  /** Redshift at which everything stands, for 'picture' and 'here'. */ webRedshift?: number;
  /** cMpc gone along the line of the flight, with the clock stopped. */ webGone?: number;
  /** For 'one-galaxy': its age, Gyr after the start; the nearest of ten is shown. */ webAge?: number;
  /** How many times too large the galaxies are drawn. */ webGrow?: number;
}
export const WEB_KEYS = ['web', 'webRedshift', 'webGone', 'webAge', 'webGrow'] as const satisfies readonly (keyof WebObs)[];
type Row = [number, number, number];
export interface WebView {
  seed: number; /** Mpc in the universe's axes. */ eye: Row; /** Right, up, ahead. */ rows: [Row, Row, Row]; /** Half the picture's width at distance one. */ tan: number;
  near: number; far: number; fade: number; soft: number; sub: number; refine: 1 | 2; knots: boolean;
  /** Redshift of a block. */ redshift(cell: Vec3): number;
  /** Mean matter along a line, and the picture's law. */ mean: number; boost: number; lift: number; floor: number; exposure: number; /** 0 to 1. */ melt: number; grow: number; unit: number;
  people: { seed: number; z: number; at: Row; radius: number }[];
}
const cross = (a: Row, b: Row): Row => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]], unit = (a: Row): Row => { const l = Math.hypot(...a); return [a[0] / l, a[1] / l, a[2] / l]; };
/** web_view.py look: rows right, up, ahead. */
export function look(eye: Row, at: Row, up: Row = [0, 0, 1]): [Row, Row, Row] { const f = unit([at[0] - eye[0], at[1] - eye[1], at[2] - eye[2]]), r = unit(cross(f, up)); return [r, cross(r, f), f]; }
const between = (x: number, xs: readonly number[], ys: readonly number[]) => { if (x <= xs[0]!) return ys[0]!; let i = 0; while (i < xs.length - 2 && x > xs[i + 1]!) i++; return ys[i]! + (ys[i + 1]! - ys[i]!) * Math.min(1, (x - xs[i]!) / (xs[i + 1]! - xs[i]!)); };
/** Contrast of the gas in the old pictures: true to z = 3, twice at 6, three times at 12. */
export const boostAt = (z: number): number => between(z, [3, 6, 12], [1, 2, 3]);
/** The same along the flight. */
export const flightBoost = (z: number): number => between(z, [0, 4, 7, 11, 14], [1, 1, 1.6, 2.6, 3]);
export const PICTURE = { eye: [8, 52, 33] as Row, at: [60, 52, 31] as Row, tan: Math.tan(33 * Math.PI / 180) } as const;

// --- the flight ------------------------------------------------------------------------------------------------
/** Redshift, Mpc a frame while there, frames there; in between the speed rises and falls. */
export const STOPS = [[.004, .55, 110], [.5, 1.1, 80], [2, 1.1, 90], [4, 1, 70], [7, .8, 80], [11, .8, 70]] as const;
const CROSS = 46;
/** Distance of the camera at every frame, and how many of them are lit by galaxies; the rest go in even steps of ln(1 + z) into the glow. */
export function flightWay(): { x: Float64Array; lit: number } {
  const v: number[] = [];
  STOPS.forEach(([z, s, n], i) => {
    for (let k = 0; k < n; k++) v.push(s);
    const next = STOPS[i + 1]; if (!next) return;
    const here = chiAt(z) + s * n, there = chiAt(next[0]), t = Array.from({ length: CROSS }, (_, k) => (k + .5) / CROSS), w = t.map(q => Math.sin(Math.PI * q) ** 2), base = t.map(q => s * (1 - q) + next[1] * q), sum = (a: number[]) => a.reduce((p, q) => p + q, 0), k = (there - here - sum(base)) / sum(w);
    base.forEach((b, j) => v.push(b + w[j]! * k));
  });
  const x: number[] = []; let at = chiAt(STOPS[0][0]); for (const s of v) { x.push(at); at += s; }
  const z0 = zAtChi(x[x.length - 1]! + 60), a = Math.log(1 + z0), b = Math.log(1 + 1150);
  return { x: Float64Array.from([...x, ...Array.from({ length: 190 }, (_, i) => chiAt(Math.exp(a + (b - a) * i / 189) - 1))]), lit: x.length };
}
/** Slabs of 64 Mpc along the line, each at one redshift. */
export const SLAB = 64;
const slabZ = (x: number) => zAtChi(Math.max(0, (Math.floor(x / SLAB) + .5) * SLAB));

/** `scene`: where the camera is and how it looks, rows right, down, back. */
export function webViewOf(o: WebObs, seed: number, scene: { eye: Row; rows: readonly ArrayLike<number>[]; tan: number }): WebView | null {
  if (!o.web || o.web !== 'picture' && o.web !== 'here' && o.web !== 'flight') return null;
  const grow = o.webGrow ?? 6;
  if (o.web === 'flight') {
    const x = Math.max(8, o.webGone ?? chiAt(STOPS[0][0])), eye: Row = [x, 34, 34], a = .1 * Math.sin(x / 700), z = zAtChi(x);
    const rows = look(eye, [x + 1, 34 + .06 * Math.sin(x / 90), 34 + .05 * Math.cos(x / 75)], [0, Math.sin(a), Math.cos(a)]), slabs = [0, 1].map(k => (Math.floor((x - 2) / SLAB) + k + .5) * SLAB);
    return { seed, eye, rows, tan: Math.tan(34 * Math.PI / 180), near: 2.5, far: 55, fade: 34, soft: z > 4 ? 1 : .75, sub: 1, refine: 2, knots: true, redshift: c => +slabZ((c[0] + .5) * BLOCK).toFixed(6), mean: 29, boost: flightBoost(z), lift: .36, floor: .015,
      exposure: 1.35 * between(z, [0, 1.5], [2, 1]), melt: 0, grow, unit: 1e-25, people: [{ seed, z: +zAtChi(Math.max(0, x + 25)).toFixed(4), at: [Math.round((slabs[0]! + slabs[1]!) / 2), 34, 34], radius: 80 }] };
  }
  const here = o.web === 'here', z = Math.max(0, o.webRedshift ?? 0), eye: Row = here ? scene.eye : [...PICTURE.eye] as Row, r = scene.rows;
  const rows: [Row, Row, Row] = here ? [[r[0]![0]!, r[0]![1]!, r[0]![2]!], [-r[1]![0]!, -r[1]![1]!, -r[1]![2]!], [-r[2]![0]!, -r[2]![1]!, -r[2]![2]!]] : look(eye, [...PICTURE.at] as Row);
  return { seed, eye, rows, tan: here ? scene.tan : PICTURE.tan, near: 5, far: 105, fade: 70, soft: .52, sub: 2, refine: 2, knots: true, redshift: () => z, mean: 55, boost: boostAt(z), lift: .42, floor: .02, exposure: 1.35, melt: 0, grow, unit: 1.6e-25,
    people: [{ seed, z, at: eye.map(q => Math.round(q / 8) * 8) as Row, radius: 112 }] };
}
/** What the view says of itself. */
export const webWords = (v: WebView): string => `Gas: labelled view, violet cool, amber hot${v.boost > 1 ? `, contrast raised ${+v.boost.toFixed(1)} times` : ''}. Galaxies: their own light, drawn ${v.grow} times too large.`;
