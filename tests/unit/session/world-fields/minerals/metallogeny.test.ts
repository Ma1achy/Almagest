import { describe, expect, it } from 'vitest';
import type { CrustPlace } from '../../../../../src/makers/land/planet-sites/living/gives';
import { buildWorldProfile } from '../../../../../src/makers/land/minerals/world-profile';
import { placeMatter } from '../../../../../src/makers/land/minerals/place';
import { totalMass } from '../../../../../src/universe/elements';
import { makeSystem } from '../../../../../src/universe/systems/make';

const system = makeSystem({ seed: 1, mass: 1, age: 4.6, metals: 0, stars: 1, crowd: 8 });
const wetBody = (() => {
  for (let seed = 1; seed <= 30; seed++) {
    const made = makeSystem({ seed, mass: 1, age: 4.6, metals: 0, stars: 1, crowd: 8 });
    const found = made.bodies.find(b => b.make === 'sea' && b.mix);
    if (found) return { system: made, body: found };
  }
  throw Error('expected a wet world');
})();

const makeCrust = (overrides: Partial<CrustPlace> = {}): CrustPlace => ({
  edge: 'none',
  edgeM: 900e3,
  heatWm2: 0.06,
  crustMyr: 50,
  continental: false,
  driftMS: [0, 0, 0],
  nearVent: false,
  ...overrides,
});

describe('crust-driven metallogeny, outcrop LOD and host magnetism handoff', () => {
  it('concentrates iron-oxide and sulphide ores by plate edges, vents and floor age', () => {
    const built = buildWorldProfile({
      system: wetBody.system,
      body: wetBody.body,
      moment: 0n,
      crustAt: dir => makeCrust({ continental: dir[0] > 0, crustMyr: dir[0] > 0 ? 1200 : 40 }),
    });
    expect(built.ok).toBe(true);
    if (!built.ok) return;

    const dir: readonly [number, number, number] = [0.6, 0.8, 0];
    const base = { dir, temperatureK: 288, rainMYr: 0.9, runoffMYr: 0.4, cellM: 5000 };
    const quiet = placeMatter(built.value, { ...base, crust: makeCrust({ continental: false, crustMyr: 30, edge: 'none', edgeM: 900e3 }) });
    const convergent = placeMatter(built.value, { ...base, crust: makeCrust({ continental: true, crustMyr: 300, edge: 'meeting', edgeM: 25e3, heatWm2: 0.22 }) });
    const vent = placeMatter(built.value, { ...base, crust: makeCrust({ continental: false, crustMyr: 12, edge: 'spreading', edgeM: 15e3, heatWm2: 0.35, nearVent: true }) });
    const oldCraton = placeMatter(built.value, { ...base, crust: makeCrust({ continental: true, crustMyr: 1800, edge: 'none', edgeM: 900e3, heatWm2: 0.05 }) });

    expect(quiet.ok && convergent.ok && vent.ok && oldCraton.ok).toBe(true);
    if (!quiet.ok || !convergent.ok || !vent.ok || !oldCraton.ok) return;

    const ironGrade = (r: typeof quiet.value) => r.ores.deposits.find(d => d.kind === 'iron-oxide')?.gradeShare ?? 0;
    const sulphideGrade = (r: typeof quiet.value) => r.ores.deposits.find(d => d.kind === 'sulphide')?.gradeShare ?? 0;

    expect(ironGrade(convergent.value)).toBeGreaterThan(ironGrade(quiet.value));
    expect(ironGrade(oldCraton.value)).toBeGreaterThan(ironGrade(quiet.value));
    expect(sulphideGrade(vent.value)).toBeGreaterThan(sulphideGrade(quiet.value));
    expect(convergent.value.formation.plateEdge).toBe('meeting');
    expect(vent.value.formation.nearVent).toBe(true);
    expect(oldCraton.value.formation.crustAgeGyr).toBeCloseTo(1.8, 6);
    expect(totalMass(convergent.value.elements)).toBeCloseTo(1, 5);
    expect(totalMass(vent.value.elements)).toBeCloseTo(1, 5);
  });

  it('produces zero iron ore on plate edges and vents when the crust holds no iron', () => {
    const { system: sys, body } = wetBody;
    const mix = body.mix!;
    const noIron = {
      ...body,
      mix: { ...mix, layers: { ...mix.layers, crust: { ...mix.layers.crust, Fe: 0 }, sea: { ...mix.layers.sea, Fe: 0 } } },
    };
    const built = buildWorldProfile({
      system: sys,
      body: noIron,
      moment: 0n,
      crustAt: () => makeCrust({ continental: true, edge: 'meeting', edgeM: 10e3, nearVent: true, crustMyr: 1500 }),
    });
    expect(built.ok).toBe(true);
    if (!built.ok) return;

    const sample = placeMatter(built.value, {
      dir: [1, 0, 0], temperatureK: 288, rainMYr: 0.8, runoffMYr: 0.3, cellM: 500,
      crust: makeCrust({ continental: true, edge: 'meeting', edgeM: 10e3, nearVent: true, crustMyr: 1500 }),
    });
    expect(sample.ok).toBe(true);
    if (!sample.ok) return;
    expect(sample.value.elements.Fe).toBe(0);
    expect(sample.value.ores.deposits.some(d => d.kind === 'iron-oxide')).toBe(false);
  });

  it('resolves higher peak iron ore grade at hill outcrop scale than at planetary cell scale and rejects invalid cellM', () => {
    const built = buildWorldProfile({
      system: wetBody.system,
      body: wetBody.body,
      moment: 0n,
      crustAt: () => makeCrust({ continental: true, edge: 'meeting', edgeM: 20e3, crustMyr: 1200 }),
    });
    expect(built.ok).toBe(true);
    if (!built.ok) return;

    const bad = placeMatter(built.value, { dir: [1, 0, 0], temperatureK: 288, rainMYr: 0.5, runoffMYr: 0.2, cellM: 0 });
    expect(bad.ok).toBe(false);
    if (!bad.ok) expect(bad.error.kind).toBe('invalid-cell-size');

    const crust = makeCrust({ continental: true, edge: 'meeting', edgeM: 20e3, crustMyr: 1200 });
    let maxCoarse = 0;
    let maxFine = 0;
    for (let i = 0; i < 120; i++) {
      const a = i * 0.05;
      const b = (i % 13) * 0.03 - 0.18;
      const x = Math.cos(b) * Math.cos(a), y = Math.cos(b) * Math.sin(a), z = Math.sin(b);
      const coarse = placeMatter(built.value, { dir: [x, y, z], temperatureK: 288, rainMYr: 0.5, runoffMYr: 0.2, crust, cellM: 250e3 });
      const fine = placeMatter(built.value, { dir: [x, y, z], temperatureK: 288, rainMYr: 0.5, runoffMYr: 0.2, crust, cellM: 250 });
      if (coarse.ok) maxCoarse = Math.max(maxCoarse, coarse.value.ores.deposits.find(d => d.kind === 'iron-oxide')?.gradeShare ?? 0);
      if (fine.ok) maxFine = Math.max(maxFine, fine.value.ores.deposits.find(d => d.kind === 'iron-oxide')?.gradeShare ?? 0);
    }
    expect(maxFine).toBeGreaterThan(maxCoarse);
  });

  it('uses explicit host magnetism belt dose instead of an invented giant dipole formula', () => {
    const giant = system.bodies.find(b => b.make === 'giant' || b.make === 'neptune');
    const moon = giant && system.bodies.find(b => b.kind === 'moon' && b.about === giant.id);
    if (!giant || !moon) return;

    const withoutHost = buildWorldProfile({ system, body: moon, moment: 0n });
    const withHost = buildWorldProfile({
      system,
      body: moon,
      moment: 0n,
      hostMagnetism: { dipoleSurfaceT: 3.1e-4, orbitRadii: 8.5, beltDoseSvYr: 1400 },
    });
    expect(withoutHost.ok && withHost.ok).toBe(true);
    if (!withoutHost.ok || !withHost.ok) return;

    expect(withoutHost.value.hostGiantDipoleT).toBe(0);
    expect(withHost.value.hostGiantDipoleT).toBe(3.1e-4);

    const noBelt = placeMatter(withoutHost.value, { dir: [1, 0, 0], temperatureK: 110, rainMYr: 0, runoffMYr: 0 });
    const belted = placeMatter(withHost.value, { dir: [1, 0, 0], temperatureK: 110, rainMYr: 0, runoffMYr: 0 });
    expect(noBelt.ok && belted.ok).toBe(true);
    if (!noBelt.ok || !belted.ok) return;
    expect(belted.value.radiation.particleSvYr).toBeGreaterThan(noBelt.value.radiation.particleSvYr + 500);
  });
});
