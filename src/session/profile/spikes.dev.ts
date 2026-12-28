import { frameRing } from '../../engine/run/profile/frame-ring.dev';
import { succeeded, failed, type Result } from '../../core/result';
import type { VerbFault } from '../plug/contract';

const round = (x: number) => Math.round(x * 10) / 10;

interface Spikes { summary: string; overMs: number; frames: number; causes: object[]; last: { frame: number; atSeconds: number; ms: number; cause: string }[]; next: string }

export function spikes([action, limit]: readonly string[]): Result<Spikes, VerbFault> {
  if (action === 'over') {
    const ms = Number(limit);
    if (!(ms >= 0)) return failed({ kind: 'usage', say: 'Give milliseconds, such as spikes over 30' });
    frameRing.overMs = ms;
  }
  frameRing.judge();
  const causes = [...frameRing.causes].sort((a, b) => b[1].totalMs - a[1].totalMs);
  const total = causes.reduce((n, [, t]) => n + t.count, 0);
  return succeeded({
    summary: total ? `${total} of ${frameRing.frames} frames over ${frameRing.overMs} ms, most time to ${causes[0]![0]}`
      : `No frame of ${frameRing.frames} over ${frameRing.overMs} ms`,
    overMs: frameRing.overMs,
    frames: frameRing.frames,
    causes: causes.slice(0, 12).map(([cause, t]) => ({ cause, count: t.count, meanMs: round(t.totalMs / t.count), longestMs: round(t.longestMs) })),
    last: frameRing.spikes.slice(-10).map(k => ({ frame: k.frame, atSeconds: round(k.atMs / 1000), ms: round(k.costMs), cause: k.cause })),
    next: total ? 'profile frame ' + frameRing.spikes.at(-1)!.frame : 'spikes over 16',
  });
}
