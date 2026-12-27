import { params as p } from '../../data/params';
import type { GalaxyPotential } from '../../potential';
import { G } from '../../../../../core/math/dynamics-units';
import type { GasProfiles } from '../profiles';

// Exponential interpolation between the measured inner and R25
// dispersions, bounded by the outer HI floor.
export const dispersionHI = (u: number) =>
  Math.max(p.sigmaMin, Math.min(p.sigmaMax, p.sigmaMax * (p.sigma25 / p.sigmaMax) ** u));
// Marasco's measured CO layer applies to the Milky Way ring model.
// External discs follow the HI/CO dispersion ratio (Mogotsi+2016).
export const dispersionH2 = (u: number, g: GasProfiles) =>
  g.ring && p.h2Mode === 'marasco' ? g.ring.kms ?? p.mwSigma : dispersionHI(u) / p.dispersionRatio;

const n = 256, gravity = 4 * Math.PI * G * 1000; // pc, km/s
function scratch() {
  return { external: new Float64Array(n), a: new Float64Array(n), b: new Float64Array(n) };
}

// Integrate the stellar sech² and constant spheroid curvature analytically.
// Only the two gas densities need updating in Poisson's equation.
export function layer(hi: number, h2: number, stars: number, z0: number, nu: number,
  va: number, vb: number, { external, a, b } = scratch(),
  radial?: (heightPc: number) => number) {
  const ext = nu * nu + gravity * stars / (2 * z0);
  const self = gravity * (hi + h2) / 4;
  const estimate = (v: number) => 2 * v * v / (self + Math.sqrt(self ** 2 + 4 * ext * v * v));
  const dz = 8 * Math.max(estimate(va), estimate(vb)) / (n - 1);
  const factor = gravity * dz * dz / 2;
  const ia = -1 / va ** 2, ib = -1 / vb ** 2;
  // Cylindrical Poisson equation. Integrate the signed radial part
  // twice with reflection symmetry. Spheroids already enter through nu.
  let correction = 0, delta = radial ? -radial(0) * dz * dz / 2 : 0;
  for (let i = 0; i < n; i++) {
    const z = i * dz;
    if (i && radial) {
      correction += delta;
      delta -= radial(z) * dz * dz;
    }
    external[i] = correction + (nu * z) ** 2 / 2 + gravity * stars * z0 / 2 * (z / z0 + Math.log1p(Math.exp(-2 * z / z0)) - Math.LN2);
  }
  let ra = hi / (2 * estimate(va)), rb = h2 / (2 * estimate(vb));
  let sa = 0, sb = 0, iterations = 0;
  a[0] = b[0] = 1;
  for (; iterations < 30; iterations++) {
    let phi = 0, step = factor * (ra + rb);
    sa = sb = 0.5;
    for (let i = 1; i < n; ++i) {
      phi += step;
      const total = external[i]! + phi;
      const x = a[i] = Math.exp(ia * total), y = b[i] = Math.exp(ib * total);
      sa += x;
      sb += y;
      step += 2 * factor * (ra * x + rb * y);
    }
    sa -= a[n - 1]! / 2;
    sb -= b[n - 1]! / 2;
    const na = hi / (2 * dz * sa), nb = h2 / (2 * dz * sb);
    const converged = Math.abs(na - ra) <= 1e-4 * na && Math.abs(nb - rb) <= 1e-4 * nb;
    ra = na;
    rb = nb;
    if (converged) break;
  }
  function moments(f: Float64Array, sum: number, rho: number) {
    let first = 0, second = 0, hwhm = 0, integral = 0;
    const cdf = new Float64Array(16);
    for (let i = 1; i < n; ++i) {
      const prev = f[i - 1]!, y = f[i]!;
      if (prev >= .5 && y < .5) hwhm = dz * (i - 1 + (prev - .5) / (prev - y));
      const w = i === n - 1 ? y / 2 : y;
      first += w * i;
      second += w * i * i;
      integral += (prev + y) / 2;
      if (i % 17 === 0) cdf[i / 17] = integral / sum;
    }
    return { rho, hwhm, mean: first * dz / sum, rms: dz * Math.sqrt(second / sum), cdf, step: dz * 17 };
  }
  return { HI: moments(a, sa, ra), H2: moments(b, sb, rb), pMid: ra * va ** 2 + rb * vb ** 2, iterations };
}

export function solveVertical(model: GalaxyPotential, g: GasProfiles, hStarPc = g.rd * 1000 / p.legacyFlatten) {
  const buf = scratch();
  const start = .02 * g.rd;
  const step = Math.log(3 * g.rHI / start) / 95;
  const rows = Array.from({ length: 96 }, (_, i) => {
    const r = start * Math.exp(i * step), u = r / g.r25;
    // (1/R) d(R dPhi/dR)/dR for the same signed MN terms as the
    // rotation curve. Use the real z dependence, since extrapolating
    // negative midplane curvature indefinitely unbinds the gas.
    const discs = model.atomic ? [model.stars, model.gas, model.atomic] : [model.stars, model.gas];
    const radial = (z: number) => {
      let laplacian = 0;
      const z2 = z * z * 1e-6;
      const r2 = r * r;
      for (let k = 0; k < discs.length; ++k) {
        const disc = discs[k]!;
        const d = Math.sqrt(disc.b ** 2 + z2);
        for (let j = 0; j < disc.terms.length; ++j) {
          const { gm, a } = disc.terms[j]!;
          const s = r2 + (a + d) ** 2;
          laplacian += gm * (2 - 3 * r2 / s) / (s * Math.sqrt(s));
        }
      }
      return laplacian / 1e6;
    };
    // For sech²(z/z0), E|z| = z0 ln 2, including the emitted thin disc.
    return layer(g.sigmaHI(r), g.sigmaH2(r), model.stars.surfaceDensity(r) / 1e6,
      hStarPc / Math.LN2, model.sample('nuZSph', r) / 1000, dispersionHI(u), dispersionH2(u, g), buf, radial);
  });
  return { start, step, rows, hStarPc };
}

export type VerticalTable = ReturnType<typeof solveVertical>;

export function verticalPair(t: VerticalTable, r: number) {
  const u = Math.max(0, Math.min(t.rows.length - 1, Math.log(r / t.start) / t.step));
  const i = Math.min(t.rows.length - 2, Math.floor(u));
  const a = t.rows[i]!, b = t.rows[i + 1]!;
  return { a, b, blend: u - i };
}

export function verticalAt(t: VerticalTable, r: number) {
  const { a, b, blend } = verticalPair(t, r);
  const mix = (x: number, y: number) => x + blend * (y - x);
  function phase(k: 'HI' | 'H2') {
    const x = a[k], y = b[k];
    return { hwhm: mix(x.hwhm, y.hwhm), mean: mix(x.mean, y.mean), rms: mix(x.rms, y.rms),
      rho: mix(x.rho, y.rho), step: mix(x.step, y.step), cdf: x.cdf, next: y.cdf, blend };
  }
  return { HI: phase('HI'), H2: phase('H2'), pMid: mix(a.pMid, b.pMid) };
}
