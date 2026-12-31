import { setFlagsFromString } from 'node:v8';
import { runInNewContext } from 'node:vm';
import { expect, it } from 'vitest';
import { TREES } from '../../../../../../src/makers/life/flora/trees/all';
import { wood, type Fallen } from '../../../../../../src/makers/life/flora/sites/causes/stand';
import { Stems } from '../../../../../../src/makers/life/flora/sites/wood';

const land = { cause: { T: 26, swing: 2, wet: 0.86, soil: 0.9, age: 320, to: 30 }, seed: 57, cover: 1, base: 0, ice: () => 0, high: () => 0, at: () => ({ z: 0, gx: 0, gy: 0, T: 26, wet: 0.86, soil: 0.9 }) } as never;
const names = Object.keys(TREES).filter(name => { const { T, wet } = TREES[name]!.niche; return Math.abs(T - 26) < 4 && Math.abs(wet - 0.86) < 0.15; }).slice(0, 6);
const grow = (x0: number, y0: number, x1: number, y1: number) => wood(land, { kinds: names.map(name => ({ name, share: 1 })) } as never, x0, y0, x1, y1);

it('shades a tile of a wood by the trees round it as the whole wood does', () => {
  const all = grow(-48, -48, 144, 144), own = all.light.within!(0, 0, 96, 96);
  let dark = 0;
  for (let k = 0; k < 3000; k++) {
    const x = 96 * (k * 0.6180339 % 1), y = 96 * (k * 0.7548777 % 1), light = own(x, y);
    expect(light).toBe(all.light(x, y));
    dark += Number(light < 0.5);
  }
  expect(dark).toBeGreaterThan(300);
});

it('keeps of a tile what lies on it and shades it, and nothing of what it was chosen from', () => {
  setFlagsFromString('--expose-gc');
  const gc = runInNewContext('gc') as () => void, heldBytes = () => { gc(); gc(); return process.memoryUsage().heapUsed; };
  const stems = new Stems<Fallen>(grow), tiles = 8, own = stems.in(0, 0, 96, 96).length, before = heldBytes();
  let count = 0;
  for (let i = 1; i <= tiles; i++) { count += stems.in(96 * i, 0, 96 * (i + 1), 96).length; stems.light(96 * i + 5, 5); }
  const each = (heldBytes() - before) / count;
  expect(own).toBeGreaterThan(200);
  // source: measured for the rainforest, 0.5 MB for 1,100 trees where a tile held 2.9 MB
  expect(each).toBeLessThan(1000);
});
