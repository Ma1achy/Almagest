import { expect, it } from 'vitest';
import { CELLS, STORE } from '../../../../../../../src/core/math/geometry/cube';
import { NONE } from '../../../../../../../src/universe/common';
import { atPlace } from '../../../../../../../src/engine/run/fields/addressed';
import { globe, keyOf } from '../../../../../../../src/makers/land/planet-sites/living/globe';
import { hold } from '../../../../../../../src/makers/land/planet-sites/living/ground/relief';
import { gatherFor, sheet, sheetPlaces, world } from '../../../../../../../src/makers/land/planet-sites/land/ground/relief';
import { surfaceWith } from '../../../../../../../src/session/deep-field/dated-surface';
import { plugs } from '../../../../../../../src/session/plug/cards';
import { facesFor } from '../../../../../../../src/session/plug/faces';
import { valueOf } from '../../../../../names/value';

const address = '10/273/448/247/0>11/0/0/0/39>A1', moment = 111643379892224n, FINEST = 13, PAGES = 6, STEP = 4;
const spread = (n: number, by: number, wide: number) => Math.floor(wide * (n * by % 1));

// source: MEASURED on A1 (31 December 2026): 0.9 to 3.5 % of the places on the wrong side, the middle one a texel from the drawn coast, nine in ten within 4.5. A bound against getting worse and not the aim: a page that kept the share of land in each texel would show an island before it is one
it('draws the coast of a page no further from that of the finest height than it does now', async () => {
  const take = facesFor(plugs, { seed: 1, how: NONE })({ id: 'coast', name: 'Coast', ticket: 'test', reads: ['ages', 'world-land'] });
  const { system } = valueOf(await atPlace(take, 'ages', { address, moment })).system!, body = system.bodies.find(({ id }) => id === 'A1')!;
  const { land, radiusM } = surfaceWith(system, body, valueOf(await atPlace(take, 'world-land', { address, moment })).recipe);
  hold(keyOf(land!.planet!, radiusM), globe(land!.planet!, radiusM));
  const w = world(land!, radiusM), away: number[] = [];
  let places = 0;
  for (let level = 0; level <= 6; level++) for (let n = 0, pages = 0; pages < PAGES && n < 200; n++) {
    const wide = 2 ** level, face = n % 6, x0 = CELLS * spread(n, .618034, wide) - 2, y0 = CELLS * spread(n, .7548776, wide) - 2, finer = 2 ** (FINEST - level);
    gatherFor(w, face, level, x0, y0, STORE);
    const drawn = sheet(w, face, level, x0, y0, STORE, STORE, true).h, dry = (at: number) => drawn[at]! > 0;
    if (Array.from({ length: STORE * STORE }, (_, at) => dry(at)).every((one, _, all) => one === all[0])) continue;
    pages++;
    for (let y = 2; y < CELLS + 2; y += STEP) for (let x = 2; x < CELLS + 2; x += STEP) {
      const [X, Y] = [(x0 + x) * finer, (y0 + y) * finer], here = dry(y * STORE + x);
      gatherFor(w, face, FINEST, X, Y, 1);
      const one = sheetPlaces(w, face, FINEST, X, Y, 1, 1);
      one.fill(0);
      places++;
      if (one.sheet.h[0]! > 0 === here) continue;
      let nearest = Infinity;
      for (let at = 0; at < STORE * STORE; at++) if (dry(at) !== here) nearest = Math.min(nearest, Math.hypot(at % STORE - x, Math.floor(at / STORE) - y));
      away.push(nearest);
    }
  }
  away.sort((a, b) => a - b);
  const share = away.length / places, at = (part: number) => away[Math.floor(part * away.length)]!;
  console.log(`${places} places, ${(100 * share).toFixed(2)} % wrong, ${at(.5).toFixed(1)} and ${at(.9).toFixed(1)} texels away`);
  expect(share).toBeLessThan(.04);
  expect(at(.5)).toBeLessThanOrEqual(1);
  expect(at(.9)).toBeLessThanOrEqual(5);
}, 600_000);
