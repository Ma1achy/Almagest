// source: cloud/early-universe scenes.py (_web), flight.py
import type { Vec3 } from '../../../universe/interface';
import { deepView, type Grain } from '../deep';
import { flightView, type DarkLook } from './flight';
import { between, look, type Row } from '../view-blocks';
import type { LitName } from '../gas/view';
import type { YoungName } from '../gas/young/view';

export interface WebObs {
    web?: 'picture' | 'here' | 'flight' | 'deep-field' | 'one-galaxy' | 'by-eye' | 'by-camera' | LitName | YoungName;
    webRedshift?: number;
    webGone?: number;
  /** The flight as a film: seconds from its start, before 0 leaving home, after the last galaxies the dark ages and the glow. It goes before webGone. */ webMoment?: number;
  /** For 'one-galaxy': its age, Gyr after the start; the nearest of ten is shown. */ webAge?: number;
    webGrow?: number;
}
export const WEB_KEYS = ['web', 'webRedshift', 'webGone', 'webMoment', 'webAge', 'webGrow'] as const satisfies readonly (keyof WebObs)[];
export interface WebView {
  seed: number; /** Mpc in the universe's axes. */ eye: Row;   rows: [Row, Row, Row];   tan: number;
  near: number; far: number; fade: number; soft: number; sub: number; refine: 1 | 2; knots: boolean;
    redshift(cell: Vec3): number;
    mean: number; boost: number; lift: number; floor: number; exposure: number; /** 0 to 1. */ melt: number; grow: number; unit: number;
    people: { seed: number; z: number; at: Row; radius: number; from?: number; to?: number }[];
  /** Nearest a galaxy is drawn, Mpc. */ nearest: number;   sat?: number;
    eyes?: Row[];
    shut?: number;
    share?: number; dark?: DarkLook;
    neighbours?: number;
  /** Pieces of the narrow beam of a deep field, each its own work: nearest and farthest, Mpc. */ beam?: { seed: number; from: number; to: number }[];   grain?: Grain;
}
export const boostAt = (z: number): number => between(z, [3, 6, 12], [1, 2, 3]);
export const PICTURE = { eye: [8, 52, 33] as Row, at: [60, 52, 31] as Row, tan: Math.tan(33 * Math.PI / 180) } as const;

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
