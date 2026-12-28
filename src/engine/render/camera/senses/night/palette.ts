import { planckJs } from '../../../../../core/physics/constants';
import type { Hertz, Millimetres, Seconds } from '../../../../../core/units';
import type { Moment } from '../../../../../universe/time/clock';
import { SECOND } from '../../../../../universe/time/clock';
import type { NightKind, NightObs } from '../../../../../makers/cosmos/galaxy/obs';
type V3 = [number, number, number];
export interface NightEye {
  um: [fromUm: number, toUm: number][]; frees: [redPerPhoton: number, greenPerPhoton: number, bluePerPhoton: number];
  ratio: number; mm: Millimetres; seconds: Seconds; rate: Hertz;
  across: number; read: number; most: number; key: number;
  halo: number; haloWide: number;
}
// source: ESTIMATE, Gen-3 GaAs 18 mm f/1.2 tube and 1/4" f/1.8 chip
export const EYES: Record<NightKind, NightEye> = {
  goggles: {
    um: [[.767, .9], [.633, .767], [.5, .633]],
    frees: [.27, .32, .22],
    ratio: 1.2,
    mm: 18,
    seconds: 1 / 30,
    rate: 30,
    across: 1600,
    read: 0,
    most: .3,
    key: .16,
    halo: .12,
    haloWide: .028 },
  camcorder: { um: [[.75, 1], [.55, .75], [.4, .55]], frees: [.12, .35, .35], ratio: 1.8, mm: 3.6, seconds: 1 / 8, rate: 8, across: 640, read: 10, most: .012, key: .28, halo: 0, haloWide: 0 },
};
export const GREEN: V3 = [.233, 1, .031], WHITE: V3 = [.301, .873, 1], PALE: V3 = [.62, 1, .7];
export const nightOf = (o: NightObs) => o.night ?? { kind: 'goggles' as const };

export function nightObs<T extends NightObs & { sense?: string }>(o: T): T {
  if (o.sense !== 'night') return o;
  const { um } = EYES[nightOf(o).kind];
  return { ...o, surveyPreset: 'custom_lambda', bandIds: ['custom_r', 'custom_g', 'custom_b'],
    bandWavelengthsUm: um.map(([a, b]) => Math.sqrt(a * b)), bandWidths: um.map(([a, b]) => Math.log(b / a)), bandPalette: undefined, halphaNarrowbandWeight: 0,
    filmDevice: undefined, look: undefined, drawn: undefined, numbers: undefined, cameraPreset: 'ideal_space',
      surveyStretch: undefined, tonemapMode: undefined, showAtRest: undefined, exposureProgram: 'Auto', meteringMode: 'matrix', autoExposure: false, presentMode: 1, displayGainMult: 1,
    stackCount: undefined, apertureDiameterM: undefined, exposureTimeSec: undefined, iso: undefined };
}

export const PHOTONS = 3.631e-32 / planckJs;
export const fieldPx = (kind: NightKind, w: number, h: number) => kind === 'goggles' ? Math.min(1.12 * h, w) : w;
export const cellPx = (kind: NightKind, w: number, h: number) => Math.max(1, Math.round((kind === 'goggles' ? fieldPx(kind, w, h) : h * 4 / 3) / EYES[kind].across));
export function electrons(kind: NightKind, w: number, h: number, focalPx: number): V3 {
  const e = EYES[kind], focalMm = e.mm / fieldPx(kind, w, h) * focalPx, wide = Math.min(focalMm / e.ratio, 200) / 1e3, area = Math.PI / 4 * wide * wide;
  return e.um.map(([a, b], c) => PHOTONS * Math.log(b / a) * e.frees[c]! * area * e.seconds) as V3;
}
export const pictureAt = (kind: NightKind, t: Moment) => Number(BigInt.asUintN(32, t * BigInt(EYES[kind].rate) / SECOND - (t < 0n ? 1n : 0n)));

export const NIGHT_BYTES = 96;
export const shrinkOf = (kind: NightKind, w: number, h: number) => kind === 'camcorder' ? cellPx(kind, w, h) : Math.max(1, Math.round(EYES.goggles.haloWide * fieldPx(kind, w, h) / 3));
export function nightRow(o: NightObs, w: number, h: number, focalPx: number, arcsec2: number, wide: boolean, packed: boolean, t: Moment): Float32Array<ArrayBuffer> {
  const n = nightOf(o), e = EYES[n.kind], row = new Float32Array(NIGHT_BYTES / 4), field = fieldPx(n.kind, w, h);
  row.set([w, h, shrinkOf(n.kind, w, h), Number(packed), ...electrons(n.kind, w, h, focalPx), e.read, w / 2, h / 2,
    field / 2, e.haloWide * field, ...n.kind === 'camcorder' ? PALE : n.white ? WHITE : GREEN, e.most,
    0, cellPx(n.kind, w, h), e.halo, Number(n.kind === 'camcorder'), arcsec2, wide ? 1 : .5, e.key, 0]);
  new Uint32Array(row.buffer)[16] = pictureAt(n.kind, t);
  return row;
}
