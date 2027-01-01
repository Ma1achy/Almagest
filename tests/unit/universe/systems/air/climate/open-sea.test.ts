import { expect, it } from 'vitest';
import { insideInputFromBody } from '../../../../../../src/makers/cosmos/interiors/face';
import { surfaceHeat } from '../../../../../../src/makers/cosmos/interiors/heat';
import { openSeaShare, type SeaClimate } from '../../../../../../src/universe/systems/air/climate/open-sea';
import { livingPlanet } from '../../../../../../src/makers/land/planet-sites/living/of-body';
import { wet } from '../../../../../../src/makers/land/planet-sites/wet';
import { makeSystem } from '../../../../../../src/universe/systems/make';

const EARTH: SeaClimate = { warmthK: 288, pressurePa: 101325, spinS: 86164, tiltRad: 0.409, locked: false, lightWm2: 1361, starK: 5772, gases: { o2: 0.21, co2: 4e-4 } };
const share = (warmthK: number, more: Partial<SeaClimate> = {}) => openSeaShare({ ...EARTH, ...more, warmthK });
const edgeDeg = (warmthK: number) => Math.asin(share(warmthK)) * 180 / Math.PI;

it('freezes a sea from the poles, with its edge where published climates have it', () => {
  // source: Rose 2015, JGR Atmospheres 120: ice lines of 40 to 50 degrees at means of 272 to 282 K, and a snowball at 237 K
  expect(edgeDeg(272)).toBeGreaterThan(37);
  expect(edgeDeg(282)).toBeLessThan(53);
  expect(share(237)).toBe(0);
  expect(share(300)).toBe(1);
  const shares = [230, 240, 250, 260, 265, 270, 280, 290, 300].map(warmthK => share(warmthK));
  expect(shares).toEqual([...shares].sort((a, b) => a - b));
});

it('keeps an open eye under a star that stands still, on a world whose mean is far below freezing', () => {
  expect(share(240, { locked: true, spinS: 30 * 86400 })).toBeGreaterThan(0.1);
  expect(share(240, { locked: true, spinS: 30 * 86400 })).toBeLessThan(0.5);
});

it('lets the inside and the ground of every world agree whether its sea stands open', () => {
  let open = 0, frozen = 0;
  for (let seed = 0; seed < 60; seed++) {
    const system = makeSystem({ seed, mass: 1, age: 4.6, metals: 0 });
    for (const body of system.bodies) {
      if (body.make !== 'sea') continue;
      const drawn = wet(livingPlanet(system, body));
      expect(surfaceHeat(insideInputFromBody(system, body)).hasLiquidSurfaceWater, `${seed} ${body.id}`).toBe(drawn);
      if (drawn) open++; else frozen++;
    }
  }
  expect(open).toBeGreaterThan(5);
  expect(frozen).toBeGreaterThan(2);
});
