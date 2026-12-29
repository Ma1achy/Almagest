/**
 * The small bodies of a star's system as they are drawn: asteroids and small worlds of its belts, comets and small moons. From a body's record alone follow its shape (land/small.ts), what it is
 * of, and its ground (land-makers/planet-elements); this file asks for them and says how such a body looks from afar, in the colours of the same minerals.
 */
import { GEO } from '../../land-makers/planet-elements/worlds';
import { smallWorld, stuffOf, type SmallKind, type Stuff } from '../../land-makers/planet-elements/small';
import { Skin } from '../../land-makers/planet-elements/skin';
import { byName, childOf } from '../../core/chain';
import type { Body, StarSystem } from '../../universe/systems/record';
import { formOf, type Form } from './land/small';
import type { Land } from './land/relief';
import type { Sphere } from './scene';

/** Up to this radius, m, of rock and of ice or dust, a body has such a ground; larger ones have pulled themselves round and are worlds. */
const ROCK_M = 2.5e5, ICE_M = 4e5;
export const isSmallBody = (b: Body): boolean => (b.kind === 'dwarf' || b.kind === 'comet' || b.kind === 'moon') && (b.make === 'rock' ? b.radius <= ROCK_M : (b.make === 'ice' || b.make === 'soot') && b.radius <= ICE_M) && !(b.air > 50);

export interface SmallLook { land: Land; form: Form; /** Light sent back, by wavelength in um. */ reflects: NonNullable<Sphere['reflects']> }
/** Its seed as a world. (When exp/chain joins: worldSeed of universe/systems/record.ts, which bodies have of their own.) */
const seedOf = (s: StarSystem, b: Body) => childOf(byName(s.spec.seed, 'world', b.id), 'world');
const looks = new WeakMap<Body, SmallLook>();
/** For as long as the body's record is: the pages of a ground go by the land's own object. */
export function smallLook(s: StarSystem, b: Body): SmallLook {
  let l = looks.get(b); if (l) return l;
  const small = { seed: seedOf(s, b), massKg: b.mass, radiusM: b.radius, dayS: Math.abs(b.day), ageGyr: Number(Math.min(4.1, Math.max(.05, s.spec.age)).toFixed(3)), icy: b.make === 'ice' || b.kind === 'comet', from: b.kind === 'comet' ? 'comet' as const : b.kind === 'moon' ? 'moon' as const : b.make === 'ice' ? 'cold' as const : 'belt' as const }, kind: SmallKind = { small, stuff: stuffOf(small, b.warmth, b.make === 'soot') };
  looks.set(b, l = { form: formOf(small), reflects: reflectsOf(kind.stuff), land: { seed: small.seed % 1e6 | 0, gravity: Number((6.6743e-11 * b.mass / (b.radius * b.radius)).toPrecision(4)), oldestGyr: small.ageGyr, made: kind } });
  return l;
}
/** Of a whole ball of it, ripened by its star: the two commonest of its soils, two parts and one. Beyond 2.5 um all glow nearly as black bodies. */
const UM = [.35, .4, .465, .5, .55, .61, .7, .8, .95, 1.2, 1.6, 2.2], tables = new Map<Stuff, NonNullable<Sphere['reflects']>>();
function reflectsOf(stuff: Stuff): NonNullable<Sphere['reflects']> {
  let t = tables.get(stuff); if (t) return t;
  const w = stuff === 'I' ? smallWorld({ stuff, small: { seed: 1, massKg: 1e15, radiusM: 5e3, dayS: 4e4, ageGyr: 4, from: 'moon', icy: true } }) : GEO[`asteroid-${stuff}`]!, skin = new Skin(w, UM), out = new Float64Array(UM.length);
  skin.s.fill(0); skin.s[0] = .67; skin.s[1] = .33; skin.age = .8; skin.colour(out);
  tables.set(stuff, t = [...UM.map((um, i): [number, number] => [um, Number(out[i]!.toFixed(4))]), [5, .05]]); return t;
}
