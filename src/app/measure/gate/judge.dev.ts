import type { PopFinding } from '../../../engine/run/level/pops';
import { BLOCK_PX, blockOf, blocksOf, changedIn, sampleOf, type Block, type ShownRecord } from '../../../engine/render/picture/shown/record.dev';
import type { TimelineRow } from '../../../engine/run/jobs/timeline';

// source: ESTIMATE, blocks of eight pixels even out leaves, small stones and the grain of rays; what is left may be wrong by soft indirect light, some 15 of 255 steps of the screen
export const LIGHT_OFF = 0.06, SOLID_OFF = 0.25, DEPTH_LOG2_OFF = 0.1;
// source: ESTIMATE, one block in a hundred
export const WHOLE_SHARE = 0.01;

export interface Differing { readonly share: number; readonly form: number; readonly light: number; readonly worst?: { readonly at: readonly [number, number]; readonly of: 'form' | 'light'; readonly by: number } }

function apart(a: Block, b: Block): { of: 'form' | 'light'; by: number } | undefined {
  const solid = Math.abs(a.solid - b.solid), depth = a.solid >= SOLID_OFF && b.solid >= SOLID_OFF ? Math.abs(a.depthLog2 - b.depthLog2) : 0;
  if (solid > SOLID_OFF || depth > DEPTH_LOG2_OFF) return { of: 'form', by: Math.max(solid / SOLID_OFF, depth / DEPTH_LOG2_OFF) };
  const light = Math.max(...a.light.map((x, i) => Math.abs(x - b.light[i]!)));
  return light > LIGHT_OFF ? { of: 'light', by: light / LIGHT_OFF } : undefined;
}

export function differing(size: Pick<ShownRecord, 'widthPx' | 'heightPx'>, now: Uint32Array, settled: Uint32Array): Differing {
  const count = blocksOf(size.widthPx, size.heightPx), across = Math.ceil(size.widthPx / BLOCK_PX), found = { form: 0, light: 0 };
  let worst: Differing['worst'];
  for (let block = 0; block < count; block++) {
    const off = apart(blockOf(size, now, block), blockOf(size, settled, block));
    if (!off) continue;
    found[off.of]++;
    if (!worst || off.by > worst.by) worst = { ...off, at: [(block % across) * BLOCK_PX + BLOCK_PX / 2, Math.floor(block / across) * BLOCK_PX + BLOCK_PX / 2] };
  }
  return { share: (found.form + found.light) / count, form: found.form / count, light: found.light / count, ...worst && { worst } };
}

export interface Whole { readonly byMs?: number; readonly notYetMs?: number; readonly leftAgainMs?: number; readonly curve: readonly (Differing & { readonly atMs: number })[] }
export function wholeAt(record: ShownRecord, settled: Uint32Array): Whole {
  const curve = record.turns.flatMap(({ atMs, sample }) => sample === undefined ? [] : [{ atMs, ...differing(record, sampleOf(record, sample), settled) }]);
  const first = curve.findIndex(({ share }) => share <= WHOLE_SHARE), broke = first < 0 ? undefined : curve.slice(first).find(({ share }) => share > WHOLE_SHARE);
  return { curve, ...first >= 0 && { byMs: curve[first]!.atMs }, ...first > 0 && { notYetMs: curve[first - 1]!.atMs }, ...broke && { leftAgainMs: broke.atMs } };
}

export interface Jump extends PopFinding { readonly atMs: number; readonly jumped: number; readonly uncovered: number }
export function jumpsOf(record: ShownRecord, lateAt: (atMs: number) => string, most = 5): Jump[] {
  return record.turns.flatMap(({ atMs, stands }, frame) => {
    const { change, at, jumped, uncovered } = changedIn(record, frame);
    return change > 0 ? [{ frame, atMs, pixel: at, place: stands ? 'the eye stands' : 'the eye moves', level: lateAt(atMs), size: change, cause: 'late-arrival' as const, jumped, uncovered }] : [];
  }).sort((a, b) => b.size - a.size || a.frame - b.frame).slice(0, most);
}

export interface Thrown { readonly raysShare: number | null; readonly rays: number; readonly raysSent: number; readonly workShare: number | null; readonly thrownMs: number; readonly workMs: number; readonly piecesShare: number | null; readonly pieces: number; readonly begunFor: readonly { readonly maker: string; readonly thrownMs: number; readonly pieces: number }[]; readonly untoldMs: number; readonly untold: readonly string[] }
export function thrownOf(rows: readonly TimelineRow[], raysSent: number, raysThrown: number): Thrown {
  const makers = new Map<string, { ms: number; seenMs: number; done: number; seen: number }>();
  for (const { maker, workMs, seenMs, done, seen } of rows) {
    const row = makers.get(maker) ?? { ms: 0, seenMs: 0, done: 0, seen: 0 };
    makers.set(maker, { ms: row.ms + workMs, seenMs: row.seenMs + seenMs, done: row.done + done, seen: row.seen + seen });
  }
  const all = [...makers].filter(([, { done }]) => done), told = all.filter(([, { seen }]) => seen), untold = all.filter(([, { seen }]) => !seen);
  const sum = (pick: (row: { ms: number; seenMs: number; done: number; seen: number }) => number, of = told) => of.reduce((total, [, row]) => total + pick(row), 0);
  const workMs = sum(row => row.ms), thrownMs = workMs - sum(row => row.seenMs), done = sum(row => row.done), pieces = done - sum(row => row.seen);
  return { raysShare: raysSent ? raysThrown / raysSent : null, rays: raysThrown, raysSent, workShare: workMs ? thrownMs / workMs : null, thrownMs, workMs, piecesShare: done ? pieces / done : null, pieces,
    begunFor: told.map(([maker, row]) => ({ maker, thrownMs: row.ms - row.seenMs, pieces: row.done - row.seen })).filter(row => row.pieces).sort((a, b) => b.thrownMs - a.thrownMs),
    untoldMs: sum(row => row.ms, untold), untold: untold.map(([maker]) => maker) };
}
