import { decodeStateFromHash, encodeStateToHash, snapshotViewportState } from '../photometric/export';
import type { PersistentGalaxyState } from '../photometric/types';
import type { RendererSession } from '../session/renderer-session';
import { MERGER_DEFAULT_MTIME } from '../photometric/sim/merger-sim';
import type { Control, Value } from './schema';

type Link = PersistentGalaxyState & { controls?: Record<string, Value> };

// Former UI ids. Preserve the underlying v4 fields, including the simulation's
// reference stage and the survey metadata needed by legacy scenes.
export const migration = {
  mStage: 'mTime', enableSaturationBleed: 'ccdBleed',
  activeCameraLabel: 'cameraPreset', instrumentPreset: 'cameraPreset',
  linearCanonical: 'presentMode', lambdaReadout: 'log10LambdaUm',
  spikeMode: null, spikeStrength: null, starRings: null, displayPsfSigmaPx: null,
} as const;

export function readLink(hash: string, notice?: (message: string) => void): Link | null {
  if (!hash.startsWith('#state=')) return null;
  const state = hash.length <= 1024 * 1024 ? decodeStateFromHash(hash) : null;
  if (!state?.params || !state.camera || !state.obs ||
      ![state.params, state.camera, state.obs].every(v => typeof v === 'object' && !Array.isArray(v)) ||
      (state.obs.bandIds !== undefined && !Array.isArray(state.obs.bandIds)) ||
      (state.obs.bandWavelengthsUm !== undefined && !Array.isArray(state.obs.bandWavelengthsUm))) {
    notice?.('Scene data unavailable or invalid. Using embedded defaults.');
    return null;
  }
  const {params, obs} = state;
  if (params.mStage !== undefined) params[migration.mStage] ??= MERGER_DEFAULT_MTIME;
  if (obs.enableSaturationBleed) obs[migration.enableSaturationBleed] ??= 1;
  return state;
}

export type ViewerHistory = ReturnType<typeof createHistory>;

export function createHistory(session: RendererSession, schema: Control[], refresh: () => void, link: Link | null) {
  const {params, camera, obs, debug} = session;
  const undo: Link[] = [], redo: Link[] = [];
  const bindings = schema.filter(c => c.scope);
  const extras = schema.filter(c => c.scope === 'debug' || c.restore);
  function snapshot(): Link {
    // Include renderer-only companion fields (e.g. band wavelengths and fly
    // pose) from the same allow-list as PNG export. Never serialise actions.
    const {scene} = snapshotViewportState({version: 'galaxy-jepa-s0-v4', params, camera, obs}, null);
    // Capture declared fields by their storage ids, never by their display
    // values (e.g. resolved aperture). This also covers new fields before
    // they are added to the independent PNG metadata allow-list.
    for (const {scope, id} of bindings) {
      if (!scope || scope === 'debug' || scope === 'camera') continue;
      const value = Reflect.get(session[scope], id);
      if (typeof value === 'number' || typeof value === 'string' || typeof value === 'boolean') {
        Reflect.set(scene[scope], id, value);
      }
    }
    const controls = Object.fromEntries(extras.map(c => [c.id, c.read!()]));
    return {...scene, camera:structuredClone(camera), controls} as Link;
  }
  function restoreExtras(state: Link) {
    for (const c of extras) {
      const value = state.controls?.[c.id];
      if (value === undefined || (c.options && !Object.values(c.options).includes(value))) continue;
      if (c.restore) c.restore(value);
      else if (typeof value === 'boolean') c.write!(value);
    }
    debug.shaderDebugMode = obs.shaderDebugMode ?? 0;
  }
  if (link) restoreExtras(link);
  function move(from: Link[], to: Link[]) {
    const state = from.pop();
    if (!state) return;
    to.push(snapshot());
    session.timelinePlaying = false;
    const {width, height} = camera;
    // Replacement must clear absent optional overrides without breaking bindings.
    for (const key of ['params', 'camera', 'obs'] as const) {
      const target = session[key];
      for (const field of Object.keys(target)) Reflect.deleteProperty(target, field);
      Object.assign(target, state[key]);
    }
    Object.assign(camera, {width, height});
    if (camera.mode !== 'fly' && document.pointerLockElement) document.exitPointerLock();
    session.customBands = [...obs.bandIds];
    session.qualityTier = params.qualityTier ?? 'desktop_96k';
    restoreExtras(state);
    session.markModelDirty();
    refresh();
  }
  return {
    edit(change: () => void) {
      undo.push(snapshot());
      if (undo.length > 50) undo.shift();
      redo.length = 0;
      change();
    },
    undo: () => move(undo, redo),
    redo: () => move(redo, undo),
    hash: () => encodeStateToHash(snapshot()),
  };
}
