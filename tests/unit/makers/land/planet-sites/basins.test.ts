import { expect, it } from 'vitest';
import { raised, settle } from '../../../../../src/makers/land/planet-sites/living/basins';
import { NEIGHBOURS_PER_NODE } from '../../../../../src/makers/land/planet-sites/living/net';

it('reads each basin spill once and lifts its two rings in spill order', () => {
  const h = Float32Array.of(-40, -35, 100, 170, -25, 92, 180, -10, 95, 181, -5, 90, 200, -25);
  const same = Int32Array.from(h, (_, i) => i === 13 ? 4 : i);
  const beside = new Int32Array(h.length * NEIGHBOURS_PER_NODE).fill(-1);
  for (let i = 0; i < 13; i++) {
    const neighbours = [i - 1, i + 1].filter(j => j >= 0 && j < 13);
    beside.set(neighbours, i * NEIGHBOURS_PER_NODE);
  }
  const net = { same, beside };
  const { shut, low } = settle(h, new Float32Array(h.length).fill(30), net);
  expect(low).toEqual([[4], [7], [10]]);
  expect([...shut]).toEqual([0, 0, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1]);

  const read: number[] = [], spills = new Float32Array(h.length);
  spills[4] = 70;
  spills[7] = 60;
  spills[10] = 50;
  const fill = new Proxy(spills, {
    get(target, index) {
      if (typeof index === 'string') read.push(Number(index));
      return Reflect.get(target, index);
    },
  });
  const lift = raised(h, low, fill, shut, net);
  expect(read).toEqual([4, 7, 10]);
  expect(lift[0]).toBe(0);
  expect([lift[4], lift[7], lift[10], lift[13]]).toEqual([31, 16, 11, 31]);
  expect(lift[5]).toBeCloseTo(5.8, 5);
  expect(lift[8]).toBeCloseTo(3.9032258, 5);
});
