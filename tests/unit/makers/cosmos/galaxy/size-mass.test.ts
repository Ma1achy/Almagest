import { expect, it } from 'vitest';
import { PRESETS } from '../../../../../src/makers/cosmos/galaxy/presets/galaxies';
import { galaxyInput } from '../../../../../src/makers/cosmos/galaxy/physics/galaxy-model';
import { GalaxyPotential } from '../../../../../src/makers/cosmos/galaxy/physics/potential';
import { btfr } from '../../../engine/render/volume/g1-sample';

function population(physical: boolean) {
  const p = PRESETS.spiral;
  const light = p.intrinsicLum1e6LsunR / galaxyInput(p).stellarMass;
  const rows: (ReturnType<typeof btfr> & { size: number })[] = [];
  for (let i = 0; i <= 30; ++i) {
    const mass = 1e9 * 200 ** (i / 30);
    // source: Shen+2003 astro-ph/0301527 late-type z-band R50, kpc
    const shen = 0.10 * mass ** 0.14 * (1 + mass / 3.98e10) ** 0.25;
    for (let seed = 0; seed < 32; ++seed) {
      const m = new GalaxyPotential(galaxyInput({ ...p, seed, intrinsicLum1e6LsunR: mass * light }, physical));
      rows.push({ ...btfr(m), size: Math.log(m.rd * 1.678 / shen) });
    }
  }
  const mean = (f: (r: typeof rows[number]) => number) => rows.reduce((s, r) => s + f(r), 0) / rows.length;
  const x = mean(r => r.x), avg = mean(r => r.size);
  const sizes = rows.map(r => r.size).sort((a, b) => a - b);
  return {
    medianDex: (sizes[495]! + sizes[496]!) / 2 / Math.LN10,
    scatterLn: Math.sqrt(mean(r => (r.size - avg) ** 2)),
    slope: mean(r => (r.x - x) * r.y) / mean(r => (r.x - x) ** 2),
    bias: mean(r => r.residual), rms: Math.sqrt(mean(r => r.residual ** 2)),
    scales: [p, PRESETS.edge_on, PRESETS.barred].map(q => new GalaxyPotential(galaxyInput(q, physical)).kpcPerUnit),
  };
}

it('measures M6 and M2 on the fixed 31 × 32 population', () => {
  const legacy = population(false), candidate = population(true);
  console.log({ legacy, candidate });
  expect(legacy.medianDex).toBeGreaterThan(0.2);
  expect(Math.abs(candidate.medianDex)).toBeLessThanOrEqual(0.2);
  expect(candidate.scatterLn).toBeLessThanOrEqual(.5);
});
