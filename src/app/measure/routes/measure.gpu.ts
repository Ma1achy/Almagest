import { profileMs } from '../../../core/tape/profile';
import { attemptAsync, succeeded } from '../../../core/result';
import type { CameraState } from '../../../engine/render/camera/flight/state';
import { frameRing } from '../../../engine/run/profile/frame-ring.dev';
import { unusable } from '../../../session/agent-tools/answer';
import type { BareSession } from '../../../session/index';
import type { Live } from '../../../session/plug/contract';
import { LIMITS } from '../chip.dev';
import { referenceSum } from '../bench/reference.gpu';
import type { Trial } from '../bench/repeated.dev';
import { observeTransfers } from '../frame/memory/transfers.gpu';
import { measureHeap } from '../frame/memory/heap.dev';

export async function meter(session: BareSession, live: Live) {
  const { flat, gpu: { lease } } = session;
  if (!flat || !lease || !session.ready || session.held) return unusable('Start the picture with run before measuring');
  const { device } = lease, { host, numbers } = flat;
  const reference = await referenceSum(device);
  if (!reference.ok) return reference;
  const sum = reference.value;
  const observed = observeTransfers(device);
  if (!observed.ok) {
    sum?.destroy();
    return unusable('Could not observe device transfers. ' + String(observed.error.cause));
  }
  const transfers = observed.value;
  const time = host.time;
  const frame = async (camera: CameraState, advance: () => void) => {
    await time?.pending;
    const index = host.stats.frame, row = frameRing.frames;
    const start = profileMs();
    Object.assign(session.camera, camera, { place: camera.place, aim: camera.aim, orbitDistance: camera.orbitDistance });
    advance();
    const moveMs = profileMs() - start;
    host.redraw();
    const heap = measureHeap(live);
    let memory;
    try { await live.turn(); } finally { memory = heap(); }
    if (!lease.active || !session.ready || live.failure()) return unusable(live.failure() || 'Device changed during the run');
    if (host.stats.frame !== index + 1 || frameRing.frames !== row + 1) return unusable('Expected one frame. Run bench with the page visible and frame rate capped');
    const events = transfers.take();
    session.held = true;
    let sumTime;
    try {
      sumTime = sum && await sum.measure(host.stats.frame);
      if (sumTime && !sumTime.ok) return sumTime;
      await time?.pending;
      await device.queue.onSubmittedWorkDone();
    } finally { session.held = false; }
    if (time && (time.frame !== host.stats.frame || time.ms === null)) return unusable('The device did not return a timestamp for this frame');
    const chipMs = time?.ms ?? null, sumMs = sumTime?.value ?? null;
    if (Math.max(chipMs ?? 0, sumMs ?? 0) > LIMITS.pieceMs) return unusable('Stopped at the ' + LIMITS.pieceMs + ' ms chip limit. Use a smaller --size');
    const reply = frameRing.get(row, 'answeredAtMs') > 0;
    const writes = events.filter(e => e.operation === 'sent buffer');
    const workerMs = frameRing.get(row, 'workerMs');
    return succeeded({
      pageMs: numbers.pageMs + moveMs, workerMs, chipMs, sumMs,
      chipPerSum: chipMs !== null && sumMs && sumMs > 0 ? chipMs / sumMs : null,
      allocatedRowBytes: reply ? flat.answer!.reading.allocatedRowBytes : 0,
      ...memory,
      jobs: frameRing.get(row, 'jobs'), buffersSent: writes.length, buffersMade: events.filter(e => e.operation === 'made buffer').length,
      sentBytes: writes.reduce((n, e) => n + e.bytes!, 0), late: numbers.late,
      rays: null, stepsPerRay: null,
    } satisfies Trial);
  };
  return succeeded({
    async ready() { await time?.pending; await device.queue.onSubmittedWorkDone(); },
    frame: async (...args: Parameters<typeof frame>) => {
      const measured = await attemptAsync(() => frame(...args), cause => ({ kind: 'usage', say: 'Frame measurement failed. ' + String(cause) } as const));
      return measured.ok ? measured.value : measured;
    },
    close() { transfers.stop(); sum?.destroy(); },
  });
}
