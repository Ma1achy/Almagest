import { KINDS, type Kind } from '../universe/census/galaxy';
import type { WorldKind } from '../names/place/where';
import { EARTH_KG, EARTH_M, SUN_KG, SUN_M } from '../universe/systems/record';
import { meant } from './spell';
import { GALAXY_WISHES, galaxyTraits } from './find/galaxy-words';
import type { Wish } from '../universe/interface';

export type Order = 'near' | 'bright' | 'faint' | 'big' | 'small' | 'hot' | 'cold' | 'heavy' | 'light';
export type Prop = 'kelvin' | 'massKg' | 'radiusM' | 'moons' | 'suns' | 'distance';
export type StarKind = 'red dwarf' | 'sunlike star' | 'white star' | 'blue star' | 'giant star' | 'white dwarf' | 'neutron star' | 'black hole';
export type Aim =
  | { of: 'galaxy'; kinds?: Kind[]; wish?: Wish }
  | { of: 'star'; kinds?: StarKind[] }
  | { of: 'world'; kinds?: WorldKind[]; moon?: boolean }
  | { of: 'comet' };
export type Bounds = [least: number, most: number];
export interface Question {
  aim: Aim;
  order: Order;
  range: Partial<Record<Prop, Bounds>>;
  ringed?: boolean;
}

const G = (...kinds: Kind[]): Aim => ({ of: 'galaxy', ...kinds.length ? { kinds } : {} });
const S = (...kinds: StarKind[]): Aim => ({ of: 'star', ...kinds.length ? { kinds } : {} });
const W = (...kinds: WorldKind[]): Aim => ({ of: 'world', ...kinds.length ? { kinds } : {} });
const M = (...kinds: WorldKind[]): Aim => ({ of: 'world', moon: true, ...kinds.length ? { kinds } : {} });
const AIMS: Record<string, Aim> = {
  ...Object.fromEntries(KINDS.map(kind => [kind, G(kind)])),
  galaxy: G(), 'barred galaxy': { of: 'galaxy', wish: { bar: true } }, 'merging galaxy': G('merger'), 'colliding galaxy': G('merger'),
  spiral: G('spiral', 'barred spiral'), irregular: G('irregular', 'clumpy'), 'irregular galaxy': G('irregular'), 'compact galaxy': G('compact'),
  ...Object.fromEntries(Object.entries(GALAXY_WISHES).map(([name, wish]) => [name, { of: 'galaxy', kinds: wish.kinds, wish }])),
  star: S(), sun: S(), 'red dwarf': S('red dwarf'), 'white dwarf': S('white dwarf'), 'neutron star': S('neutron star'), 'black hole': S('black hole'), 'dead star': S('white dwarf', 'neutron star', 'black hole'), 'sunlike star': S('sunlike star'), 'white star': S('white star'), 'blue star': S('blue star'), 'red star': S('red dwarf', 'giant star'), 'yellow star': S('sunlike star'), 'giant star': S('giant star'), 'red giant': S('giant star'),
  planet: W(), world: W(), moon: M(), 'gas giant': W('gas giant', 'hot giant'), 'giant planet': W('gas giant', 'hot giant', 'ice giant'), 'hot giant': W('hot giant'), 'hot jupiter': W('hot giant'), 'ice giant': W('ice giant'),
  'ocean world': W('ocean world'), 'water world': W('ocean world'), 'ice world': W('ice world'), 'frozen world': W('ice world'), 'lava world': W('lava world'), 'rock world': W('rock world'), 'rocky planet': W('rock world', 'lava world'), 'cloud world': W('cloud world'), 'small world': W('small world'), 'dwarf planet': W('small world'),
  'ocean moon': M('ocean world'), 'ice moon': M('ice world'), 'lava moon': M('lava world'), comet: { of: 'comet' },
};
const ORDERS: Record<string, Order> = { nearest: 'near', closest: 'near', near: 'near', brightest: 'bright', faintest: 'faint', dimmest: 'faint', biggest: 'big', largest: 'big', widest: 'big', smallest: 'small', hottest: 'hot', warmest: 'hot', coldest: 'cold', coolest: 'cold', heaviest: 'heavy', 'most massive': 'heavy', lightest: 'light' };
const NUMBERS = ['no', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten'], num = (s: string) => { const i = NUMBERS.indexOf(s); return i >= 0 ? i : Number(s); };
const N = `(${NUMBERS.join('|')}|\\d{1,3})`, V = '(-?\\d{1,9}(?:\\.\\d{1,6})?(?:e[+-]?\\d{1,2})?)', long = (o: object) => Object.keys(o).sort((a, b) => b.length - a.length);
const UNIT: Record<string, number> = { ly: .306601, 'light years': .306601, 'light year': .306601, pc: 1, parsec: 1, parsecs: 1, kpc: 1e3, mpc: 1e6 };
const plural = (w: string) => w in GALAXY_WISHES ? w : w === 'galaxy' || w.endsWith(' galaxy') ? `${w.slice(0, -1)}(?:y|ies)` : w.endsWith('dwarf') ? `${w.slice(0, -1)}(?:f|fs|ves)` : `${w}s?`;

const HAS: readonly (readonly [string, WorldKind])[] = [['(?:an? )?(?:seas?|oceans?|water)', 'ocean world'], ['ice', 'ice world'], ['lava', 'lava world'], ['(?:thick )?clouds?', 'cloud world']];
const KNOWN: ReadonlySet<string> = new Set([...Object.keys(AIMS), ...Object.keys(ORDERS), 'planets worlds moons stars suns comets galaxies giants dwarfs dwarves holes seas oceans water clouds rings ringed ring double binary with near nearby within between than more less warmer hotter colder cooler heavier lighter bigger larger wider smaller light years parsecs kelvin celsius earth earths least most'].flatMap(x => x.split(' ')));
export const spelled = (text: string): string => text.toLowerCase().replace(/[a-z]+/g, w => meant(w, KNOWN));

export function read(text: string): { question: Question | null; rest: string } {
  let t = ` ${text.slice(0, 200).toLowerCase().replace(/[°,;?!]/g, ' ').replace(/-(?!\d)/g, ' ').replace(/\s+/g, ' ')} `;
  const range: Question['range'] = {};
  const take = (r: RegExp, f?: (m: RegExpExecArray) => void) => {
    const m = r.exec(t);
    if (!m) return false;
    f?.(m);
    t = `${t.slice(0, m.index)} ${t.slice(m.index + m[0].length)}`.replace(/\s+/g, ' ');
    return true;
  };
  const most = (p: Prop, v: number) => { range[p] = [range[p]?.[0] ?? -Infinity, v]; };
  const least = (p: Prop, v: number) => { range[p] = [v, range[p]?.[1] ?? Infinity]; };
  const kelvin = (v: string, u?: string) => u?.startsWith('c') ? Number(v) + 273.15 : Number(v);
  let order: Order = 'near', ringed = false, aim: Aim | null = null;
  const forGalaxy = Object.keys(AIMS).some(name => AIMS[name]!.of === 'galaxy' && new RegExp(` ${plural(name)} `).test(t));
  const traits = forGalaxy ? galaxyTraits(take, V, N, num) : {};
  take(new RegExp(` between ${V} and ${V} ?(k|kelvin|c|celsius) `), m => { range.kelvin = [kelvin(m[1]!, m[3]), kelvin(m[2]!, m[3])]; });
  take(new RegExp(` (?:warmer|hotter|over|above) (?:than )?${V} ?(k|kelvin|c|celsius) `), m => least('kelvin', kelvin(m[1]!, m[2])));
  take(new RegExp(` (?:colder|cooler|under|below) (?:than )?${V} ?(k|kelvin|c|celsius) `), m => most('kelvin', kelvin(m[1]!, m[2])));
  take(new RegExp(` (?:within|closer than|nearer than) ${V} ?(light years?|ly|parsecs?|pc|kpc|mpc) `), m => most('distance', Number(m[1]) * UNIT[m[2]!]!));
  for (const [p, up, down, earth, sun] of [
    ['massKg', 'heavier|more massive', 'lighter|less massive', EARTH_KG, SUN_KG],
    ['radiusM', 'bigger|larger|wider', 'smaller|narrower', EARTH_M, SUN_M],
  ] as const) {
    const inBaseUnits = (m: RegExpExecArray) => Number(m[1] ?? 1) * (m[2]!.startsWith('earth') ? earth : sun);
    take(new RegExp(` (?:${up}) than (?:${V} )?(?:the )?(earths?|suns?) `), m => least(p, inBaseUnits(m)));
    take(new RegExp(` (?:${down}) than (?:${V} )?(?:the )?(earths?|suns?) `), m => most(p, inBaseUnits(m)));
  }
  for (const [p, s] of [['suns', '(?:suns?|stars?)'], ['moons', 'moons?']] as const) {
    take(new RegExp(` (?:with )?(at least|more than) ${N} ${s} `), m => least(p, num(m[2]!) + (m[1] === 'more than' ? 1 : 0)));
    take(new RegExp(` with ${N} ${s} `), m => { const n = num(m[1]!); range[p] = [n, n]; });
  }
  take(/ (?:double|binary) (?=star)/, () => least('suns', 2));
  if (take(/ (?:with rings|ringed|with a ring) /)) ringed = true;
  take(/ (?:near by|nearby|close by|near me|near here|around here) /);
  let has: WorldKind | null = null; for (const [w, k] of HAS) if (take(new RegExp(` (?:with|has|having) ${w} `), () => { has = k; })) break;
  for (const o of long(ORDERS)) if (take(new RegExp(` ${o} `), () => { order = ORDERS[o]!; })) break;
  for (const a of long(AIMS)) if (take(new RegExp(` ${plural(a)} `), () => { aim = AIMS[a]!; })) break;
  const selected = aim as Aim | null;
  if (selected?.of === 'galaxy') {
    take(/ galax(?:y|ies) /);
    aim = { ...selected, ...Object.keys(traits).length && { wish: { ...selected.wish, ...traits } } };
  }
  for (let i = 0; i < 8; i++) if (!take(/ (?:the|a|an|find|show|me|any|all|with|to|my|of|here|in|is|are|and|that|which) /)) break;
  if (!aim && (ringed || has)) aim = { of: 'world' };
  const of = aim as Aim | null; if (has && of?.of === 'world' && !of.kinds) aim = { ...of, kinds: [has] };
  return { question: aim ? { aim, order, range, ...ringed ? { ringed } : {} } : null, rest: t.trim() };
}
