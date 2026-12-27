import type { PageSession as RendererSession } from './page-session';
import { RETRY_MS } from '../engine/gpu/faults';

type FrameLoop = Pick<RendererSession, 'markDirty' | 'wantsFrame' | 'onWake' | 'scriptedRafActive' | 'timelinePlaying' | 'uncapped'> & {
  renderer: Pick<RendererSession['renderer'], 'gpu' | 'ready' | 'flat'>;
};

/** The loop runs on this long after the last frame or input, then looks only every NAP_MS. */
const AWAKE_MS = 1000, NAP_MS = 1000;

// Keep the UI live while the drawable is unavailable. A restored page may
// have the same CSS size but a different display scale or an empty swapchain.
export function runFrameLoop(session: FrameLoop, canvas: HTMLCanvasElement, draw: FrameRequestCallback, /** Most frames a second, 0: as many as the screen shows. */ most: () => number = () => 0) {
  const {renderer} = session;
  const {gpu} = renderer;
  let hidden = false;
  let raf = 0;
  let scale = devicePixelRatio;
  let nap: ReturnType<typeof setTimeout> | undefined, awake = 0;
  let channel: MessageChannel | undefined, queued = false, present = 0;
  const uncapped = () => session.uncapped && !session.scriptedRafActive && renderer.flat?.ready;
  const show = () => {
    present = 0;
    if (renderer.ready) renderer.flat?.host.present();
  };
  const next = () => {
    queued = false;
    if (uncapped()) tick(performance.now());
    else schedule();
  };
  const schedule = () => {
    clearTimeout(nap);
    if (!renderer.ready || raf || queued || renderer.flat?.directed && session.scriptedRafActive) return;
    if (!uncapped()) { raf = requestAnimationFrame(tick); return; }
    if (renderer.flat!.saturated) return;
    if (!channel) { channel = new MessageChannel(); channel.port1.onmessage = next; }
    queued = true;
    channel.port2.postMessage(null);
  };
  /** Input may move the camera without marking anything first (a key held down). */
  const stir = () => { awake = performance.now(); if (!raf) schedule(); };
  let shownAt = -Infinity;
  const tick = (now: number) => {
    raf = 0;
    clearTimeout(nap);
    if (!renderer.ready) return;
    // A quarter of a frame early is on time: the screen's own rhythm is never quite even.
    const free = !!uncapped(), flat = renderer.flat;
    if (flat && !(flat.directed && session.scriptedRafActive)) {
      flat.host.offscreen = free;
      flat.onFree = free ? schedule : undefined;
    }
    if (!free && most() && now - shownAt < 750 / most()) { schedule(); return; }
    shownAt = now;
    if (scale !== devicePixelRatio) {
      scale = devicePixelRatio;
      session.markDirty();
    }
    const due = session.wantsFrame(now);
    try {
      draw(now);
      if (free && !present) present = requestAnimationFrame(show);
    } catch (error) {
      gpu.frameFailed(error);
    }
    // Nothing to draw and nobody touches anything: look again only now and then. Whatever changes the scene wakes the loop (onWake).
    const at = performance.now();
    if (due || session.wantsFrame(now) || session.timelinePlaying) awake = at;
    if (gpu.faults.stopped) nap = setTimeout(schedule, RETRY_MS);
    else if (free || at - awake < AWAKE_MS) schedule(); else nap = setTimeout(schedule, NAP_MS);
  };
  session.onWake = () => { if (!raf) schedule(); };
  for (const e of ['keydown', 'keyup', 'pointerdown', 'pointermove', 'wheel', 'touchstart', 'focus', 'resize']) window.addEventListener(e, stir, { passive: true, capture: true });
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
