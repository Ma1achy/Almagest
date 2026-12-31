import type { Metres, Radians } from '../../../../core/units';
import { failed, succeeded, type Result } from '../../../../core/result';
import { Table } from '../../../../core/memory/table';
import { sensorPitchMm } from '../capture/focus';
import type { LightBand } from '../capture/input';
import type { GpuBrightSource } from '../picture-layout';
import { rayLayout, sensorRays } from './sensor-rays';
import { binLayout, sensorSplats, splatLayout } from './splats';
import { lensOpening } from './opening';
import { focusedSensorZMm } from './paraxial';
import type { LensPrescription } from './prescription';

export const sensorLayout = new Table('SENSOR', {
  picture: ['width', 'height', 'stride', 'rear'],
  grid: ['fields', 'rays', 'tile', 'across'],
  depth: ['nearestD', 'focusD', 'embedded', 'sources'],
} as const);

export const defocusLayout = [sensorLayout, rayLayout, splatLayout, binLayout].map(layout => layout.wgsl()).join('\n') + '\n';

export function needsDefocus(lens: LensPrescription, focusDistanceM: number, nearestDepthM?: number): boolean {
  return lens.surfaces.length > 0 && (focusDistanceM !== Infinity || nearestDepthM !== Infinity);
}

// source: thin lens: light from a distance d, with the lens set to s, fills an angle of the opening times |1/d - 1/s|
export function blursOverRad(openingM: Metres, focusDistanceM: Metres, nearestDepthM: Metres): Radians {
  return openingM * Math.max(1 / focusDistanceM, Math.abs(1 / nearestDepthM - 1 / focusDistanceM));
}

export interface DefocusSettings {
  readonly width: number;
  readonly height: number;
  readonly stride: number;
  readonly axisPx?: readonly [number, number];
  readonly focusDistanceM: number;
  readonly nearestDepthM?: number;
  readonly fNumber: number;
  readonly pixelScaleArcsec: number;
  readonly bands: readonly LightBand[];
}

export interface ExposureMap {
  readonly fields: number;
  readonly rays: number;
  readonly lines: Float32Array<ArrayBuffer>;
  readonly splats: ReturnType<typeof sensorSplats>;
}

export function sensorParams(map: ExposureMap, settings: DefocusSettings, rear: boolean, embedded: boolean, sources: number) {
  const { width, height, stride, nearestDepthM, focusDistanceM } = settings;
  const { fields, rays, splats: { tile, across } } = map;
  return sensorLayout.write({
    picture: { width, height, stride, rear: Number(rear) },
    grid: { fields, rays, tile, across },
    depth: { nearestD: nearestDepthM === undefined ? 0 : 1 / nearestDepthM, focusD: 1 / focusDistanceM, embedded: Number(embedded), sources },
  });
}

export interface LensJob {
  readonly lens: LensPrescription;
  readonly settings: DefocusSettings;
  readonly sources: readonly GpuBrightSource[];
}

type MapFault =
  | { kind: 'outside-law'; law: string; says: string }
  | { kind: 'part-not-in-yet'; what: string };

export function checkLight({ settings, sources }: LensJob): Result<void, MapFault> {
  const { width, height, stride, nearestDepthM } = settings;
  if (nearestDepthM !== undefined && !(nearestDepthM > 0 && Number.isFinite(1 / nearestDepthM))) {
    return failed({ kind: 'outside-law', law: 'lens', says: 'Supply a positive nearest depth in metres.' });
  }
  if (!(width > 0 && height > 0 && stride >= width && [width, height, stride].every(Number.isSafeInteger)) ||
    sources.some(p => !(p.depthM > 0 && Number.isFinite(1 / p.depthM) && Number.isFinite(p.xPx) && Number.isFinite(p.yPx)))) {
    return failed({ kind: 'outside-law', law: 'lens', says: 'Supply a finite pixel position and positive depth on a valid sensor.' });
  }
  return succeeded(undefined);
}

export function exposureMap(job: LensJob, coarse = false): Result<ExposureMap, MapFault> {
  const light = checkLight(job);
  if (!light.ok) return light;
  const { lens, settings, sources } = job;
  const { width, height, focusDistanceM, pixelScaleArcsec } = settings;
  if (!lens.surfaces.length) return failed({ kind: 'part-not-in-yet', what: 'lens prescription' });
  if (!(focusDistanceM > 0 && Number.isFinite(1 / focusDistanceM) && settings.fNumber > 0 && Number.isFinite(settings.fNumber))) {
    return failed({ kind: 'outside-law', law: 'lens', says: 'Choose a positive focus distance and f-number.' });
  }
  const opening = lensOpening(lens, settings.fNumber, settings.bands);
  const p = opening.paraxial;
  const sensorZMm = focusedSensorZMm(lens.surfaces, p, focusDistanceM);
  // source: OURS, a view wider than the lens can throw stands in the lens's own frame, or its corners would lie outside the circle of light
  const pitchMm = Math.min(sensorPitchMm(lens.nominalFocalLengthMm, pixelScaleArcsec), Math.hypot(lens.sensorWidthMm, lens.sensorHeightMm) / Math.hypot(width, height));
  const exitDistanceMm = sensorZMm - p.exitPupilZMm;
  const travelMm = sensorZMm - p.sensorZMm;
  const imageScaleMm = p.effectiveFocalLengthMm * exitDistanceMm / (p.sensorZMm - p.exitPupilZMm);
  const [centerXPx, centerYPx] = settings.axisPx ?? [(width - 1) / 2, (height - 1) / 2];
  const detector = { travelMm, exitDistanceMm, imageScaleMm, pitchMm, centerXPx, centerYPx };
  // source: marginal ray displacement per dioptre = image scale times pupil radius / 1000
  const pixelD = 1000 * pitchMm / (Math.abs(imageScaleMm) * opening.pupilRadiusMm);
  if (!(pixelD > 0 && Number.isFinite(pixelD) && sensorZMm > p.surfaceZMm.at(-1)!)) {
    return failed({ kind: 'outside-law', law: 'lens', says: 'Use a positive pixel scale and a focus with a real image behind the glass.' });
  }
  const fields = coarse ? 3 : 9;
  const side = coarse ? 4 : 8;
  const lines = sensorRays(opening, detector, fields, side, width, height);
  const splats = sensorSplats(opening, detector, settings, sources, coarse ? 8 : 64);
  return succeeded({ fields, rays: side * side, lines, splats });
}
