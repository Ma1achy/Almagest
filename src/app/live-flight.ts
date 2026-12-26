import type { HeadlessSessionApi } from '../headless';
import { runFrameLoop } from '../session/frame-loop';
import type { RendererSession } from '../session/renderer-session';
import { bareFlight } from './bare-flight';

export function playFlight(flight: Pick<NonNullable<HeadlessSessionApi['flight']>, 'move' | 'last' | 'ready'>, fps: number) {
  let startMs: number | undefined, previous = -1;
  return (nowMs: number) => {
    if (!flight.ready() || previous === flight.last) return;
    startMs ??= nowMs;
    const frame = Math.min(flight.last, Math.floor((nowMs - startMs) * fps / 1000));
    if (frame !== previous) flight.move(frame);
    previous = frame;
  };
}

export async function liveFlight(session: RendererSession, canvas: HTMLCanvasElement, api: HeadlessSessionApi) {
  const { width, height } = session.camera;
  const status = document.createElement('output');
  status.style.cssText = 'position:fixed;left:1em;top:1em;color:white;background:#101820;font:16px monospace;padding:1em';
  function show(line: string) {
    status.textContent = line;
    if (!status.isConnected) document.body.append(status);
  }
  show('Preparing the web');
  const fps = 1000;
  const flight = api.flight = await bareFlight(session, width, height, fps, show);
  status.remove();
  const advance = playFlight(flight, fps);
  runFrameLoop(session, canvas, now => {
    if (flight.row?.frame === flight.last && flight.ready()) {
      session.renderer.flat?.host.present();
      session.scriptedRafActive = true;
    } else advance(now);
  });
}
