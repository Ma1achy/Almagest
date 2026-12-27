import { expect, it } from 'vitest';
import sed from '../../../../src/generated/default_sed_v2.json';
import { findScenario } from '../../engine/views/measured';
import { generateProceduralSplats } from '../../../../src/makers/galaxy/presets/procedural/index';
import { PRESETS } from '../../engine/views/measured';
import { ABSORBED_SHARE, absorbedRate, HA_PER_PHOTON, IONISING_PER_SFR } from '../../../../src/makers/galaxy/physics/gas/light/ionisation';
import { galaxyInput, lightPerFormed, youngPlace } from '../../../../src/makers/galaxy/physics/galaxy-model';
import { stellarLight } from '../../../../src/makers/galaxy/scene/stellar/populations';
import { undrawnShares } from '../../../../src/makers/galaxy/scene/regions/hii-clusters';
import { haPerMillionLsunR } from '../../../../src/makers/galaxy/spectrum/spectra';
import { buildGalaxyStructureContext } from '../../../../src/makers/galaxy/subsystems/galaxy-field';

// FSPS (python-fsps 0.5.0, MIST, C3K, Kroupa 0.08-120 Msun, solar, no gas): r light, Lsun per Msun formed,
// averaged over a steady rate that has lasted this many Myr.
const FSPS = [[1, 32.2], [3, 32.9], [5, 55.6], [8, 70.6], [12, 59.7]] as const;
const mean = (f: (t: number) => number, to: number, n = 2000) =>
  Array.from({ length: n }, (_, i) => f(to * (i + .5) / n)).reduce((a, b) => a + b) / n;

// Far ultraviolet (0.153 um) over r light of the table's solar stars.
const at = sed.scrubber.wavelength_um.findIndex(um => um >= .153), ages = sed.grids.log10_age_yr;
const uvPerR = (ageMyr: number) => {
  const a = 6 + Math.log10(Math.max(1, ageMyr));
  let j = 0;
  while (j < ages.length - 2 && ages[j + 1]! < a) j++;
  const f = (a - ages[j]!) / (ages[j + 1]! - ages[j]!), row = sed.scrubber.star_cont[3]!;
  return (1 - f) * row[j]![at]! + f * row[j + 1]![at]!;
};

it('has the young light per mass of a published population', () => {
  for (const [age, light] of FSPS) {
    const ours = mean(lightPerFormed, age);
    console.log(`steady over ${age} Myr: ${ours.toFixed(1)}, FSPS ${light}`);
    expect(ours / light).toBeGreaterThan(.72);
    expect(ours / light).toBeLessThan(1.15);
  }
  for (const t of [0, 1, 4, 10, 40, 71, 100]) {
    const { region, association, dispersed } = youngPlace(t);
    expect(region + association + dispersed).toBeCloseTo(1, 12);
  }
});

it.each([['milky_way'], ['real_m31'], ['barred']])('gives %s the H alpha of its star formation rate', id => {
  const p = findScenario(id)!.params, ctx = generateProceduralSplats(p).structureCtx, gas = galaxyInput(p).phases!;
  // Kennicutt & Evans 2012: 1.86e41 erg/s per Msun/yr when hydrogen takes every ionising photon. Dust in the
  // regions takes the rest, by the laws of makers/galaxy/physics/nebular/leaks.ts: brighter regions lose more, so it hangs a little on the clusters drawn.
  const sfr = gas.mH2 / gas.depletion, h = ctx.hii!, bright = h.clusters.reduce((a, c) => a + c.q, 0);
  // Every photon the rate implies is paid out: drawn clusters, and the light of regions too small to draw for the rest.
  expect((bright + h.smoothQ) / (IONISING_PER_SFR * sfr)).toBeCloseTo(1, 4); expect(h.q / (bright + h.smoothQ)).toBeCloseTo(1, 4);
  expect(undrawnShares.used + undrawnShares.leaked).toBeCloseTo(ABSORBED_SHARE, 1);
  expect(Math.abs(ctx.gas!.ionised!.ha / sfr / 1.862e41 / ABSORBED_SHARE - 1)).toBeLessThan(.1);
});

it.each([['milky_way', findScenario('milky_way')!.params], ['spiral', PRESETS.spiral]] as const)(
  'draws all of it in %s, by the stars that light the gas', (name, p) => {
    const ctx = buildGalaxyStructureContext(p, true), gas = galaxyInput(p).phases!, sfr = gas.mH2 / gas.depletion;
    const regions = stellarLight(p, ctx).hii * p.intrinsicLum1e6LsunR;
    const donors = generateProceduralSplats(p, { obRootDonorSceneRevision: 'test' }).obRootDonors!;
    const under = donors.filter(d => 10 ** (d.logAgeYr - 6) - 1 < 12).reduce((s, d) => s + d.luminosity1e6LsunR, 0);
    const drawn = (regions + under) / sfr / 12;
    console.log(`${name} under 12 Myr: ${drawn.toFixed(1)} of ${mean(lightPerFormed, 12).toFixed(1)}`);
    expect(drawn / mean(lightPerFormed, 12)).toBeGreaterThan(.8);
    expect(drawn / mean(lightPerFormed, 12)).toBeLessThan(1.2);
    const uv = (regions * uvPerR(2.5) + donors.filter(d => d.logAgeYr < 6 + Math.log10(13))
      .reduce((t, d) => t + d.luminosity1e6LsunR * uvPerR(10 ** (d.logAgeYr - 6)), 0)) / sfr / 12;
    const wanted = mean(t => lightPerFormed(t) * uvPerR(t), 12);
    console.log(`${name} far ultraviolet under 12 Myr: ${uv.toFixed(0)} of ${wanted.toFixed(0)}`);
    expect(uv / wanted).toBeGreaterThan(.75);
    expect(uv / wanted).toBeLessThan(1.25);
    // The regions' own stars give off the photons their lines need.
    for (const age of [6, 6.3, Math.log10(3e6)])
      expect(HA_PER_PHOTON * absorbedRate(ctx.gas!, 1) / (regions * haPerMillionLsunR(age, 0))).toBeLessThan(1);
  });
