import * as det from '../../core/math/det';
import type { GalaxyMark, SkyListing } from '../catalogue/listing';
import type { Vec3 } from '../interface';
import type { Seen } from '../sky/index';
import { magnitudeOfNmgy } from '../units';
import { dimming, spectrumAt } from '../sky/index';
import { hydrogen } from '../time/light';

// source: docs/objects/lensing.md, 11 arcmin². Illingworth et al. 2013 tables 3, 4 as transcribed in docs/history/photoreal-deep-field.md.
export const FIELD_ARCMIN2 = 11, FIELD_DEPTH_R = 30.3;
export const searchDepthR = (magnitude: number) => Math.ceil(magnitude * 2) / 2 + .5;
export const FIELD_SEARCH_R = searchDepthR(FIELD_DEPTH_R);
export const FIELD_SIDE_DEG = Math.sqrt(FIELD_ARCMIN2) / 60;
export const FIELD_HALF_RAD = det.atan(Math.SQRT2 * det.tan(FIELD_SIDE_DEG * Math.PI / 360));
export const FIELD_AXIS: Vec3 = [0, 0, -1];
export const FIELD_STACK = { stackCount: 286, exposureTimeSec: 174400 / 286 };

// source: Strauss et al. 2002 abstract in docs/universe-catalogue.md and Metcalfe et al. 2001 table 9 in docs/history/photoreal-field-population.md and table 10 as summed in docs/history/photoreal-deep-field.md.
// source: The one-magnitude bins divide the reported total using the 0.27 dex/mag fit in the same file.
const growth = det.pow10(.27);
export const FIELD_BINS = [
  { low: -Infinity, high: 17.77, observedDeg2: 90, source: 'SDSS r' },
  { low: 17.77, high: 21, observedDeg2: null, source: '' },
  { low: 21, high: 22, observedDeg2: 5100, source: 'WHT r' },
  { low: 22, high: 23, observedDeg2: 12750, source: 'WHT r' },
  { low: 23, high: 23.5, observedDeg2: null, source: '' },
  ...Array.from({ length: 5 }, (_, i) => ({ low: 23.5 + i, high: 24.5 + i,
    observedDeg2: 1313400 * det.whole(growth, i) * (growth - 1) / (det.whole(growth, 5) - 1), source: 'HDF-S F606W fit' })),
  { low: 28.5, high: 29.5, observedDeg2: null, source: '' },
  { low: 29.5, high: FIELD_DEPTH_R, observedDeg2: null, source: '' },
];

export function fieldBins({ marks, areaArcsec2 }: Pick<SkyListing, 'marks' | 'areaArcsec2'>) {
  return FIELD_BINS.map(bin => {
    const within = marks.filter(m => m.magnitudeR >= bin.low && m.magnitudeR < bin.high);
    const catalogueDeg2 = within.length * det.whole(3600, 2) / areaArcsec2;
    return { ...bin, low: Number.isFinite(bin.low) ? bin.low : null, count: within.length, catalogueDeg2,
      drawn: within.filter(m => m.form !== 'even').length, ratio: bin.observedDeg2 && catalogueDeg2 / bin.observedDeg2 };
  });
}

export function magnitudeR(galaxy: Seen, distanceMpc: number) {
  const um = .6166;
  return magnitudeOfNmgy(spectrumAt(galaxy, um / (1 + galaxy.z)) * dimming(distanceMpc, galaxy.z) * hydrogen(um, galaxy.z));
}

export interface SkyPosition extends Pick<GalaxyMark, 'key' | 'distanceMpc' | 'magnitudeR'> { x: number; y: number }

// source: Hammer equal-area projection, longitude zero along the field axis, positive y down in the picture.
export function wholeSky(list: readonly Seen[], eyeMpc: Vec3, except: string, limitR: number): SkyPosition[] {
  const marks: SkyPosition[] = [];
  for (const galaxy of list) {
    if (galaxy.key === except) continue;
    const [x, y, z] = galaxy.at.map((v, i) => v - eyeMpc[i]!) as Vec3;
    const distanceMpc = det.hypot(x, y, z);
    if (!distanceMpc) continue;
    const rank = magnitudeR(galaxy, distanceMpc);
    if (rank >= limitR) continue;
    const half = det.atan2(x, -z) / 2, cos = det.hypot(x, z) / distanceMpc;
    const angle = det.turn(half / (2 * Math.PI));
    const scale = 1 / Math.sqrt(1 + cos * angle.c);
    marks.push({ key: galaxy.key, distanceMpc, magnitudeR: rank, x: cos * angle.s * scale, y: y / distanceMpc * scale });
  }
  return marks;
}

export const FIELD_PIXELS = 1536;
export const SKY_MAP_R = 14;
export const MARK_COLOURS = { point: '#76dafa', profile: '#ffd08b', full: '#ff85b0', even: '#69758b' };
export const DISTANCE_BANDS = [
  { belowMpc: 1000, colour: '#9de2fc', label: '< 1 Gpc' },
  { belowMpc: 3000, colour: '#91dda9', label: '1–3 Gpc' },
  { belowMpc: 6000, colour: '#ffc685', label: '3–6 Gpc' },
  { belowMpc: Infinity, colour: '#e68acc', label: '≥ 6 Gpc' },
];
export function distanceColour(distanceMpc: number) {
  return DISTANCE_BANDS.find(b => distanceMpc < b.belowMpc)!.colour;
}
export function fieldReport(picture: SkyListing) {
  const forms = { point: 0, profile: 0, full: 0, even: 0 };
  for (const m of picture.marks) forms[m.form]++;
  return { ...picture, forms, bins: fieldBins(picture), targetR: FIELD_DEPTH_R, ...FIELD_STACK,
    sources: ['Strauss et al. 2002, SDSS r', 'Metcalfe et al. 2001, Table 9, WHT r', 'Metcalfe et al. 2001, Table 10, HDF-S F606W total distributed at 0.27 dex/mag',
      'Illingworth et al. 2013, Tables 3 and 4, XDF F606W depth used as an r target'] };
}
