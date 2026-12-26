/** The views of the web in plain numbers: the camera of web_z0.png (scenes.py _web) and the line of the flight outward (flight.py), and what the observation asks of them. */
import type { Vec3 } from '../../universe/interface';
import { deepView, type Grain } from './deep';
import { flightView, type DarkLook } from './flight';
import { between, look, type Row } from './view-blocks';
import type { LitName } from './first-gas-view';
import type { YoungName } from './young-view';

export interface WebObs {
  /** The web over the picture: from the place of the old pictures, from where the scene is, along the line outward, gas lit from inside (first-gas-view.ts), or one early galaxy from near by (young-view.ts). */ web?: 'picture' | 'here' | 'flight' | 'deep-field' | 'one-galaxy' | 'by-eye' | 'by-camera' | LitName | YoungName;
  /** Redshift at which everything stands, for 'picture' and 'here'; of the galaxy, for 'by-eye' and 'by-camera'. */ webRedshift?: number;
  /** cMpc gone along the line of the flight, with the clock stopped. */ webGone?: number;
  /** The flight as a film: seconds from its start, before 0 leaving home, after the last galaxies the dark ages and the glow. It goes before webGone. */ webMoment?: number;
  /** For 'one-galaxy': its age, Gyr after the start; the nearest of ten is shown. */ webAge?: number;
  /** How many times too large the galaxies are drawn. */ webGrow?: number;
}
export const WEB_KEYS = ['web', 'webRedshift', 'webGone', 'webMoment', 'webAge', 'webGrow'] as const satisfies readonly (keyof WebObs)[];
export interface WebView {
  seed: number; /** Mpc in the universe's axes. */ eye: Row; /** Right, up, ahead. */ rows: [Row, Row, Row]; /** Half the picture's width at distance one. */ tan: number;
  near: number; far: number; fade: number; soft: number; sub: number; refine: 1 | 2; knots: boolean;
  /** Redshift of a block. */ redshift(cell: Vec3): number;
  /** Mean matter along a line, and the picture's law. */ mean: number; boost: number; lift: number; floor: number; exposure: number; /** 0 to 1. */ melt: number; grow: number; unit: number;
  /** `from`, `to`: only those between two distances along x. */ people: { seed: number; z: number; at: Row; radius: number; from?: number; to?: number }[];
  /** Nearest a galaxy is drawn, Mpc. */ nearest: number; /** Colour strength. */ sat?: number;
  /** Matter is laid down as seen from each of these: a long exposure under way. None: no matter at all. */ eyes?: Row[];
  /** How far the eye goes while the shutter is open: galaxies become lines. */ shut?: number;
  /** Share of the light of the lit universe; the rest is the dark one's. */ share?: number; dark?: DarkLook;
  /** Light of the neighbours round home, while the flight leaves it. */ neighbours?: number;
  /** Pieces of the narrow beam of a deep field, each its own work: nearest and farthest, Mpc. */ beam?: { seed: number; from: number; to: number }[]; /** A camera's own noise and dark, over the picture. */ grain?: Grain;
}
/** Contrast of the gas in the old pictures: true to z = 3, twice at 6, three times at 12. */
export const boostAt = (z: number): number => between(z, [3, 6, 12], [1, 2, 3]);
export const PICTURE = { eye: [8, 52, 33] as Row, at: [60, 52, 31] as Row, tan: Math.tan(33 * Math.PI / 180) } as const;

/** `scene`: where the camera is and how it looks, rows right, down, back. */
export function webViewOf(o: WebObs, seed: number, scene: { eye: Row; rows: readonly ArrayLike<number>[]; tan: number }): WebView | null {
  if (o.web === 'deep-field') return deepView(seed);
  if (!o.web || o.web !== 'picture' && o.web !== 'here' && o.web !== 'flight') return null;
  const grow = o.webGrow ?? 6;
  if (o.web === 'flight') return flightView(o, seed, grow);
  const here = o.web === 'here', z = Math.max(0, o.webRedshift ?? 0), eye: Row = here ? scene.eye : [...PICTURE.eye] as Row, r = scene.rows;
  const rows: [Row, Row, Row] = here ? [[r[0]![0]!, r[0]![1]!, r[0]![2]!], [-r[1]![0]!, -r[1]![1]!, -r[1]![2]!], [-r[2]![0]!, -r[2]![1]!, -r[2]![2]!]] : look(eye, [...PICTURE.at] as Row);
  return { seed, eye, rows, tan: here ? scene.tan : PICTURE.tan, near: 5, nearest: 5, far: 105, fade: 70, soft: .52, sub: 2, refine: 2, knots: true, redshift: () => z, mean: 55, boost: boostAt(z), lift: .42, floor: .02, exposure: 1.35, melt: 0, grow, unit: 1.6e-25,
    people: [{ seed, z, at: eye.map(q => Math.round(q / 8) * 8) as Row, radius: 112 }] };
}
/** What the view says of itself. */
export const webWords = (v: WebView): string => `Gas: labelled view, violet cool, amber hot${v.boost > 1 ? `, contrast raised ${+v.boost.toFixed(1)} times` : ''}. Galaxies: their own light, drawn ${v.grow} times too large.`;
