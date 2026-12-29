import { expect, it } from 'vitest';
import { drawnParams } from '../../src/makers/galaxy/census-drawn';
import { ELEMENTS, MASS } from '../../src/makers/galaxy/physics/abundances';
import { galaxyInput, stellarBudget } from '../../src/makers/galaxy/physics/galaxy-model';
import { GalaxyPotential } from '../../src/makers/galaxy/physics/potential';
import { oh12 } from '../../src/makers/galaxy/physics/gas/metallicity';
import { AGE_GROUPS } from '../../src/universe/census/galaxy';
import { BAND_NAMES, NB } from '../../src/universe/census/starlight';
import { sampleSpace } from '../../src/universe/census/population';
import { makeSystem } from '../../src/universe/systems/make';
import { specOf } from '../../src/search/find';
import { fieldSite } from '../../src/search/field-site';
import { fieldOf, readField } from '../../src/search/fields';
import { abundances } from '../../src/search/field-elements';
import { nitrogen } from '../../src/kinds/planet/living/record';
import { livingPlanet } from '../../src/kinds/planet/living/of-body';
import { catalogueSample } from './field-catalogue';

it('closes each phase and light budget for 100 seeded census galaxies', () => {
  const sample = sampleSpace(0, 100, 1, 10, 14.5, false);
  expect(sample).toHaveLength(100);
  let capped = 0;
  for (const { galaxy: g } of sample) {
    const p = drawnParams(g), input = galaxyInput(p, true), profiles = new GalaxyPotential(input).profiles!;
    expect(stellarBudget(p).stellarMass / g.stars).toBeCloseTo(1, 8);
    const gas = g.hi + g.h2, { mHI, mH2 } = input.phases!;
    if (gas / (gas + g.stars) > .95) {
      capped++;
      expect((mHI + mH2) / (mHI + mH2 + g.stars)).toBeCloseTo(.95, 12);
    }
    else expect((mHI + mH2) / gas).toBeCloseTo(1, 8);
    expect(mH2 / (mHI + mH2)).toBeCloseTo(g.h2 / gas, 12);
    BAND_NAMES.forEach((band, q) => {
      let light = 0;
      for (let i = 0; i < AGE_GROUPS; i++) light += g.byAge[i * NB + q]!;
      expect(light / g.light[band]).toBeCloseTo(1, 9);
    });
    for (const r of [0, profiles.rd, profiles.r25]) {
      const { mass, made, weights } = abundances(oh12(profiles, r));
      expect(weights.every(x => x >= 0 && Number.isFinite(x))).toBe(true);
      for (const phase of made) {
        let all = MASS.H;
        for (const el of ELEMENTS) {
          const gas = phase.gas[el], solid = phase.solid[el];
          expect(gas >= 0 && solid >= 0 && Number.isFinite(gas + solid)).toBe(true);
          expect((gas + solid) / phase.total[el]).toBeCloseTo(1, 13);
          all += MASS[el] * (gas + solid);
        }
        expect(all / mass).toBeCloseTo(1, 13);
        expect(phase.silicate + phase.carbon).toBeCloseTo(1, 13);
      }
    }
  }
  console.log('Gas budgets reaching the maker’s .95 gas fraction limit', capped);
}, 120000);

it('keeps formation evidence without changing 200 catalogue systems and checks their planets', () => {
  const { source, galaxy, stars } = catalogueSample();
  const sample = stars.slice(0, 200);
  expect(new Set(sample.map(s => s.seed)).size).toBe(200);
  let planets = 0;
  for (const star of sample) {
    const host = source.host({ galaxy, star: star.in!, ticks: '0' }), system = host.system()!;
    const site = fieldSite(host, {});
    expect(host.star(), JSON.stringify(star.in)).toEqual(star);
    expect(system).toEqual(makeSystem(specOf(star)));
    expect(readField(fieldOf('system.metals'), site)).toBe(star.metals);
    expect(readField(fieldOf('system.star'), site)).toBe(host.suns()!.length);
    for (const b of system.bodies) if (b.kind === 'planet') {
      const at = fieldSite(source.host({ ...host.address, body: b.id }), {});
      const mix = at.mix()!;
      expect(mix.iron >= 0 && mix.water >= 0 && mix.iron + mix.water <= 1).toBe(true);
      expect(mix.gas >= 0 && mix.gas <= 1).toBe(true);
      for (const id of ['planet.iron', 'planet.water', 'planet.gas', 'planet.gravity', 'system.period', 'system.x']) {
        expect(Number.isFinite(readField(fieldOf(id), at)), id).toBe(true);
      }
      if (b.ring) {
        expect(readField(fieldOf('planet.ringAllowed'), at)).toBe(1);
        expect(readField(fieldOf('planet.bright'), at)).toBeGreaterThan(0);
      }
      const p = livingPlanet(system, b), shares = [nitrogen(p.gases), ...Object.values(p.gases)];
      expect(shares.every(x => x >= -Number.EPSILON && x <= 1)).toBe(true);
      expect(shares.reduce((sum, x) => sum + x, 0)).toBeCloseTo(1, 13);
      planets++;
    }
  }
  console.log('Planets checked', planets);
  expect(planets).toBeGreaterThanOrEqual(200);
}, 120000);
