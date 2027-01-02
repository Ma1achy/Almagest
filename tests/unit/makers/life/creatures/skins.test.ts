import { expect, it } from 'vitest';
import { longest, openEdges, skinOfBase, tailApart } from '../../../helpers/skins';

// source: ESTIMATE, a wide cell is twice a small one and its diagonal 1.7 times that; an edge longer than this many usual ones is a spike
const SPIKE = 9;

it.each(['horse', 'wolf'])('covers the %s with a whole skin, and its tail starts at the body', id => {
  const { shape, strands, drawn } = skinOfBase(id);
  expect(openEdges(drawn)).toBe(0);
  expect(longest(drawn)).toBeLessThan(SPIKE);
  expect(tailApart(shape, strands)).toBe(false);
  const backM = 0.3 * shape.longM / shape.flesh!.scale;
  const apart = strands.map(strand => strand.stations.some(({ joints: [joint] }) => /tail/.test(joint)) ? { ...strand, stations: strand.stations.map(station => ({ ...station, fromM: station.fromM.map(([x, y, z]) => [x - backM, y, z]) as unknown as typeof station.fromM })) } : strand);
  expect(tailApart(shape, apart)).toBe(true);
}, 60_000);
