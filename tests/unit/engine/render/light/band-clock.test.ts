import { expect, it } from 'vitest';
import { cellsOf, columnsOf, Pace, PARTS, pieceAt, workOn, type CellWork } from '../../../../../src/engine/render/light/band-clock.gpu';

const ROWS = 270, BAND = 8, ALL = Math.ceil(ROWS / BAND), AIM_MS = 20;

function flown(msOfCell: (band: number, part: number) => number, work: CellWork, start = 1) {
  const each: number[] = [], pace = new Pace(AIM_MS);
  pace.room = start;
  for (let cell = 0, round = 0; round < 3;) {
    const piece = pieceAt(cell, ALL, pace.room, work), cells = cellsOf(piece);
    const took = Array.from({ length: cells }, (_, i) => msOfCell(Math.floor((cell + i) / PARTS), (cell + i) % PARTS)).reduce((a, b) => a + b, 0);
    each.push(took);
    pace.told(piece.work, took);
    cell += cells;
    if (cell >= ALL * PARTS) { cell = 0; round++; }
  }
  return each;
}
const star = { rowPx: 135, columnPx: 240, reachPx: 90 }, cost = workOn([star], 480, BAND);
const lit = (band: number, part: number) => Math.hypot((band + .5) * BAND - star.rowPx, (part + .5) * 30 - 240) < star.reachPx;

it('never sends more than twice the aim, whether the sky ends or a view begins', () => {
  expect(Math.max(...flown((band, part) => lit(band, part) ? 6 : .003, cost))).toBeLessThan(40);
  expect(Math.max(...flown(() => 6, () => 1))).toBeLessThan(40);
  expect(Math.max(...flown((band, part) => lit(band, part) ? 6 : .003, () => 1, PARTS)), 'the planted fault: a whole band first, and all of them alike').toBeGreaterThan(40);
});

it('weighs the ring of a hole five times a cell beside it, so that no piece learned on smooth gas meets it whole', () => {
  const plain = { rowPx: 135, columnPx: 240, reachPx: 230 }, hole = { ...plain, core: { reachPx: 60, times: 5 } }, middle = Math.floor(135 / BAND);
  const told = pieceAt(middle * PARTS, ALL, 20, workOn([hole], 480, BAND)), untold = pieceAt(middle * PARTS, ALL, 20, workOn([plain], 480, BAND));
  const ringCells = ({ band, bands, part, parts }: typeof told) => Array.from({ length: bands * PARTS }, (_, i) => i).filter(i => i % PARTS >= part && i % PARTS < part + parts || bands > 1)
    .filter(i => Math.hypot((band + Math.floor(i / PARTS) + .5) * BAND - 135, (i % PARTS + .5) * 30 - 240) < 60).length;
  expect(ringCells(told)).toBeLessThanOrEqual(4);
  expect(ringCells(untold)).toBeGreaterThan(0);
  expect(told.work).toBeLessThanOrEqual(20);
  expect(told.parts * told.bands).toBeLessThan(untold.parts * untold.bands);
});

it('fills the aim with cheap work', () => {
  const each = flown(() => 1.4 / PARTS, () => 1);
  expect(Math.max(...each)).toBeLessThanOrEqual(AIM_MS + 1);
  expect(each.length).toBeLessThan(28);
});

it('covers each column of the picture once', () => {
  for (const groups of [5, 60, 121]) {
    const each = Array.from({ length: PARTS }, (_, part) => columnsOf({ band: 0, bands: 1, part, parts: 1, work: 0 }, groups));
    expect(each.reduce((sum, { count }) => sum + count, 0)).toBe(groups);
    each.forEach(({ first }, i) => { expect(first).toBe(i ? each[i - 1]!.first + each[i - 1]!.count : 0); });
  }
});
