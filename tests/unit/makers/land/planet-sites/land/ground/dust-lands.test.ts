import { expect, it } from 'vitest';
import { CELLS, direction, faceOf, nodeAt, texelM } from '../../../../../../../src/core/math/geometry/cube';
import { steep } from '../../../../../../../src/kinds/land/planet/land/page/index';
import { broadOver, listOf, matter, sheet, world, type Matter } from '../../../../../../../src/makers/land/planet-sites/land/ground/relief';
import { Traces } from '../../../../../../../src/makers/land/planet-sites/land/ground/traces';
import { TONGUE_M, shieldFlows } from '../../../../../../../src/makers/land/terrain/landforms/fire/shield-flows';
import { surfaceToday } from '../../../../../../../src/session/star-systems/surface';
import { laidSystem } from '../../../../../../../src/universe/systems/laid';

const sol = laidSystem('sol'), { land, radiusM } = surfaceToday(sol, sol.bodies.find(({ name }) => name === 'Mars')!), mars = world(land!, radiusM);
const LEVEL = 3, N = 2 ** LEVEL, DUST = listOf(mars).indexOf('rust dust');
const soil = (): Matter => ({ share: new Float64Array(listOf(mars).length), loose: 0, cover: [0, 0, 0, 0] });

it('leaves most of the lands of Mars swept or buried, in wide regions with ragged edges', () => {
  const out = soil(), shares: number[] = [];
  let near = 0, far = 0, pairs = 0;
  for (let face = 0; face < 4; face++) for (const [i, j] of [[1, 2], [4, 3], [6, 5], [3, 6], [5, 1]] as const) {
    const W = CELLS + 2, page = sheet(mars, face, LEVEL, i * CELLS - 1, j * CELLS - 1, W, W), own = new Float64Array(CELLS * CELLS);
    for (let y = 1; y <= CELLS; y += 2) for (let x = 1; x <= CELLS; x += 2) {
      matter(mars, direction(face, nodeAt(LEVEL, i * CELLS + x - 1), nodeAt(LEVEL, j * CELLS + y - 1)), page, y * W + x, steep(mars, face, LEVEL, page, x, y), texelM(radiusM, LEVEL), out);
      shares.push(own[(y - 1) * CELLS + x - 1] = out.share[DUST]!);
      expect(out.share.reduce((a, b) => a + b, 0)).toBeCloseTo(1, 1);
    }
    for (let y = 0; y < CELLS; y += 2) for (let x = 0; x + 48 < CELLS; x += 2) { const at = y * CELLS + x; near += (own[at + 2]! - own[at]!) ** 2; far += (own[at + 48]! - own[at]!) ** 2; pairs++; }
  }
  const part = (from: number, to: number) => shares.filter(share => share >= from && share < to).length / shares.length;
  expect(N ** 2 * 6, 'pages of this level').toBe(384);
  expect(part(0, .35), 'swept').toBeGreaterThan(.25);
  expect(part(.6, 1.01), 'buried').toBeGreaterThan(.35);
  expect(part(.35, .6), 'between').toBeLessThan(.25);
  // source: the albedo map of TES (Planetary Data System, global_albedo_8ppd), places 600 km apart differ 3.5 times as much as places 26 km apart
  expect(Math.sqrt(far / near)).toBeGreaterThan(2);
}, 120_000);

it('gives a page the same lands by its wide fields as a single place has', () => {
  const tile = { face: 0, level: 6, i: 30, j: 21 }, W = CELLS + 2, page = sheet(mars, tile.face, tile.level, tile.i * CELLS - 1, tile.j * CELLS - 1, W, W), broad = broadOver(mars, tile, -1, CELLS + 2)!, one = soil(), two = soil();
  for (let k = 0; k < 40; k++) {
    const x = 1 + k * 13 % CELLS, y = 1 + k * 29 % CELLS, d = direction(tile.face, nodeAt(tile.level, tile.i * CELLS + x - 1), nodeAt(tile.level, tile.j * CELLS + y - 1)), rise = steep(mars, tile.face, tile.level, page, x, y), texel = texelM(radiusM, tile.level);
    matter(mars, d, page, y * W + x, rise, texel, one);
    matter(mars, d, page, y * W + x, rise, texel, two, broad(x - 1, y - 1));
    expect(Math.abs(one.share[DUST]! - two.share[DUST]!)).toBeLessThan(.06);
  }
});

it('lays tongues of lava on a shield and none beside it', () => {
  const { at, radius } = mars.inside.shields[0]!, aside = (t: number) => { const way = [at[1], -at[0], 0], l = Math.hypot(...way), d = at.map((x, k) => x * Math.cos(t * radius) + way[k]! / l * Math.sin(t * radius)); return d as [number, number, number]; };
  const high = (t: number) => shieldFlows(mars.inside.shields.slice(0, 1), radiusM, aside(t), 100, 5);
  expect([.4, .5, .6, .7].some(t => Math.abs(high(t).tongues) > .05)).toBe(true);
  expect(high(.02).tongues).toBe(0);
  expect(high(2)).toEqual({ tongues: 0, foot: 0 });
  expect(high(1).foot).toBeGreaterThan(.9);
});

it('accounts for the height that tongues of lava add', () => {
  const { at } = mars.inside.shields[0]!, { face, u, v } = faceOf(at), level = 9, half = CELLS * 2 ** (level - 1), x0 = Math.round((u + 1) * half), y0 = Math.round((v + 1) * half);
  let found = 0;
  for (let k = 0; k < 12; k++) {
    // so many texels from the top that the places lie on its flank
    const way = k * Math.PI / 6, x = Math.round(x0 + 480 * Math.cos(way)), y = Math.round(y0 + 480 * Math.sin(way)), traces = new Traces(0), heightM = sheet({ ...mars, traces }, face, level, x, y, 1, 1).h[0]!;
    expect(heightM).toBe(sheet(mars, face, level, x, y, 1, 1).h[0]!);
    const { tongues } = shieldFlows(mars.inside.shields, radiusM, direction(face, nodeAt(level, x), nodeAt(level, y)), texelM(radiusM, level), mars.seed + 90), told = traces.forms.filter(({ id }) => id === 'lava tongue');
    if (!tongues) { expect(told).toEqual([]); continue; }
    found++;
    expect(told).toHaveLength(1);
    expect(told[0]!.parts![0]!.heightChangeM).toBeCloseTo(TONGUE_M * tongues, 9);
    expect(Math.abs(TONGUE_M * tongues)).toBeLessThan(120);
  }
  expect(found).toBeGreaterThan(8);
});
