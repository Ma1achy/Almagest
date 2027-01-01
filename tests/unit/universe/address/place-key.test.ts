import { expect, it } from 'vitest';
import { bodyKeyOf, holds, placeKey, placeParts, touches, type PlaceParts } from '../../../../src/universe/address/place-key';

const galaxy = '10/273/448/247/0', star = [8, 12, 3, 0, 17] as const;
it('reads back each place that it writes, from a galaxy to a thing on the ground', () => {
  const all: PlaceParts[] = [{ galaxy }, { galaxy, star }, { galaxy, star, body: 'A2-b' }, { galaxy, star, body: 'A1', ground: { face: 3, level: 9, i: 14, j: 501 } },
    { galaxy, star, body: 'A1', ground: { face: 3, level: 9, i: 14, j: 501 }, thing: 'tree-5' }, { galaxy, star, body: 'A1', thing: '#7' }];
  for (const parts of all) expect(placeParts(placeKey(parts))).toEqual({ ok: true, value: parts });
  expect(new Set(all.map(placeKey)).size).toBe(all.length);
  expect(placeKey(all[4]!)).toBe('10/273/448/247/0>8/12/3/0/17>A1>ground 3/9/14/501>thing tree-5');
});
it('refuses what is no place', () => {
  for (const key of ['', galaxy + '>star', galaxy + '>8/12/3/0/17>', galaxy + '>8/12/3/0/17>ground 0/0/0/0', galaxy + '>8/12/3/0/17>A1>ground 0/0', galaxy + '>8/12/3/0/17>A1>thing a>ground 0/0/0/0'])
    expect(placeParts(key).ok).toBe(false);
});
it('knows that a change of a star touches its worlds, and a change of a world its star, and no neighbour', () => {
  const sun = placeKey({ galaxy, star }), world = placeKey({ galaxy, star, body: 'A1' });
  expect([holds(sun, world), holds(world, sun), holds(world, placeKey({ galaxy, star, body: 'A10' }))]).toEqual([true, false, false]);
  expect([touches([sun], world), touches([world], sun), touches([world], placeKey({ galaxy, star, body: 'A2' }))]).toEqual([true, true, false]);
});
it('names the world of a page or a thing, whichever world was asked for last', () => {
  const ground = { face: 3, level: 9, i: 14, j: 501 }, a = placeKey({ galaxy, star, body: 'A1' }), b = placeKey({ galaxy, star, body: 'A10' });
  for (const body of ['A1', 'A10', 'A1']) for (const more of [{}, { ground }, { ground, thing: 'tree-5' }]) expect(bodyKeyOf(placeKey({ galaxy, star, body, ...more }))).toBe(body === 'A1' ? a : b);
  for (const key of ['', galaxy, placeKey({ galaxy, star })]) expect(bodyKeyOf(key)).toBe(undefined);
});
