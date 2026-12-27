import { params } from './data/params';
import { G, H0 } from '../../../core/math/dynamics-units';

// Hash separate lanes so changing a prior never resamples the other properties.
function uniform(seed: number, lane: number): number {
  let x = seed ^ Math.imul(lane + 1, 0x9e3779b9);
  x = Math.imul(x ^ (x >>> 16), 0x7feb352d);
  x = Math.imul(x ^ (x >>> 15), 0x846ca68b);
  return ((x ^ (x >>> 16)) >>> 0) / 4294967296 + 2 ** -33;
}

export function normal(seed: number | undefined, lane: number): number {
  if (seed === undefined) return 0; // median model for calibration
  return Math.sqrt(-2 * Math.log(uniform(seed, 2 * lane))) *
    Math.cos(2 * Math.PI * uniform(seed, 2 * lane + 1));
}

// Moster, Naab & White (2013), eq. 2 and Table 1 at z=0.
// Use M200 as the virial mass proxy throughout.
export function stellarMass(m200: number): number {
  const x = m200 / 10 ** 11.59;
  return 2 * 0.0351 * m200 / (x ** -1.376 + x ** 0.608);
}

export function abundanceMatch(stars: number, seed?: number): number {
  if (!(stars > 0 && Number.isFinite(stars))) throw new RangeError('Invalid stellar mass');
  let lo = 0, hi = stars;
  while (stellarMass(hi) < stars) hi *= 2;
  for (let i = 0; i < 52; i++) {
    const mid = (lo + hi) / 2;
    if (stellarMass(mid) < stars) lo = mid;
    else hi = mid;
  }
  // Model prior at fixed M*, distinct from forward scatter at fixed halo mass.
  return hi * 10 ** (0.17 * normal(seed, 0));
}

// Optional late-type population, anchored to Moster at 10^12 Msun.
// Posti et al. (2019, doi:10.1051/0004-6361/201935982, Table 1) find M*/Mh ∝ Vf^1.46
// and nearly constant Vf/Vvir. With Mh ∝ Vvir³ this gives the exponent
// below. The pivot and scatter are our priors, not their fitted intercept.
export function spiralHaloMass(stars: number, seed?: number): number {
  return 1e12 * (stars / stellarMass(1e12)) ** (3 / 4.46) * 10 ** (0.17 * normal(seed, 0));
}

export function concentration(m200: number, seed?: number): number {
  // Dutton & Macciò (2014), Planck 200c. The pivot mass is in h^-1 Msun.
  return 10 ** (0.905 - 0.101 * Math.log10(m200 * (10 * H0) / 1e12) + 0.11 * normal(seed, 1));
}

export function spin(seed?: number): number {
  return 0.035 * Math.exp(0.5 * normal(seed, 2)); // Bullock et al. (2001) prior
}

export function flattening(seed?: number, physical = false): number {
  if (physical) return Math.min(1, Math.max(params.qFloor, params.haloQ + params.qScatter * normal(seed, 3)));
  return Math.min(1, Math.max(0.75, 0.85 + 0.05 * normal(seed, 3)));
}

function nfwIntegral(x: number): number {
  return x < 1e-4 ? x * x * (0.5 - x * (2 / 3 - 0.75 * x)) : Math.log1p(x) - x / (1 + x);
}

// All radial mass, density and Jeans quantities refer to the spherical monopole.
// q deforms only the orbital potential. Its Laplacian can go negative far up
// the axis, so never use that approximation as a source for DM or lensing.
export class Hernquist {
  readonly mass: number;
  readonly a: number;
  readonly q: number;

  constructor(mass: number, a: number, q = 1) {
    this.mass = mass;
    this.a = a;
    this.q = q;
  }

  potential(r: number, z = 0): number {
    return -G * this.mass / (Math.hypot(r, z / this.q) + this.a);
  }

  density(r: number): number {
    return this.mass * this.a / (2 * Math.PI * r * (r + this.a) ** 3);
  }

  enclosedMass(r: number): number {
    return this.mass * (r / (r + this.a)) ** 2;
  }

  circularSpeed(r: number): number {
    return Math.sqrt(G * this.mass * r) / (r + this.a);
  }

  sigma(r: number): number {
    if (r === 0) return 0;
    // Hernquist (1990), isotropic Jeans solution. With u=a/(a+r)
    // the integral is -ln(1-u) minus its first four Taylor terms.
    // Evaluate the remaining tail directly to avoid cancellation at large r.
    const u = this.a / (r + this.a);
    let integral = 0;
    if (u < 0.25) {
      for (let k = 30; k >= 5; k--) integral = 1 / k + u * integral;
      return Math.sqrt(G * this.mass / (r + this.a) * (1 - u) * integral);
    }
    integral = Math.log1p(this.a / r) - u * (1 + u * (0.5 + u * (1 / 3 + u / 4)));
    return Math.sqrt(G * this.mass / this.a * (r / this.a) * integral / u ** 3);
  }
}

export class Halo extends Hernquist {
  readonly m200: number;
  readonly c200: number;
  readonly r200: number;
  readonly rs: number;

  constructor(m200: number, c200 = concentration(m200), q = 1, match: 'springel' | 'bounded' = 'bounded') {
    const r200 = Math.cbrt(G * m200 / (100 * H0 * H0));
    const rs = r200 / c200;
    const f = nfwIntegral(c200);
    const a = rs * Math.sqrt(2 * f); // Springel, Di Matteo & Hernquist (2005)
    // The original match undershoots NFW by 14% at c=5, R=r200/2.
    // Raise the edge speed to at least 90.5% there, keeping M/a²
    // (hence the inner cusp) fixed. m200 always labels the input NFW.
    const edge = r200 / 2;
    const scale = match === 'springel' ? 1 :
      Math.max(1, edge / (edge * Math.sqrt(f / nfwIntegral(c200 / 2)) / 0.905 - a));
    super(m200 * scale * scale, a * scale, q);
    this.m200 = m200;
    this.c200 = c200;
    this.r200 = r200;
    this.rs = rs;
  }

  nfwMass(r: number): number {
    return this.m200 * nfwIntegral(r / this.rs) / nfwIntegral(this.c200);
  }

  nfwDensity(r: number): number {
    return this.m200 / (4 * Math.PI * nfwIntegral(this.c200) * r * (r + this.rs) ** 2);
  }

  nfwPotential(r: number): number {
    const kernel = r === 0 ? 1 / this.rs : Math.log1p(r / this.rs) / r;
    return -G * this.m200 * kernel / nfwIntegral(this.c200);
  }

  nfwSpeed(r: number): number {
    return r === 0 ? 0 : Math.sqrt(G * this.nfwMass(r) / r);
  }

  // Somerville+2018 use Bryan & Norman virial radii. Continue the NFW
  // mass beyond R200c when changing overdensity, keeping rs fixed.
  virialRadius(): number {
    const x = params.omegaM - 1;
    const delta = 18 * Math.PI ** 2 + 82 * x - 39 * x ** 2;
    let lo = 1, hi = 2;
    for (let i = 0; i < 40; ++i) {
      const u = (lo + hi) / 2;
      if (200 * this.nfwMass(u * this.r200) > delta * u ** 3 * this.m200) lo = u;
      else hi = u;
    }
    return hi * this.r200;
  }

  // Mo, Mao & White (1998), equal specific angular momentum retention.
  discRadius(lambda: number, fR = 1): number {
    const c = this.c200;
    const fc = c * (1 - (1 + c) ** -2 - 2 * Math.log1p(c) / (1 + c)) /
      (2 * nfwIntegral(c) ** 2);
    return lambda * this.r200 * fR / Math.sqrt(2 * fc);
  }
}
