// source: cloud/living-places adea8756b living-ground/scenes.ts
import * as det from '../../../../core/math/det';
import { type Vector3, mix, smooth } from '../growth/kit';
import { type Draw, type Site, type Spot, type Stem, type floor } from './place';
import type { Scene } from '../growth/kit';
import { stand } from '../forest/index';
import type { Look } from '../growth/tree';
type Metres = number;
type Degrees = number;
export interface Setup {
  site: Site;
  trees: string[];
  bushes?: string[];
  herbs: string[];
  eye: [Metres, Metres];
  high: Metres;
  to: [azDeg: Degrees, elDeg: Degrees];
  fov?: Degrees;
  reach: Metres;
  herb?: Metres;
  look?: Look;
  looks?: (s: Stem) => Look;
  stones?: number;
  litter?: number;
  soil?: Vector3;
  litterColour?: Vector3;
  grass?: Vector3 | null;
  view?: Record<string, number | number[]>;
  near?: Draw['near'];
  place?: Draw['place'];
  more?: number;
  dense?: number;
  keep?: (s: Stem) => boolean;
  extra?: (sc: Scene, stems: Stem[]) => void;
  sway?: Parameters<typeof floor>[2]['sway'];
  wind?: Draw['wind'];
  body?: Vector3;
  stems?: Stem[];
  at?: Vector3;
  stops?: number;
  open?: Metres;
  relief?: Metres;
  much?: Record<string, number>;
  young?: number;
  bushy?: number;
  clear?: Metres;
  browse?: Metres;
  blend?: boolean;
  appear?: number;
  far?: Metres;
  tint?: (x: Metres, y: Metres, p: Spot, c: Vector3) => Vector3;
}
export function clearing(site: Site, e: [number, number], r: number): [number, number] { let best = 1e9, at = e; for (let k = 0; k < 900; k++) { const a = k * 2.399963, d = Math.max(4, r * 0.8) * Math.sqrt(k), x = e[0] + d * det.cos(a), y = e[1] + d * det.sin(a); let m = 0; for (let q = 0; q < 12; q++) for (const f of [0.35, 0.7, 1]) { const X = x + r * f * det.cos(q * 0.524), Y = y + r * f * det.sin(q * 0.524), p = site.at(X, Y); m = Math.max(m, stand(site.cover * (site.land?.(X, Y) ?? 1) * smooth(0.02, 0.2, p.soil), X, Y, det.hypot(p.gx, p.gy), site.seed + 40, 1)); } if (site.water !== undefined && site.at(x, y).z <= site.water) continue; if (m < 0.10) return [x, y]; if (m < best) { best = m; at = [x, y]; } } return at; }
export const scene = (o: Setup): Setup => o;

// source: cloud/buildings 18d744f11 living-ground/scenes.ts
export function grassColour(refl: Vector3): Vector3 {
  return [mix(refl[0] * 0.72, 0.17, 0.26), mix(refl[1] * 0.72, 0.145, 0.26), mix(refl[2] * 0.72, 0.075, 0.26)];
}
