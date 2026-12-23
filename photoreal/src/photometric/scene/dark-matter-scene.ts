// Where the dark matter of a scene is: every galaxy the renderer places
// (the subject, a merger's two progenitors, satellites and neighbours) sits
// in its own halo. World frame of the scene, in kpc.
import { body, galaxyHalo, type DarkBody, type GalaxyHalo, type Term, type Vec3 } from '../physics/dark-matter';
import { abundanceMatch, concentration } from '../physics/halo';
import { galaxyInput } from '../physics/galaxy-model';
import { ContractedHalo, GalaxyPotential } from '../physics/potential';
import { neighbours } from '../deep-field';
import { evaluateMergerCores, isDynamicalMergerEnabled, mergerProgenitorInputs } from '../sim/merger-sim';
import { galaxyScale } from './units';
import type { ProceduralGalaxyParams } from '../types';

export interface DarkScene {
  bodies: DarkBody[];
  /** The same bodies with terms of the squared density. */
  squared: DarkBody[];
  /** Indices of hot gas, which is not dark matter. */
  gas: Set<number>;
  kpcPerUnit: number;
  label: string;
  fade?: (body: number, distance: number, focal: number) => number;
}

/** Orthonormal rows with the third along `n`. */
export function frameAlong(n: Vec3, turn = 0): Vec3[] {
  const l = Math.hypot(...n), z = n.map(x => x/l) as Vec3, a: Vec3 = Math.abs(z[2]) < .9 ? [0, 0, 1] : [1, 0, 0];
  const c: Vec3 = [a[1]*z[2]-a[2]*z[1], a[2]*z[0]-a[0]*z[2], a[0]*z[1]-a[1]*z[0]], k = Math.hypot(...c), x = c.map(v => v/k) as Vec3;
  const y: Vec3 = [z[1]*x[2]-z[2]*x[1], z[2]*x[0]-z[0]*x[2], z[0]*x[1]-z[1]*x[0]], cos = Math.cos(turn), sin = Math.sin(turn);
  return [x.map((v, i) => cos*v+sin*y[i]!) as Vec3, y.map((v, i) => cos*v-sin*x[i]!) as Vec3, z];
}

export function random(seed: number) {
  let s = seed>>>0;
  return () => { s = s+0x6d2b79f5>>>0; let t = Math.imul(s^s>>>15, 1|s); t = t+Math.imul(t^t>>>7, 61|t)^t; return ((t^t>>>14)>>>0)/4294967296; };
}
export const gaussian = (u: () => number) => Math.sqrt(-2*Math.log(1-u()))*Math.cos(2*Math.PI*u());

/** A galaxy's smooth halo: the inner part lies with the disc, the outer leans 19 +- 20 degrees (1910.04045). */
export function haloBodies(h: GalaxyHalo, centre: Vec3, normal: Vec3, seed: number): DarkBody[] {
  const u = random(seed^0x51ab7e), turn = Math.PI*u(), lean = (19+20*gaussian(u))*Math.PI/180, way = 2*Math.PI*u();
  const [x, y, z] = frameAlong(normal, turn) as [Vec3, Vec3, Vec3];
  const tilted = z.map((v, i) => Math.cos(lean)*v+Math.sin(lean)*(Math.cos(way)*x[i]!+Math.sin(way)*y[i]!)) as Vec3;
  return [body(centre, h.terms.slice(0, h.split), [x, y, z], h.inner), body(centre, h.terms.slice(h.split), frameAlong(tilted, turn+.4*gaussian(u)), h.outer)];
}

/** An ordinary halo without a contracting galaxy. */
export function plainHalo(m200: number, c200 = concentration(m200)): GalaxyHalo { return galaxyHalo(m200, c200); }

/** Stars of a neighbour from its r magnitude, at 1.5 solar masses per solar luminosity (sun: 4.65). */
export const starsOf = (mr: number) => 1.5*10**(-.4*(mr-4.65));

export function mainHalo(p: ProceduralGalaxyParams, share = 1): ContractedHalo {
  const q = { ...p, haloModel: 'contracted' as const, intrinsicLum1e6LsunR: p.intrinsicLum1e6LsunR*share, mergerActive: false };
  return new GalaxyPotential(galaxyInput(q, true)).halo as ContractedHalo;
}

export function buildDarkScene(params: ProceduralGalaxyParams): DarkScene {
  const kpcPerUnit = galaxyScale(params), seed = params.seed>>>0, bodies: DarkBody[] = [];
  const at = (v: ArrayLike<number>) => [v[0]!*kpcPerUnit, v[1]!*kpcPerUnit, v[2]!*kpcPerUnit] as Vec3;
  if (isDynamicalMergerEnabled(params)) {
    const { core0, core1, gals } = evaluateMergerCores(params), total = mergerProgenitorInputs(params).reduce((a, g) => a+g.mass, 0);
    [core0, core1].forEach((c, i) => bodies.push(...haloBodies(mainHalo(params, gals[i]!.mass/total).dark, at(c), gals[i]!.n, seed+i)));
  } else bodies.push(...haloBodies(mainHalo(params).dark, [0, 0, 0], [0, 0, 1], seed));
  neighbours(seed).forEach((g, i) => {
    if (Math.hypot(g.x, g.y, g.z) < 300) return; // satellites live in subhaloes
    const sin = Math.sqrt(1-g.mu*g.mu);
    bodies.push(...haloBodies(plainHalo(abundanceMatch(starsOf(g.mr))), [g.x, g.y, g.z], [sin*Math.cos(g.angle), sin*Math.sin(g.angle), g.mu], seed+97*i));
  });
  return finish({ bodies, kpcPerUnit, label: 'field' });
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
  return { gas: new Set(), ...s, squared: s.bodies.map(b => ({ ...b, terms: squaredTerms(b.terms) })) };
}
