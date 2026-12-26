import { heard } from '../core/spawn';
import { anyVectorOverlayActive, debugGeometry, type OctreeDebug } from '../engine/debug-overlay';
import { liveView } from '../engine/view-choice';
import type { RendererSession } from '../session/renderer-session';
import { drawFlat, drawnFlat, dropFlat, type Fill } from '../ui/flat-canvas';

/** What the live view last put over the picture. */
const laid = new WeakMap<RendererSession, Fill>();
const whole = (session: RendererSession, tree: () => OctreeDebug | null): Fill => (out, frames) => {
  laid.get(session)?.(out, frames);
  debugGeometry(out, out.space(frames.scene), session.debug, tree(), frames.scene.unitPc / 1000);
};

export function renderDebugOverlay(canvas: HTMLCanvasElement, session: RendererSession, tree: () => OctreeDebug | null) {
  const { renderer, debug } = session, { device } = renderer;
  if (!liveView(session)?.flat) laid.delete(session);
  if (!device || renderer.bare) dropFlat(canvas);
  if (!device || renderer.bare || !laid.has(session) && !anyVectorOverlayActive(debug)) { canvas.style.visibility = 'hidden'; return; }
  const waits = drawFlat(canvas, device, session, whole(session, tree));
  if (waits) heard(waits.then(() => { session.markDirty(); }), 'The debug view could not start');
  else canvas.style.visibility = 'visible';
}
/** Draws the lines once they can be, for a picture that is to hold them: read the canvas before anything else is waited for. */
export const drawnOverlay = (canvas: HTMLCanvasElement, session: RendererSession, tree: () => OctreeDebug | null) =>
  drawnFlat(canvas, session.renderer.device!, session, whole(session, tree));

/** Lays a live view over the picture, where it stays until another is chosen. */
export async function layOver(canvas: HTMLCanvasElement, session: RendererSession, tree: () => OctreeDebug | null, fill: Fill) {
  laid.set(session, fill);
  await drawnOverlay(canvas, session, tree);
  if (laid.get(session) === fill) canvas.style.visibility = 'visible';
}
