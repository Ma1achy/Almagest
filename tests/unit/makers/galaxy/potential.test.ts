import { expect, it } from 'vitest';
import { abundanceMatch, concentration, Halo, spin, stellarMass } from '../../../../src/makers/galaxy/physics/halo';
import { GalaxyPotential, swingTanPitch } from '../../../../src/makers/galaxy/physics/potential';
import { G, H0, KPC_METRES, MYR_PER_KPC_PER_KMS } from '../../../../src/core/math/dynamics-units';
import { btfr, flatSpeed, milkyWay, sequence } from '../../engine/volume/g1-sample';

const mw = new GalaxyPotential(milkyWay);
const mean = (xs: number[]) => xs.reduce((a, b) => a + b) / xs.length;
const rms = (xs: number[]) => Math.sqrt(mean(xs.map(x => x * x)));
function diff(f: (r: number) => number, r: number) {
  const h = 1e-5 * r;
  return (f(r + h) - f(r - h)) / (2 * h);
}

it('recovers the z=0 medians and the 200-critical mass definition', () => {
  // Moster et al. 2013 Table 1, Dutton & Macciò 2014 eq. 8.
  const pivot = 10 ** 11.59;
  expect(stellarMass(pivot) / pivot).toBeCloseTo(0.0351, 8);
  expect(stellarMass(1e12) / 1e12).toBeCloseTo(0.0343, 4);
  for (const m of [1e10, 1e11, 1e12, 1e13, 1e14]) {
    expect(abundanceMatch(stellarMass(m)) / m).toBeCloseTo(1, 10);
    const h = new Halo(m);
    expect(Math.log10(h.c200)).toBeCloseTo(0.905 - 0.101 * Math.log10(m * 0.677 / 1e12), 8);
    expect(h.nfwMass(h.r200) / m).toBeCloseTo(1, 10);
    expect(G * m / h.r200 ** 3).toBeCloseTo(100 * H0 ** 2, 10);
  }
});

it('draws independent fixed lognormal priors with the requested widths', () => {
  // Bullock et al. 2001 spin prior rounded as in the model brief.
  const seeds = Array.from({ length: 4096 }, (_, i) => i);
  const m = stellarMass(1e12);
  const draws = [
    seeds.map(i => Math.log10(abundanceMatch(m, i) / 1e12) / 0.17),
    seeds.map(i => Math.log10(concentration(1e12, i) / concentration(1e12)) / 0.11),
    seeds.map(i => Math.log(spin(i) / 0.035) / 0.5),
  ];
  for (const xs of draws) {
    expect(Math.abs(mean(xs))).toBeLessThan(0.05);
    expect(Math.abs(rms(xs) - 1)).toBeLessThan(0.05);
  }
  expect(Math.abs(mean(draws[0]!.map((x, i) => x * draws[1]![i]!)))).toBeLessThan(0.05);
});

it('bounds the NFW speed error over c=5–20 while retaining the Springel cusp', () => {
  let worst = 0;
  for (let c = 5; c <= 20; c += 0.125) {
    const h = new Halo(1e12, c);
    const original = new Halo(1e12, c, 1, 'springel');
    expect(original.mass).toBe(1e12);
    expect(h.mass / original.mass).toBeCloseTo((h.a / original.a) ** 2, 10);
    for (let i = 1; i <= 1000; i++) {
      const r = h.r200 * 0.5 * (i / 1000) ** 3;
      worst = Math.max(worst, Math.abs(h.circularSpeed(r) / h.nfwSpeed(r) - 1));
    }
  }
  expect(worst).toBeLessThan(0.1);
  // Springel et al. 2005 unmodified fails the requested bound at low c.
  const h = new Halo(1e12, 5, 1, 'springel');
  const r = 0.499 * h.r200;
  expect(h.circularSpeed(r) / h.nfwSpeed(r)).toBeCloseTo(0.859, 3);
});

it('satisfies spherical Poisson, mass and isotropic Jeans equations', () => {
  const h = new Halo(1e12);
  for (const u of [0.001, 0.1, 1, 3, 10, 100]) {
    const r = u * h.a;
    for (const [phi, mass, rho] of [
      [h.potential.bind(h), h.enclosedMass.bind(h), h.density.bind(h)],
      [h.nfwPotential.bind(h), h.nfwMass.bind(h), h.nfwDensity.bind(h)],
    ] as const) {
      expect(diff(phi, r) * r ** 2 / (G * mass(r))).toBeCloseTo(1, 6);
      expect(diff(mass, r) / (4 * Math.PI * r * r * rho(r))).toBeCloseTo(1, 6);
      const flux = (x: number) => x ** 2 * diff(phi, x);
      const dr = r * 0.001;
      expect((flux(r + dr) - flux(r - dr)) / (2 * dr * 4 * Math.PI * G * r * r * rho(r))).toBeCloseTo(1, 3);
    }
    const pressure = (x: number) => h.density(x) * h.sigma(x) ** 2;
    expect(-diff(pressure, r) * r / (h.density(r) * h.circularSpeed(r) ** 2)).toBeCloseTo(1, 6);
  }
  expect(h.sigma(0)).toBe(0);
  expect(h.sigma(1e7 * h.a) ** 2 * 5e7 * h.a / (G * h.mass)).toBeCloseTo(1, 5);
});

it.each(['stars', 'gas'] as const)('integrates the %s MN3 column to within 7%% over 0.2–4 Rd', kind => {
  // Local tolerance for our mass-constrained fit. Smith et al. (2015)
  // report cumulative errors, which cannot bound local column errors.
  const d = mw[kind];
  expect(d.terms.reduce((m, t) => m + t.gm, 0) / (G * d.mass)).toBeCloseTo(1, 10);
  for (let i = 0; i <= 50; i++) {
    const r = d.rd * (0.2 + 3.8 * i / 50);
    let column = 0;
    for (let j = 0; j < 512; j++) {
      const u = (j + 0.5) / 512;
      column += 2 * d.density(r, d.b * u / (1 - u)) * d.b / (1 - u) ** 2 / 512;
    }
    expect(Math.abs(column / d.surfaceDensity(r) - 1)).toBeLessThan(0.07);
  }
  for (const x of [0, 1, 5, 10, 100]) {
    for (const z of [0, 0.5, 1, 10, 100]) expect(d.density(x * d.rd, z * d.rd)).toBeGreaterThan(0);
  }
});

it('matches radial and vertical derivatives and the epicycle identity', () => {
  const t = mw.table;
  for (let i = 0; i < 256; i += 5) {
    const r = t.r[i]!, v = t.vc[i]!, w = t.omega[i]!;
    expect(v / mw.circularSpeed(r)).toBeCloseTo(1, 9);
    expect(v * v / (r * diff(x => mw.potential(x), r))).toBeCloseTo(1, 6);
    const dw2 = diff(x => (mw.circularSpeed(x) / x) ** 2, r);
    expect(t.kappa[i]! ** 2 / (4 * w * w + r * dw2)).toBeCloseTo(1, 6);
    expect(t.gamma[i]).toBeCloseTo(-0.5 * r * dw2 / (w * w), 6);
    const dz = Math.min(r, mw.gas.b) * 0.002;
    const vertical = 2 * (mw.potential(r, dz) - mw.potential(r)) / dz ** 2;
    expect(vertical / t.nuZ[i]! ** 2).toBeCloseTo(1, 3);
    expect(t.sigmaTot[i]).toBe(mw.stars.surfaceDensity(r) + mw.gas.surfaceDensity(r));
  }
});

it('locates resonances, rotates the bar and normalises the Lin–Shu force', () => {
  const { cr, ilr, olr } = mw.resonances;
  expect(cr[0]! / mw.barLength).toBeCloseTo(1.2, 2);
  expect(ilr[0]).toBeLessThan(cr[0]!);
  expect(olr[0]).toBeGreaterThan(cr[0]!);
  for (const [key, roots] of [['inner', ilr], ['outer', olr]] as const) {
    expect(mw.sample(key, roots[0]!) / mw.omegaBar).toBeCloseTo(1, 3);
  }
  expect(Math.tan(mw.pitchRad)).toBeCloseTo(swingTanPitch(mw.sample('gamma', 2 * mw.rd)), 9);
  const b = new GalaxyPotential({ ...milkyWay, barStrength: 0.05 });
  const r = 2 * mw.rd;
  expect(b.perturbation(r, 0, 0)).toBeCloseTo(-b.perturbation(r, 0, Math.PI / 2 * MYR_PER_KPC_PER_KMS / b.omegaBar), 7);
  const s = new GalaxyPotential({ ...milkyWay, armStrength: 0.04 });
  const force = diff(x => s.perturbation(x, Math.PI / 4, 0), r);
  expect(force * r / s.circularSpeed(r) ** 2).toBeCloseTo(0.04, 6);
});

it('keeps an MW analogue flat with a subdominant inner halo', () => {
  // Model brief M1/M5, observational bands are approximate targets.
  expect(mw.rd).toBeGreaterThan(2.5);
  expect(mw.rd).toBeLessThan(3);
  expect(mw.rd / mw.kpcPerUnit).toBeCloseTo(0.55, 12);
  expect(mw.circularSpeed(8)).toBeGreaterThan(220);
  expect(mw.circularSpeed(8)).toBeLessThan(240);
  const flat = flatSpeed(mw);
  for (const u of [2.2, 3, 4, 5, 6, 7, 8, 9]) expect(Math.abs(mw.circularSpeed(u * mw.rd) / flat - 1)).toBeLessThan(0.1);
  const r = 2.2 * mw.rd;
  const fraction = Math.sqrt(mw.stars.speedSquared(r)) / mw.circularSpeed(r);
  expect(fraction).toBeGreaterThan(0.5);
  expect(fraction).toBeLessThan(0.85);
  const innerDM = mw.halo.enclosedMass(mw.rd);
  // Thin exponential enclosed mass approximation for the two discs.
  const baryons = [mw.stars, mw.gas].reduce((sum, d) => {
    const u = mw.rd / d.rd;
    return sum + d.mass * (1 - (1 + u) * Math.exp(-u));
  }, mw.bulge.enclosedMass(mw.rd));
  expect(innerDM / (innerDM + baryons)).toBeGreaterThan(0.1);
  expect(innerDM / (innerDM + baryons)).toBeLessThan(0.4);
  expect(mw.halo.m200 / 6.5e10).toBeGreaterThan(30);
  expect(mw.halo.m200 / 6.5e10).toBeLessThan(50);
});

it('tracks the SPARC BTFR and RAR along the median spiral sequence', () => {
  // Lelli et al. 2019 Table 1, systematic slope range 3.5–4.
  // Unresolved: SPARC includes held-out galaxies (at least NGC 891, 2403,
  // 5055 and 5907); this band is not yet re-derived without them.
  // Orthogonal scatter 0.026 dex corresponds to ~0.10 dex vertically.
  const sample = sequence('spiral');
  const points = sample.map(btfr);
  const centre = mean(points.map(p => p.x));
  const slope = mean(points.map(p => (p.x - centre) * p.y)) / mean(points.map(p => (p.x - centre) ** 2));
  expect(slope).toBeGreaterThan(3.5);
  expect(slope).toBeLessThan(4);
  expect(Math.max(...points.map(p => Math.abs(p.residual)))).toBeLessThan(0.1);
  // McGaugh, Lelli & Schombert 2016, eq. 4. Compare in SI.
  const residuals = sample.flatMap(p => Array.from({ length: 8 }, (_, i) => {
    const r = p.rd * (1 + i);
    const observed = p.circularSpeed(r) ** 2 * 1e6 / (r * KPC_METRES);
    const baryonic = observed - p.halo.circularSpeed(r) ** 2 * 1e6 / (r * KPC_METRES);
    return Math.log10(observed * (1 - Math.exp(-Math.sqrt(baryonic / 1.2e-10))) / baryonic);
  }));
  expect(rms(residuals)).toBeLessThan(0.13);
});

it('reproduces all table bytes and keeps seeded lanes stable under overrides', () => {
  const input = { stellarMass: 5e10, gasMass: 1e10, seed: 0 };
  const a = new GalaxyPotential(input), b = new GalaxyPotential(input);
  const c = new GalaxyPotential({ ...input, c200: 10 });
  expect(a.lambda).toBe(c.lambda);
  expect(a.halo.q).toBe(c.halo.q);
  expect(a.halo.m200).toBe(c.halo.m200);
  for (const key of Object.keys(a.table) as (keyof typeof a.table)[]) {
    expect(a.table[key].every(Number.isFinite)).toBe(true);
    expect(Buffer.from(a.table[key].buffer).equals(Buffer.from(b.table[key].buffer))).toBe(true);
  }
});
