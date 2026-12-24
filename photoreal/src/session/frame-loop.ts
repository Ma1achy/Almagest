import type { RendererSession } from './renderer-session';
import { channelNotes, transportKey } from '../photometric/spectra';
import { seenObs } from '../photometric/scene/units';
import { noteText } from '../photometric/physics/spectrum/passband';

/** What the drawn channels leave out, one line each; empty when nothing is. */
export const missingLight = (session: RendererSession) => {
  const notes = channelNotes(seenObs(session.params, session.camera, session.obs));
  return notes.map((n, c) => n ? noteText(session.obs.bandLabels[c]!, n) : '').filter(Boolean);
};
// The picture never leaves physics out in silence: the note stays on screen
// for as long as the channels need it.
function missingLightNote(session: RendererSession) {
  let key = '';
  return () => {
    const next = transportKey(seenObs(session.params, session.camera, session.obs));
    if (next === key) return;
    key = next;
    const lines = missingLight(session);
    let el = document.getElementById('missing-light');
    if (!lines.length) { el?.remove(); return; }
    if (!el) {
      el = document.createElement('div');
      el.id = 'missing-light';
      el.setAttribute('role', 'note');
      el.style.cssText = 'position:fixed;left:12px;bottom:12px;max-width:min(560px,90vw);padding:8px 10px;' +
        'background:rgba(0,0,0,.72);color:#eee;font:12px/1.4 system-ui,sans-serif;white-space:pre-line;pointer-events:none;z-index:5';
      document.body.appendChild(el);
    }
    el.textContent = lines.join('\n');
  };
}

// Keep the UI live while the drawable is unavailable. A restored page may
// have the same CSS size but a different display scale or an empty swapchain.
export function runFrameLoop(session: RendererSession, canvas: HTMLCanvasElement, draw: FrameRequestCallback) {
  const {renderer} = session;
  const {gpu} = renderer;
  const note = missingLightNote(session);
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
      note();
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
