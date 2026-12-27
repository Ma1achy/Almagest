// Clumps of a halo (subhaloes): how many, how heavy, where, how compact and
// how far trimmed. Each belongs to a node of the scene's one octree: a
// system of the halo's size is added to that tree, and every node draws its
// own clumps from its address and the seed, one mass band to a level.
import { body, bodyReach, CLUMP_COLUMN, coreAndSkirt, drawnShare, fitTerms, massOf, enclosedOf, type DarkBody, type GalaxyHalo, type Term, type Vec3 } from '../../physics/dark-matter';
import { G, H0 } from '../../../../core/math/dynamics-units';
import { hashCellKey, vtRootLevel } from '../../../../universe/web/lattice';
import type { VtTree } from '../../../../engine/volume/tree/index';
import { random } from '../../../../core/random/scene';

export interface Clump { at: Vec3; mass: number; rs: number; cut: number; band: number; node: number }

/** Lower mass limits; one tree level each, coarsest first. Below 1e6 suns nothing shows in a whole-halo view. */
export const BANDS = [1e8, 1e7, 1e6] as const;
/** Aquarius A: the count is quoted inside r50 = 1.76 R200, which holds 1.36 M200 (0809.0898). */
export const REACH_R200 = 1.76;
const M50 = 1.36;

/** Clumps above mass m inside r50 before the disc acts: 913 (m / 1e-5 M50)^-0.9, cut off near a tenth of the host. */
export const countAbove = (m: number, m200: number) => 913*(m/(M50*m200*1e-5))**-.9*Math.exp(-((m/(M50*m200)/.096)**1.29));

/** Share that survives the disc: about 0.7 at 300 kpc, 1/2 at 100, 1/3 at 50, none within 20 (1811.12413). r in kpc, scaled for other hosts. */
export function survival(r: number, r200: number): number {
  const x = r*211/r200, table = [[20, 0], [50, 1/3], [100, .5], [300, .7], [600, .8]] as const;
  if (x <= 20) return 0;
  for (let i = 1; i < table.length; i++) {
    const [b, v] = table[i]!, [a, u] = table[i-1]!;
    if (x <= b) return u+(v-u)*Math.log(x/a)/Math.log(b/a);
  }
  return .8;
}
/** Number density shape: Einasto with alpha = 0.678 and r-2 = 0.81 R200, the same at all masses (0809.0898). */
const einasto = (r: number, r200: number) => Math.exp(-2/.678*((r/(.81*r200))**.678-1));

/** Concentration of a subhalo by bound mass and place (1603.04057). */
export function clumpConcentration(m: number, rOverR200: number) {
  const L = Math.log10(m*(10*H0)/1e8);
  return 19.9*(1-.195*L+(.089*L)**2+(.089*L)**3)*(1-.54*Math.log10(Math.min(2, Math.max(.05, rOverR200))));
}

const STEPS_PER_OCTAVE = 2, classes = new Map<number, Term[]>();
/** Terms of unit mass and unit scale radius for a clump cut at `tau` scale radii (nearest half octave, held in range). */
export function clumpTerms(tau: number, few = false): Term[] {
  const step = Math.round(STEPS_PER_OCTAVE*Math.log2(Math.min(48, Math.max(.35, tau))));
  const k = 2*step+(few ? 1 : 0);
  let terms = classes.get(k);
  if (!terms) {
    const t = 2**(step/STEPS_PER_OCTAVE), n = few ? 3 : 6, s0 = few ? .2*Math.min(1, t) : .02, s1 = 1.1*t;
    const fit = fitTerms(x => 1/(x*(1+x)**2*(1+(x/t)**2)), Array.from({ length: n }, (_, i) => s0*(s1/s0)**(i/(n-1))), 1.3*s0, 2.5*t, 60);
    const m = massOf(fit);
    terms = fit.map(q => ({ s: q.s, w: q.w/m }));
    classes.set(k, terms);
  }
  return terms;
}

const nfw = (x: number) => Math.log1p(x)-x/(1+x);
/** Trimmed size: mass inside the tidal radius R (m / 3 M(<R))^(1/3), solved with the clump's own profile when it fell in with `infall`. */
export function trim(host: GalaxyHalo, R: number, mass: number, infall = false, ease = 1) {
  const { r200 } = host.shape, own = Math.cbrt(G*mass/(100*H0*H0)), rs = own/clumpConcentration(mass, R/r200);
  const inside = enclosedOf(host.terms, R);
  const tidal = (m: number) => ease*R*Math.cbrt(m/(3*inside));
  if (!infall) return { rs, cut: Math.max(.4*rs, tidal(mass)), mass };
  let r = own;
  for (let i = 0; i < 40; i++) r = .5*(r+Math.min(own, tidal(mass*nfw(r/rs)/nfw(own/rs))));
  return { rs, cut: Math.max(.4*rs, r), mass: mass*nfw(r/rs)/nfw(own/rs) };
}

export interface Swarm {
  clumps: Clump[];
  /** Mass of each band as drawn. */
  bandMass: number[];
  /** Mean density of each band per unit mass, in the halo's outer frame, on the scales of its outer terms. */
  mean: Term[];
}

const drawnIn = new WeakMap<VtTree, Map<string, Swarm>>();
/** Draw a halo's clumps node by node, once for each tree. `outer` is the body whose frame and shape the swarm shares. */
export function drawClumps(tree: VtTree, host: GalaxyHalo, outer: DarkBody, kpcPerUnit: number, seed: number): Swarm {
  let all = drawnIn.get(tree);
  if (!all) drawnIn.set(tree, all = new Map());
  const key = [seed, host.shape.m200, host.shape.c200, kpcPerUnit, ...outer.centre].join();
  let swarm = all.get(key);
  if (!swarm) all.set(key, swarm = draw(tree, host, outer, kpcPerUnit, seed));
  return { ...swarm, bandMass: swarm.bandMass.slice() };
}

function draw(tree: VtTree, host: GalaxyHalo, outer: DarkBody, kpcPerUnit: number, seed: number): Swarm {
  const { m200, r200 } = host.shape, reach = REACH_R200*r200, half = reach/kpcPerUnit;
  const rootLevel = vtRootLevel(half), c = outer.centre.map(x => x/kpcPerUnit) as Vec3;
  const system = tree.addSystem({ rotation: [1, 0, 0, 0, 1, 0, 0, 0, 1], scale: 1, translation: [0, 0, 0],
    aabbLo: c.map(x => x-half) as Vec3, aabbHi: c.map(x => x+half) as Vec3, rootLevel, maxLevel: rootLevel+BANDS.length-1,
    kpcPerUnit, tableRow: 0, eyeRow: 0, key: [seed>>>0, 0, 0, 1] });
  const radius = (p: Vec3) => {
    const q = p.map((x, i) => x-outer.centre[i]!), A = outer.map;
    return Math.hypot(A[0]!*q[0]!+A[1]!*q[1]!+A[2]!*q[2]!, A[3]!*q[0]!+A[4]!*q[1]!+A[5]!*q[2]!, A[6]!*q[0]!+A[7]!*q[1]!+A[8]!*q[2]!);
  };
  const density = (r: number) => r < reach ? einasto(r, r200)*survival(r, r200) : 0;
  // Dark-only normalisation: the count is inside r50 before the disc removed any.
  let whole = 0, kept = 0;
  for (let i = 0; i < 400; i++) {
    const r = reach*(i+.5)/400, v = 4*Math.PI*r*r*reach/400*einasto(r, r200);
    whole += v;
    kept += v*survival(r, r200);
  }
  const clumps: Clump[] = [], bandMass = BANDS.map(() => 0);
  const { first, dims } = tree.roots[system]!;
  let nodes = Array.from({ length: dims[0]*dims[1]*dims[2] }, (_, i) => first+i);
  BANDS.forEach((low, band) => {
    const high = band ? BANDS[band-1]! : .1*M50*m200;
    if (band) nodes = nodes.flatMap(n => { const a = tree.split(n); return a ? Array.from({ length: 8 }, (_, i) => a+i) : [n]; });
    const lowAt = Math.max(low, 1e-6*m200*1e-2);
    if (lowAt >= high) return;
    const hi = countAbove(high, m200), lo = countAbove(lowAt, m200), number = (lo-hi)*kept/whole;
    for (const n of nodes) {
      const { lo: corner, edge } = tree.box(n), e = edge*kpcPerUnit, a = corner.map(x => x*kpcPerUnit) as Vec3;
      // Expected number in the cell from 27 points, then a Poisson draw from the cell's address.
      let mean = 0, top = 0;
      for (let k = 0; k < 27; k++) {
        const p = density(radius([a[0]+e*(k%3+.5)/3, a[1]+e*(Math.floor(k/3)%3+.5)/3, a[2]+e*(Math.floor(k/9)+.5)/3]));
        mean += p/27;
        top = Math.max(top, p);
      }
      if (!mean) continue;
      const [ix, iy, iz] = tree.cell(n), u = random(hashCellKey(tree.level(n)+40, ix, iy, iz)^Math.imul(seed+17*band, 0x9e3779b1));
      const expect = number*mean*e**3/kept;
      let left = Math.exp(-expect), k = 0;
      for (let q = u(); q > left && k < 400; k++) q *= u();
      left = 1.5*top;
      for (; k > 0; k--) {
        let at: Vec3 = [0, 0, 0], r = 0;
        for (let t = 0; t < 60; t++) { at = [a[0]+e*u(), a[1]+e*u(), a[2]+e*u()]; r = radius(at); if (left*u() < density(r)) break; }
        if (r >= reach) continue;
        const target = hi+(lo-hi)*u();
        let x = lowAt, y = high;
        for (let i = 0; i < 30; i++) { const m = Math.sqrt(x*y); if (countAbove(m, m200) > target) x = m; else y = m; }
        const t = trim(host, Math.max(r, .1*r200), Math.sqrt(x*y));
        clumps.push({ at, mass: t.mass, rs: t.rs, cut: t.cut, band, node: n });
      }
    }
  });
  for (const q of clumps) bandMass[q.band]! += shownMass(q);
  const scales = outer.terms.map(t => t.s), raw = fitTerms(r => Math.max(1e-6, density(r)), scales.length > 3 ? scales : [.1, .3, 1, 2].map(x => x*r200), .15*r200, reach*.98, 60, 1e-4);
  const m = massOf(raw);
  return { clumps, bandMass, mean: raw.map(t => ({ s: t.s, w: t.w/m })) };
}

/** `few`: three terms, for a clump whose scale radius is a few pixels at most. */
export const clumpBody = (q: Pick<Clump, 'at' | 'mass' | 'rs' | 'cut'>, few = false): DarkBody =>
  body(q.at, clumpTerms(q.cut/q.rs, few), undefined, [q.rs, q.rs, q.rs], q.mass);

/** Mass a clump shows: its faintest skirt stays with the smooth halo. */
export const shownMass = (q: Clump) => { const [a, b] = coreAndSkirt(clumpBody(q)); return partMass(a)+partMass(b); };
export const partMass = (b: DarkBody) => b.scale/(b.map[0]!*b.map[4]!*b.map[8]!)*massOf(b.terms)*drawnShare(b, bodyReach(b, CLUMP_COLUMN));

/** How much of a band is drawn as clumps: all of it once a clump lifts one pixel by 15 %, none below 5 % of the halo's column. */
export function bandShare(band: number, distance: number, focal: number): number {
  const pixel = distance/focal*1000, contrast = 1.8*BANDS[band]!/(pixel*pixel*5);
  const t = Math.min(1, Math.max(0, (contrast-.05)/.1));
  return t*t*(3-2*t);
}
