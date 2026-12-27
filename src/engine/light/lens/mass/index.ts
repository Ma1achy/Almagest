import type { GalaxyPotential } from '../../../../makers/galaxy/physics/potential';
import type { Disc } from '../../../../makers/galaxy/physics/disc';
import { G } from '../../../../core/math/dynamics-units';
import { bend, empty, hernquist, nfw, nfwParameters, pointMass, positive, sis, type Lens, type Vec } from './fields';
import { integrate } from '../../../../core/math/quadrature';

interface DiscFit {
  readonly b: number;
  readonly terms: readonly Readonly<Disc['terms'][number]>[];
}

// x along the line of nodes, y along the projected minor axis. Integrate
// 2/c² times the transverse gradient and Hessian of -GM/sqrt(x²+y²+t²+b²+a²+2ad).
export function projectedDisc({ b, terms }: DiscFit, inclination: number): Lens {
  const sin = Math.sin(inclination), cos = Math.cos(inclination);
  return ([x,y]) => {
    const scale = Math.hypot(x,y,b);
    const integrand = (angle: number) => {
      const t = scale * Math.tan(angle), z = y*sin + t*cos, d = Math.hypot(z,b);
      const weight = .5 * bend / G * scale / Math.cos(angle)**2;
      let ax = 0, ay = 0, xx = 0, xy = 0, yy = 0;
      for (const { gm, a } of terms) {
        const s = x*x + y*y + t*t + b*b + a*a + 2*a*d;
        const v = y + a*sin*z/d;
        const w = weight * gm / (s * Math.sqrt(s));
        ax += w*x;
        ay += w*v;
        xx += w*(1 - 3*x*x/s);
        xy -= w*3*x*v/s;
        yy += w*(1 + a*sin*sin*b*b/d**3 - 3*v*v/s);
      }
      return [ax,ay,xx,xy,yy];
    };
    // Resolve the thin midplane even when it lies far out on the ray.
    const cuts = [-Math.PI/2, Math.PI/2];
    if (Math.abs(cos) > 1e-14) {
      for (const z of [-b,0,b]) cuts.push(Math.atan((z-y*sin)/(cos*scale)));
      cuts.sort((a,b) => a-b);
    }
    let ax = 0, ay = 0, xx = 0, xy = 0, yy = 0;
    for (let i = 1; i < cuts.length; ++i) {
      const part = integrate(integrand, cuts[i-1]!, cuts[i]!);
      ax += part[0]!;
      ay += part[1]!;
      xx += part[2]!;
      xy += part[3]!;
      yy += part[4]!;
    }
    return { alpha: [ax,ay], derivative: [xx,xy,xy,yy], sigma: (xx+yy)/(2*Math.PI*bend) };
  };
}

// All profiles continue without a cutoff. SIS and NFW have infinite total mass.
export type Profile =
  | { kind: 'hernquist'; mass: number; a: number }
  | { kind: 'nfw'; rs: number; rhoS: number }
  | { kind: 'disc'; mass: number; fit: DiscFit }
  | { kind: 'point'; mass: number }
  | { kind: 'sis'; dispersion: number };

export interface Component {
  readonly id: string;
  readonly parent: string;
  readonly matter: 'dark' | 'baryon';
  readonly profile: Readonly<Profile>;
  readonly centre: Vec; // physical kpc relative to plane origin
  readonly inclination: number; // radians from face-on
  readonly angle: number; // position angle of line of nodes
}

export function galaxyMass(model: GalaxyPotential, options: {
  id?: string; centre?: Vec; inclination?: number; angle?: number;
  halo?: 'hernquist' | 'nfw'; sceneKpcPerUnit?: number;
} = {}) {
  const { id: parent = 'host', centre = [0,0], inclination = 0, angle = 0,
    sceneKpcPerUnit = model.kpcPerUnit } = options;
  if (Math.abs(positive(sceneKpcPerUnit) / positive(model.kpcPerUnit) - 1) > 1e-10) {
    throw new RangeError('Resolve the scene anchor before projecting the potential');
  }
  const pose = { parent, centre: Object.freeze([...centre] as const), inclination, angle };
  const components: Component[] = [];
  function add(name: string, profile: Profile) {
    if ('mass' in profile) {
      if (profile.mass === 0) return;
      positive(profile.mass);
    }
    components.push(Object.freeze({ ...pose, id: parent + '/' + name,
      matter: name === 'halo' ? 'dark' : 'baryon', profile: Object.freeze(profile) }));
  }
  const { halo, bulge } = model;
  add('halo', options.halo === 'nfw' ? { kind: 'nfw', ...nfwParameters(halo) }
    : { kind: 'hernquist', mass: halo.mass, a: halo.a });
  add('bulge', { kind: 'hernquist', mass: bulge.mass, a: bulge.a });
  for (const name of ['stars','gas','atomic'] as const) {
    const disc = model[name];
    if (!disc) continue;
    const terms = Object.freeze(disc.terms.map(({ gm,a }) => Object.freeze({ gm,a })));
    add(name, { kind: 'disc', mass: disc.mass, fit: Object.freeze({ b: disc.b, terms }) });
  }
  const version = JSON.stringify([1, model.kpcPerUnit, components]);
  return Object.freeze({ version, kpcPerUnit: model.kpcPerUnit, components: Object.freeze(components) });
}

function kernel(profile: Readonly<Profile>, inclination: number): Lens {
  switch (profile.kind) {
    case 'disc': return projectedDisc(profile.fit, inclination);
    case 'hernquist': return hernquist(profile);
    case 'nfw': return nfw(profile);
    case 'sis': return sis(profile.dispersion);
    case 'point': return pointMass(profile.mass);
  }
}

// Pass any selection of components from hosts, explicit members and smooth mass.
export function composite(components: readonly Component[]): Lens {
  if (new Set(components.map(c => c.id)).size !== components.length) throw new Error('Duplicate lens ID');
  const lenses = components.map(({ profile, centre, angle, inclination }) => ({
    field: kernel(profile, inclination), centre, s: Math.sin(angle), c: Math.cos(angle),
  }));
  return ([x,y]) => {
    const result = empty();
    for (const { field, centre, c, s } of lenses) {
      const dx = x-centre[0], dy = y-centre[1];
      const { alpha: [u,v], derivative: [a,b,,d], sigma } = field([c*dx+s*dy, c*dy-s*dx]);
      const [ax,ay] = result.alpha, [xx,xy,,yy] = result.derivative;
      const cross = xy + (a-d)*s*c + b*(c*c-s*s);
      result.alpha = [ax+c*u-s*v, ay+s*u+c*v];
      result.derivative = [xx+a*c*c-2*b*s*c+d*s*s, cross, cross, yy+a*s*s+2*b*s*c+d*c*c];
      result.sigma += sigma;
    }
    return result;
  };
}

// Inclusive *total* mass only. An aperture budget for infinite profiles
// requires separately specified member masses within that aperture.
export function clusterMass(total: number, smooth: Omit<Component, 'profile'> & { a: number },
  members: readonly Component[]) {
  let remaining = positive(total);
  for (const { profile } of members) {
    if (!('mass' in profile)) throw new RangeError('Unbounded member mass');
    remaining -= positive(profile.mass);
  }
  if (remaining < 0) throw new RangeError('Members exceed cluster budget');
  const { a, ...pose } = smooth;
  return [{ ...pose, profile: { kind: 'hernquist' as const, a: positive(a), mass: remaining } }, ...members];
}
