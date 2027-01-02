import { describe, expect, it } from 'vitest';
import { skyBandsUm } from '../../../../../src/engine/render/light/sky/bands';
import { ANGLES, channelsOf, grains, thinAir } from '../../../../../src/makers/land/planet-sites/air';
import { ROCK_DUST_THROWS } from '../../../../../src/makers/land/planet-sites/rock-dust';
import { airOf, WORLDS } from '../../../../../src/makers/land/planet-sites/living/record';

const at = (um: number, air = thinAir) => channelsOf(air, 3.71, { channels: [[[um, 1]]], z: 0 })[0]!;
const rad = (i: number) => Math.PI * (i / (ANGLES - 1)) ** 2, near = (deg: number) => Math.round(Math.sqrt(deg / 180) * (ANGLES - 1));
const lobe = (g: number, mu: number) => (1 - g * g) / (1 + g * g - 2 * g * mu) ** 1.5;

describe('the dust of Mars', () => {
  it('sends its light where the sky pictures of Curiosity found it, from 4 to 160 degrees', () => {
    const { phase } = at(ROCK_DUST_THROWS.um), { narrow, wide, share } = ROCK_DUST_THROWS;
    for (let i = near(4); i <= near(160); i++) expect(4 * Math.PI * phase[i]! / (share * lobe(narrow, Math.cos(rad(i))) + (1 - share) * lobe(wide, Math.cos(rad(i)))), `${i}`).toBeCloseTo(1, 1);
  });

  it('weakens the light at 0.88 um as Curiosity measured it on sol 2635', () => {
    expect(thinAir.dust.depth * grains(thinAir.dust, .88).extinction / grains(thinAir.dust, .55).extinction).toBeCloseTo(.4, 2);
  });

  it('keeps the blue glow close about the sun and sends the rest without a coloured ring', () => {
    const [blue, , , red] = skyBandsUm.map(um => at(um).phase);
    expect(blue![near(1)]! / red![near(1)]!).toBeGreaterThan(1.5 * blue![near(25)]! / red![near(25)]!);
    for (let i = near(15); i < near(130); i++) expect(Math.abs(Math.log(blue![i + 1]! / red![i + 1]! / (blue![i]! / red![i]!)))).toBeLessThan(.04);
  });

  it('is the same dust on every dry world, and sends what the sphere sends where the waves are long', () => {
    expect(airOf(WORLDS.dry)!.dust).toMatchObject({ depth: thinAir.dust.depth, throws: ROCK_DUST_THROWS });
    const { throws: _, ...round } = thinAir.dust, far = at(2.9).phase, sphere = grains(round, 2.9).phase;
    expect(far[near(90)]! / sphere[near(90)]!).toBeGreaterThan(.8);
    expect(far[near(90)]! / sphere[near(90)]!).toBeLessThan(1.25);
  });
});
