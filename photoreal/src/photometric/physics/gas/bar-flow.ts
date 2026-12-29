import { params as p } from '../data/params';
import type { GalaxyPotential } from '../potential';
import type { GasProfiles } from './profiles';

// Gas response to the bar from damped epicyclic orbits (Lindblad &
// Lindblad 1994, ASPC 66, 29; Wada 1994, PASJ 46, 165). Each guiding
// centre R0 carries a linear orbit forced by the m = 2 bar potential
// Phi_b(R) cos 2 theta in the bar frame, with a damping rate lambda that
// stands for cloud collisions. Damping turns the orbit's major axis
// continuously from x1 (along the bar, between ILR and corotation) to
// x2 (across it, inside the ILR). Where neighbouring orbits crowd, the
// gas column rises: the ridges are offset onto the leading side, curve
// into the nuclear ring at the ILR and out along the bar ends. The
// lane's position, width and depth all follow from the orbit crowding.
//
// Canonical frame: bar along x, rotation counter-clockwise (theta grows
// with time). The scene's leading side is the sign -winding * x * y > 0
// (the frame used by every bar consumer); `side` maps between them.

export interface BarFlow {
  /** Bar half-length (kpc), pattern speed (km/s/kpc), damping (km/s/kpc). */
  length: number; omegaP: number; lambda: number;
  /** Polar density D(R, theta) over one bar period, normalised to unit mean per ring. */
  radii: number[]; thetaBins: number; density: number[];
  /** Leading ridge from the ring outward: radius (kpc), canonical theta (rad), FWHM (kpc), peak D. */
  ridge: { r: number; theta: number; width: number; depth: number }[];
  /** Orbit coefficients per guiding radius: R1 = a cos 2t + b sin 2t, phi1 = c sin 2t + d cos 2t. */
  orbits: { r0: number; a: number; b: number; c: number; d: number }[];
}

// Quadrupole of a Ferrers-like bar: rises as R^2, falls as R^-3. The
// peak of s^2 (1 + s^2)^-5/2 is 0.186 at s^2 = 2/3, so the maximum
// tangential-to-radial force ratio of a flat curve is Q_b = 0.37 eps.
const quad = (s: number) => s * s * (1 + s * s) ** -2.5;
const quadSlope = (s: number) => (2 * s - 3 * s ** 3) * (1 + s * s) ** -3.5;

export function barFlow(model: GalaxyPotential, g: GasProfiles | null, barLenKpc: number, strength: number,
  opt: { q?: number; damping?: number; cap?: number } = {}): BarFlow | null {
  if (!(strength > 1e-4) || !(barLenKpc > 0)) return null;
  const L = barLenKpc;
  // Fast bars end near 0.8 corotation (Aguerri+2015, R = 1.2 +- 0.2).
  const omegaP = model.sample('omega', p.barCrRatio * L);
  // Bar strength Q_b (Buta & Block 2001: 0.1 weak to 0.6 strong) from the
  // scene's bar weight, with the quadrupole scale at the bar's
  // force peak (s^2 = 2/3 at 0.55 L, Laurikainen & Salo 2002).
  const a = p.barForceRadius * L / Math.sqrt(2 / 3);
  const qb = (opt.q ?? p.barQ) * strength;
  const vb = model.sample('vc', a * Math.sqrt(2 / 3));
  const eps = qb / .372;
  const phi = (r: number) => -eps * vb * vb * quad(r / a);
  const dphi = (r: number) => -eps * vb * vb * quadSlope(r / a) / a;
  // Dissipation over a fraction of an epicycle at the bar's mid radius.
  const lambda = (opt.damping ?? p.barDamping) * model.sample('kappa', .5 * L);
  const n0 = 360, inner = .015 * L, outer = 1.5 * L;
  const orbits: BarFlow['orbits'] = [];
  for (let i = 0; i < n0; i++) {
    const r0 = inner + (outer - inner) * (i + .5) / n0;
    const omega = model.sample('omega', r0), kappa = model.sample('kappa', r0);
    const rel = omega - omegaP;
    // Regularise 1 / (Omega - Omega_p) at corotation with the same damping.
    const inv = rel / (rel * rel + lambda * lambda);
    const w = 2 * rel, delta = kappa * kappa - w * w, den = delta * delta + 4 * lambda * lambda * w * w;
    // Binney & Tremaine (2008) eq. 3.148 with the damped denominator.
    const force = -(dphi(r0) + 2 * omega * phi(r0) * inv / r0);
    let ra = force * delta / den, rb = 2 * lambda * w * force / den;
    // Linear orbits must not cross the centre or each other's guiding
    // radius by more than the epicycle allows: saturate the amplitude.
    const amp = Math.hypot(ra, rb), cap = (opt.cap ?? p.barOrbitCap) * r0;
    if (amp > 0) {
      const k = 1 / Math.sqrt(1 + (amp / cap) ** 2);
      ra *= k;
      rb *= k;
    }
    // Angular momentum h1 = -Phi_b cos 2t / (Omega - Omega_p) and
    // R0^2 phi1' = h1 - 2 R0 Omega R1, integrated over t = (Omega - Omega_p) time.
    const c = inv * (-phi(r0) * inv / (r0 * r0) / 2 - omega / r0 * ra);
    const d = inv * omega / r0 * rb;
    orbits.push({ r0, a: ra, b: rb, c, d });
  }
  // Deposit material along the orbits into a polar grid over one bar period.
  const nr = 120, nt = 256, dr = outer / nr;
  const mass = new Float64Array(nr * nt);
  const steps = 1024;
  for (const o of orbits) {
    const sigma = g ? g.sigmaHI(o.r0) + g.sigmaH2(o.r0) : 1;
    // Material is uniform in orbital phase in a steady flow: dm ~ dt.
    const w = sigma * o.r0 * (outer - inner) / n0 / steps;
    for (let j = 0; j < steps; j++) {
      const t = Math.PI * j / steps;
      const c2 = Math.cos(2 * t), s2 = Math.sin(2 * t);
      const r = o.r0 + o.a * c2 + o.b * s2;
      const th = t + o.c * s2 + o.d * c2;
      const u = r / dr - .5, v = ((th / Math.PI) % 1 + 1) % 1 * nt;
      const i0 = Math.floor(u), j0 = Math.floor(v), fu = u - i0, fv = v - j0;
      // Uniform phase sampling already crowds where the orbit slows.
      const m = w;
      for (const [ii, wu] of [[i0, 1 - fu], [i0 + 1, fu]] as const) {
        if (ii < 0 || ii >= nr) continue;
        mass[ii * nt + j0 % nt]! += m * wu * (1 - fv);
        mass[ii * nt + (j0 + 1) % nt]! += m * wu * fv;
      }
    }
  }
  // Smooth over the gas epicycle at the turbulent speed: a pressure
  // scale cEff / kappa, at least one grid cell.
  // Separable: azimuth within each ring, then radius.
  const radii: number[] = [], column = new Float64Array(nr * nt);
  for (let i = 0; i < nr; i++) {
    const r = (i + .5) * dr;
    radii.push(r);
    const scale = Math.max(dr, p.cEff / model.sample('kappa', Math.max(r, inner)));
    const st = scale / r / (Math.PI / nt), reach = Math.min(nt / 2, Math.ceil(3 * st));
    const kernel = Array.from({ length: 2 * reach + 1 }, (_, k) => Math.exp(-.5 * ((k - reach) / st) ** 2));
    const norm = kernel.reduce((x, y) => x + y);
    for (let j = 0; j < nt; j++) {
      let acc = 0;
      for (let k = 0; k <= 2 * reach; k++) acc += kernel[k]! * mass[i * nt + ((j + k - reach) % nt + nt) % nt]!;
      column[i * nt + j] = acc / norm / r;
    }
  }
  const density: number[] = new Array(nr * nt).fill(0);
  for (let i = 0; i < nr; i++) {
    const sr = Math.max(1, p.cEff / model.sample('kappa', Math.max(radii[i]!, inner)) / dr);
    const reach = Math.ceil(3 * sr);
    let sum = 0;
    for (let j = 0; j < nt; j++) {
      let acc = 0, norm = 0;
      for (let ii = Math.max(0, i - reach); ii <= Math.min(nr - 1, i + reach); ii++) {
        const w = Math.exp(-.5 * ((ii - i) / sr) ** 2);
        acc += w * column[ii * nt + j]!;
        norm += w;
      }
      density[i * nt + j] = acc / norm;
      sum += acc / norm;
    }
    const mean = sum / nt;
    for (let j = 0; j < nt; j++) density[i * nt + j] = mean ? density[i * nt + j]! / mean : 1;
  }
  return { length: L, omegaP, lambda, radii, thetaBins: nt, density, ridge: traceRidge(density, radii, nt, L, dr), orbits };
}

// Follow the leading density ridge inward from the bar end, keeping to
// the nearest local maximum, until it joins the nuclear ring (where the
// ridge has turned through the leading quadrant).
function traceRidge(density: number[], radii: number[], nt: number, L: number, dr: number) {
  const at = (i: number, j: number) => density[i * nt + ((j % nt) + nt) % nt]!;
  const ridge: BarFlow['ridge'] = [];
  let i = Math.min(radii.length - 1, Math.round(.95 * L / dr - .5));
  // Start in the leading quadrant: theta in (0, pi / 2) of the x > 0 end.
  let best = 1, value = -1;
  for (let j = 1; j < nt / 2; j++) if (at(i, j) > value) { value = at(i, j); best = j; }
  let j = best;
  for (; i >= 0; i--) {
    // Hill-climb from the previous position.
    for (let k = 0; k < nt / 4; k++) {
      if (at(i, j + 1) > at(i, j)) j++;
      else if (at(i, j - 1) > at(i, j)) j--;
      else break;
    }
    const r = radii[i]!, peak = at(i, j);
    // Half-maximum above the ring's median.
    const base = Math.min(1, peak);
    const half = base + (peak - base) / 2;
    let lo = j, hi = j;
    while (hi - j < nt / 4 && at(i, hi) > half) hi++;
    while (j - lo < nt / 4 && at(i, lo) > half) lo--;
    const y0 = at(i, j - 1), y1 = peak, y2 = at(i, j + 1);
    const shift = Math.max(-.5, Math.min(.5, .5 * (y0 - y2) / (y0 - 2 * y1 + y2 || 1)));
    const theta = Math.PI * (j + shift + .5) / nt;
    ridge.push({ r, theta, width: Math.max(dr, r * Math.PI * (hi - lo) / nt), depth: peak });
    // The ridge has wrapped onto the ring once it has turned a quadrant.
    if (theta - ridge[0]!.theta > Math.PI / 2 || r < .04 * L) break;
  }
  return ridge.reverse();
}

/** Density modulation at radius r (kpc), canonical bar-frame angle theta. */
export function barDensity(f: BarFlow, r: number, theta: number) {
  const nt = f.thetaBins, dr = f.radii[1]! - f.radii[0]!;
  const u = Math.max(0, Math.min(f.radii.length - 1.001, r / dr - .5));
  const v = ((theta / Math.PI) % 1 + 1) % 1 * nt - .5;
  const i = Math.floor(u), j = Math.floor(v), fu = u - i, fv = v - j;
  const at = (a: number, b: number) => f.density[a * nt + ((b % nt) + nt) % nt]!;
  return (1 - fu) * ((1 - fv) * at(i, j) + fv * at(i, j + 1)) + fu * ((1 - fv) * at(i + 1, j) + fv * at(i + 1, j + 1));
}

/** Position on the orbit of guiding radius index k at orbital phase t (canonical). */
export function orbitPoint(o: BarFlow['orbits'][number], t: number) {
  const c2 = Math.cos(2 * t), s2 = Math.sin(2 * t);
  return { r: o.r0 + o.a * c2 + o.b * s2, theta: t + o.c * s2 + o.d * c2 };
}
