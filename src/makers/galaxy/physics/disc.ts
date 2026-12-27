import { G } from '../../../core/math/dynamics-units';
export { Hernquist as Bulge } from './halo';

// Smith et al. (2015) 3MN construction. Their Table 2 coefficients
// need not sum to unity, which changes the far-field mass. Refit at two
// fixed thicknesses by least squares in relative column error (100 radii
// from 0.2 to 4 Rd), imposing sum m=1 and sum m*a >= 0.005 in disc units
// to keep the outer tail positive. Entries are b, m1, m2, a1, a2, a3.
const fits = {
  stars: [0.16, 0.12681171, -14.49572523, 0.48035082, 2.49816639, 2.35259099],
  gas: [0.06, 0.13008332, -14.23603438, 0.54138001, 2.53310448, 2.38289432],
} as const;

export class Disc {
  readonly mass: number;
  readonly rd: number;
  readonly b: number;
  readonly terms: { gm: number; a: number }[];

  constructor(mass: number, rd: number, kind: keyof typeof fits) {
    this.mass = mass;
    this.rd = rd;
    const [b, m1, m2, a1, a2, a3] = fits[kind];
    this.b = b * rd;
    this.terms = [m1, m2, 1 - m1 - m2].map((m, i) =>
      ({ gm: G * mass * m, a: rd * [a1, a2, a3][i]! }));
  }

  // The exponential is the catalogue and pressure target. Only gravity
  // needs the MN approximation, whose power-law tail would bias outer counts.
  surfaceDensity(r: number): number {
    return this.mass * Math.exp(-r / this.rd) / (2 * Math.PI * this.rd ** 2);
  }

  potential(r: number, z = 0): number {
    const d = Math.hypot(z, this.b);
    let phi = 0;
    for (const { gm, a } of this.terms) phi -= gm / Math.hypot(r, a + d);
    return phi;
  }

  density(r: number, z: number): number {
    const d = Math.hypot(z, this.b);
    let rho = 0;
    for (const { gm, a } of this.terms) {
      const h2 = (a + d) ** 2;
      rho += gm * (a * r * r + (a + 3 * d) * h2) / (r * r + h2) ** 2.5;
    }
    return rho * this.b ** 2 / (4 * Math.PI * G * d ** 3);
  }

  speedSquared(r: number): number {
    let sum = 0;
    for (const { gm, a } of this.terms) {
      const s = r * r + (a + this.b) ** 2;
      sum += gm / (s * Math.sqrt(s));
    }
    return r * r * sum;
  }
}

// Smooth m=2 quadrupole, regular at the centre and falling as R^-3.
export function bar(r: number, angle: number, length: number, amplitude: number): number {
  const x = r / length;
  return -amplitude * x * x * (2 / (1 + x * x)) ** 2.5 * Math.cos(2 * angle);
}

// Lin–Shu logarithmic phase. The envelope peaks at 2 Rd, so the peak
// radial force there is exactly 'strength' times the axisymmetric force.
export function spiral(x: number, angle: number, arms: number, tanPitch: number,
  strength: number, v2: number): number {
  if (x === 0) return 0;
  const k = arms / tanPitch;
  return strength * v2 / k * (x / 2) ** 2 * Math.exp(2 - x) *
    Math.cos(arms * angle - k * Math.log(x / 2));
}
