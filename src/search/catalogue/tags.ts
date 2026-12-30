import { coldGasShare } from '../../universe/census/gas';
import { GALAXY_TAG_TESTS } from '../../universe/catalogue/search';
import type { Galaxy, Kind as GalaxyKind } from '../../universe/census/galaxy';
import type { Sight, SightKind } from '../../names/place/sights';
import { ovalOf } from '../../kinds/cosmos/aurora/magnetism';
import type { CatalogueCraft } from './craft';
import { starKind, worldKind, type WorldKind } from '../../names/place/where';
import { groundLaw } from '../../engine/simulate/worlds/grown';
import { livingPlanet, magnetOf, mayShine } from '../../makers/land/planet-sites/living/of-body';
import { wet } from '../../makers/land/planet-sites/living/record';
import type { StarKind } from '../../search/ask';
import type { Common, Kind as Setting } from '../../universe/common';
import { LIFE_WORDS, lifeOn, type Group, type LifeWord } from './lives';
import { AU, EARTH_KG, EARTH_M, gravity, luminosity, SUN_KG, SUN_M, type Body, type StarSystem } from '../../universe/systems/record';

interface InSystem { system: StarSystem; how: Common; works?: readonly CatalogueCraft[] }
export type Thing = { of: 'galaxy'; galaxy: Galaxy } | { of: 'nebula'; sight: Sight } | { of: 'system' } & InSystem | { of: 'star' | 'world' | 'comet'; body: Body } & InSystem | { of: 'craft'; body: Body; craft: CatalogueCraft } & InSystem;
export type ThingKind = Thing['of'];
export type Family = 'kind' | 'form' | 'has' | 'star' | 'life' | 'peoples' | 'conditions';
export const FAMILIES: readonly { id: Family; word: string }[] = [{ id: 'kind', word: 'Kind' }, { id: 'form', word: 'Form' }, { id: 'has', word: 'Has' }, { id: 'star', word: 'Star' }, { id: 'life', word: 'Life' }, { id: 'peoples', word: 'Peoples' }, { id: 'conditions', word: 'Conditions' }];
export type Answer = boolean | 'may';
export interface Tag { id: string; word: string; family: Family;   of: readonly ThingKind[]; test(x: Thing): Answer;   need?: Setting;   also?: readonly string[] }

type On<O extends ThingKind> = Extract<Thing, { of: O }>;
const ask = <O extends ThingKind>(id: string, word: string, family: Family, of: readonly O[], test: (x: On<O>) => Answer, also: readonly string[] = [], need?: Setting): Tag => ({ id, word, family, of, test: x => (of as readonly ThingKind[]).includes(x.of) && test(x as On<O>), ...also.length && { also }, ...need && { need } });
type World = Extract<Thing, { of: 'star' | 'world' | 'comet' }>;

const galaxyTag = (id: string, word: string, family: Family, also?: readonly string[]) =>
  ask(id, word, family, ['galaxy'], x => GALAXY_TAG_TESTS[id.replaceAll('-', ' ')]!(x.galaxy), also);
const galaxies = (id: string, word: string, kinds: readonly GalaxyKind[], also?: readonly string[]) => ask(id, word, 'form', ['galaxy'], x => kinds.includes(x.galaxy.kind), also);
const world = (id: string, word: string, family: Family, test: (x: World) => Answer, also?: readonly string[], need?: Setting) => ask(id, word, family, ['world'], x => test(x as World), also, need);
const worlds = (id: string, word: string, kinds: readonly WorldKind[], also?: readonly string[]) => world(id, word, 'form', x => kinds.includes(worldKind(x.body)), also);
const star = (id: string, word: string, family: Family, test: (x: World) => Answer, also?: readonly string[]) => ask(id, word, family, ['star'], x => test(x as World), also);
const suns = (id: string, word: string, kinds: readonly StarKind[], also?: readonly string[]) => star(id, word, 'star', x => kinds.includes(starKind(x.body)), also);
const clouds = (id: string, word: string, kind: SightKind, also?: readonly string[]) => ask(id, word, 'form', ['nebula'], x => x.sight.kind === kind, also);
const around = (id: string, word: string, family: Family, of: readonly ('system' | 'star' | 'world' | 'comet')[], test: (s: StarSystem) => boolean, also?: readonly string[]) => ask(id, word, family, of as readonly ThingKind[], x => 'system' in x && test(x.system), also);

const starsOf = (s: StarSystem) => s.bodies.filter(b => b.kind === 'star'), moonsOf = ({ system, body }: World) => system.bodies.filter(b => b.kind === 'moon' && !b.twin && b.about === body.id).length;
const hostOf = (s: StarSystem, b: Body) => b.kind === 'moon' ? s.bodies.find(x => x.id === b.about) ?? b : b;
const ground = (b: Body) => b.make !== 'giant' && b.make !== 'neptune' && b.make !== 'cloud';
const MIN_AURORA_MW_M2 = 1;
function aurora({ system: s, body: b }: World): boolean {
  const far = hostOf(s, b).orbit?.a, watts = starsOf(s).reduce((n, x) => n + luminosity(x), 0); if (!far || !watts || !mayShine(b)) return false;
  const oval = ovalOf(magnetOf(s, b, watts, far / AU), [1, 0, 0]); return !!oval && oval.own.flux > MIN_AURORA_MW_M2;
}
const law = ({ system, body }: World) => ground(body) ? groundLaw(system, body, Math.min(3.9, Math.max(.1, .9 * system.spec.age)))?.grown : undefined;
const lives = (word: LifeWord, group: Group, x: World): Answer => { const l = lifeOn(x.system, x.body, x.how, x.works); return !!l?.[group]?.includes(word) && (!l.may?.includes(group === 'imagined' ? 'imagined' : word) || 'may'); };

export const SHIP_TAGS = [
  { id: 'ship', word: 'Ship', also: ['spaceship', 'space ship'] },
  { id: 'visited-by-ships', word: 'Visited by ships', also: ['with ships'] },
] as const;

export const TAGS: readonly Tag[] = [
  ask('galaxy', 'Galaxy', 'kind', ['galaxy'], () => true), ask('nebula', 'Nebula', 'kind', ['nebula'], () => true, ['nebulae']), ask('system', 'Star system', 'kind', ['system'], () => true),
  star('star', 'Star', 'kind', x => x.body.make !== 'hole', ['sun']), star('black-hole', 'Black hole', 'kind', x => x.body.make === 'hole'),
  world('planet', 'Planet', 'kind', x => x.body.kind === 'planet' || !!x.body.twin), world('moon', 'Moon', 'kind', x => x.body.kind === 'moon' && !x.body.twin), world('small-world', 'Small world', 'kind', x => x.body.kind === 'dwarf', ['dwarf planet', 'asteroid']), ask('comet', 'Comet', 'kind', ['comet'], () => true),
  ask('station', 'Station', 'kind', ['craft'], x => x.craft.kind === 'space-station', ['space station'], 'peoples'),

  galaxyTag('spiral', 'Spiral', 'form'), galaxyTag('barred', 'Barred', 'form', ['with a bar']), galaxyTag('unbarred', 'Unbarred', 'form'), galaxies('lenticular', 'Lenticular', ['lenticular']), galaxies('elliptical', 'Elliptical', ['elliptical']), galaxies('irregular', 'Irregular', ['irregular']),
  galaxies('clumpy', 'Clumpy', ['clumpy']), galaxies('merging', 'Merging', ['merger'], ['merger', 'colliding']), galaxies('compact', 'Compact', ['compact']), galaxyTag('ring-galaxy', 'Ring of stars', 'form', ['ring galaxy', 'ringed galaxy']),
  galaxyTag('many-arms', 'Many arms', 'form'), galaxyTag('dwarf-galaxy', 'Dwarf galaxy', 'form'),
  galaxyTag('cold-gas', 'Cold gas', 'has'), galaxyTag('forming-stars', 'Forming stars', 'has'), galaxyTag('bulge', 'Bulge', 'has'),
  clouds('glowing', 'Glowing gas', 'glowing nebula', ['glowing nebula', 'star birth']), clouds('remnant', 'Supernova remnant', 'supernova remnant', ['supernova']), clouds('planetary', 'Planetary nebula', 'planetary nebula'), clouds('bubble', 'Bubble', 'bubble'),
  worlds('gas-giant', 'Gas giant', ['gas giant', 'hot giant']), worlds('ice-giant', 'Ice giant', ['ice giant']), worlds('hot-giant', 'Hot giant', ['hot giant'], ['hot jupiter']), worlds('rocky', 'Rocky', ['rock world', 'lava world'], ['rock world', 'rock']), worlds('ocean', 'Ocean world', ['ocean world'], ['water world', 'ocean']),
  worlds('icy', 'Icy', ['ice world'], ['ice world', 'ice', 'frozen world']), worlds('lava', 'Lava world', ['lava world'], ['lava', 'molten']), worlds('cloud-world', 'Cloud world', ['cloud world']), world('double-planet', 'Double planet', 'form', x => !!x.body.twin || x.system.bodies.some(b => b.twin && b.about === x.body.id), ['twin planet']),

  world('rings', 'Rings', 'has', x => !!x.body.ring && x.body.ring.depth > 1e-5, ['ringed', 'ring']), world('bright-rings', 'Bright rings', 'has', x => !!x.body.ring && x.body.ring.depth > .1), world('moons', 'Moons', 'has', x => moonsOf(x) > 0, ['with moons']), world('many-moons', 'Many moons', 'has', x => moonsOf(x) >= 5),
  world('seas', 'Seas', 'has', x => x.body.make === 'sea' && wet(livingPlanet(x.system, x.body)), ['sea', 'water']), world('volcanoes', 'Volcanoes', 'has', x => law(x) === 'io', ['volcanic', 'volcano']), world('aurora', 'Aurora', 'has', aurora, ['northern lights']),
  around('planets', 'Planets', 'has', ['system', 'star'], s => s.bodies.some(b => b.kind === 'planet'), ['with planets']), galaxyTag('active-nucleus', 'Active centre', 'has', ['quasar', 'active galaxy']), galaxyTag('newborn-stars', 'Many new stars', 'has', ['starburst']),

  suns('red-dwarf', 'Red dwarf', ['red dwarf']), suns('sunlike', 'Sun-like', ['sunlike star'], ['sunlike star', 'sunlike']), suns('white-star', 'White star', ['white star']), suns('blue-star', 'Blue star', ['blue star']), suns('giant-star', 'Giant star', ['giant star'], ['red giant', 'giant']), suns('white-dwarf', 'White dwarf', ['white dwarf']),
  suns('neutron-star', 'Neutron star', ['neutron star'], ['pulsar']), star('fed', 'Fed by a star', 'star', x => starsOf(x.system).some(b => b.feeds?.to === x.body.id), ['nova']),
  around('two-suns', 'Two suns', 'star', ['system', 'star', 'world', 'comet'], s => starsOf(s).length === 2, ['binary', 'double star']), around('many-suns', 'Three suns or more', 'star', ['system', 'star', 'world', 'comet'], s => starsOf(s).length > 2, ['three suns', 'many suns', 'triple star']),
  around('dead-sun', 'Dead sun', 'star', ['system', 'world', 'comet'], s => starsOf(s).some(b => b.gone), ['dead star']),

  world('plants', LIFE_WORDS.plants.label, 'life', x => lives('plants', 'ordinary', x) || lives('plants', 'imagined', x), ['life', 'vegetation']), world('forests', LIFE_WORDS.forests.label, 'life', x => lives('forests', 'ordinary', x), ['wood', 'trees']),
  world('alien', 'Alien life', 'life', x => lives('plants', 'imagined', x) || lives('fungi', 'imagined', x), ['alien', 'imagined life'], 'imagined'), world('fungi', LIFE_WORDS.fungi.label, 'life', x => lives('fungi', 'imagined', x), ['fungi', 'fungus', 'mushroom'], 'imagined'),
  world('peopled', 'Peopled', 'peoples', x => lives('stations', 'peoples', x), ['civilisation', 'civilization', 'people', 'inhabited'], 'peoples'),

  world('hot', 'Hot', 'conditions', x => x.body.warmth > 330), world('mild', 'Mild', 'conditions', x => ground(x.body) && x.body.warmth >= 273 && x.body.warmth <= 303, ['habitable', 'warm']), world('cold', 'Cold', 'conditions', x => x.body.warmth < 250),
  world('locked', 'One face to its star', 'conditions', x => x.body.kind === 'planet' && x.body.locked, ['locked', 'tidally locked']), world('airless', 'No air', 'conditions', x => ground(x.body) && x.body.air < 1, ['airless']), world('thick-air', 'Thick air', 'conditions', x => ground(x.body) && x.body.air > 2e5),
  world('light-pull', 'Weak gravity', 'conditions', x => ground(x.body) && x.body.kind !== 'dwarf' && gravity(x.body) < 3), world('heavy-pull', 'Strong gravity', 'conditions', x => ground(x.body) && gravity(x.body) > 14.7), world('short-day', 'Short day', 'conditions', x => x.body.kind !== 'dwarf' && Math.abs(x.body.day) < 6 * 3600),
];
const BY_ID = new Map(TAGS.map(t => [t.id, t]));
export const tagOf = (id: string): Tag | undefined => BY_ID.get(id);
export function tagsOf(x: Thing): { id: string; may?: true }[] { return TAGS.flatMap(t => { const a = t.test(x); return a ? [{ id: t.id, ...a === 'may' && { may: true as const } }] : []; }); }

const structuralFeatures = new Set(['rings', 'bright-rings', 'moons', 'many-moons', 'planets']);
export function bodyTags(body: Body, system: StarSystem, how: Common, works?: readonly CatalogueCraft[]): readonly string[] {
  const of = body.kind === 'star' || body.kind === 'comet' ? body.kind : 'world';
  return TAGS.filter(tag => (tag.family === 'kind' || tag.family === 'form' || tag.family === 'star' || tag.family === 'conditions' || tag.family === 'peoples' || structuralFeatures.has(tag.id))
    && tag.test({ of, body, system, how, works }) === true).map(tag => tag.id);
}
const SAME: Readonly<Record<string, string>> = { hot: 'warmth', mild: 'warmth', cold: 'warmth', airless: 'air', 'thick-air': 'air', 'light-pull': 'pull', 'heavy-pull': 'pull', 'two-suns': 'suns', 'many-suns': 'suns' };
const ALONE = new Set(['forests', 'many-arms', 'ring-galaxy', 'dwarf-galaxy', 'double-planet', 'fed', 'dead-sun', 'locked', 'short-day']);
export const groupOf = (t: Tag): string => SAME[t.id] ?? (t.family === 'has' || t.family === 'peoples' || ALONE.has(t.id) ? t.id : t.family);
export const openIn = (t: Tag, how: Common): boolean => !t.need || how[t.need] > 0;

export interface Measure { id: string; word: string; unit: string; of: readonly ThingKind[]; least: number; most: number; log: boolean; read(x: Thing): number | null }
type OfKind<O extends ThingKind> = Thing extends infer T
  ? T extends { of: infer K }
    ? [Extract<K, O>] extends [never] ? never : T
    : never
  : never;
const measure = <O extends ThingKind>(
  id: string, word: string, unit: string, of: readonly O[], least: number, most: number,
  read: (x: OfKind<O>) => number | null,
): Measure => ({
  id, word, unit, of, least, most, log: true,
  read: x => (of as readonly ThingKind[]).includes(x.of) ? read(x as OfKind<O>) : null,
});
export const MEASURES: readonly Measure[] = [
  measure('warmth', 'Warmth', 'K', ['world'], 20, 3000, x => x.body.warmth),
  measure('gravity', 'Gravity', 'g', ['world'], .001, 10, x => gravity(x.body) / 9.80665),
  measure('size', 'Size', 'Earths', ['world'], .001, 20, x => x.body.radius / EARTH_M),
  measure('mass', 'Mass', 'Earths', ['world'], 1e-9, 5000, x => x.body.mass / EARTH_KG),
  measure('star-heat', 'Surface', 'K', ['star'], 2000, 50000, x => x.body.temperature || null),
  measure('star-size', 'Star size', 'Suns', ['star'], 1e-5, 1000, x => x.body.radius / SUN_M),
  measure('star-mass', 'Star mass', 'Suns', ['star'], .08, 100, x => x.body.mass / SUN_KG),
  measure('age', 'Age', 'billion years', ['system', 'star', 'world', 'galaxy'], .001, 13.8, x => x.of === 'galaxy' ? x.galaxy.age : x.system.spec.age),
  measure('stars', 'Stars', 'Suns', ['galaxy'], 1e6, 1e12, x => x.galaxy.stars),
  measure('star-formation', 'Star formation', 'solar masses/year', ['galaxy'], .001, 1000, x => x.galaxy.sfr),
  measure('cold-gas-share', 'Cold gas share', 'fraction', ['galaxy'], 0, 1, x => coldGasShare(x.galaxy.stars, x.galaxy.hi + x.galaxy.h2)),
  measure('arms', 'Spiral arms', 'count', ['galaxy'], 0, 5, x => x.galaxy.arms),
  measure('pitch', 'Arm pitch', 'degrees', ['galaxy'], 0, 90, x => x.galaxy.pitch),
  measure('bar', 'Bar strength', 'fraction', ['galaxy'], 0, 1, x => x.galaxy.bar),
  measure('bulge-share', 'Bulge share', 'fraction', ['galaxy'], 0, 1, x => x.galaxy.bulge),
];
export const measureOf = (id: string): Measure | undefined => MEASURES.find(m => m.id === id);
export function thingsIn(system: StarSystem, how: Common, craft: readonly CatalogueCraft[] = []): Thing[] {
  const works = how.peoples > 0 ? craft : [];
  return [
    { of: 'system', system, how },
    ...system.bodies.flatMap((body): Thing[] => [
      { of: body.kind === 'star' || body.kind === 'comet' ? body.kind : 'world', system, body, how, works },
      ...works.filter(work => work.station.record.placement.hostBodyId === body.id).map((craft): Thing => ({
        of: 'craft', system, body, craft, how,
      })),
    ]),
  ];
}
