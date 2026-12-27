import type { PageEngine as Engine } from './page-engine';
import { commonIn, setCommon } from '../universe/common';
import { validMoment } from '../universe/clock';
import { MOST_STATE } from '../names/place-text';
import { decodeStateFromHash, encodeStateToHash, snapshotViewportState } from '../engine/export';
import type { PersistentGalaxyState } from '../makers/galaxy/types';
import type { UniverseChanges } from '../names/changes';
import type { PageSession as RendererSession } from '../session/page-session';
import { MERGER_DEFAULT_MTIME } from '../makers/galaxy/sim/merger-sim';
import { fillOld } from '../engine/link-fields';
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
function besideLink(text: string) {
  try {
    const extra: unknown = JSON.parse(atob(text.replace(/-/g, '+').replace(/_/g, '/')));
    if (!extra || typeof extra !== 'object' || Array.isArray(extra)) return;
    if ('moment' in extra && !validMoment(extra.moment)) return;
    return extra;
  } catch { return; }
}
export function readLink(hash: string, notice?: (message: string) => void): Link | null {
  if (!hash.startsWith('#state=')) return null;
  const at = hash.indexOf(AT);
  const extra = at >= 0 && hash.length <= MOST_STATE ? besideLink(hash.slice(at + AT.length)) : undefined;
  const state: Link | null = hash.length <= MOST_STATE && (at < 0 || extra) ? decodeStateFromHash(hash) : null;
  if (!state?.params || !state.camera || !state.obs ||
      ![state.params, state.camera, state.obs].every(v => typeof v === 'object' && !Array.isArray(v)) ||
      (state.obs.bandIds !== undefined && !Array.isArray(state.obs.bandIds)) ||
      (state.obs.bandWavelengthsUm !== undefined && !Array.isArray(state.obs.bandWavelengthsUm))) {
    notice?.('Scene data unavailable or invalid. Using embedded defaults.');
    return null;
  }
  const {params} = state;
  if (!fillOld(state)) notice?.('Some values were not kept');
  if (params.mStage !== undefined) params[migration.mStage] ??= MERGER_DEFAULT_MTIME;
  state.extra = extra;
  return state;
}

export type ViewerHistory = ReturnType<typeof createHistory>;

export function createHistory(session: RendererSession, schema: Control[], refresh: () => void, link: Link | null,
  engine: Engine) {
  const {params, camera, obs, debug} = session;
  const undo: Entry[] = [], redo: Entry[] = [];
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
    return structuredClone({ ...scene, camera, controls }) as Link;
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
  const held = () => withPlayer(() => ({ ...snapshot(), extra: engine.extra(), universe: engine.madeHere() }));
  type Step = ReturnType<typeof held>;
  type Entry = { kind: 'view'; step: Step } | { kind: 'change'; store: UniverseChanges; id: string; step?: Step };
  function move(from: Entry[], to: Entry[], forward: boolean): boolean {
    const entry = from.pop();
    if (!entry) return false;
    if (entry.kind === 'change') {
      const { store, id } = entry;
      if ((forward ? store.redoId : store.undoId) !== id) return move(from, to, forward);
      const now = entry.step && held(), step = entry.step;
      if (step) withPlayer(() => show(step));
      if (forward) store.redo(); else store.undo();
      to.push({ ...entry, ...now ? { step: now } : {} });
      session.changesMoved();
      refresh();
      return true;
    }
    to.push({ kind: 'view', step: held() });
    const step = entry.step;
    withPlayer(() => show(step));
    refresh();
    return true;
  }
  function show(state: Step) {
    put(state);
    const saved = state.universe;
    if (saved && saved.seed === engine.universe && engine.shelf.of(saved.id) === saved) {
      engine.entered = saved.id;
      setCommon(obs, commonIn(saved));
    } else engine.entered = 0;
    engine.putExtra(state.extra);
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
    snapshot,
    withPlayer(fn: WithPlayer) { withPlayer = fn; },
    edit(change: () => void) {
      undo.push({ kind: 'view', step: held() });
      if (undo.length > 50) undo.shift();
      redo.length = 0;
      change();
    },
    editChange(change: () => void, view?: 'else' | 'also') {
      const store = session.changes, before = store.undoId, was = view ? held() : undefined;
      change();
      const id = store.undoId;
      if (!id || id === before) { if (was) { undo.push({ kind: 'view', step: was }); redo.length = 0; } return; }
      undo.push({ kind: 'change', store, id, ...view === 'also' ? { step: was } : {} });
      if (undo.length > 50) undo.shift();
      redo.length = 0;
    },
    /** The last step is none that somebody took. */
    forget() { undo.pop(); },
    undo: () => move(undo, redo, false),
    redo: () => move(redo, undo, true),
    /** Open a link as one step that can be undone. `notice` hears what could not be brought back. */
    open(hash: string, restore?: { before(): void; after(): void }, notice?: (message: string) => void): boolean {
      const state = readLink(hash, notice);
      if (!state) return false;
      restore?.before();
      undo.push({ kind: 'view', step: held() });
      if (undo.length > 50) undo.shift();
      redo.length = 0;
      put(state);
      if (restore) restore.after(); else engine.putExtra(state.extra as ReturnType<Engine['extra']>);
      refresh();
      return true;
    },
    get steps() { return undo.length; },
    hash: () => {
      const scene = encodeStateToHash(snapshot(), true), extra = engine.carried();
      const json = JSON.stringify(extra).replace(/[\u0080-\uffff]/g, x => '\\u' + x.charCodeAt(0).toString(16).padStart(4, '0'));
      return scene + AT + btoa(json).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
    },
  };
}
