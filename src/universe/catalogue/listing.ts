import * as det from '../../core/math/det';
import { atLimit } from './light/found';
import { coloursOf, dimming, project, type Seen, type View } from '../sky/index';
import { magnitudeOfNmgy } from '../units';

export const GALAXY_FORMS = ['even', 'point', 'profile', 'full'] as const;
export type GalaxyForm = typeof GALAXY_FORMS[number];
export const formOf = (full: boolean, pointShare: number, profileShare: number): GalaxyForm =>
  full ? 'full' : pointShare > profileShare ? 'point' : profileShare > 0 ? 'profile' : 'even';
export interface GalaxyMark {
  key: string; xPx: number; yPx: number; distanceMpc: number; magnitudeR: number;
  form: GalaxyForm; pointShare: number; profileShare: number;
}
export interface SkyListing {
  widthPx: number; heightPx: number; meanNmgyPerArcsec2?: number[];
  marks: GalaxyMark[]; listed: number; drawn: number; even: number;
  listedNmgy: number[]; evenNmgy: number[]; areaArcsec2: number;
}

export function fieldAreaArcsec2(width: number, height: number, focal: number) {
  // source: solid angle of a centred rectangle, four right spherical triangles.
  const a = width / (2 * focal), b = height / (2 * focal);
  return 4 * det.atan(a * b / det.hypot(1, a, b)) * det.whole(648000 / Math.PI, 2);
}

export function listing(view: View, list: readonly Seen[], waves: readonly number[], full: ReadonlySet<string>,
  points: ArrayLike<number>, profiles: ReadonlyMap<string, number>, knownMagnitude: number,
  magnitudeR: ArrayLike<number>, includeMarks = true): SkyListing {
  const marks: GalaxyMark[] = [], key = waves.join(), listedNmgy = waves.map(() => 0), evenNmgy = waves.map(() => 0);
  let listed = 0, drawn = 0, even = 0;
  for (let i = 0; i < list.length; i++) {
    const s = list[i]!, isFull = full.has(s.key), pointShare = points[i] ?? 0, profileShare = profiles.get(s.key) ?? 0;
    const weight = isFull ? 1 : pointShare + profileShare;
    const missed = isFull ? 0 : Math.max(0, atLimit(magnitudeR[i]!, knownMagnitude) - weight);
    if (!includeMarks && !missed) continue;
    const p = project(view, s.at);
    if (!p || p.x < 0 || p.x >= view.width || p.y < 0 || p.y >= view.height) continue;
    const scale = dimming(p.distance, s.z), colour = coloursOf(s, waves, key);
    if (!(colour.most > 0)) continue;
    for (let c = 0; c < waves.length; c++) {
      const flux = colour.all[c]! * scale;
      listedNmgy[c]! += flux * weight;
      evenNmgy[c]! += flux * missed;
    }
    if (!includeMarks) continue;
    if (weight > 0) drawn++; else even++;
    listed++;
    const form = formOf(isFull, pointShare, profileShare);
    const rank = magnitudeR[i]!;
    marks.push({ key: s.key, xPx: p.x, yPx: p.y, distanceMpc: p.distance, form, pointShare, profileShare,
      magnitudeR: Number.isFinite(rank) ? rank : magnitudeOfNmgy(s.light[4]! * scale) });
  }
  return { widthPx: view.width, heightPx: view.height, marks, listed, drawn, even, listedNmgy, evenNmgy, areaArcsec2: fieldAreaArcsec2(view.width, view.height, view.focal) };
}
