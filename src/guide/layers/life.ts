/** Pages of what lives on a world, from its species records. A thing that hides is never placed by a hint, and its hint does not say that it lives. */
import { uniform } from '../../photometric/census/chance';
import { log, pow } from '../../universe/det';
import type { World } from '../shapes';
import { fact, type Fact, type Guide, type Page, VERSION } from '../record';
import { PLANTS, speciesOf, type Bold, type Species } from '../standin/life';
import type { State } from '../standin/world';
import { child } from '../../photometric/census/chance';

const far = (x: number, usual: number, by: number) => Math.min(1, Math.abs(log(x / usual)) / log(by));
const GROUP: Partial<Record<Species['life'], string>> = { tree: 'What grows', mat: 'What grows', reed: 'What grows', 'climbing plant': 'What grows', flier: 'In the air', soarer: 'In the air', drifter: 'In the air', swimmer: 'In the water', sitter: 'In the water' };
/** Plain names say what one sees first, as the nebulae's do. */
const BOLD: Record<Bold, string[]> = { sail: ['Sailback', 'Mainsail', 'Highsail'], horns: ['Horned', 'Forkhorn', 'Hookhorn'], comb: ['Combed', 'Rake', 'Sieve'], pouch: ['Drum', 'Bellows', 'Booming'], hump: ['Humped', 'Saddlebag', 'Pack'], plates: ['Slate', 'Tiled', 'Armoured'], fan: ['Fantail', 'Flag', 'Pennant'], frill: ['Frilled', 'Ruffed', 'Collared'], crest: ['Crested', 'Plumed', 'Topknot'], lamps: ['Lamp', 'Lantern', 'Ember'], none: [] };
const MARK: Record<Species['mark'], string[]> = { plain: [], bars: ['Barred', 'Striped'], spots: ['Spotted', 'Speckled', 'Dappled'], net: ['Netted', 'Marbled'], saddle: ['Saddled', 'Cloaked'], bands: ['Banded', 'Ringed'] };
const NOUN: Record<Species['life'], string[]> = { grazer: ['Grazer', 'Cropper', 'Mower'], browser: ['Browser', 'Leafpull', 'Stripper'], giant: ['Strider', 'Longshanks', 'Trudger'], leaper: ['Hopper', 'Skip', 'Springer'], digger: ['Delver', 'Spade', 'Burrower'], chaser: ['Runner', 'Courser', 'Harrier'], lurker: ['Lurker', 'Waiter', 'Stillfoot'], sifter: ['Sifter', 'Windcomb', 'Winnower'], flier: ['Flit', 'Darter', 'Wingling'], climber: ['Climber', 'Clinger', 'Scrambler'], wader: ['Wader', 'Stilts', 'Paddler'], tank: ['Trundler', 'Bulk', 'Plodder'], slider: ['Slider', 'Ribbon', 'Looper'], swimmer: ['Swimmer', 'Fluke', 'Finner'], sitter: ['Sitter', 'Anchorite', 'Stay'], soarer: ['Soarer', 'Glider', 'Kite'], drifter: ['Drifter', 'Balloon', 'Float'], tree: ['Pillar Tree', 'Mast Tree', 'Broom Tree', 'Umbrella Tree'], mat: ['Turf', 'Felt', 'Cushion'], reed: ['Reed', 'Rush', 'Quill'], 'climbing plant': ['Creeper', 'Rope Vine', 'Ladder Vine'] };
export function nameOf(p: Species, used: Set<string>): string {
  const u = (l: number) => uniform(p.seed, l), tone = p.tone[0]!.toUpperCase() + p.tone.slice(1), ways = [...BOLD[p.bold], ...(p.bold === 'none' || u(70) < 0.3 ? MARK[p.mark] : []), ...(p.hides || PLANTS.includes(p.life) || !MARK[p.mark].length ? [tone] : [])];
  for (let q = 0; q < 40; q++) { const w = ways[Math.floor(u(71 + q) * ways.length)] ?? tone, n = NOUN[p.life][Math.floor(u(120 + q) * NOUN[p.life].length)]!, name = q > 30 ? `${tone} ${w} ${n}` : `${w} ${n}`; if (!used.has(name)) { used.add(name); return name; } }
  const name = `${tone} ${NOUN[p.life][0]} ${used.size}`; used.add(name); return name;
}
const GAIT = (p: Species) => p.life === 'leaper' ? 'leaps' : p.life === 'slider' ? 'slides' : p.life === 'swimmer' ? 'swims' : 'runs';

export function lifeGuide(o: { id: string; parent: Guide['parent']; title: string; world: World; state: State }): Guide {
  const all = speciesOf(o.state), used = new Set<string>(), names = all.map(p => nameOf(p, used)), s = o.state;
  const biggest = Math.max(...all.filter(p => !PLANTS.includes(p.life)).map(p => p.mass), 0);
  const pages = all.map((p, i): Page => {
    const f: Fact[] = [], plant = PLANTS.includes(p.life);
    if (plant) {
      f.push(fact('grows-tall', { m: p.size }, far(p.size, { tree: 14, reed: 1.6, mat: 0.1, 'climbing plant': 12 }[p.life as 'tree']!, 5), 'plain', p.life === 'tree' && Math.abs(s.g - 9.81) > 1.5 ? { key: s.g < 9.81 ? 'light-pull' : 'strong-pull', v: { g: s.g } } : undefined));
      f.push(fact('leaf-tone', { tone: p.tone }, 0.3, 'plain', s.star < 3900 ? { key: 'red-sun', v: {} } : undefined)); f.push(fact('grows-where', { where: p.where }, 0.15)); f.push(fact('flowers', { sign: p.sign }, 0.45, 'moment')); f.push(fact('lives-long', { years: p.years }, far(p.years, 60, 8), 'measure'));
      const fed = all.map((q, j) => ({ q, j })).filter(x => x.q.eats === i); if (fed.length) f.push(fact('feeds', { who: names[fed[0]!.j]!, n: fed.length }, 0.4, 'motion')); f.push(fact('leaf-infrared', {}, 0.3, 'infrared')); if (p.glows) f.push(fact('glows', { sign: p.sign }, 0.8, 'night'));
    } else {
      f.push(fact('weighs', { kg: p.mass, biggest: p.mass === biggest ? 1 : 0 }, p.mass === biggest ? 0.6 : far(p.mass, 25, 60), 'scale', p.mass === biggest && s.g > 11 ? { key: 'most-legs-bear', v: { g: s.g } } : undefined));
      f.push(fact('long', { m: p.size }, far(p.size, 1.1, 8)));
      if (p.legs) f.push(fact('legs', { n: p.legs }, p.legs === 4 ? 0.1 : p.legs === 2 ? 0.2 : 0.4)); else f.push(fact('no-legs', { way: p.life }, 0.3));
      const many = p.eyes > 2 && uniform(p.seed, 60) < 0.4; f.push(fact('coat', { cover: p.cover, tone: p.tone, mark: p.mark }, 0.25, many ? 'plain' : 'near')); if (many) f.push(fact('eyes', { n: p.eyes }, 0.45, 'near'));
      const why: Record<Bold, [string, string] | null> = { sail: ['sail', p.warm && p.mass > 20 ? 'sheds-heat' : p.warm ? 'flag' : 'warms-up'], horns: ['horns', 'fights'], comb: ['comb', p.life === 'sifter' ? 'food-wind' : 'food-water'], pouch: ['pouch', 'heard-far'], hump: ['hump', 'dry-season'], plates: ['armour', 'hard-to-bite'], fan: ['fan', 'flag'], frill: ['frill', s.o2 < 0.17 ? 'thin-air' : 'flag'], crest: ['crest', 'flag'], lamps: ['side-lamps', 'dark'], none: null };
      const w = why[p.bold]; if (w) f.push(fact(w[0], { sign: p.sign }, 0.65, 'plain', { key: w[1], v: { c: s.t, bar: s.o2 } }));
      if (typeof p.eats === 'number') f.push(fact(all[p.eats]!.crowd ? 'hunts' : 'eats', { who: names[p.eats]! }, 0.3, 'motion')); else f.push(fact('lives-on', { what: p.eats }, p.eats === 'light' ? 0.8 : 0.3, 'motion'));
      if (p.hunter >= 0) f.push(fact('hunted', { who: names[p.hunter]! }, 0.35, 'motion')); f.push(fact('found', { where: p.where }, 0.1)); f.push(fact('group', { n: p.group }, far(p.group, 5, 20)));
      if (p.pace > 1) f.push(fact('pace', { ms: p.pace, way: GAIT(p) }, far(p.pace, 7, 4), 'motion')); if (p.when !== 'day') f.push(fact('up-at', { when: p.when }, 0.5, 'night')); f.push(fact('years', { years: p.years }, far(p.years, 14, 5), 'measure')); f.push(...(p.act === 'nest' ? [fact('young', { n: p.young }, far(p.young, 4, 6), 'moment')] : []));
      f.push(fact('call', { m: p.call }, far(p.call, 250, 12), 'sound')); f.push(fact('pitch', { hz: 520 * pow(p.mass, -0.4) }, far(520 * pow(p.mass, -0.4), 250, 12), 'sound')); if (p.bold === 'sail' && p.warm && p.mass > 20) f.push(fact('sail-heat', {}, 0.6, 'infrared')); f.push(fact(p.warm ? 'warm-body' : 'cold-body', { c: s.t }, p.warm ? 0.2 : 0.35, 'infrared')); f.push(fact(`act-${p.act}`, { sign: p.sign, n: p.group }, 0.5, 'moment')); if (p.wing) f.push(fact('wings', { m: p.wing, hz: p.beat! }, 0.5, 'motion', s.air > 1.8 && s.o2 >= 0.17 ? { key: 'thick-air-lifts', v: { air: s.air } } : undefined)); if (p.glows) f.push(fact('glows', { sign: p.sign }, 0.6, 'night')); f.push(fact('count', { km2: p.crowd }, far(p.crowd, 6, 80), 'measure'));
    }
    const hints = p.hides ? [] : [plant ? 'Something grows here.' : p.life === 'swimmer' || p.life === 'sitter' ? 'Something in the water.' : p.when === 'night' ? 'A sound after dark.' : p.call > 600 ? 'A call, a long way off.' : p.legs && p.mass > 30 ? 'Tracks, wide apart.' : p.legs ? 'Small tracks.' : 'A mark in the dust.', `Try ${p.where}.`];
    return { id: `${o.id}/l/${p.seed.hi.toString(36)}${p.seed.lo.toString(36)}`, layer: 'life', kind: p.life, group: GROUP[p.life] ?? (typeof p.eats === 'number' && all[p.eats]!.crowd ? 'Hunters' : 'On the ground'), name: names[i]!, truth: 'made', facts: f, rule: { across: p.life === 'flier' ? 0.03 : 0.06, ...(p.hides && { proof: ['motion', 'moment', 'sound', ...(p.warm ? ['infrared' as const] : [])] as const }) }, moment: { doing: p.act, say: SAY[p.act] }, ...(p.hides && { hides: true as const }), hints, size: p.size, seed: p.seed };
  });
  return { id: `${o.id}/l`, layer: 'life', title: `Life on ${o.title}`, parent: o.parent, version: VERSION, seed: child(o.world.name, 9400), pages };
}
const SAY: Record<Species['act'], string> = { moult: 'casting its old skin', dance: 'showing off to another', feeding: 'feeding', nest: 'at its nest', flower: 'in flower', call: 'calling', chase: 'on the chase', bask: 'warming itself' };
/** Seconds in which it visibly moves: a stride, a wingbeat, a day for a plant. */
export const strideS = (p: Species, dayH: number) => p.beat ? 1 / p.beat : PLANTS.includes(p.life) ? dayH * 3600 : p.pace ? 2.6 * pow(p.mass, 0.17) * 0.4 : 20;
