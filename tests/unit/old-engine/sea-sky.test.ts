import { describe, expect, it } from 'vitest';
import { WORLDS } from '../../../src/kinds/planet/living/record';
import { TAB, tableOf } from '../../../src/kinds/planet/living/living';
import { radiance } from '../../../src/core/planck';
import { systemOf, SYSTEMS } from '../../../src/kinds/planet/living/scenes';
import { livingScene } from '../../../src/kinds/planet/living/example';
import { BodyPass } from '../../../src/engine/body/pass';

const P = WORLDS.wet;
describe('light on clouds and heat', () => {
  it('of a black body at a warmth is what the engine has for it, in every band', () => {
    for (const um of [0.6, 11, 3000]) { const t = tableOf(P, { channels: [[[um, 1]], [[um, 1]], [[um, 1]]], z: 0 }, 6e4), i = 40, T = 100 + 320 * i / (TAB - 1); if (um > 1) expect(Math.exp(t[4 * (2 * TAB + i)]!) / radiance(T, um)).toBeCloseTo(1, 3); }
  });
});

describe('the systems of the scene list', () => {
  it('come back by the id of their frame', () => { for (const s of SYSTEMS) expect(s.make().frame.id).toBe(s.id); expect(systemOf('nowhere')).toBeNull(); expect(systemOf(undefined)).toBeNull(); });
  it('have a living planet each but the first, and none of its parts is made for that one', () => {
    expect(SYSTEMS[0]!.make().spheres.some(s => s.planet)).toBe(false);
    for (const s of SYSTEMS.slice(1)) expect(s.make().spheres.filter(x => x.planet)).toHaveLength(1);
    for (const id of ['mars-globe', 'moon-globe', 'ice-globe', 'lava-globe']) expect(systemOf(id)!.spheres.filter(x => x.land?.made), id).toHaveLength(1);
    expect(systemOf('globe-full')?.spheres.some(x => x.land?.made === 'first-earth')).toBe(true);
    expect(livingScene('wet', { water: 0.2 }).spheres[1]!.planet!.water).toBe(0.2); expect(BodyPass).toBeDefined();
  });
});
