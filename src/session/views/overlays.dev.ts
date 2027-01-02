import { failed, succeeded, type Result } from '../../core/result';
import { marksOf } from '../../engine/render/views/debug/mark-card.dev';
import { pictureMode } from '../../engine/render/picture/mode';
import { viewsIn } from '../plug/register';
import { plugs } from '../plug/cards';
import { views, viewByName } from '../../engine/render/views/debug/views.dev';
import { selectView, type ViewHost } from '../../engine/render/views/view-choice.dev';

const worldViews = viewsIn(plugs).flatMap(card => {
  const marks = marksOf(card, card.id);
  return marks ? [{ ...card, marks }] : [];
});

export const overlayViews = [...views.filter(view => view.marks && !view.onBare?.waits), ...worldViews];

export function listedOverlays({ debug }: ViewHost) {
  return overlayViews.map(({ id, label, sentence }) => {
    const on = debug.overlays?.find(overlay => overlay.id === id);
    return { name: id, label, shows: sentence, strength: on?.strength ?? 0, through: on?.through ?? false };
  });
}

export type OverlayFault = { readonly kind: 'overlay' | 'strength'; readonly message: string };

export function showOverlay(host: ViewHost, name: string, strength = 1, through = false): Result<ReturnType<typeof listedOverlays>, OverlayFault> {
  if (name.toLowerCase() === 'none') {
    delete host.debug.overlays;
    host.debug.showAxesAndDustBox = false;
    host.markDirty();
    return succeeded(listedOverlays(host));
  }
  const view = viewByName(name) ?? worldViews.find(view => view.id === name.toLowerCase() || view.label.toLowerCase() === name.toLowerCase() || view.aliases?.includes(name.toLowerCase()));
  if (!view?.marks || !overlayViews.some(overlay => overlay.id === view.id)) {
    return failed({ kind: 'overlay' as const, message: 'Choose a name from overlays' });
  }
  if (!Number.isFinite(strength) || strength < 0 || strength > 1) {
    return failed({ kind: 'strength' as const, message: 'Give an overlay strength from 0 to 1' });
  }
  const current = host.debug.overlays ?? [], index = current.findIndex(overlay => overlay.id === view.id);
  const next = [...current];
  if (strength) next.splice(index < 0 ? next.length : index, Number(index >= 0), { id: view.id, marks: view.marks, strength, through });
  else if (index >= 0) next.splice(index, 1);
  host.debug.overlays = next.length ? next : undefined;
  if (strength && pictureMode(host.debug.system) !== 'light') selectView(host, 'none');
  else host.markDirty();
  return succeeded(listedOverlays(host));
}
