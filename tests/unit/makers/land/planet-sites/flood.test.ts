import { expect, it } from 'vitest';
import { flood, netOf, nodesOf } from '../../../../../src/makers/land/planet-sites/living/net';

it('stops once all requested basin nodes have their exact flood height', () => {
  const net = netOf(8), count = nodesOf(net.side);
  const ground = new Float32Array(count).fill(50), shut = new Uint8Array(count);
  const sea = (i: number) => i === 40;
  expect([...net.near(40)]).toEqual([30, 31, 32, 39, 41, 48, 49, 50]);
  for (const i of [31, 39, 41]) shut[i] = 1;
  const full = flood(net, sea, ground, () => .05);
  let visits = 0;
  const basin = flood(net, sea, ground, () => { visits++; return .05; }, shut);
  expect(visits).toBe(5);
  expect('order' in basin).toBe(false);
  for (const i of [31, 39, 41]) expect(basin.fill[i]).toBe(full.fill[i]);
});
