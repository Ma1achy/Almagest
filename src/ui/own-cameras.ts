/** Cameras a visitor has made: the settings of one, under a name, kept on this device. Links and pictures carry the settings and the name. */
import { snapshotViewportState } from '../photometric/export';
import type { CameraState } from '../core/camera';
import type { ObsState, PersistentGalaxyState } from '../photometric/types';
import type { RendererSession } from '../session/renderer-session';

/** The settings a camera brings: what a preset sets, what an own camera keeps. */
export const OF_CAMERA = ['filmDevice', 'filmAperture', 'filmSeconds', 'filmAutomatic', 'filmProgram', 'filmIndex', 'filmTracking', 'filmCrop', 'filmDevelopmentMin', 'filmTemperatureC', 'filmFrameEdition', 'filmAgeYears', 'filmStorageC', 'filmPocket', 'filmShield', 'filmDoseMRPerYear',
  'filmDust', 'filmHair', 'filmScratches', 'filmLightPiping', 'filmBackingFog', 'filmPressureMarks', 'filmFrameNumber', 'filmPullSpeed', 'filmDefects', 'filmSpread', 'filmLeak', 'filmLeakStyle', 'filmHandHeld', 'filmGrainPerExposure', 'filmPresentation',
  'surveyPreset', 'viewSurveyMode', 'cameraPreset', 'telescopeOptics', 'bandIds', 'bandWavelengthsUm', 'bandLabels', 'bandWidths', 'bandPalette', 'bandWhiteK', 'bandTint', 'halphaNarrowbandWeight', 'luptonQ', 'surveyStretch', 'spikeMode', 'look', 'showAtRest', 'pressProcessing', 'pressShoulder', 'pressDetail', 'pressSaturation',
  'exposureProgram', 'autoExposure', 'exposureTimeSec', 'stackCount', 'apertureDiameterM', 'iso', 'gainEPerAdu', 'meteringMode', 'surveyReplay', 'fullWellElectrons', 'readNoiseElectrons', 'rotatorDeg', 'pulseFuv', 'pulseNuv',
  'unlockOptics', 'zoomLens', 'focalLengthM', 'whiteBalance', 'whiteKelvin', 'displayGainMult', 'tonemapMode', 'presentMode', 'drawn'] as const satisfies readonly (keyof ObsState)[];
interface Kept { obs: Partial<ObsState>; filmFocalMm?: number }
export interface OwnCamera extends Kept { id: number; name: string; /** A scene as it showed it, small. */ picture?: string }
const SHELF = 'almagest.cameras', MOST = 200;
const text = (x: unknown) => typeof x === 'string' ? x.trim().slice(0, 40) : '';
/** What is a camera's among these settings. Whatever else a file or a shelf says is left out. */
export function kept(obs: Partial<ObsState>): Partial<ObsState> {
  const all = snapshotViewportState({ version: 'galaxy-jepa-s0-v4', params: {}, camera: {}, obs } as unknown as PersistentGalaxyState, null).scene.obs as Partial<ObsState>;
  return Object.fromEntries(OF_CAMERA.filter(k => all[k] !== undefined && all[k] !== null).map(k => [k, all[k]])) as Partial<ObsState>;
}
/** Puts these settings in place of the camera's that are there; all others stay. */
export function wear(to: { obs: ObsState; camera: CameraState }, c: Kept) {
  for (const k of OF_CAMERA) Reflect.deleteProperty(to.obs, k);
  Object.assign(to.obs, structuredClone(c.obs)); to.camera.filmFocalMm = c.filmFocalMm;
}
export class OwnCameras {
  list: OwnCamera[] = [];
  constructor(private readonly store?: Pick<Storage, 'getItem' | 'setItem'>) {
    try {
      const all = JSON.parse(store?.getItem(SHELF) ?? '[]') as unknown; if (!Array.isArray(all)) return;
      for (const x of all.slice(0, MOST) as (Partial<OwnCamera> | null)[]) {
        const name = text(x?.name); if (!x || !name || this.of(name) || !x.obs || typeof x.obs !== 'object' || !x.obs.surveyPreset && !x.obs.filmDevice || !Array.isArray(x.obs.bandIds)) continue;
        this.list.push({ id: this.free(), name, obs: kept(x.obs), ...typeof x.filmFocalMm === 'number' && x.filmFocalMm > 0 ? { filmFocalMm: x.filmFocalMm } : {}, ...typeof x.picture === 'string' && x.picture.startsWith('data:image/') && x.picture.length < 40_000 ? { picture: x.picture } : {} });
      }
    } catch { /* an unreadable shelf is an empty one */ }
  }
  private free() { return 1 + Math.max(0, ...this.list.map(c => c.id)); }
  private write(): boolean { try { this.store?.setItem(SHELF, JSON.stringify(this.list)); return !!this.store; } catch { return false; } }
  of(name: string | undefined): OwnCamera | undefined { return name ? this.list.find(c => c.name === name) : undefined; }
  /** Under a name that is there already it takes the place of that one. False when this browser keeps nothing. */
  save(s: RendererSession, name: string, picture?: string): boolean {
    const n = text(name); if (!n) return false; const old = this.of(n); s.obs.ownCamera = n;
    this.list = [{ id: old?.id ?? this.free(), name: n, obs: kept(s.obs), ...s.camera.filmFocalMm ? { filmFocalMm: s.camera.filmFocalMm } : {}, ...picture ? { picture } : {} }, ...this.list.filter(c => c !== old)].slice(0, MOST); return this.write();
  }
  use(s: RendererSession, c: OwnCamera) { wear(s, c); s.obs.ownCamera = c.name; s.obs.lookChosen = true; s.customBands = [...s.obs.bandIds]; s.syncInstrument(); s.markDirty(); }
  drop(id: number) { this.list = this.list.filter(c => c.id !== id); this.write(); }
  /** A name that is free yet. */
  fresh(from: string): string { const base = from.slice(0, 34); let n = 2, name = base; while (this.of(name)) name = `${base} ${n++}`; return name; }
}
