import { expect, it } from 'vitest';
import { differing, jumpsOf, thrownOf, wholeAt } from '../../../../../src/app/measure/gate/judge.dev';
import { blocksOf, BLOCK_WORDS, spacingMs, type ShownRecord, type ShownTurn } from '../../../../../src/engine/render/picture/shown/record.dev';
import type { TimelineRow } from '../../../../../src/engine/run/jobs/timeline';

const size = { widthPx: 160, heightPx: 80 }, blocks = blocksOf(160, 80);
interface Look { light?: number; solid?: number; depthM?: number }
const picture = (look: (block: number) => Look) => Uint32Array.from(Array.from({ length: blocks }, (_, block) => {
  const { light = .5, solid = 1, depthM = 100 } = look(block), sum = Math.round(64 * 255 * light), solids = Math.round(64 * solid);
  return [sum | sum << 16, sum | solids << 16, Math.round(solids * 256 * (Math.log2(depthM) + 16))];
}).flat());
const ground = picture(() => ({}));

it('lets leaves and soft light be missing, and names a moved coast and a wrong sun', () => {
  expect(differing(size, picture(block => ({ light: .52, solid: block % 2 ? .85 : 1 })), ground).share).toBe(0);
  expect(differing(size, picture(block => block < 10 ? { solid: 0 } : block < 20 ? { depthM: 120 } : {}), ground)).toMatchObject({ share: 20 / blocks, form: 20 / blocks, light: 0, worst: { of: 'form', at: [4, 4] } });
  expect(differing(size, picture(() => ({ light: .7 })), ground)).toMatchObject({ share: 1, form: 0, light: 1 });
});
const recordOf = (pictures: Uint32Array[], atMs: number[], turns: Partial<ShownTurn>[] = [], changes = new Uint32Array(4 * pictures.length)): ShownRecord => {
  const samples = new Uint32Array(pictures.length * blocks * BLOCK_WORDS);
  pictures.forEach((one, i) => samples.set(one, i * one.length));
  return { ...size, changes, samples, lost: 0, turns: atMs.map((ms, sample) => ({ atMs: ms, stands: true, cut: false, last: false, sample, ...turns[sample] })) };
};
it('tells when the picture was first whole, between which looks, and that it was lost again', () => {
  const empty = picture(() => ({ solid: 0, light: 0 }));
  expect(wholeAt(recordOf([empty, ground, empty, ground], [10, 60, 110, 900]), ground)).toMatchObject({ byMs: 60, notYetMs: 10, leftAgainMs: 110 });
  expect(wholeAt(recordOf([empty, empty], [10, 60]), ground)).not.toHaveProperty('byMs');
});
it('puts the largest jump first, with its pixel and what was late', () => {
  const changes = Uint32Array.from([0, 0, 0, 0, (512 << 22 | 165) >>> 0, 7, 3, 100, (100 << 22) >>> 0, 0, 0, 100]);
  expect(jumpsOf(recordOf([ground, ground, ground], [0, 20, 40], [{}, { stands: false }], changes), atMs => 'late at ' + atMs)).toMatchObject([
    { atMs: 20, pixel: [5, 1], size: 512 / 1023, jumped: 7, uncovered: 3, place: 'the eye moves', level: 'late at 20' }, { atMs: 40, place: 'the eye stands' }]);
});
it('counts work as thrown away only where its use is told', () => {
  const row = (maker: string, done: number, seen: number, workMs: number, seenMs: number) => ({ maker, done, seen, workMs, seenMs }) as TimelineRow;
  expect(thrownOf([row('ground', 4, 3, 100, 60), row('ground', 1, 1, 20, 20), row('volumes', 9, 0, 500, 0)], 1000, 250)).toMatchObject({ raysShare: .25, workShare: 1 / 3, thrownMs: 40, pieces: 1, piecesShare: .2, untoldMs: 500, untold: ['volumes'] });
  expect(thrownOf([], 0, 0)).toMatchObject({ raysShare: null, workShare: null });
});
it('has room for the samples of two minutes', () => {
  let atMs = 0, taken = 0;
  while (atMs < 120_000) { atMs += spacingMs(atMs, 280); taken++; }
  expect(taken).toBeLessThan(280);
});
