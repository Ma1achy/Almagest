// Where the dark matter of a scene is: every galaxy the renderer places
// (the subject, a merger's two progenitors, satellites and neighbours) sits
// in its own halo, and the haloes on threads. World frame of the scene, kpc.
import { body, coreAndSkirt, densityOf, enclosedOf, galaxyHalo, massOf, type DarkBody, type GalaxyHalo, type Term, type Vec3 } from '../../physics/dark-matter';
import { concentration } from '../../physics/halo';
import { G } from '../../../../core/math/dynamics-units';
import { galaxyInput, MILKY_WAY_HALO } from '../../physics/galaxy-model';
import { ContractedHalo, GalaxyPotential } from '../../physics/potential';
import { evaluateMergerCores, isDynamicalMergerEnabled } from '../../sim/merger/sim';
import { VtTree } from '../../../../engine/volume/tree/index';
import type { DarkPlace } from '../../../../engine/camera/observe/dark-matter-look';
import { BANDS, bandShare, clumpBody, drawClumps, shownMass, trim } from './clumps';
import { axesAlong, clusterParts, cosmicWeb, gasBody, haloOf, threads, UNIT, type Neighbour, type Web } from './surroundings';
import { galaxyScale } from '../units';
import type { ProceduralGalaxyParams } from '../../types';
import { gaussian, random } from '../../../../core/random/scene';

export interface DarkScene {
  bodies: DarkBody[];
  /** The same bodies with terms of the squared density. */
  squared: DarkBody[];
  /** Three-term stand-ins for clumps seen small, by their core's index; the skirt after it is then left out. */
  few: Map<number, DarkBody>;
  /** Indices of hot gas, which is not dark matter. */
  gas: Set<number>;
  groups: Group[];
  web?: Web;
  kpcPerUnit: number;
  label: string;
}
/** A halo with clumps: its smooth outer terms lose what its clumps show. */
export interface Group {
  centre: Vec3;
  /** Index of the outer body; its terms are rewritten by shareOut. */
  outer: number;
  terms: readonly Term[];
  own: readonly Term[];
  mean: readonly Term[];
  bandMass: number[];
  first: number;
  /** Mass band of each body from `first` on; -1 trail and -2 satellites are always drawn, the latter not as contrast. */
  band: number[];
}

/** Orthonormal rows with the third along `n`. */
export function frameAlong(n: Vec3, turn = 0): Vec3[] {
  const [x, y, z] = axesAlong(n) as [Vec3, Vec3, Vec3], cos = Math.cos(turn), sin = Math.sin(turn);
  return [x.map((v, i) => cos*v+sin*y[i]!) as Vec3, y.map((v, i) => cos*v-sin*x[i]!) as Vec3, z];
}

/** A galaxy's smooth halo: the inner part lies with the disc, the outer leans 19 +- 20 degrees (1910.04045). */
export function haloBodies(h: GalaxyHalo, centre: Vec3, normal: Vec3, seed: number): DarkBody[] {
  const u = random(seed^0x51ab7e), turn = Math.PI*u(), lean = (19+20*gaussian(u))*Math.PI/180, way = 2*Math.PI*u();
  const [x, y, z] = frameAlong(normal, turn) as [Vec3, Vec3, Vec3];
  const tilted = z.map((v, i) => Math.cos(lean)*v+Math.sin(lean)*(Math.cos(way)*x[i]!+Math.sin(way)*y[i]!)) as Vec3;
  return [body(centre, h.terms.slice(0, h.split), [x, y, z], h.inner), body(centre, h.terms.slice(h.split), frameAlong(tilted, turn+.4*gaussian(u)), h.outer)];
}

export function mainHalo(p: ProceduralGalaxyParams, share = 1): ContractedHalo {
  const q = { ...p, haloModel: 'contracted' as const, intrinsicLum1e6LsunR: p.intrinsicLum1e6LsunR*share, mergerActive: false };
  // Said here and not left to the galaxy's own laws: the accepted ones know a plain halo only, which has no shape to draw.
  return new GalaxyPotential({ ...galaxyInput(q, true), haloModel: 'contracted', ...((p.molecularRing ?? 0) > 0 ? MILKY_WAY_HALO : {}) }).halo as ContractedHalo;
}

// ---------------------------------------------------------------- companion

export interface Companion { at: Vec3; velocity: Vec3; infall: number }
/** The Large Magellanic Cloud: 49.6 kpc away (review 2304.09136), first infall with 1 to 2e11 suns. Position and velocity after
 * Kallivayalil et al. 2013, read from a later table; x turned to the scene's axis, which points from the centre to the Sun. */
export const LMC: Companion = { at: [.8, -41.5, -26.9], velocity: [57, -226, 221], infall: 1.5e11 };

/** Path back in time through the host, with the drag of the halo's own wake undone (Chandrasekhar's formula, ln L = 1.5). */
export function pastOrbit(host: GalaxyHalo, c: Companion, length = 420, step = 4) {
  const kms = 1.0227e-3, x = c.at.slice() as Vec3, v = c.velocity.slice() as Vec3, path: Vec3[] = [x.slice() as Vec3];
  let left = 0;
  const pull = () => {
    const r = Math.hypot(...x), g = -G*enclosedOf(host.terms, r)/r**3, speed = Math.hypot(...v);
    const sigma = Math.sqrt(G*enclosedOf(host.terms, r)/r/2), X = speed/(Math.SQRT2*sigma);
    const erf = Math.tanh(1.2025*X), drag = 4*Math.PI*G*G*c.infall*densityOf(host.terms, r)*1.5*Math.max(0, erf-1.1284*X*Math.exp(-X*X))/speed**3;
    return x.map((q, i) => g*q-drag*v[i]!) as Vec3;
  };
  for (let t = 0; t < 4000 && path.length*step < length; t++) {
    const dt = -Math.min(2, .5*step/(Math.hypot(...v)*kms)), a = pull();
    for (const i of [0, 1, 2]) { v[i]! += a[i]!*kms*dt; x[i]! += v[i]!*kms*dt; }
    left += Math.hypot(...v)*kms*-dt;
    if (left >= step) { left -= step; path.push(x.slice() as Vec3); }
    if (Math.hypot(...x) > 1.6*host.shape.r200) break;
  }
  return path;
}

/** The companion's own trimmed halo, and the trail along its past path: matter it lost, and the host's matter it drew together. */
export function companionBodies(host: GalaxyHalo, c: Companion, centre: Vec3) {
  // On a first infall only the loosest matter has had time to leave: 2.5 times the tidal radius still holds.
  const path = pastOrbit(host, c), own = trim(host, Math.hypot(...c.at), c.infall, true, 2.5);
  const put = (p: Vec3) => p.map((x, i) => x+centre[i]!) as Vec3;
  const lost = c.infall-own.mass, trail: DarkBody[] = [], every = 4, step = 4*every, n = Math.floor((path.length-1)/every);
  const weights = Array.from({ length: n }, (_, i) => Math.exp(-(i+.5)*step/110)), sum = weights.reduce((a, w) => a+w, 0);
  let borrowed = 0;
  for (let i = 0; i < n; i++) {
    const p = path[Math.round((i+.5)*every)]!, a = path[i*every]!, b = path[(i+1)*every]!, d = (i+.5)*step;
    const along = b.map((x, k) => x-a[k]!) as Vec3, width = 9+.16*d, long = 1.3*step;
    // The wake is some 20 to 35 % denser than the halo it passes through and fades behind (1902.05089, 2104.09515).
    const wake = .32*Math.exp(-d/170)*densityOf(host.terms, Math.hypot(...p))*Math.PI**2*width*width*long;
    borrowed += wake;
    trail.push(body(put(p), UNIT, axesAlong(along), [width, width, long], wake+lost*weights[i]!/sum));
  }
  return { halo: clumpBody({ at: put(c.at), ...own }), trail, borrowed, path, own };
}

// ---------------------------------------------------------------- scene

export interface DarkOptions { near?: readonly Neighbour[]; place?: DarkPlace; clumps?: boolean; web?: boolean; tree?: VtTree }

export function buildDarkScene(params: ProceduralGalaxyParams, options: DarkOptions = {}): DarkScene {
  const { place = 'field', clumps = true, web = false, tree = new VtTree() } = options;
  const kpcPerUnit = galaxyScale(params), seed = params.seed>>>0, bodies: DarkBody[] = [], gas = new Set<number>(), few = new Map<number, DarkBody>(), groups: Group[] = [];
  const at = (v: ArrayLike<number>) => [v[0]!*kpcPerUnit, v[1]!*kpcPerUnit, v[2]!*kpcPerUnit] as Vec3;
  const near = options.near ?? [], nodes: { at: Vec3; mass: number }[] = [];
  const hot = (b: DarkBody) => { gas.add(bodies.length); bodies.push(b); };

  /** One galaxy: smooth halo less the clumps drawn, clumps, and its satellites, the heaviest with its trail. */
  const galaxy = (h: GalaxyHalo, centre: Vec3, normal: Vec3, s: number, satellites: Companion[] = [], swarm = clumps) => {
    nodes.push({ at: centre, mass: h.shape.m200 });
    const [inner, outer] = haloBodies(h, centre, normal, s) as [DarkBody, DarkBody];
    const group: Group = { centre, outer: 0, terms: outer.terms, own: outer.terms.map(t => ({ ...t })), mean: [], bandMass: [], first: bodies.length, band: [] };
    const heavy = satellites.length ? satellites.reduce((a, b) => b.infall > a.infall ? b : a) : undefined;
    let borrowed = 0;
    if (swarm) {
      const drawn = drawClumps(tree, h, outer, kpcPerUnit, s), taken = new Set<number>();
      group.mean = drawn.mean;
      for (const c of satellites) {
        // Every visible dwarf claims the drawn clump nearest to it in mass, so none is counted twice.
        const own = trim(h, Math.hypot(...c.at), c.infall, true);
        let best = -1, off = .5;
        drawn.clumps.forEach((q, i) => { const d = Math.abs(Math.log10(q.mass/own.mass)); if (d < off && !taken.has(i)) { off = d; best = i; } });
        if (best >= 0) taken.add(best);
        if (c === heavy && c.infall > .03*h.shape.m200) {
          const { halo, trail, borrowed: b } = companionBodies(h, c, centre);
          bodies.push(...coreAndSkirt(halo), ...trail);
          group.band.push(-2, -2, ...Array<number>(trail.length).fill(-1));
          borrowed = b;
        } else {
          bodies.push(...coreAndSkirt(clumpBody({ at: c.at.map((x, i) => x+centre[i]!) as Vec3, ...own })));
          group.band.push(-2, -2);
        }
      }
      group.bandMass = drawn.bandMass;
      drawn.clumps.forEach((q, i) => {
        if (taken.has(i)) { group.bandMass[q.band]! -= shownMass(q); return; }
        few.set(bodies.length, clumpBody(q, true));
        bodies.push(...coreAndSkirt(clumpBody(q)));
        group.band.push(q.band, q.band);
      });
    }
    // The heavy companion pulls the inner galaxy off the centre of its outer halo.
    if (swarm && heavy && heavy.infall > .1*h.shape.m200) {
      const r = Math.hypot(...heavy.at), shift = Math.min(12, .25*r*heavy.infall/enclosedOf(h.terms, r)/3);
      outer.centre = outer.centre.map((x, i) => x-shift*heavy.at[i]!/r) as Vec3;
    }
    // Matter gathered into the wake leaves the smooth halo evenly.
    const keep = 1-borrowed/massOf(outer.terms);
    for (const t of group.own) t.w *= keep;
    group.outer = bodies.length;
    bodies.push(outer, ...coreAndSkirt(inner));
    groups.push(group);
  };

  const parts = clusterParts(place, seed);
  parts.forEach((c, i) => {
    const u = random(seed+31*i), axis: Vec3 = [gaussian(u), gaussian(u), gaussian(u)];
    galaxy(c.halo, c.centre, axis, seed+i, [], false);
    const distance = (g: Neighbour, centre: Vec3) => Math.hypot(...g.atKpc.map((x, i) => x-centre[i]!));
    for (const g of near) {
      if (parts.some(other => distance(g, other.centre) < distance(g, c.centre))) continue;
      const p: Vec3 = g.atKpc.map((x, i) => x-c.centre[i]!) as Vec3, own = trim(c.halo, Math.hypot(...p), Math.min(3e12, haloOf(g)), true);
      bodies.push(...coreAndSkirt(clumpBody({ at: g.atKpc, ...own })));
    }
    if (place === 'collision') hot(gasBody(.12*c.halo.shape.m200, c.gas, c.core, [1.25, 1, 1]));
  });
  if (isDynamicalMergerEnabled(params)) {
    const { core0, core1, gals } = evaluateMergerCores(params), total = gals[0].mass+gals[1].mass, cores = [at(core0), at(core1)] as const;
    const gap = Math.hypot(...cores[0].map((x, i) => x-cores[1][i]!));
    cores.forEach((c, i) => {
      const g = gals[i]!, h = mainHalo(params, g.mass/total).dark;
      galaxy(h, c, g.n, seed+i, [], clumps);
      // Hot gas runs into the other's gas and stays behind, towards the meeting point.
      const lag = c.map((x, k) => x+.42*(cores[1-i]![k]!-x)) as Vec3;
      hot(gasBody(.02*h.shape.m200, lag, Math.min(12, 5+.15*gap)));
    });
  } else if (!parts.length) {
    const satellites = near.filter(g => g.satellite).map(g => companionOf(g, seed));
    galaxy(mainHalo(params).dark, [0, 0, 0], [0, 0, 1], seed, satellites);
  } else {
    // The subject sits at the heart of the cluster in its own trimmed halo.
    const own = trim(parts[0]!.halo, 60, Math.min(6e12, mainHalo(params).m200), true);
    bodies.push(...coreAndSkirt(clumpBody({ at: [0, 0, 0], ...own })));
  }
  if (!parts.length) near.filter(g => !g.satellite).forEach((g, i) => {
    const p: Vec3 = g.atKpc, far = Math.hypot(...p) > 2300;
    if (far) return; // drawn with the web's haloes
    const m = haloOf(g);
    galaxy(galaxyHalo(m, concentration(m)), p, g.axis, seed+97*i, [], clumps && m > 3e11);
  });
  const cosmos = web ? cosmicWeb(seed, place) : undefined;
  if (!parts.length) bodies.push(...threads(nodes, seed));
  cosmos?.halos.forEach((o, i) => {
    if (Math.hypot(...o.at) < 2300) return;
    const u = random(seed+i), h = haloClass(o.mass);
    bodies.push(...haloBodies(h, o.at, [gaussian(u), gaussian(u), gaussian(u)], seed+i));
  });
  return finish({ bodies, kpcPerUnit, gas, few, groups, web: cosmos, label: place });
}

const plain = new Map<number, GalaxyHalo>();
/** Haloes of the web share profiles in steps of 0.05 dex. */
function haloClass(m: number) {
  const k = Math.round(20*Math.log10(m));
  let h = plain.get(k);
  if (!h) plain.set(k, h = galaxyHalo(10**(k/20), concentration(10**(k/20))));
  return h;
}

/** A satellite of known place gets a velocity across its position near the circular speed. */
function companionOf(g: Neighbour, seed: number): Companion {
  const at: Vec3 = g.atKpc, u = random(seed+Math.round(1000*g.atKpc[0])), n = axesAlong(at), a = 2*Math.PI*u(), v = 150+80*u(), radial = 70*gaussian(u);
  return { at, infall: haloOf(g), velocity: [0, 1, 2].map(i => v*(Math.cos(a)*n[0]![i]!+Math.sin(a)*n[1]![i]!)+radial*n[2]![i]!) as Vec3 };
}

/** Smooth weights and clump shares for one eye. Mass moves between them and none is lost. */
export function shareOut(g: Group, eye: Vec3, focal: number): number[] {
  const d = Math.max(1, Math.hypot(...g.centre.map((x, i) => x-eye[i]!))), shares = BANDS.map((_, b) => bandShare(b, d, focal));
  const drawn = g.bandMass.reduce((a, m, b) => a+m*shares[b]!, 0);
  g.terms.forEach((t, i) => { (t as Term).w = g.own[i]!.w-drawn*(g.mean[i]?.w ?? 0); });
  return shares;
}

const squares = new WeakMap<readonly Term[], Term[]>();
/** Terms of the squared density: (w/pi)^2 (s^2 + m^2)^-4 sums, fitted like the density. */
export function squaredTerms(terms: readonly Term[]): Term[] {
  let out = squares.get(terms);
  if (out) return out;
  const rho = (m: number) => terms.reduce((a, t) => a+t.w/(Math.PI*(t.s*t.s+m*m)**2), 0);
  // Non-negative by construction: each scale takes what is left at its own radius, from the outside in.
  const scales = terms.map(t => t.s).sort((a, b) => b-a);
  out = [];
  for (const s of scales) {
    const r = s, left = rho(r)**2-out.reduce((a, t) => a+t.w/(t.s*t.s+r*r)**4, 0);
    if (left > 0) out.push({ s, w: left*(2*s*s)**4 });
  }
  squares.set(terms, out);
  return out;
}

export function finish(s: Pick<DarkScene, 'bodies' | 'kpcPerUnit' | 'label'> & Partial<DarkScene>): DarkScene {
  return { gas: new Set(), few: new Map(), groups: [], ...s, squared: s.bodies.map(b => ({ ...b, terms: squaredTerms(b.terms) })) };
}
