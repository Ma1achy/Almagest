/** Heights that the page's own thread reads from pages made elsewhere (body/land/held.ts), against the maker's own. */
import { expect, it } from 'vitest';
import { geoHeights } from '../../src/land-makers/geology';
import { faceOf } from '../../src/photometric/body/land/cube';
import { heldHeight, heldWhole, holdPage } from '../../src/photometric/body/land/held';
import { onOld } from '../../src/photometric/body/land/made';
import { makePage } from '../../src/photometric/body/land/page';
import { world } from '../../src/photometric/body/land/relief';
import type { V3 } from '../../src/photometric/body/light';

it('are the ground itself, finer as pages come', () => {
  const made = { geology: 'anvil', cells: 64 } as const, R = 2.1e6, land = { seed: 33, gravity: 2.6, oldestGyr: 4.3, made }, w = world(land, R), H = heldHeight(land, R), l = Math.hypot(.8, .5, .33), d: V3 = [.8 / l, .5 / l, .33 / l];
  expect(heldWhole(land, R)).toBe(false); expect(H(d)).toBe(0);
  for (let face = 0; face < 6; face++) holdPage(land, R, { face, level: 0, i: 0, j: 0 }, makePage(w, face, 0, 0, 0));
  expect(heldWhole(land, R)).toBe(true);
  const { face, u, v } = faceOf(d);
  for (const level of [0, 3, 6, 9]) {
    const n = 2 ** level, i = Math.floor((u + 1) / 2 * n), j = Math.floor((v + 1) / 2 * n), texel = R / (32 * n);
    const p = makePage(w, face, level, i, j), slack = texel * p.steepest; holdPage(land, R, { face, level, i, j }, p);
    const own = geoHeights(made, onOld(d), texel)[0]!; console.log('level', level, 'held', H(d).toFixed(1), 'slack', slack.toFixed(1), 'own', own.toFixed(1), 'm; texel', texel.toFixed(0));
    expect(Math.abs(H(d) + slack - own)).toBeLessThan(0.05 * texel);
  }
  // Many pages later its faces are still there.
  const page = makePage(w, face, 3, 0, 0); for (let k = 0; k < 700; k++) holdPage(land, R, { face, level: 12, i: k, j: 1 }, page);
  expect(heldWhole(land, R)).toBe(true);
}, 300000);
