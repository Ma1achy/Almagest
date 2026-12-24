import type { RendererSession } from './renderer-session';
export { missingLight } from './missing-light';

// Keep the UI live while the drawable is unavailable. A restored page may
// have the same CSS size but a different display scale or an empty swapchain.
export function runFrameLoop(session: RendererSession, canvas: HTMLCanvasElement, draw: FrameRequestCallback) {
  const {renderer} = session;
  const {gpu} = renderer;
  let hidden = false;
  let raf = 0;
  let scale = devicePixelRatio;
  const schedule = () => {
    if (renderer.ready && !raf) raf = requestAnimationFrame(tick);
  };
  const tick = (now: number) => {
    raf = 0;
    if (!renderer.ready) return;
    if (scale !== devicePixelRatio) {
      scale = devicePixelRatio;
      session.markDirty();
    }
    try {
      draw(now);
    } catch (error) {
      gpu.frameFailed(error);
    }
    schedule();
  };
  gpu.onChange = () => {
    cancelAnimationFrame(raf);
    raf = 0;
    session.markDirty();
    schedule();
  };
  const sync = () => gpu.setPaused(hidden || document.hidden || !canvas.clientWidth || !canvas.clientHeight);
  document.addEventListener('visibilitychange', sync);
  window.addEventListener('pagehide', () => { hidden = true; sync(); });
  window.addEventListener('pageshow', () => { hidden = false; sync(); });
  window.addEventListener('memorypressure', () => gpu.fail(new RangeError('Memory pressure')));
  new ResizeObserver(sync).observe(canvas);
  sync();
  schedule();
}
