import { heard } from '../core/spawn';
import { FlatHost, FlatScene } from '../engine/flat';
import { anyVectorOverlayActive, debugGeometry, type OctreeDebug } from '../engine/debug-overlay';
import type { RendererSession } from '../session/renderer-session';
import { GLYPHS } from '../ui/dots';

const overlays = new WeakMap<HTMLCanvasElement, { device: GPUDevice; scene: FlatScene; host?: FlatHost }>();

export function renderDebugOverlay(canvas: HTMLCanvasElement, session: RendererSession, tree: () => OctreeDebug | null) {
  const { renderer, debug, camera } = session, { device } = renderer;
  let overlay = overlays.get(canvas);
  if (overlay && (overlay.device !== device || renderer.bare)) {
    overlay.host?.destroy();
    overlays.delete(canvas);
    overlay = undefined;
  }
  if (!device || renderer.bare || !anyVectorOverlayActive(debug)) {
    canvas.style.visibility = 'hidden';
    return;
  }
  if (!overlay) {
    const created = { device, scene: new FlatScene(GLYPHS), host: undefined as FlatHost | undefined };
    overlays.set(canvas, created);
    heard(FlatHost.create(device, canvas, true, false).then(host => {
      if (overlays.get(canvas) !== created) { host.destroy(); return; }
      created.host = host;
      session.markDirty();
    }), 'The debug view could not start');
    return;
  }
  if (!overlay.host) return;
  canvas.style.visibility = 'visible';
  const frames = session.flightFrames(), scene = overlay.scene;
  scene.clear();
  debugGeometry(scene, scene.space(frames.scene), debug, tree(), frames.scene.unitPc / 1000);
  overlay.host.draw(scene, camera, frames);
}
