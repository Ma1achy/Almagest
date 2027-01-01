import { drawsNothing } from '../../engine/render/gpu/processor';
import { attemptAsync, succeeded } from '../../core/result';
import { KindsReader } from '../../engine/render/views/light/kinds/kinds.gpu';
import { KINDS, runsOf } from '../../engine/render/views/light/kinds/runs.dev.mjs';
import { unusable, type Answer } from '../../session/agent-tools/answer';
import type { BareSession } from '../../session/index';
import { sayFault } from '../../universe/address/faces';
import { resume, stop } from '../agent/frames/data.gpu';
import type { Waits } from '../agent/settled';

// source: OURS, a standing picture may pass over a frame that has nothing to send
const MOST_FRAMES = 4;
export async function inspectKinds(session: BareSession, waits: Waits): Answer {
  const host = session.flat?.host, device = session.gpu.lease?.device, wasHeld = session.held;
  if (!host || !device) return unusable('Wait for the first picture');
  if (drawsNothing(session.gpu.adapter?.info)) return unusable('The twin draws nothing. Open with on soft or chip');
  const opened = await KindsReader.open(device, () => host.picture.groundSeen);
  if (!opened.ok) return unusable(sayFault(opened.error));
  const reader = opened.value, before = host.lightWatch;
  host.lightWatch = { encode: (encoder, light) => { before?.encode(encoder, light); reader.encode(encoder, light); } };
  const told = await attemptAsync(async () => {
    for (let k = 0; k < MOST_FRAMES && !reader.drawn; k++) await stop(session, waits, 0, () => { host.redraw(); });
    return reader.read();
  }, why => ({ kind: 'usage', say: 'Could not read the kinds. ' + String(why) } as const));
  host.lightWatch = before;
  reader.destroy();
  if (!wasHeld) resume(session);
  if (!told.ok) return told;
  if (!told.value.ok) return unusable(sayFault(told.value.error));
  const { widthPx, heightPx, kinds } = told.value.value, pixels = KINDS.map((name, kind) => [name, kinds.reduce((sum, k) => sum + Number(k === kind), 0)] as const);
  return succeeded({ widthPx, heightPx, runs: runsOf(kinds), pixels: Object.fromEntries(pixels), lines: pixels.map(([name, n]) => `${name}: ${n} px`) });
}
