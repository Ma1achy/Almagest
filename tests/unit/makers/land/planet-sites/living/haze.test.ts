import { expect, it } from 'vitest';
import { grains } from '../../../../../../src/makers/land/planet-sites/air';
import { HAZE } from '../../../../../../src/makers/land/planet-sites/living/record';
import { hazeOver } from '../../../../../../src/makers/land/planet-sites/living/haze';

const UM = [.35, .5, .55, .8] as const;
function told(haze: ReturnType<typeof hazeOver>) {
  const at = UM.map(um => haze.reduce((sum, mode) => { const own = grains(mode, .55), { extinction, scatter } = grains(mode, um), share = mode.depth / own.extinction; return { takes: sum.takes + share * extinction, sends: sum.sends + share * scatter }; }, { takes: 0, sends: 0 }));
  const falls = (i: number, j: number) => -Math.log(at[i]!.takes / at[j]!.takes) / Math.log(UM[i]! / UM[j]!);
  return { depth: at[2]!.takes, blue: falls(0, 1), red: falls(1, 3), keeps: at[2]!.sends / at[2]!.takes };
}

// source: Hess et al. (1998), OPAC, table 3, at .55 um
it('has the haze of land and of the sea as they are measured: how deep, how blue and how white', () => {
  const land = told(hazeOver(.096, 1)), sea = told(hazeOver(.096, 0));
  console.log('land', land, 'sea', sea);
  expect(land.depth).toBeCloseTo(.151, 3);
  expect(sea.depth).toBeCloseTo(.096, 3);
  expect(Math.abs((land.blue + land.red) / 2 - (1.11 + 1.42) / 2)).toBeLessThan(.2);
  expect(Math.abs((sea.blue + sea.red) / 2 - (.12 + .08) / 2)).toBeLessThan(.1);
  expect(Math.abs(land.keeps - .925)).toBeLessThan(.03);
  expect(Math.abs(sea.keeps - .997)).toBeLessThan(.01);
});

it('passes from sea to land without a jump, and dust of deserts stays grey', () => {
  const depths = [0, .25, .5, .75, 1].map(inland => told(hazeOver(.1, inland)));
  depths.slice(1).forEach((now, i) => { expect(now.depth).toBeGreaterThan(depths[i]!.depth); expect(now.red).toBeGreaterThan(depths[i]!.red); });
  // source: Hess et al. (1998), OPAC, desert .20 and .17
  const dust = told([{ ...HAZE.dust, depth: .286 }]);
  expect(Math.abs(dust.red - .17)).toBeLessThan(.35);
});
