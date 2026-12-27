import type { DebugOverlayConfig, ObsState } from '../makers/galaxy/types';
import { isSnapshot, viewByName, views } from './debug-views';

export interface ViewHost {
  debug: DebugOverlayConfig; obs: Pick<ObsState, 'shaderDebugMode'>; markDirty(): void;
  renderer?: { bare?: boolean }; setBare?(on: boolean): void;
}
/** The view that is on, where no setting of the picture says so. */
const chosen = new WeakMap<ViewHost, string>();
const leaving = new WeakMap<ViewHost, () => void>();
/** What a view switched on for itself goes off with it. */
export const whenLeft = (s: ViewHost, off: () => void) => { leaving.set(s, off); };

export function selectedView(s: ViewHost) {
  if (s.debug.system) return s.debug.system;
  if (s.debug.showOctree) return views.find(v => v.channel === s.debug.octreeChannel)?.id ?? 'volume';
  const own = chosen.get(s);
  if (s.renderer?.bare) return own && (!s.setBare || viewByName(own)?.bare) ? own : 'bare';
  return views.find(v => v.mode && v.mode === s.obs.shaderDebugMode)?.id ?? own ?? 'photometric';
}
/** The view to be painted after a frame. */
export function liveView(s: ViewHost) {
  const view = viewByName(selectedView(s));
  return view?.live ? view : undefined;
}
export const viewControl = (s: ViewHost) => ({
  options: Object.fromEntries(views.filter(v => !isSnapshot(v) && (!v.bare || v.id === 'bare')).map(v => [v.label, v.id])),
  read: () => selectedView(s), write: (value: unknown) => { selectView(s, String(value)); },
});
export function selectView(s: ViewHost, name: string) {
  const v = viewByName(name);
  if (!v) throw Error('Choose a view from views');
  leaving.get(s)?.();
  leaving.delete(s);
  delete s.debug.system;
  const bare = !!s.renderer?.bare;
  if (bare !== !!v.bare && !(bare && v.channel)) s.setBare?.(!bare);
  s.debug.shaderDebugMode = s.obs.shaderDebugMode = v.mode ?? 0;
  if (v.channel) s.debug.octreeChannel = v.channel;
  s.debug.showOctree = !!v.channel;
  if ((v.mode === undefined || bare && !s.setBare) && !v.channel && v.id !== 'bare') chosen.set(s, v.id);
  else chosen.delete(s);
  s.markDirty();
  return v;
}
