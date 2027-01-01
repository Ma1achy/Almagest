import { mkdtempSync, rmSync, utimesSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, expect, it } from 'vitest';
import { writePng } from '../png.mjs';
import { exposureNote, inStatus, judgePictures, lateNote, viewOf } from './pictures.mjs';
import { kindsFile, readKinds, saveKinds } from './kinds-file.mjs';
import { saidBefore } from './visit-log.mjs';

const dir = mkdtempSync(join(tmpdir(), 'judge-')), W = 200, H = 160;
afterAll(() => rmSync(dir, { recursive: true, force: true }));
function save(name, black, atS) {
  const file = join(dir, name);
  writePng(file, W, H, Uint8Array.from({ length: 3 * W * H }, (_, k) => { const n = Math.floor(k / 3), x = n % W, y = Math.floor(n / W); return black(x, y) ? 0 : 150 + Math.round(x / 20); }));
  utimesSync(file, atS, atS);
  return file;
}
const square = (x, y) => x >= 60 && x < 70 && y >= 40 && y < 50, other = (x, y) => x >= 140 && x < 150 && y >= 100 && y < 110;

it('names the view of a picture by its file, without commit and size', () => {
  expect(viewOf('/a/seasteps-bone-orbit-160b7e5b6.png')).toBe('bone-orbit');
  expect(viewOf('one-meadow-cef7da9ec-800x500-60000.png')).toBe('one-meadow');
});

it('tells new faults from old ones against the last earlier picture of the same view', () => {
  save('moon-globe-aaaaaaaaa.png', square, 1000);
  const now = save('moon-globe-bbbbbbbbb.png', (x, y) => square(x, y) || other(x, y), 2000);
  const { rows, summary } = judgePictures([now], { before: dir });
  expect(rows.map(({ fault, x, is }) => [fault, x, is]).sort()).toEqual([['lone black square', 140, 'new'], ['lone black square', 60, 'old']].sort());
  expect(summary).toMatchObject({ pictures: 1, faults: 2, new: 1 });
});

it('is silent on a picture without a fault and says what it could not read', () => {
  const { rows, notes } = judgePictures([save('mars-ground-ccccccccc.png', () => false, 3000)]);
  expect(rows).toEqual([]);
  expect(notes.join()).toContain('no log of the visit');
});

const log = said => ['> go bone-orbit --arrive 9ms {}', '> stop --within 3 5ms {"late":{"count":2,"what":["ground 1"]},"passes":["cut', ...said, 'look /p/bone-orbit-1.png true', 'GPU STOP {"why":"x"}'].join('\n');
it('reads the log up to the picture, also where an answer is cut off', () => {
  const status = '> light-picture status 4ms {"rounds":7,"waterTriangles":{"chosen":9,"laid":9},"groundUnshaded":{"pixels":3,"last":[4,5]},"lacks":[{"part":"things","says":"no rows"}],"refused":{"count":1,"said":["a"]}}';
  const said = saidBefore(log([status, ...[1, 2, 3].map(x => `> pixel ${x} 1 2ms {"hit":{"waterTriangle":null}}`)]), '/q/bone-orbit-1.png');
  expect(inStatus(said, { sea: true }).map(({ fault }) => fault)).toEqual(['refused by the chip', 'laid without things', 'ground without a hit', 'sea is due and no pixel asked has any', 'the visit was stopped after this picture']);
  expect(lateNote(said)).toEqual(['late when taken: 2, first ground 1']);
  expect(inStatus(said, {}).map(({ fault }) => fault)).not.toContain('sea is due and no pixel asked has any');
  expect(inStatus(saidBefore(log([status, '> pixel 1 1 2ms {"waterTriangle":7}', '> pixel 2 1 2ms {"waterTriangle":null}', '> pixel 3 1 2ms {"waterTriangle":null}']), 'bone-orbit-1.png'), { sea: true }).some(({ fault }) => fault.startsWith('sea'))).toBe(false);
});
it('tells a change of light from a change of metering', () => {
  const shot = (exposure, referenceWm2Sr, light = 'plain') => saidBefore(`open --system light-picture/${light}\n> light-picture status 4ms ${JSON.stringify({ exposure, referenceWm2Sr })}\nlook /p/a.png true`, 'a.png');
  expect(exposureNote(shot('held', 20), shot('held', 20))[0]).toContain("the scene's own");
  expect(exposureNote(shot('metered', 80), shot('metered', 20))[0]).toContain('2.00 stops darker');
  expect(exposureNote(shot('metered', 10), shot('held', 20))[0]).toContain('1.00 stops brighter');
  expect(exposureNote(shot('metered', 10, 'portrait'), shot('held', 20))[0]).toContain('exposure not known');
  expect(exposureNote(saidBefore('> light-picture status 4ms {"referenceWm2Sr":3}\nlook /p/a.png true', 'a.png'), shot('held', 20))[0]).toContain('does not say');
  const told = picture => ({ status: { exposure: 'metered', picture, referenceWm2Sr: 40 } });
  expect(exposureNote(told('plain'), told('plain'))[0]).toContain("the scene's own");
  expect(exposureNote(told('look'), told('plain'))[0]).toContain('exposure not known');
  const look = hold => ({ status: { exposure: 'held', picture: 'look', hold, referenceWm2Sr: 40 } });
  expect(exposureNote(look('signature:1,2'), look('signature:1,2'))[0]).toContain("the scene's own");
  expect(exposureNote(look('signature:1,2'), look('signature:1,3'))[0]).toContain('another measure of the look');
  expect(exposureNote(look('signature:1,2'), look(null))[0]).toContain('exposure not known');
  expect(exposureNote(undefined, shot('held', 20))).toEqual([]);
});

it('says so when the eye did not come to the place', () => {
  expect(inStatus(saidBefore('> go bone-orbit --arrive 9ms ERROR no star\nlook /p/a.png true', 'a.png'), {})[0].fault).toBe('the eye did not come to the place');
});

it('reads the kinds beside a picture, and names a piece half behind a plant that it could not name without them', () => {
  const leaf = (x, y) => x - y > 19 && x - y < 34, file = save('one-meadow-ddddddddd.png', (x, y) => square(x, y) || leaf(x, y), 4000);
  const without = judgePictures([file]).rows.map(({ fault }) => fault), runs = [];
  for (let n = 0; n < W * H; n++) runs.push(leaf(n % W, Math.floor(n / W)) ? 3 : 0, 1);
  expect(saveKinds(file, { widthPx: W, heightPx: H, runs, pixels: {} }).out).toBe(kindsFile(file));
  expect(readKinds(file, W, H)[0]).toBe(0);
  expect(without).not.toContain('black piece in lit sky');
  expect(judgePictures([file]).rows.map(({ fault }) => fault)).toContain('black piece in lit sky');
  expect(saveKinds(file, { error: { say: 'no' } })).toEqual({ missing: 'no' });
});
