import { expect, it } from 'vitest';
import { Pieces } from '../../../../src/core/tape/pieces-watch';
import { pieceLines, programLines } from '../../../../src/session/inquiry/survey/stalls';

it('keeps each long piece with its longest parts, sums the short ones, and ends a piece where the next begins', () => {
  let now = 0;
  const pieces = new Pieces(() => now);
  pieces.begin('picture asked for');
  now = 30;
  pieces.part('ground', 20);
  pieces.part('stars', 5);
  pieces.part('ground', 4);
  now = 80;
  pieces.begin('word of a hand, paused planet relief');
  now = 83;
  pieces.begin('word of a hand, paused planet relief');
  now = 85;
  pieces.begin('end');
  const told = pieces.tell();
  pieces.stop();
  expect(told.rows).toEqual([{ what: 'picture asked for', startMs: 0, ms: 80, parts: [{ what: 'ground', ms: 24 }, { what: 'stars', ms: 5 }] }]);
  expect(told.sums).toEqual([{ what: 'picture asked for', times: 1, ms: 80, mostMs: 80 }, { what: 'word of a hand, paused planet relief', times: 2, ms: 5, mostMs: 3 }]);
  const lines = pieceLines('frame worker', told, ms => ms + 1000);
  expect(lines[0]).toBe('frame worker: busy 85 of 85 ms, 1 pieces over 50 ms');
  expect(lines.at(-1)).toBe('at 1000 ms frame worker 80 ms, picture asked for: ground 24, stars 5');
});

it('tells of work that nobody named by the turn that came late', async () => {
  const pieces = new Pieces(), end = performance.now() + 120;
  while (performance.now() < end);
  await new Promise(done => { setTimeout(done, 40); });
  const [row] = pieces.tell().rows;
  pieces.stop();
  expect(row?.what).toBe('not named');
  expect(row!.ms).toBeGreaterThan(90);
});

it('says when a slow program was asked for, begun and ready, and which one still is not', () => {
  const all = [{ label: 'quick', askedMs: 10, begunMs: 10, readyMs: 20 }, { label: 'water', askedMs: 10, begunMs: 500, readyMs: 8000 }, { label: 'crystal', askedMs: 100 }];
  expect(programLines(all, 900)).toEqual(['program water: asked 10, begun 500, ready 8000, 7990 ms', 'program crystal: asked 100, not begun, not ready']);
});
