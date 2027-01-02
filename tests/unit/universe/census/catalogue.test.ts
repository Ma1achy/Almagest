import { valueOf } from '../../names/value';
import { describe, expect, it } from 'vitest';
import { meanSolarPerMpc3 as RHO } from '../../../../src/core/physics/cosmology/numbers';
import { defaultCosmology } from '../../../../src/core/physics/cosmology';
import { probit, uniform } from '../../../../src/universe/census/chance';
import { addLight, BAND_COUNT } from '../../../../src/universe/census/starlight';
import { drawnParams } from '../../../../src/makers/cosmos/galaxy/catalogue/census-drawn';
import { arrivalAt, arrivals, colour, galaxy, haloPath, LAW, newPast, tablePath, type Galaxy } from '../../../../src/universe/census/galaxy';
import { ladderOf } from '../../../../src/universe/census/ladder';
import { pathOf, sampleSpace, showcase, trueDraw } from '../../../../src/universe/census/population';
import { stellarBudget, galaxyInput } from '../../../../src/makers/cosmos/galaxy/physics/galaxy-model';
import { generateSurpriseGalaxy } from '../../../../src/makers/cosmos/galaxy/surprise';

const cosmos = defaultCosmology();

const name = (i: number) => ({ hi: 77, lo: i });
const one = (i: number, m = 1e12, z = 0, t = cosmos.ageGyr(0)) => galaxy({ name: name(i), path: pathOf(name(i), m, z), t });
const median = (x: number[]) => x.sort((a, b) => a - b)[x.length >> 1]!;
const many = (m: number, z: number, n = 200) => Array.from({ length: n }, (_, i) => one(i, m, z, cosmos.ageGyr(z)));

describe('time and haloes', () => {
  it('knows the age of the universe and turns it round', () => {
    expect(cosmos.ageGyr(0)).toBeCloseTo(13.79, 1);
    for (const z of [0.1, 1, 6]) expect(cosmos.redshiftAtAgeGyr(cosmos.ageGyr(z))).toBeCloseTo(z, 9);
  });
  it('holds about half of all matter in haloes above 10^10', () => {
    let s = 0;
    for (let x = 10; x < 15.5; x += 0.05) s += cosmos.haloesPerDexMpc3(x, 0) * 10 ** x * 0.05;
    expect(s / RHO).toBeGreaterThan(0.4); expect(s / RHO).toBeLessThan(0.7);
  });
  it('gives one halo path through any of its points, with the slope of its mass', () => {
    const a = haloPath(1e12, 0, 1.2), b = haloPath(a.mass(2), 2, 1.2);
    for (const z of [0, 1, 5]) expect(b.mass(z) / a.mass(z)).toBeCloseTo(1, 9);
    const dt = 1e-4, t = cosmos.ageGyr(1);
    expect((a.mass(cosmos.redshiftAtAgeGyr(t + dt)) - a.mass(cosmos.redshiftAtAgeGyr(t - dt))) / (2e9 * dt) / a.slope(1)).toBeCloseTo(1, 3);
  });
});

describe('chance and light', () => {
  it('is even, and the normal inverse is right', () => {
    let s = 0;
    for (let i = 0; i < 20000; i++) s += uniform(name(i), 5);
    expect(s / 20000).toBeCloseTo(0.5, 2);
    expect(probit(0.975)).toBeCloseTo(1.959964, 5); expect(probit(0.001)).toBeCloseTo(-3.090232, 5);
  });
  it('adds up: a history cut in pieces shines like the whole', () => {
    const a = new Float64Array(BAND_COUNT), b = new Float64Array(BAND_COUNT);
    addLight(2, 0, 9e9, -0.2, a);
    for (const [x, y] of [[0, 3e6], [3e6, 2e8], [2e8, 9e9]]) addLight(2, x!, y!, -0.2, b);
    for (let i = 0; i < BAND_COUNT; i++) expect(b[i]! / a[i]!).toBeCloseTo(1, 9);
  });
});

describe('one galaxy', () => {
  it('is the same whatever was asked before', () => {
    const a = one(3); one(9, 1e14); const p = newPast();
    const b = galaxy({ name: name(3), path: pathOf(name(3), 1e12, 0), t: cosmos.ageGyr(0), past: p });
    expect(b).toEqual(a);
  });
  it('has a past that adds up to its stars', () => {
    for (let i = 0; i < 20; i++) {
      const p = newPast(), g = galaxy({ name: name(i), path: pathOf(name(i), 2e12, 0), t: cosmos.ageGyr(0), past: p });
      let s = 0;
      for (let k = 0; k < p.steps; k++) s += p.rate[k]! * (1 - LAW.returned) * (p.times[k + 1]! - p.times[k]!) * 1e9 + p.brought[k]!;
      expect(s / g.stars).toBeCloseTo(1, 2);
    }
  });
  it('asked earlier, is its own past: stars never vanish and steps never show', () => {
    for (let i = 0; i < 12; i++) {
      const path = pathOf(name(i), 1.5e12, 0);
      let last = 0;
      for (let t = 2; t < 13.7; t += 0.05) {
        const g = galaxy({ name: name(i), path, t });
        expect(g.stars).toBeGreaterThanOrEqual(last * 0.985);
        // beyond its own star formation, only a merger adds much in 50 Myr
        if (last && g.stars / last > 1.08 + 1.5 * g.smoothSfr * 5e7 / last) expect(g.last && t - g.last.t < 0.06).toBeTruthy();
        last = g.stars;
      }
    }
  });
  it('gives every disc its measured unevenness, and a spheroid none', () => {
    const made = Array.from({ length: 200 }, (_, i) => galaxy({ name: name(i), path: pathOf(name(i), 1e12 * (1 + (i % 7)), 0), t: cosmos.ageGyr(0) }));
    expect(made.filter(g => g.bulge < 0.72).every(g => g.uneven === 1)).toBe(true);
    expect(made.filter(g => g.bulge > 0.94).every(g => g.uneven === 0)).toBe(true);
    expect(made.some(g => g.uneven === 1)).toBe(true);
  });
  it('takes growth from a table as well as from the closed form', () => {
    const h = haloPath(1e12, 0, 1), times = Array.from(ladderOf().T).slice(1), g = { name: name(4), t: cosmos.ageGyr(0) };
    const a = galaxy({ ...g, path: h }), b = galaxy({ ...g, path: tablePath(times, times.map(t => Math.log10(h.mass(cosmos.redshiftAtAgeGyr(t))))) });
    expect(b.stars / a.stars).toBeCloseTo(1, 1); expect(b.halo / a.halo).toBeCloseTo(1, 6);
  });
  it('satellites stop growing their halo and fall quiet after a wait', () => {
    const quiet = (since: number) => Array.from({ length: 150 }, (_, i) => galaxy({ name: name(i), path: pathOf(name(i), 2e11, cosmos.redshiftAtAgeGyr(cosmos.ageGyr(0) - since)), t: cosmos.ageGyr(0), infall: cosmos.ageGyr(0) - since })).filter(g => g.offset < -1).length / 150;
    expect(quiet(0.3)).toBeLessThan(0.25); expect(quiet(9)).toBeGreaterThan(0.6);
  });
  it('no arrival is lost or renamed by asking for fewer', () => {
    const p = pathOf(name(2), 1e13, 0), all = arrivals(name(2), p, 13, { bins: 8 }), big = arrivals(name(2), p, 13, { bins: 3 });
    const key = (a: { name: { hi: number; lo: number } }) => `${a.name.hi},${a.name.lo}`, set = new Set(all.map(key));
    for (const a of all) expect(cosmos.ageGyr(a.z)).toBeCloseTo(a.t, 10);
    expect(big.length).toBeGreaterThan(0); expect(big.every(a => set.has(key(a)))).toBe(true);
  });
});

describe('one arrival by its number', () => {
  it('is the one the whole list has, and there is none where the list has none', () => {
    const n = name(8), p = pathOf(n, 3e13, 0), all = arrivals(n, p, 13.7, { bins: 9 }), slots = new Set(all.map(a => a.slot));
    expect(all.length).toBeGreaterThan(50);
    for (const a of all) expect(arrivalAt(n, p, a.slot)).toEqual(a);
    let none = 0;
    for (let s = 4096 * (4096 + 64 * 40); none < 40; s += 4096) if (!slots.has(s) && ((s / 4096) & 63) < 9) { expect(arrivalAt(n, p, s)).toBeUndefined(); none++; }
  });
});

describe('ages differ the right way', () => {
  const now = many(1e12, 0), old = many(1e12, 2);
  const m = (g: Galaxy[], f: (g: Galaxy) => number) => median(g.map(f));
  it('early galaxies are smaller, thicker, clumpier, richer in gas, poorer in metals, rarely barred', () => {
    expect(m(old, g => g.radius)).toBeLessThan(0.8 * m(now, g => g.radius));
    expect(m(old, g => g.thickness)).toBeGreaterThan(m(now, g => g.thickness));
    expect(m(old, g => (g.hi + g.h2) / g.stars)).toBeGreaterThan(1.8 * m(now, g => (g.hi + g.h2) / g.stars));
    expect(m(old, g => g.oxygen)).toBeLessThan(m(now, g => g.oxygen));
    expect(old.filter(g => g.bar).length).toBeLessThan(0.7 * now.filter(g => g.bar).length);
    expect(m(old, g => g.clumpy)).toBeGreaterThan(m(now, g => g.clumpy));
  });
  it('quiet galaxies are red and poor in gas', () => {
    const big = many(2.5e12, 0, 400), q = big.filter(g => g.offset < -1.2), s = big.filter(g => g.offset > -0.5);
    expect(q.length).toBeGreaterThan(20); expect(s.length).toBeGreaterThan(20);
    expect(m(q, g => colour(g, 'g', 'r'))).toBeGreaterThan(m(s, g => colour(g, 'g', 'r', true)) + 0.05);
    expect(m(q, g => g.h2 / g.stars)).toBeLessThan(0.3 * m(s, g => g.h2 / g.stars));
  });
});

describe('two ways to ask', () => {
  it('nature is mostly dwarfs, the showcase is not, and both keep a wish', () => {
    const t = Array.from({ length: 24 }, (_, i) => valueOf(trueDraw(i))), s = Array.from({ length: 24 }, (_, i) => valueOf(showcase(i)));
    expect(t.filter(g => g.stars < 1e9).length).toBeGreaterThan(12);
    expect(median(s.map(g => g.stars))).toBeGreaterThan(5 * median(t.map(g => g.stars)));
    const g = valueOf(showcase(5, { back: 10, logStars: [10, 11] }));
    expect(g.t).toBeCloseTo(cosmos.ageGyr(0) - 10, 6); expect(g.stars).toBeGreaterThan(1e10);
  });
  it('satellites come with their hosts', () => {
    const all = sampleSpace(0, 150, 3, 10.5), sat = all.filter(x => x.galaxy.satellite);
    expect(sat.length).toBeGreaterThan(50); expect(sat.every(x => x.galaxy.host > x.galaxy.halo * 0.9)).toBe(true);
  });
});

describe('what the renderer draws', () => {
  it('keeps the mass, gas and star formation of the record', () => {
    for (let i = 0; i < 30; i++) {
      const g = one(i, 10 ** (11 + 0.06 * i)), p = drawnParams(g);
      expect(stellarBudget(p).stellarMass / g.stars).toBeCloseTo(1, 6);
      for (const [k, v] of Object.entries(p)) if (typeof v === 'number') expect(Number.isFinite(v), k).toBe(true);
      const f = galaxyInput(p, true).phases;
      if (f) expect((f.mHI + f.mH2) / (g.hi + g.h2)).toBeCloseTo(1, 1);
    }
  });
  it('is off until asked for', () => {
    const rng = () => { let s = 7; return () => (s = (s * 16807) % 2147483647) / 2147483647; };
    expect(valueOf(generateSurpriseGalaxy(rng()))).toEqual(valueOf(generateSurpriseGalaxy(rng(), false)));
    expect(valueOf(generateSurpriseGalaxy(rng(), true))).toHaveProperty('galaxy');
  });
});

it('gives the seed and the wish that the census could not meet', () => {
  const wish = { kinds: [] };
  expect(showcase(17, wish)).toMatchObject({ ok: false, error: { kind: 'no-galaxy', seed: 17, wish } });
});
