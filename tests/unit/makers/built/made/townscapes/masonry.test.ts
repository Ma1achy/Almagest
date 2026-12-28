import { fill } from '../../../../../../src/makers/built/made/architecture/buildings/house/open';
import { makeKinds } from '../../../../../../src/makers/built/made/architecture/buildings/kinds';
import { expect, it } from 'vitest';
import { Hands, headCurve, wall } from '../../../../../../src/makers/built/made/architecture/buildings/solid';
import { BUILDING, SETTLEMENT, STREET } from '../../../../../../src/makers/built/made/architecture/buildings/practice';
import { Scene } from '../../../../../../src/makers/built/made/living-ground/kit';

const styles = { buildings: BUILDING, settlements: SETTLEMENT, architecture: STREET };
const mason = (style: keyof typeof styles) => new Hands(new Scene(), 1, () => 0.01, styles[style]);

it.each(['buildings', 'settlements'] as const)('closes the pointed arch with a finite crown stone in %s', style => {
  const hands = mason(style);
  const opening = { u: 2, v: 1, w: 1, h: 2, head: 'point' } as const;
  hands.ring(wall([0, 0], [4, 0], 0, 4), opening, 'ashlar', 0.2);
  const stones = headCurve(opening, 7).length - 1;
  expect(hands.M.nt).toBe(stones * 10);
  for (const values of [hands.M.p, hands.M.q, hands.M.t, hands.M.c]) expect(values.a.every(Number.isFinite)).toBe(true);
  const crown = (stones - 1) / 2 * 8;
  expect(hands.M.at(crown)[0]).toBeLessThan(hands.M.at(crown + 1)[0]);
  expect(hands.M.at(crown + 3)[0]).toBeLessThan(hands.M.at(crown + 2)[0]);
});

it('keeps the open joint of street arches', () => {
  const hands = mason('architecture');
  hands.ring(wall([0, 0], [4, 0], 0, 4), { u: 2, v: 1, w: 1, h: 2, head: 'point' }, 'ashlar', 0.2);
  expect(hands.M.nt).toBe(80);
});

it.each(['buildings', 'settlements', 'architecture'] as const)('keeps wood and brick weathering local to %s', style => {
  const hands = mason(style);
  const lichen = ['oak', 'brick', 'brick-soot', 'pine-new', 'rope'].map(name => hands.sc.mat[hands.mat(name)]!.lichen);
  expect(lichen).toEqual(style === 'architecture' ? [0, 0, 0, 0, 0] : [0.05, 0.10, 0.02, 0, 0]);
});

it('keeps the same two materials distinct when builders share a scene', () => {
  const sc = new Scene();
  const wood = [BUILDING, STREET, SETTLEMENT].map(style => new Hands(sc, 1, () => 0.01, style).mat('oak'));
  expect(wood.map(i => sc.mat[i]!.lichen)).toEqual([0.05, 0, 0.05]);
});

it('cuts settlement shutters at the spring of an arch', () => {
  const face = wall([0, 0], [4, 0], 0, 4);
  const boards = (style: keyof typeof styles) => {
    const hands = mason(style);
    fill(hands, face, { u: 2, v: 1, w: 1, h: 2, head: 'point', fill: 'shutter' }, 0.4);
    return hands.M.p.a.subarray(0, hands.M.p.n);
  };
  expect(boards('settlements')).toEqual(boards('buildings'));
  expect(boards('settlements')).not.toEqual(boards('architecture'));
});

it('uses the settlement courtyard plan without changing the street plan', () => {
  const court = makeKinds(SETTLEMENT).court!(1);
  expect(court.wings[0]!.wall.coat).toBe(makeKinds(BUILDING).court!(1).wings[0]!.wall.coat);
  expect(court.wings[0]!.wall.coat).not.toBe(makeKinds(STREET).court!(1).wings[0]!.wall.coat);
});
