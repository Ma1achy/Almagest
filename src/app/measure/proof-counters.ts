import type { RendererSession } from '../../session/renderer-session';
import { pixelsOf } from '../../engine/body/apparent';
import type { FrameRecord } from './frame-record';
import type { Result } from './proof';

export function checkedPixels(result: Result, before: number, after: number): Result {
  if (before === after) return result;
  return { ...result, status: 'fail', measured: (after - before) + ' non-finite values replaced by the GPU reader, ' + result.measured };
}

export function counters(session: RendererSession) {
  const { frame, land, items, pool, parts } = session.renderer.inspection;
  const t = session.lastTelemetry;
  const active = parts.split(' ')[0]!.split('+');
  return {
    stars: t ? t.starfield.dynamicPrimCount + t.starfield.baseStarCount : 0,
    starLevels: t?.starfield.activeOctreeLevels ?? 0,
    splats: t?.activeSplatCount ?? 0,
    bricks: pool?.dustUsed ?? 0,
    overflow: pool?.coarse ?? 0,
    balls: frame?.order.length ?? 0,
    radiiPx: new Map(frame?.order.map((b, i) => [b.id, pixelsOf(frame, i)] as const).filter(([, r]) => r > 0)),
    rings: Number(active.includes('rings')),
    holes: Number(active.includes('hole')),
    patches: land.made.held,
    groundLevel: land.made.deepest,
    late: land.made.late,
    surfaces: items.drawn,
    points: items.points,
    over: items.over + items.noRoom,
  };
}

export type Counts = ReturnType<typeof counters>;

export function hostReadings(surface: FrameRecord, sky: FrameRecord, surfaceBytes: number, dustBytes: number, pointBytes: number) {
  const count = (record: FrameRecord, pass: string) => record.passes.reduce((n, p) =>
    n + (p.inFrame && (p.name === pass || p.name.endsWith(': ' + pass)) ? p.draws + p.dispatches : 0), 0);
  return [
    { host: 'surface', kind: 'ground objects', draws: count(surface, 'things seen'), bytes: surfaceBytes },
    { host: 'volume', kind: 'dust', draws: count(sky, 'dust march'), bytes: dustBytes },
    { host: 'points', kind: 'distant ground objects', draws: count(surface, 'points seen'), bytes: pointBytes },
  ];
}

export const passNames = (frame: FrameRecord) => frame.passes.filter(p => p.inFrame)
  .map(p => p.name || p.pipelines.join(' + ') || p.kind);

const visible = ['stars', 'splats', 'bricks', 'balls', 'rings', 'holes', 'patches', 'surfaces', 'points'] as const;
export function transitions(frames: Counts[]) {
  const changes: string[] = [];
  let blinks = 0;
  const lost = new Set<string>();
  for (let i = 1; i + 1 < frames.length; i++) {
    const before = frames[i - 1]!.radiiPx, during = frames[i]!.radiiPx, after = frames[i + 1]!.radiiPx;
    for (const [id, radiusPx] of before) {
      const nextPx = after.get(id);
      if (!during.has(id) && nextPx && Math.max(nextPx / radiusPx, radiusPx / nextPx) <= 2)
        lost.add(id + ' frame ' + (i + 1) + ' between ' + radiusPx.toFixed(1) + ' and ' + nextPx.toFixed(1) + ' px');
    }
  }
  for (const key of visible) {
    let came = 0, went = 0;
    for (let i = 1; i < frames.length; i++) {
      const n = frames[i]![key], last = frames[i - 1]![key];
      came += Math.max(0, n - last);
      went += Math.max(0, last - n);
      if (last && !n && frames[i + 1]?.[key]) blinks++;
    }
    if (came || went) changes.push(`${key} +${came}/−${went}`);
  }
  return { blinks: blinks + lost.size, changes: [...changes, ...lost] };
}
