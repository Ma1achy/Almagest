import { expect, it } from 'vitest';
import { LAND, cloudLight, crowdAt } from '../../src/star-life/quarry';
import old from './quarry-old.json';

// quarry-old.json: the first pass's own program (cloud/research-base, star-life/quarry.cpp) run on 25 December 2026: the crowd at 100 of 4,000 even places, and the light of a cloud with cells in it.
it('carries the crowd with the wind as the first pass did', () => {
  const off = old.crowd.map(([x, y, z, was]) => Math.abs(crowdAt([x!, y!, z!], LAND, 0) - was!)); expect(off.reduce((a, b) => a + b) / off.length / old.mean).toBeLessThan(2e-3); expect(Math.max(...off) / old.mean).toBeLessThan(.05);
});
it('lights the cloud and the cells stirred into it as the first pass did', () => { for (const [mu, m0, t, ...was] of old.light) cloudLight(mu!, m0!, t!).forEach((x, i) => expect(Math.abs(x / was[i]! - 1)).toBeLessThan(2e-4)); });
