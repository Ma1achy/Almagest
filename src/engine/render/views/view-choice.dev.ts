import { noteFault } from '../../../core/workers/spawn';
import { failed, succeeded, type Result } from '../../../core/result';
import type { ViewCard } from '../../../core/plugs/views';
import { marksOf } from './debug/mark-card.dev';
import type { LayerChoice } from '../debug-picture/draws';
import type { DebugOverlayConfig } from '../../../makers/cosmos/galaxy/types';
import type { ObsState } from '../../../makers/cosmos/galaxy/obs';
import { isSnapshot, viewByName, views, type View } from './debug/views.dev';

export interface ViewHost {
  debug: DebugOverlayConfig & LayerChoice; obs: Pick<ObsState, 'shaderDebugMode'>; markDirty(): void;
}
const leaving = new WeakMap<ViewHost, () => void>();
export const whenLeft = (s: ViewHost, off: () => void) => { leaving.set(s, off); };

export function selectedView(s: ViewHost) {
  if (s.debug.system) return s.debug.system;
  if (s.debug.showOctree) return views.find(v => v.channel === s.debug.octreeChannel)?.id ?? 'volume';
  return 'none';
}
export function liveView(s: ViewHost) {
  const view = viewByName(selectedView(s));
  return view?.live ? view : undefined;
}
export const viewControl = (s: ViewHost) => ({
  options: Object.fromEntries(views.filter(v => !isSnapshot(v) && (!v.bare || (v.id === 'bare' || v.id === 'none'))).map(v => [v.label, v.id])),
  read: () => selectedView(s), write: (value: unknown) => { selectView(s, String(value)); },
});
export type UnknownView = { kind: 'view'; name: string; message: string };
export function requestedView(name: string): Result<View, UnknownView> {
  const view = viewByName(name);
  return view ? succeeded(view) : failed({ kind: 'view', name, message: 'Choose a view from views' });
}
export function selectView(s: ViewHost, name: string) {
  const chosenView = requestedView(name);
  if (!chosenView.ok) { noteFault(chosenView.error.message, name); return; }
  const v = chosenView.value;
  leaving.get(s)?.();
  leaving.delete(s);
  s.debug.system = v.id === 'none' ? undefined : v.id;
  s.obs.shaderDebugMode = v.mode ?? 0;
  if (v.channel) s.debug.octreeChannel = v.channel;
  s.debug.showOctree = !!v.channel;
  s.debug.markView = !v.channel && v.marks && !v.marks.catalogueAll ? v.marks : undefined;
  if (v.layers) s.debug.layers = v.layers;
  else delete s.debug.layers;
  s.markDirty();
}

export function selectPlugView(s: ViewHost, view: ViewCard) {
  selectView(s, 'none');
  s.debug.system = view.id;
  s.debug.markView = marksOf(view, view.id);
  s.markDirty();
}
