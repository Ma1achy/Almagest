import { describe, expect, it } from 'vitest';
import { systemAt } from '../../../../src/universe/births/face';
import { YEAR_S } from '../../../../src/universe/time/clock';
import { makeSystem } from '../../../../src/universe/systems/make';
import { AU, DAY, EARTH_KG, EARTH_M, stars, type StarSystem } from '../../../../src/universe/systems/record';
import { kepler3 } from '../../../../src/core/physics/orbits/period';
import { trouble } from '../../../../src/universe/systems/orbits/stable';

describe('1,000 generated systems beside published astronomical surveys', () => {
  it('matches multiplicity, giant, hot-Jupiter, close-planet, M-dwarf, and large-moon survey rates with zero unstable systems', () => {
    const skySystems: StarSystem[] = [];
    for (let i = 0; i < 1000; i++) {
      const u = ((i * 2654435761) >>> 0) / 4294967296;
      const mass = 0.25 + 1.85 * (u ** 1.35);
      const age = 0.4 + ((i * 97) % 100) * 0.095;
      const metals = (((i * 37) % 21) - 10) * 0.035;
      const sys = makeSystem({ seed: 10000 + i * 31, mass, age, metals });
      skySystems.push(sys);
      expect(trouble(sys), `trouble in seed ${10000 + i * 31}`).toEqual([]);
      if (i < 100) {
        const snap = systemAt({ seed: 10000 + i * 31, mass, age, metals }, 0n);
        expect(snap.ok).toBe(true);
        if (snap.ok) expect(snap.value.system).toEqual(sys);
      }
    }

    // source: Raghavan et al. 2010, ApJS 190, 1 (arXiv:1007.0414), ~56% single stars among field Sun-like systems
    const singleShare = skySystems.filter(s => stars(s).length === 1).length / skySystems.length;
    expect(singleShare).toBeGreaterThan(0.42);
    expect(singleShare).toBeLessThan(0.66);

    // source: Rosenthal et al. 2021, ApJS 255, 8 (CLS FGK sample: M_* ~ 0.75-1.35 M_sun, [Fe/H] ~ +0.04 ± 0.18)
    const metalOffsets = [-0.28, -0.20, -0.13, -0.07, -0.02, 0.03, 0.07, 0.12, 0.17, 0.23, 0.31] as const;
    const loneSunlike: StarSystem[] = Array.from({ length: 1000 }, (_, i) =>
      makeSystem({
        seed: 50000 + i * 19,
        mass: 0.78 + (i % 9) * 0.065,
        age: 4.5,
        metals: metalOffsets[(i * 29) % metalOffsets.length]!,
        stars: 1,
      }),
    );

    let giants2To8Au = 0;
    let giants8To32Au = 0;
    let starsWithGiant = 0;
    let withHotJupiter = 0;
    let withCloseSmall = 0;
    let totalCloseSmallInHosts = 0;
    let freeRockyPlanets = 0;
    let freeRockyWithLargeMoon = 0;

    for (const s of loneSunlike) {
      const hostKg = s.bodies[0]!.mass;
      const planets = s.bodies.filter(b => b.kind === 'planet' && b.about === 'A' && b.orbit);
      if (planets.some(p => p.make === 'giant')) starsWithGiant++;
      for (const p of planets) {
        const aAu = p.orbit!.a / AU;
        const mEarth = p.mass / EARTH_KG;
        if (mEarth >= 30 && aAu >= 2 && aAu < 8) giants2To8Au++;
        if (mEarth >= 30 && aAu >= 8 && aAu < 32) giants8To32Au++;
      }
      if (planets.some(p => p.mass / EARTH_KG >= 60 && kepler3(p.orbit!.a, hostKg + p.mass) / DAY < 10)) {
        withHotJupiter++;
      }
      const closeSmall = planets.filter(p => {
        const rE = p.radius / EARTH_M;
        const d = kepler3(p.orbit!.a, hostKg + p.mass) / DAY;
        return rE >= 1 && rE <= 4 && d <= 400;
      });
      if (closeSmall.length > 0) {
        withCloseSmall++;
        totalCloseSmallInHosts += closeSmall.length;
      }
      for (const p of planets) {
        if (!p.locked && (p.make === 'rock' || p.make === 'sea' || p.make === 'cloud') && p.mass > 0.05 * EARTH_KG) {
          freeRockyPlanets++;
          const moons = s.bodies.filter(m => m.kind === 'moon' && m.about === p.id);
          if (moons.some(m => m.mass > p.mass / 250)) freeRockyWithLargeMoon++;
        }
      }
    }

    // source: Fulton et al. 2021, ApJS 255, 14 (arXiv:2105.11584) & seeds.ts supply() solid-budget cap on make.ts
    expect(starsWithGiant / loneSunlike.length).toBeGreaterThan(0.14);
    expect(starsWithGiant / loneSunlike.length).toBeLessThan(0.34);
    expect(giants2To8Au / 10).toBeGreaterThan(6.5);
    expect(giants2To8Au / 10).toBeLessThan(18.5);
    expect(giants8To32Au / 10).toBeGreaterThan(3.5);
    expect(giants8To32Au / 10).toBeLessThan(15.0);
    expect(giants2To8Au).toBeGreaterThan(giants8To32Au);

    // source: Wright et al. 2012, ApJ 753, 160 (arXiv:1205.2273), ~0.5% to 1.2% hot Jupiter occurrence
    const hotJupiterShare = withHotJupiter / loneSunlike.length;
    expect(hotJupiterShare).toBeGreaterThan(0.002);
    expect(hotJupiterShare).toBeLessThan(0.022);

    // source: Zhu et al. 2018, ApJ 860, 101 (arXiv:1802.09526), 30 ± 3% of Sun-like stars host ~3.0 ± 0.3 planets of 1-4 R_earth within 400 d
    const closeSmallHostShare = withCloseSmall / loneSunlike.length;
    const meanCloseMultiplicity = totalCloseSmallInHosts / Math.max(withCloseSmall, 1);
    expect(closeSmallHostShare).toBeGreaterThan(0.24);
    expect(closeSmallHostShare).toBeLessThan(0.40);
    expect(meanCloseMultiplicity).toBeGreaterThan(2.2);
    expect(meanCloseMultiplicity).toBeLessThan(3.6);

    // source: Elser et al. 2011, Icarus 214, 357 (arXiv:1105.4616), ~1 in 12 (2.2% to 25%) free-spinning rocky planets host a large moon >1/250 M_p
    const largeMoonShare = freeRockyWithLargeMoon / Math.max(freeRockyPlanets, 1);
    expect(largeMoonShare).toBeGreaterThan(0.04);
    expect(largeMoonShare).toBeLessThan(0.24);

    // source: Dressing & Charbonneau 2015, ApJ 807, 45 (arXiv:1501.01623), ~2.5 ± 0.2 planets of 1-4 R_earth (<200 d) per M dwarf
    const redDwarfs = Array.from({ length: 400 }, (_, i) =>
      makeSystem({
        seed: 90000 + i * 23,
        mass: 0.22 + (i % 6) * 0.05,
        age: 5.0,
        metals: 0,
        stars: 1,
      }),
    );
    let mDwarfSmallWithin200d = 0;
    for (const s of redDwarfs) {
      const hostKg = s.bodies[0]!.mass;
      mDwarfSmallWithin200d += s.bodies.filter(b => {
        if (b.kind !== 'planet' || !b.orbit) return false;
        const rE = b.radius / EARTH_M;
        const days = (kepler3(b.orbit.a, hostKg + b.mass) / YEAR_S) * 365.25;
        return rE >= 1 && rE <= 4 && days <= 200;
      }).length;
    }
    const perMDwarf = mDwarfSmallWithin200d / redDwarfs.length;
    expect(perMDwarf).toBeGreaterThan(1.5);
    expect(perMDwarf).toBeLessThan(3.2);
  }, 120000);
});
