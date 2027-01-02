import type { BareSession } from '../index';
import { pieceBegins } from '../../core/tape/pieces';
import type { PicturesUnderGuard } from '../../core/tape/visitor';
import { heard } from '../../core/workers/spawn';
import { profileMs } from '../../core/tape/profile';

type FrameLoop = Pick<BareSession, 'markDirty' | 'wantsFrame' | 'onWake' | 'uncapped' | 'gpu' | 'ready' | 'flat'>;

const AWAKE_MS = 1000;

export function runFrameLoop(session: FrameLoop, canvas: HTMLCanvasElement, draw: FrameRequestCallback, most: () => number = () => 0, nowMs: () => number = profileMs) {
  const { gpu } = session;
  let hidden = false;
  let raf = 0;
  let scale = devicePixelRatio;
  let awake = 0;
  let channel: MessageChannel | undefined, queued = false, present = 0;
  const uncapped = () => session.uncapped && session.flat?.ready;
  const show = () => {
    present = 0;
    if (session.ready) session.flat?.host.present();
  };
  const next = () => {
    queued = false;
    if (uncapped()) tick(nowMs());
    else schedule();
  };
  const schedule = () => {
    if (!session.ready || raf || queued) return;
    if (!uncapped()) { raf = requestAnimationFrame(tick); return; }
    if (session.flat!.saturated) return;
    if (!channel) { channel = new MessageChannel(); channel.port1.onmessage = next; }
    queued = true;
    channel.port2.postMessage(null);
  };
  const stir = () => { awake = nowMs(); if (!raf) schedule(); };
  let shownAt = -Infinity;
  let pictures: PicturesUnderGuard | undefined;
  // source: tools/cli/gpu-safe/paced.js, only a page under the guard has it, and only that one loads who counts its pieces
  if ('paced' in globalThis) heard(import('../../core/tape/visitor').then(({ watchPictures }) => { pictures = watchPictures(nowMs); }), 'What counts the pieces of a picture under the guard');
  const tick = (now: number) => {
    raf = 0;
    if (!session.ready) return;
    pieceBegins('frame of the page');
    pictures?.begin();
    const free = !!uncapped(), flat = session.flat;
    if (flat) {
      flat.host.offscreen = free;
      flat.onFree = free ? schedule : undefined;
    }
    if (!free && most() && now - shownAt < 750 / most()) { schedule(); return; }
    shownAt = now;
    if (scale !== devicePixelRatio) {
      scale = devicePixelRatio;
      session.markDirty();
    }
    const due = session.wantsFrame();
    try {
      draw(now);
      if (free && !present) present = requestAnimationFrame(show);
    } catch (error) {
      gpu.frameFailed(error);
    }
    if (pictures) heard(pictures.end(), 'The pieces of a picture under the guard');
    if (due || session.wantsFrame()) awake = now;
    if (!gpu.faults.stopped && (free || now - awake < AWAKE_MS)) schedule();
  };
  session.onWake = () => { if (!raf) schedule(); };
  for (const e of ['keydown', 'keyup', 'pointerdown', 'pointermove', 'wheel', 'touchstart', 'focus', 'resize']) window.addEventListener(e, stir, { passive: true, capture: true });
  gpu.onChange = () => {
    cancelAnimationFrame(raf);
    raf = 0;
    if (gpu.paused) session.flat?.restFrameRate();
    session.markDirty();
    schedule();
  };
  const sync = () => gpu.setPaused(hidden || document.hidden || !canvas.clientWidth || !canvas.clientHeight);
  document.addEventListener('visibilitychange', sync);
  window.addEventListener('pagehide', () => { hidden = true; sync(); });
  window.addEventListener('pageshow', () => { hidden = false; sync(); });
  window.addEventListener('memorypressure', () => gpu.fail(new RangeError('Memory pressure')));
  new ResizeObserver(() => { sync(); session.markDirty(); }).observe(canvas);
  sync();
  schedule();
}
