import { decodeStateFromHash, encodeStateToHash, snapshotViewportState } from '../photometric/export';
import type { PersistentGalaxyState } from '../photometric/types';
import type { RendererSession } from '../session/renderer-session';
import { MERGER_DEFAULT_MTIME } from '../photometric/sim/merger-sim';
import type { Control, Value } from './schema';

type Link = PersistentGalaxyState & { controls?: Record<string, Value>; extra?: unknown };

// Former UI ids. Preserve the underlying v4 fields, including the simulation's
// reference stage and the survey metadata needed by legacy scenes.
export const migration = {
  mStage: 'mTime', enableSaturationBleed: 'ccdBleed',
  activeCameraLabel: 'cameraPreset', instrumentPreset: 'cameraPreset',
  linearCanonical: 'presentMode', lambdaReadout: 'log10LambdaUm',
  spikeMode: null, spikeStrength: null, starRings: null, displayPsfSigmaPx: null,
} as const;

const AT = '&at=';
/** What a link says beside the scene: the star system, its time and the place in it. */
export function besideLink(hash: string): unknown {
  const at = hash.indexOf(AT);
  if (at < 0) return undefined;
  try { return JSON.parse(atob(hash.slice(at + AT.length).replace(/-/g, '+').replace(/_/g, '/'))); } catch { return undefined; }
}
export function readLink(hash: string, notice?: (message: string) => void): Link | null {
  if (hash.includes(AT)) hash = hash.slice(0, hash.indexOf(AT));
  if (!hash.startsWith('#state=')) return null;
  const state = hash.length <= 1024 * 1024 ? decodeStateFromHash(hash) : null;
  if (!state?.params || !state.camera || !state.obs ||
      ![state.params, state.camera, state.obs].every(v => typeof v === 'object' && !Array.isArray(v)) ||
      (state.obs.bandIds !== undefined && !Array.isArray(state.obs.bandIds)) ||
      (state.obs.bandWavelengthsUm !== undefined && !Array.isArray(state.obs.bandWavelengthsUm))) {
    notice?.('Scene data unavailable or invalid. Using embedded defaults.');
    return null;
  }
  const {params} = state;
  if (params.mStage !== undefined) params[migration.mStage] ??= MERGER_DEFAULT_MTIME;
  return state;
}

export type ViewerHistory = ReturnType<typeof createHistory>;

export function createHistory(session: RendererSession, schema: Control[], refresh: () => void, link: Link | null,
  more: { save(): unknown; load(extra: unknown): void } = { save: () => undefined, load: () => {} }) {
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
  type WithPlayer = <T>(run: () => T) => T;
  let withPlayer: WithPlayer = run => run();
  const held = () => withPlayer(() => ({...snapshot(), extra: more.save()}));
  function move(from: Link[], to: Link[]) {
    const state = from.pop();
    if (!state) return false;
    to.push(held());
    withPlayer(() => { put(state); more.load(state.extra); });
    refresh();
    return true;
  }
  function put(state: Link) {
    session.timelinePlaying = false;
    const {width, height} = camera;
    // Replacement must clear absent optional overrides without breaking bindings.
    for (const key of ['params', 'camera', 'obs'] as const) {
      const target = session[key];
      for (const field of Object.keys(target)) Reflect.deleteProperty(target, field);
      Object.assign(target, state[key]);
    }
    Object.assign(camera, {width, height});
    if (camera.mode !== 'fly' && globalThis.document?.pointerLockElement) document.exitPointerLock();
    session.customBands = [...obs.bandIds];
    session.qualityTier = params.qualityTier ?? 'desktop_96k';
    restoreExtras(state);
    session.markModelDirty();
  }
  return {
    withPlayer(fn: WithPlayer) { withPlayer = fn; },
    edit(change: () => void) {
      undo.push(held());
      if (undo.length > 50) undo.shift();
      redo.length = 0;
      change();
    },
    /** The last step is none that somebody took. */
    forget() { undo.pop(); },
    undo: () => move(undo, redo),
    redo: () => move(redo, undo),
    /** Open a link as one step that can be undone. */
    open(hash: string): boolean {
      const state = readLink(hash);
      if (!state) return false;
      undo.push(held());
      if (undo.length > 50) undo.shift();
      redo.length = 0;
      put(state);
      more.load(besideLink(hash));
      refresh();
      return true;
    },
    get steps() { return undo.length; },
    hash: () => {
      const beside = more.save(), there = !!beside && typeof beside === 'object' && 'system' in beside;
      return encodeStateToHash(snapshot(), true) + (there ? AT + btoa(JSON.stringify(beside)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '') : '');
    },
  };
}
