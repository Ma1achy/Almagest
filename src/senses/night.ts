/**
 * Night vision: the light that is there, from green to the near infrared, counted electron by electron and shown by a phosphor (goggles) or by a
 * camcorder without its infrared stop. The scene is drawn in three filters that span what the instrument sees, by the engine's own bands; the
 * shader (shaders/photometric/night.wgsl) turns their light into electrons. Nothing is laid over the picture that no electron made.
 */
import type { Moment } from '../universe/clock';
import { SECOND } from '../universe/clock';

export type NightKind = 'goggles' | 'camcorder';
export interface NightObs {
  /** Settings of night vision (`sense: 'night'`). Absent: goggles, green, without a lamp. */
  night?: { kind: NightKind; white?: true; /** The infrared lamp. */ lamp?: true };
}
type V3 = [number, number, number];
export interface NightEye {
  /** Ends of the three filters, longest first, um, and electrons a photon frees in each. */
  um: [number, number][]; frees: V3;
  /** Focal ratio, width of the picture on the tube or chip, mm, seconds a picture takes, pictures a second. */
  ratio: number; mm: number; seconds: number; rate: number;
  /** Elements across that width; electrons of noise at reading; display level that one electron of an element reaches at full gain; mean level the gain is set to. */
  across: number; read: number; most: number; key: number;
  /** Share of the electrons thrown back off the plate, and how far they fall, as a share of the width. */
  halo: number; haloWide: number;
}
/** PRIOR throughout: a third generation tube (gallium arsenide, 18 mm, P43 or P45) behind a lens of f/1.2, and a quarter inch chip behind f/1.8 with a shutter of an eighth of a second. */
export const EYES: Record<NightKind, NightEye> = {
  goggles: { um: [[.767, .9], [.633, .767], [.5, .633]], frees: [.27, .32, .22], ratio: 1.2, mm: 18, seconds: 1 / 30, rate: 30, across: 1600, read: 0, most: .3, key: .16, halo: .12, haloWide: .028 },
  camcorder: { um: [[.75, 1], [.55, .75], [.4, .55]], frees: [.12, .35, .35], ratio: 1.8, mm: 3.6, seconds: 1 / 8, rate: 8, across: 640, read: 10, most: .012, key: .28, halo: 0, haloWide: 0 },
};
/** Linear light of the phosphors, from their chromaticities (P43 .333 .556, P45 .253 .312), and the camcorder's pale green (chosen). */
export const GREEN: V3 = [.233, 1, .031], WHITE: V3 = [.301, .873, 1], PALE: V3 = [.62, 1, .7];
/** The lamp beside the lens of a camcorder: half a watt at 850 nm, which eyes do not see and which reaches a few metres. A flashlight in another band (engine/light/carried-lamps.ts). PRIOR. */
export const LAMP = { watts: .5, um: .85, degrees: 40 } as const;
export const nightOf = (o: NightObs) => o.night ?? { kind: 'goggles' as const };

/** The observation as the instrument makes it: its three filters and the ideal camera, without the film, look and drawing that were chosen. */
export function nightObs<T extends NightObs & { sense?: string }>(o: T): T {
  if (o.sense !== 'night') return o;
  const { kind, lamp } = nightOf(o), { um } = EYES[kind];
  return { ...o, ...lamp && { torch: LAMP }, surveyPreset: 'custom_lambda', bandIds: ['custom_r', 'custom_g', 'custom_b'], bandWavelengthsUm: um.map(([a, b]) => Math.sqrt(a * b)), bandWidths: um.map(([a, b]) => Math.log(b / a)), bandPalette: undefined, halphaNarrowbandWeight: 0,
    filmDevice: undefined, look: undefined, drawn: undefined, numbers: undefined, cameraPreset: 'ideal_space', surveyStretch: undefined, tonemapMode: undefined, showAtRest: undefined, exposureProgram: 'Auto', meteringMode: 'matrix', autoExposure: false, presentMode: 1, displayGainMult: 1,
    stackCount: undefined, apertureDiameterM: undefined, exposureTimeSec: undefined, iso: undefined };
}

/** Photons a second through 1 m2 in a filter one wide in ln(wavelength), from 1 nMgy: 3.631e-32 W/m2/Hz over Planck's constant. */
export const PHOTONS = 3.631e-32 / 6.62607015e-34;
/** Width of the round picture of the goggles, pixels: a little over the height of the screen, cut above and below, as an eye close to the glass sees it. */
export const fieldPx = (kind: NightKind, w: number, h: number) => kind === 'goggles' ? Math.min(1.12 * h, w) : w;
/** Pixels beside each other that one element of the instrument covers. */
export const cellPx = (kind: NightKind, w: number, h: number) => Math.max(1, Math.round((kind === 'goggles' ? fieldPx(kind, w, h) : h * 4 / 3) / EYES[kind].across));
/** Electrons that 1 nMgy frees in one picture, in each filter, when the lens throws the field on the tube: a longer lens is as much wider, up to 20 cm. */
export function electrons(kind: NightKind, w: number, h: number, focalPx: number): V3 {
  const e = EYES[kind], focalMm = e.mm / fieldPx(kind, w, h) * focalPx, wide = Math.min(focalMm / e.ratio, 200) / 1e3, area = Math.PI / 4 * wide * wide;
  return e.um.map(([a, b], c) => PHOTONS * Math.log(b / a) * e.frees[c]! * area * e.seconds) as V3;
}
/** Number of the instrument's picture at a moment, in 32 bits: all that its noise hangs on beside the place. */
export const pictureAt = (kind: NightKind, t: Moment) => Number(BigInt.asUintN(32, t * BigInt(EYES[kind].rate) / SECOND - (t < 0n ? 1n : 0n)));

export const NIGHT_BYTES = 96;
/** Pixels that the coarse picture for the halo, or for the camcorder's elements, takes together. */
export const shrinkOf = (kind: NightKind, w: number, h: number) => kind === 'camcorder' ? cellPx(kind, w, h) : Math.max(1, Math.round(EYES.goggles.haloWide * fieldPx(kind, w, h) / 3));
/** Struct Night of night.wgsl. `wide`: the meter counts by whole stops, as with a star system in the scene. */
export function nightRow(o: NightObs, w: number, h: number, focalPx: number, arcsec2: number, wide: boolean, packed: boolean, t: Moment): Float32Array<ArrayBuffer> {
  const n = nightOf(o), e = EYES[n.kind], row = new Float32Array(NIGHT_BYTES / 4), field = fieldPx(n.kind, w, h);
  row.set([w, h, shrinkOf(n.kind, w, h), Number(packed), ...electrons(n.kind, w, h, focalPx), e.read, w / 2, h / 2, field / 2, e.haloWide * field, ...n.kind === 'camcorder' ? PALE : n.white ? WHITE : GREEN, e.most,
    0, cellPx(n.kind, w, h), e.halo, Number(n.kind === 'camcorder'), arcsec2, wide ? 1 : .5, e.key, 0]);
  new Uint32Array(row.buffer)[16] = pictureAt(n.kind, t);
  return row;
}
