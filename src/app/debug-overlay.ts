import { heard } from '../core/spawn';
import { FlatHost, FlatScene } from '../engine/flat';
import { anyVectorOverlayActive, debugGeometry, type OctreeDebug } from '../engine/debug-overlay';
import type { RendererSession } from '../session/renderer-session';
import { GLYPHS } from '../ui/dots';

interface Overlay { device: GPUDevice; scene: FlatScene; host?: FlatHost; ready: Promise<FlatHost | undefined> }
const overlays = new WeakMap<HTMLCanvasElement, Overlay>();

function overlayFor(canvas: HTMLCanvasElement, device: GPUDevice): Overlay {
  const held = overlays.get(canvas);
  if (held?.device === device) return held;
  held?.host?.destroy();
  const created: Overlay = { device, scene: new FlatScene(GLYPHS), ready: FlatHost.create(device, canvas, true, false).then(host => {
    if (overlays.get(canvas) !== created) { host.destroy(); return; }
    return created.host = host;
  }) };
  overlays.set(canvas, created);
  return created;
}
function draw({ scene, host }: Overlay, session: RendererSession, tree: () => OctreeDebug | null, force = false) {
  const frames = session.flightFrames();
  scene.clear();
  debugGeometry(scene, scene.space(frames.scene), session.debug, tree(), frames.scene.unitPc / 1000);
  host!.draw(scene, session.camera, frames, force);
}

export function renderDebugOverlay(canvas: HTMLCanvasElement, session: RendererSession, tree: () => OctreeDebug | null) {
  const { renderer, debug } = session, { device } = renderer;
  if (!device || renderer.bare) { overlays.get(canvas)?.host?.destroy(); overlays.delete(canvas); }
  if (!device || renderer.bare || !anyVectorOverlayActive(debug)) { canvas.style.visibility = 'hidden'; return; }
  const known = overlays.get(canvas)?.device === device, overlay = overlayFor(canvas, device);
  if (!known) heard(overlay.ready.then(() => { session.markDirty(); }), 'The debug view could not start');
  if (!overlay.host) return;
  canvas.style.visibility = 'visible';
  draw(overlay, session, tree);
}
/** Draws the lines once they can be, for a picture that is to hold them: read the canvas before anything else is waited for. */
export async function drawnOverlay(canvas: HTMLCanvasElement, session: RendererSession, tree: () => OctreeDebug | null) {
  const overlay = overlayFor(canvas, session.renderer.device!);
  if (await overlay.ready) draw(overlay, session, tree, true);
}
