// One mass formula for every dark thing: halo, subhalo, satellite trail,
// cluster and thread between galaxies. A body is a sum of terms (w, s) in an
// ellipsoidal radius m, each with density (w/pi) (s^2 + m^2)^-2. The same
// list gives the rotation curve (speedSquared), the dark matter view
// (column, and dark-matter.wgsl) and light bending (docs/objects/
// lensing-system.md, section 3.1). Units: kpc, solar masses, km/s.
import { G, H0 } from '../../../core/math/dynamics-units';
import { params } from './data/params';

/** Density (w/pi) (s^2 + m^2)^-2. Mass pi w / s. */
export interface Term { w: number; s: number }
export type Vec3 = [number, number, number];

export const termMass = (t: Term) => Math.PI*t.w/t.s;
export const massOf = (terms: readonly Term[]) => terms.reduce((a, t) => a+termMass(t), 0);
export const densityOf = (terms: readonly Term[], m: number) =>
  terms.reduce((a, t) => a+t.w/(Math.PI*(t.s*t.s+m*m)**2), 0);
export const enclosedOf = (terms: readonly Term[], m: number) =>
  terms.reduce((a, t) => a+2*t.w*(Math.atan(m/t.s)/t.s-m/(m*m+t.s*t.s)), 0);

/** Integral of one term's density from z0 to z1 along a line that passes b from the centre. */
export function termColumn(t: Term, b: number, z0: number, z1: number): number {
  const a2 = t.s*t.s+b*b, a = Math.sqrt(a2);
  const F = (z: number) => z === Infinity ? Math.PI/2/a : z === -Infinity ? -Math.PI/2/a : z/(a2+z*z)+Math.atan(z/a)/a;
  return t.w/(2*Math.PI*a2)*(F(z1)-F(z0));
}

/** A body in space: `map` takes an offset from the centre to the frame where surfaces of equal density are spheres. */
export interface DarkBody {
  centre: Vec3;
  /** Row-major 3x3. Its determinant is included in `scale`. */
  map: number[];
  terms: readonly Term[];
  /** Multiplies the terms' density: determinant of `map` times a mass ratio. */
  scale: number;
}

export const det3 = (m: ArrayLike<number>) => m[0]!*(m[4]!*m[8]!-m[5]!*m[7]!)-m[1]!*(m[3]!*m[8]!-m[5]!*m[6]!)+m[2]!*(m[3]!*m[7]!-m[4]!*m[6]!);
export const apply3 = (m: ArrayLike<number>, v: ArrayLike<number>): Vec3 =>
  [0, 3, 6].map(i => m[i]!*v[0]!+m[i+1]!*v[1]!+m[i+2]!*v[2]!) as Vec3;

/** Ellipsoid with rows `axes` (orthonormal) and semi-axis lengths `size` for m = 1. Mass is that of the terms times `ratio`. */
export function body(centre: Vec3, terms: readonly Term[], axes: readonly Vec3[] = [[1, 0, 0], [0, 1, 0], [0, 0, 1]], size: Vec3 = [1, 1, 1], ratio = 1): DarkBody {
  const map = axes.flatMap((a, i) => a.map(x => x/size[i]!));
  return { centre, map, terms, scale: ratio/(size[0]*size[1]*size[2]) };
}

const halves = new WeakMap<readonly Term[], [Term[], Term[]]>();
/** Core and skirt of a body: the core's quad is small, and the skirt is broad enough to draw coarsely. */
export function coreAndSkirt(b: DarkBody): [DarkBody, DarkBody] {
  let cut = halves.get(b.terms);
  if (!cut) { const n = b.terms.length>>1; halves.set(b.terms, cut = [b.terms.slice(0, n), b.terms.slice(n)]); }
  return [{ ...b, terms: cut[0] }, { ...b, terms: cut[1] }];
}

export function bodyDensity(b: DarkBody, p: Vec3): number {
  const q = apply3(b.map, p.map((x, i) => x-b.centre[i]!));
  return b.scale*densityOf(b.terms, Math.hypot(...q));
}

/** Column (solar masses per kpc^2) along eye + t dir, for t from t0 to t1. */
export function bodyColumn(b: DarkBody, eye: Vec3, dir: Vec3, t0 = 0, t1 = Infinity): number {
  const o = apply3(b.map, eye.map((x, i) => x-b.centre[i]!)), d = apply3(b.map, dir);
  const len = Math.hypot(...d), z = (o[0]*d[0]+o[1]*d[1]+o[2]*d[2])/len;
  const r = o.map((x, i) => x-z*d[i]!/len), near = Math.hypot(...r);
  return b.scale/len*b.terms.reduce((a, t) => a+termColumn(t, near, z+t0*len, z+t1*len), 0);
}

/** Column (solar masses per kpc^2) below which a quad ends: 0.3 % of the galaxy range's low end. */
export const REACH_COLUMN = 1000;

/** The same for clumps, whose cut skirts go back to the smooth halo: about 1 % of the low end. The shader takes the edge value off, so no step shows. */
export const CLUMP_COLUMN = 4e3;

/** Closest approach, in body units, where the whole chord falls to `limit`. */
export function bodyReach(b: DarkBody, limit = REACH_COLUMN): number {
  const { map } = b, longest = 1/Math.min(...[0, 3, 6].map(i => Math.hypot(map[i]!, map[i+1]!, map[i+2]!)));
  const chord = (r: number) => b.scale*longest*b.terms.reduce((a, t) => a+t.w/(2*(t.s*t.s+r*r)**1.5), 0);
  let lo = 0, hi = Math.max(...b.terms.map(t => t.s));
  while (chord(hi) > limit && hi < 1e7) hi *= 2;
  for (let i = 0; i < 24; i++) { const r = (lo+hi)/2; if (chord(r) > limit) lo = r; else hi = r; }
  return hi;
}

/** Share of a round body's mass that its quad shows, once the edge value is taken off. */
export function drawnShare(b: DarkBody, reach: number): number {
  let shown = 0, all = 0;
  for (const { w, s } of b.terms) {
    const e = Math.hypot(s, reach);
    all += Math.PI*w/s;
    shown += Math.PI*w*(1/s-1/e)-Math.PI*reach*reach*w/(2*e**3);
  }
  return shown/all;
}

// ---------------------------------------------------------------- profile of one halo

const nfw = (x: number) => x < 1e-4 ? x*x*(.5-x*(2/3-.75*x)) : Math.log1p(x)-x/(1+x);
export const BARYON_FRACTION = .157; // Planck 2018

export interface HaloShape { m200: number; c200: number; r200: number; rs: number; edge: number }

/** Radius where the profile steepens (Diemer & Kravtsov 2014, eq. 6): (1.9 - 0.18 nu) R200m. */
export function haloShape(m200: number, c200: number): HaloShape {
  const r200 = Math.cbrt(G*m200/(100*H0*H0)), rs = r200/c200;
  let lo = r200, hi = 4*r200;
  for (let i = 0; i < 40; i++) {
    const r = (lo+hi)/2;
    if (nfw(r/rs)/nfw(c200)*(r200/r)**3 > params.omegaM) lo = r; else hi = r;
  }
  // Peak height at z = 0 in a Planck cosmology, from memory to about 5 %; it moves the edge by under 2 %.
  const nu = .87*10**(.155*Math.log10(m200/1e12)+.022*Math.log10(m200/1e12)**2);
  return { m200, c200, r200, rs, edge: (1.9-.18*Math.min(nu, 4))*lo };
}

const RADII = 260, R0 = 1e-4, SPAN = Math.log(12/R0); // in units of the edge radius
/** Dark mass inside each radius: NFW without its baryons, steepened at the edge and contracted by the stars and gas. */
export function haloProfile(h: HaloShape, baryons?: (r: number) => number) {
  const r = new Float64Array(RADII), dark = new Float64Array(RADII);
  const amp = (1-BARYON_FRACTION)*h.m200/nfw(h.c200);
  // Truncated NFW (Baltz et al. 2009) whose edge at 0.8 of that radius follows
  // the steepening of simulated haloes. Mass by Simpson over each log step.
  const cut = .8*h.edge;
  const shell = (x: number) => amp*(x/h.rs)**2/(1+x/h.rs)**2/(1+(x/cut)**2);
  const step = SPAN/(RADII-1);
  for (let i = 0; i < RADII; i++) {
    r[i] = R0*h.edge*Math.exp(i*step);
    if (!i) { dark[0] = amp*nfw(r[0]!/h.rs); continue; }
    const mid = r[i]!*Math.exp(-step/2);
    dark[i] = dark[i-1]!+step/6*(shell(r[i-1]!)+4*shell(mid)+shell(r[i]!));
  }
  // The edge takes some mass from inside R200. Put it back: m200 is what the name says.
  const lift = (1-BARYON_FRACTION)*h.m200/logSample(r, dark, h.r200);
  for (let i = 0; i < RADII; i++) dark[i]! *= lift;
  if (!baryons) return { r, mass: dark };
  // Cautun et al. (2020), eq. 10: the denser the total, the more dark matter is drawn in.
  const mass = dark.map((m, i) => {
    const bary = baryons(r[i]!);
    let now = m;
    for (let k = 0; k < 60; k++) {
      const next = 1.023*m*(m/(1-BARYON_FRACTION)/(now+bary))**-.54;
      if (Math.abs(next-now) < 1e-9*now) break;
      now = .5*(now+next);
    }
    return now;
  });
  // The law is calibrated inside R200. Return to the halo's own mass at the edge.
  for (let i = 0; i < RADII; i++) {
    const u = Math.min(1, Math.max(0, Math.log(r[i]!/h.r200)/Math.log(h.edge/h.r200))), f = u*u*(3-2*u);
    mass[i] = mass[i]!*(1-f)+dark[i]!*f;
    if (i) mass[i] = Math.max(mass[i-1]!*(1+1e-9), mass[i]!);
  }
  return { r, mass };
}
function logSample(r: Float64Array, y: Float64Array, x: number) {
  const u = Math.min(r.length-1.000001, Math.max(0, Math.log(x/r[0]!)/Math.log(r[1]!/r[0]!))), i = Math.floor(u);
  return y[i]!*(y[i+1]!/y[i]!)**(u-i);
}
export type RadialMass = ReturnType<typeof haloProfile>;

/** Least squares for signed weights with fixed scales. Rows are relative density errors, so every decade counts alike. */
export function fitTerms(density: (r: number) => number, scales: readonly number[], lo: number, hi: number, samples = 90, ridge = 1e-5): Term[] {
  const n = scales.length, A = Array.from({ length: n }, () => new Float64Array(n+1));
  for (let k = 0; k < samples; k++) {
    const r = lo*(hi/lo)**(k/(samples-1)), rho = density(r);
    if (!(rho > 0)) continue;
    // Column scaling by s^4 keeps the unknowns near the density at r = s.
    const row = scales.map(s => (s*s/(s*s+r*r))**2/Math.PI/rho*density(s));
    for (let i = 0; i < n; i++) {
      for (let j = 0; j < n; j++) A[i]![j]! += row[i]!*row[j]!;
      A[i]![n]! += row[i]!;
    }
  }
  for (let i = 0; i < n; i++) A[i]![i]! += ridge*samples;
  for (let i = 0; i < n; i++) {
    let p = i;
    for (let j = i+1; j < n; j++) if (Math.abs(A[j]![i]!) > Math.abs(A[p]![i]!)) p = j;
    [A[i], A[p]] = [A[p]!, A[i]!];
    for (let j = 0; j < n; j++) {
      if (j === i) continue;
      const f = A[j]![i]!/A[i]![i]!;
      for (let k = i; k <= n; k++) A[j]![k]! -= f*A[i]![k]!;
    }
  }
  return scales.map((s, i) => ({ s, w: A[i]![n]!/A[i]![i]!*density(s)*s**4 }));
}

/** Mean density of a tabulated profile at any radius inside it. */
export function profileDensity(p: RadialMass) {
  const n = p.r.length, step = Math.log(p.r[1]!/p.r[0]!), rho = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    const a = Math.max(0, i-1), b = Math.min(n-1, i+1);
    rho[i] = (p.mass[b]!-p.mass[a]!)/((b-a)*step)/(4*Math.PI*p.r[i]!**3);
  }
  return (r: number) => logSample(p.r, rho, r);
}

export const HALO_TERMS = 10;
/** Terms of a halo's spherical average. Their total is the profile's mass. */
export function haloTerms(h: HaloShape, profile: RadialMass, n = HALO_TERMS): Term[] {
  const s0 = .0055*h.rs, s1 = h.edge;
  const terms = fitTerms(profileDensity(profile), Array.from({ length: n }, (_, i) => s0*(s1/s0)**(i/(n-1))), 1.3*s0, 2.2*h.edge);
  const k = profile.mass[profile.mass.length-1]!/massOf(terms);
  return terms.map(t => ({ s: t.s, w: t.w*k }));
}

// ---------------------------------------------------------------- gravity of flattened terms

/** Circular speed squared of an oblate term in its plane: density in m^2 = (R^2 + z^2/q^2)/a^2, mass kept.
 * Binney & Tremaine (2008), eq. 2.132, whose integral closes for this density. */
export function termSpeedSquared(t: Term, R: number, q = 1, a = 1): number {
  const s = t.s*a, k = Math.sqrt(R*R+(1-q*q)*s*s), x = k/q;
  // w scales as a so that pi w / s stays fixed; the density carries 1/q.
  return 2*G*t.w*a*R*R*(Math.atan2(x, s)/s-x/(s*s+x*x))/k**3;
}

const GL = gaussLegendre(48);
function gaussLegendre(n: number) {
  const out: [number, number][] = [];
  for (let i = 0; i < n; i++) {
    let x = Math.cos(Math.PI*(i+.75)/(n+.5)), d = 1;
    for (let k = 0; k < 100; k++) {
      let p0 = 1, p1 = x;
      for (let j = 2; j <= n; j++) [p0, p1] = [p1, ((2*j-1)*x*p1-(j-1)*p0)/j];
      d = n*(x*p1-p0)/(x*x-1);
      const dx = p1/d;
      x -= dx;
      if (Math.abs(dx) < 1e-15) break;
    }
    out.push([(1+x)/2, 1/((1-x*x)*d*d)]);
  }
  return out;
}

/** Potential of the same oblate term (Binney & Tremaine eq. 2.140), by quadrature. */
export function termPotential(t: Term, R: number, z: number, q = 1, a = 1): number {
  const s = t.s*a, L = Math.max(s, Math.hypot(R, z));
  let sum = 0;
  for (const [x, w] of GL) {
    // tau = (L x / (1-x))^2 in units where the equator's semi-axis is 1 kpc-scaled.
    const u = L*x/(1-x), du = L/(1-x)**2, tau = u*u;
    const m2 = R*R/(1+tau/(s*s))+z*z/(q*q+tau/(s*s));
    sum += w*2*u*du/((s*s+m2)*(1+tau/(s*s))*Math.sqrt(q*q+tau/(s*s)));
  }
  return -G*t.w*a*sum/(s*s);
}

// ---------------------------------------------------------------- one galaxy's halo

/** Axis ratios with gas and stars, inside and outside about 30 kpc for the Milky Way (Chua et al. 2019, 1910.04045 table means). */
export const INNER_SHAPE = [.94, .71] as const, OUTER_SHAPE = [.89, .74] as const;
const semiAxes = ([b, c]: readonly [number, number]): Vec3 => { const k = Math.cbrt(b*c); return [1/k, b/k, c/k]; };

export interface GalaxyHalo {
  shape: HaloShape;
  terms: Term[];
  /** Terms before this index follow the disc; the rest the outer halo. */
  split: number;
  inner: Vec3;
  outer: Vec3;
}

export function galaxyHalo(m200: number, c200: number, baryons?: (r: number) => number): GalaxyHalo {
  const shape = haloShape(m200, c200), terms = haloTerms(shape, haloProfile(shape, baryons));
  return { shape, terms, split: terms.findIndex(t => t.s > shape.rs), inner: semiAxes(INNER_SHAPE), outer: semiAxes(OUTER_SHAPE) };
}

// The plane sees the axisymmetric equivalent: the geometric mean of the two long axes.
const spheroid = (size: Vec3) => { const a = Math.sqrt(size[0]*size[1]); return { a, q: size[2]/a }; };

export function haloSpeedSquared(h: GalaxyHalo, R: number): number {
  const i = spheroid(h.inner), o = spheroid(h.outer);
  return h.terms.reduce((v, t, k) => v+(k < h.split ? termSpeedSquared(t, R, i.q, i.a) : termSpeedSquared(t, R, o.q, o.a)), 0);
}
export function haloPotential(h: GalaxyHalo, R: number, z: number): number {
  const i = spheroid(h.inner), o = spheroid(h.outer);
  return h.terms.reduce((v, t, k) => v+(k < h.split ? termPotential(t, R, z, i.q, i.a) : termPotential(t, R, z, o.q, o.a)), 0);
}
/** Density at a point of the plane, averaged over azimuth as above. */
export function haloDensity(h: GalaxyHalo, R: number, z = 0): number {
  const at = (t: Term, { a, q }: { a: number; q: number }) => {
    const m2 = (R*R+z*z/(q*q))/(a*a);
    return t.w/(Math.PI*(t.s*t.s+m2)**2)/(a*a*a*q);
  };
  const i = spheroid(h.inner), o = spheroid(h.outer);
  return h.terms.reduce((v, t, k) => v+at(t, k < h.split ? i : o), 0);
}
