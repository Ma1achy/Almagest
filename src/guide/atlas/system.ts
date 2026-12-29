import { astronomicalUnitM, solarMassKg, solarRadiusM } from '../../core/physics/constants';
import { radiusSunsFromLT } from '../../core/physics/light/stellar';
import type { Body, Orbit, StarSystem } from '../../universe/systems/record';
import { ME, RE } from './laws';
import type { Bodies } from './world';

export const missing = (w: Pick<Bodies, 'body' | 'stars'>): string | null => !['planet', 'moon', 'giant', 'small'].includes(w.body.kind) ? 'no ball' : !w.stars.length ? 'no star' : w.stars.some(s => /hole/.test(s.kind)) ? 'a black hole' : null;
const orbit = (a: number, e = 0): Orbit => ({ a, e, inc: 0, node: 0, peri: 0, phase: 0 });
const WATERS = ['water', 'brine', 'ammonia-water'];
export const seaWorld = (w: Pick<Bodies, 'body' | 'liquid'>): boolean => w.body.kind !== 'giant' && w.liquid.cover > 0 && WATERS.includes(w.liquid.what);

const ball = (b: Partial<Body> & Pick<Body, 'id' | 'name' | 'kind' | 'make' | 'mass' | 'radius'>): Body =>
  ({ about: null, orbit: null, temperature: 0, day: 86400, tilt: 0, lean: 0, turn: 0, locked: false, warmth: 0, air: 0, ...b });

export function atlasSystem(w: Bodies): StarSystem {
  const suns = w.stars.map((s, i): Body => ball({ id: 'ABC'[i]!, name: s.kind, kind: 'star', make: 'star', mass: s.mass * solarMassKg, radius: radiusSunsFromLT(s.lum, s.teff) * solarRadiusM, temperature: s.teff, warmth: s.teff, ...i ? { about: 'A', orbit: orbit(s.far * astronomicalUnitM) } : {} }));
  const far = w.stars[0]!.far * astronomicalUnitM, host = w.host, id = host ? 'A1a' : 'A1';
  const above = host ? [ball({ id: 'A1', name: 'Host', kind: 'planet', make: 'giant', about: 'A', orbit: orbit(far), mass: host.mass * ME, radius: host.radius * RE, temperature: host.glow ?? 0, warmth: host.glow ?? 0 })] : [];
  const world = ball({
    id, name: w.name, kind: host ? 'moon' : w.body.kind === 'small' ? 'dwarf' : 'planet',
    make: w.body.kind === 'giant' ? 'giant' : seaWorld(w) ? 'sea' : w.body.made === 'ice' ? 'ice' : 'rock',
    about: host ? 'A1' : 'A', orbit: orbit(host ? host.far * 1e6 : far, w.body.ecc),
    mass: w.body.mass * ME, radius: w.body.radius * RE, day: w.body.day * 3600, tilt: w.body.tilt * Math.PI / 180, locked: w.body.locked,
    warmth: w.T + 273.15, air: w.body.kind === 'giant' ? 0 : w.air.p * 1e5,
    ...w.rings ? { ring: { inner: 1.25 * w.body.radius * RE, outer: 2.27 * w.body.radius * RE, depth: 1.1, ice: 0.93, seed: w.seed % 1000 } } : {},
  });
  const moons = w.moons.map((m, i): Body => ball({ id: `${id}${'abcdefgh'[i]!}`, name: `Moon ${i + 1}`, kind: 'moon', make: 'rock', about: id, orbit: orbit(m.far * 1e6), mass: m.mass * ME, radius: m.radius * RE, locked: true }));
  return { spec: { seed: w.seed, mass: w.stars[0]!.mass, age: w.body.age, metals: 0, stars: w.stars.length, light: w.stars[0]!.lum }, bodies: [...suns, ...above, world, ...moons], pairs: [], belts: [] };
}
