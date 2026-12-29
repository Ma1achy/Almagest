import type { Engine } from './engine';
import type { FrameTelemetry } from '../engine/renderer';

export async function agentFrame<T>(e:Engine, untilMs:number, settled:boolean, read:(frame:FrameTelemetry)=>T, signal?:AbortSignal) {
  const s=e.session;
  const before=s.lastTelemetry;
  s.markDirty();
  while (true) {
    const now=await new Promise<number>(requestAnimationFrame);
    signal?.throwIfAborted();
    if (now>untilMs) throw Error('Frame not ready. Inspect frame');
    const frame=s.lastTelemetry;
    if (e.trip || e['arriving'] || e['landing'] || e['onward'] || e['coming'] || s.universe?.travelling || s.dirty ||
        !frame || frame===before || frame.held || frame.preparing || settled && !s.atRest(now)) continue;
    return read(frame);
  }
}
