import { madeRecord } from '../../../../core/loading/maker-request';
import { broken } from '../../../../core/result';
import type { Vector3 } from '../../../../core/math/vec';
import type { SkyBand } from '../../../../engine/render/volume/clouds/gives';
import { pageBlocks, PAGE_WORDS } from '../../../../engine/render/volume/clouds/page-blocks';
import type { CloudPageInput } from '../../../../engine/render/volume/clouds/pack';
import type { Core } from '../core';
import type { PagePlan } from './plan';

// source: page.rs spread and slopes keep four rows to either side. Two such margins fit in half a band.
const ROWS = 16;
// source: page.rs BL, only the finest unexpanded bounds cross a hand.
const BLOCK = 8;

export interface Range { readonly first: number; readonly end: number }

export function ranges(size: number, hands: number): Range[] {
  const blocks = Math.ceil(size / BLOCK), count = Math.min(hands, blocks);
  const edge = (i: number) => Math.min(size, BLOCK * Math.round(i * blocks / count));
  return Array.from({ length: count }, (_, i) => ({ first: edge(i), end: edge(i + 1) }));
}

function* rows(core: Core, c: Vector3, { size, halfKm, cutKm = 0 }: PagePlan, { first, end }: Range) {
  madeRecord(core.begin_page(...c, halfKm, size, cutKm), 'the bands of a cloud page');
  if (first) madeRecord(core.first_row(first), 'the first row of a band');
  const words = new Uint32Array((end - first) * size * PAGE_WORDS);
  for (let row = first; row < end; row += ROWS) {
    madeRecord(core.page_rows(Math.min(ROWS, end - row)), 'rows of a cloud page');
    words.set(new Uint32Array(core.memory.buffer, core.at(), core.size()), (row - first) * size * PAGE_WORDS);
    yield;
  }
  return words;
}

function heights(core: Core) {
  return new Float32Array(core.memory.buffer, core.at(), core.size()).slice();
}

export function* layBands(core: Core, c: Vector3, page: PagePlan): Generator<void, CloudPageInput> {
  const words = yield* rows(core, c, page, { first: 0, end: page.size });
  madeRecord(core.end_page(), 'the clear heights of a cloud page');
  return { c, halfKm: page.halfKm, size: page.size, words, spans: heights(core) };
}

export function* layRange(core: Core, c: Vector3, page: PagePlan, range: Range): Generator<void, SkyBand> {
  const words = yield* rows(core, c, page, range);
  madeRecord(core.page_limits(), 'the bounds of a cloud band');
  return { ...range, words, limits: heights(core) };
}

// The joined page as the sky of this hand, so that what is read from it can be laid here
export function takePage(core: Core, { c, halfKm, size }: CloudPageInput, bands: readonly SkyBand[]): void {
  const start = core.room(size * size * PAGE_WORDS);
  for (const { first, words } of bands) new Uint32Array(core.memory.buffer, start + 4 * first * size * PAGE_WORDS, words.length).set(words);
  madeRecord(core.take_page(...c, halfKm, size), 'a page from other hands');
}

export function joinBands(core: Core, c: Vector3, { size, halfKm }: PagePlan, bands: readonly SkyBand[]): CloudPageInput {
  const ordered = [...bands].sort((a, b) => a.first - b.first);
  const count = bands.reduce((sum, band) => sum + band.limits.length, 0);
  const start = core.room(count);
  const limits = new Float32Array(core.memory.buffer, start, count);
  let next = 0, at = 0;
  for (const band of ordered) {
    if (band.first !== next || band.words.length !== (band.end - next) * size * PAGE_WORDS) broken('Lay each cloud row once');
    limits.set(band.limits, at);
    next = band.end;
    at += band.limits.length;
  }
  if (next !== size) broken('Finish all cloud bands before joining');
  madeRecord(core.join_limits(size), 'the clear heights across cloud bands');
  const { words, side } = pageBlocks([{ size, words: ordered.map(band => band.words) }]);
  return { c, halfKm, size, words, blockSide: side, spans: heights(core) };
}
