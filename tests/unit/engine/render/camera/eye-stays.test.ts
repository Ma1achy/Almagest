import { describe, expect, it } from 'vitest';
import { cameraEye, cameraFocalPx, enterFlyFromOrbit, type CameraState } from '../../../../../src/engine/render/camera/flight/state';
import { filmCamera } from '../../../../../src/engine/render/film/camera';
import { filmDevice, presetDocuments, type FilmId } from '../../../../../src/makers/cosmos/galaxy/spectrum/film-device';
import type { Device } from '../../../../../src/engine/render/camera/graph/observe';
import { choices } from '../../../../../src/ui/device-picker';
import { currentGraph, stageFor } from '../../../../../src/engine/render/camera/graph/observe';
import * as film from '../../../../../src/ui/picture/film-parts';
import { cameraSettings } from './settings';
import { scenarioState } from '../../run/config/scenario-state';

import type { CameraSettings } from '../../../../../src/engine/render/camera/settings';

type Session = ReturnType<typeof cameraSettings> & Pick<CameraSettings, 'readback'>;
const start = (id: string, patch?: Partial<CameraState>): Session => {
  const s: Session = { ...cameraSettings(scenarioState(1440, 900, id)), readback: () => { throw new Error('unused'); } };
  if (patch) Object.assign(s.camera, patch);
  s.syncInstrument();
  return s;
};
const onFilm = (s: Session) => film.onFilm(s) ? s.obs.filmDevice as FilmId : null;
const seen = (s: Session): CameraState => { const id = onFilm(s); return id ? filmCamera(s.camera, id, s.obs.filmCrop, s.obs.filmPresentation) : s.camera; };
const reach = (c: CameraState) => cameraFocalPx(c) * (c.digitalZoom ?? 1);
const all = (s: Session): Device[] => [...choices(s.obs.surveyPreset, currentGraph(s.obs).device), ...presetDocuments.map(d => ({ name: d.id, film: d.id as FilmId }))];
const nearly = (a: number, b: number) => Math.abs(a / b - 1) < 1e-9;
const scenes: [string, () => Session][] = [
  ['a galaxy from afar', () => start('spiral')], ['turned and off its middle', () => start('barred', { panGal: [.4, -.1, .03], azDeg: 33, inclDeg: 60 })],
  ['in flight', () => { const s = start('spiral'); enterFlyFromOrbit(s.camera); return s; }], ['from inside', () => start('milky_way')],
  ['zoomed in afterwards', () => start('spiral', { digitalZoom: 6 })], ['at the zoom of the wide surveys', () => start('spiral', { zoom: .22 })],
];
describe.each(scenes)('%s', (_, begin) => {
  it('keeps the eye with every camera, and shows as much of what was in view', () => {
    const wrong: string[] = [], first = begin(), eye = JSON.stringify(cameraEye(first.camera)), was = reach(first.camera);
    for (const d of all(first)) {
      const s = begin(); film.useDevice(s, d); if (JSON.stringify(cameraEye(s.camera)) !== eye) wrong.push(d.name + ' moved the eye');
      const k = reach(seen(s)) / was; if (!(k > 1 / 8.001)) wrong.push(`${d.name} sees ${(1 / k).toFixed(0)} times too wide`);
    }
    expect(wrong).toEqual([]);
  }, 60000);
  it('is back as it was once the first camera is taken again', () => {
    const wrong: string[] = [], list = all(begin()), hubble = list.find(d => d.name === 'Hubble ACS')!;
    for (const startDevice of [hubble, list.find(d => d.name === 'Ideal space camera')!]) for (const d of list) {
      const s = begin();
      film.useDevice(s, startDevice);
      const eye = cameraEye(s.camera), before = [reach(s.camera), s.camera.digitalZoom ?? 1];
      film.useDevice(s, d);
      film.useDevice(s, startDevice);
      if (JSON.stringify(cameraEye(s.camera)) !== JSON.stringify(eye)) wrong.push(`${startDevice.name}, ${d.name}: eye`);
      if (!nearly(reach(s.camera), before[0]!) || (s.camera.digitalZoom ?? 1) !== before[1]) wrong.push(`${startDevice.name}, ${d.name}: lens ${before[0]} to ${reach(s.camera)}`);
    }
    expect(wrong).toEqual([]);
  }, 120000);
  it('stays so through all of them one after another', () => {
    const s = begin(), list = all(s), eye = JSON.stringify(cameraEye(s.camera)), hubble = list.find(d => d.name === 'Hubble ACS')!;
    film.useDevice(s, hubble);
    const was = reach(s.camera);
    for (const d of list) film.useDevice(s, d);
    film.useDevice(s, hubble);
    expect(JSON.stringify(cameraEye(s.camera))).toBe(eye);
    expect(reach(s.camera) / was).toBeCloseTo(1, 7);
  }, 60000);
});
it('says which lens a film camera needs for a far galaxy, and keeps its own near by', () => {
  const s = start('spiral'); film.useFilm(s, 'portra'); expect(s.camera.filmFocalMm).toBeGreaterThan(8 * 50); expect(reach(seen(s))).toBeCloseTo(reach(s.camera), 6);
  s.camera.filmFocalMm = undefined;
  s.camera.mode = 'fly';
  s.camera.fovYDeg = 45;
  s.camera.focalLength_mm = s.camera.sensorShortMm = undefined;
  film.useDevice(s, { name: '', film: 'portra' });
  expect(s.camera.filmFocalMm).toBeUndefined();
  expect(seen(s).focalLength_mm).toBe(filmDevice('portra').lens.focalMm);
});
it('leaves alone what somebody has zoomed since', () => {
  const s = start('spiral'),
    list = all(s);
  film.useDevice(s, list.find(d => d.name === 'WISE')!);
  Object.assign(s.camera, { zoom: s.camera.zoom * 1.7, framingCrop: (s.camera.framingCrop ?? 1) * 1.7 });
  const eye = JSON.stringify(cameraEye(s.camera)), k = reach(s.camera);
  film.useDevice(s, list.find(d => d.name === 'Hubble ACS')!); expect(JSON.stringify(cameraEye(s.camera))).toBe(eye); expect(reach(s.camera) / k).toBeCloseTo(1, 6);
});
const SKY = [...new Set([...[...stageFor].filter(([, stage]) => stage === 'Scene' || stage === 'Propagation').map(([id]) => id), 'enableDeepField', 'universeSeed', 'universeAt', 'farSky',
  'imagined', 'peoples', 'planets', 'wet', 'metals', 'began', 'enableForegroundStars', 'cirrusStrength', 'distanceMpc', 'redshiftZ', 'enableLensing', 'shearGamma', 'shearPhiDeg', 'web', 'webAge'])];
describe('the sky', () => {
  const sky = (s: Session) => Object.fromEntries(SKY.map(k => [k, Reflect.get(s.obs, k)]));
  const skies: [string, Partial<Session['obs']>][] = [['as the scene has it', {}], ['switched off', { enableDeepField: false, enableForegroundStars: false, cirrusStrength: 0 }],
    [
      'full',
      { enableDeepField: true, enableForegroundStars: true, cirrusStrength: .4, enableLensing: true, einsteinRadius: 1.2 }
    ], ['of the universe itself', { enableDeepField: true, universeSeed: 7, farSky: true }]];
  it.each(skies)('%s stays with every camera in turn', (_, own) => {
    const wrong: string[] = [], s = start('spiral'); Object.assign(s.obs, own); const first = JSON.stringify(sky(s)), stars = JSON.stringify(s.params);
    for (const d of all(s)) {
      film.useDevice(s, d); const now = sky(s), was = JSON.parse(first) as Record<string, unknown>;
      for (const k of SKY) if (JSON.stringify(now[k]) !== JSON.stringify(was[k])) wrong.push(`${d.name}: ${k} ${String(was[k])} to ${String(now[k])}`);
      if (JSON.stringify(s.params) !== stars) wrong.push(`${d.name}: the galaxy`);
    }
    expect(wrong).toEqual([]);
  });
});
