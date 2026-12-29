/**
 * STAND-IN. Species of a world as plain records, each number with its cause. Laws and words for ways of life are those of the creature generator
 * (tools/objects/creature-generator/src/kin.rs: power, tall, heaviest, flier, share); its own records replace these when they can be read here.
 * No bodies: only what a page can say. All of it is imagined life, off unless the visitor wants it.
 */
import { child, uniform, type Name } from '../../photometric/census/chance';
import { exp, log, pow } from '../../universe/det';
import { growth, type State } from './world';

export type Life = 'grazer' | 'browser' | 'giant' | 'leaper' | 'digger' | 'chaser' | 'lurker' | 'sifter' | 'flier' | 'climber' | 'wader' | 'tank' | 'slider' | 'swimmer' | 'sitter' | 'soarer' | 'drifter' | 'tree' | 'mat' | 'reed' | 'climbing plant';
export type Bold = 'sail' | 'horns' | 'comb' | 'pouch' | 'hump' | 'plates' | 'fan' | 'frill' | 'crest' | 'lamps' | 'none';
export interface Species {
  seed: Name; life: Life; /** kg. */ mass: number; /** m, length or height. */ size: number; /** For each km2 where it lives. */ crowd: number;
  legs: number; eyes: number; cover: 'bare skin' | 'fur' | 'scales' | 'plates' | 'down' | 'bark' | 'fronds'; mark: 'plain' | 'bars' | 'spots' | 'net' | 'saddle' | 'bands'; tone: string; sign: string;
  bold: Bold; warm: boolean; /** Goes about by. */ when: 'day' | 'night' | 'dusk'; /** Lives in groups of. */ group: number; /** Years. */ years: number; young: number;
  where: string; /** Index of what it eats, or a word. */ eats: number | string; /** Index of what eats it. */ hunter: number; /** m/s. */ pace: number;
  hides: boolean; /** What it does that is worth waiting for. */ act: 'moult' | 'dance' | 'feeding' | 'nest' | 'flower' | 'call' | 'chase' | 'bask'; /** Metres the call carries. */ call: number;
  wing?: number; /** Hz. */ beat?: number; glows: boolean;
}
export const PLANTS: readonly Life[] = ['tree', 'mat', 'reed', 'climbing plant'];
const LAWS: Record<Life, { mass: [number, number]; share: number; eats: string; where: string }> = {
  grazer: { mass: [25, 600], share: 0.022, eats: 'mat', where: 'open ground' }, browser: { mass: [90, 1200], share: 0.01, eats: 'tree', where: 'the edge of the trees' }, giant: { mass: [1800, 14000], share: 0.012, eats: 'tree', where: 'open ground' },
  leaper: { mass: [0.3, 45], share: 0.01, eats: 'mat', where: 'broken ground' }, digger: { mass: [0.2, 40], share: 0.008, eats: 'roots', where: 'soft ground' }, chaser: { mass: [12, 220], share: 0.004, eats: 'prey', where: 'open ground' },
  lurker: { mass: [6, 400], share: 0.002, eats: 'prey', where: 'thick growth' }, sifter: { mass: [20, 3000], share: 0.004, eats: 'what the wind carries', where: 'windy ridges' }, flier: { mass: [0.05, 2.5], share: 0.003, eats: 'small life', where: 'the air' },
  climber: { mass: [0.8, 60], share: 0.008, eats: 'tree', where: 'the trees' }, wader: { mass: [1.5, 80], share: 0.012, eats: 'small life', where: 'the marsh' }, tank: { mass: [30, 2500], share: 0.006, eats: 'mat', where: 'open ground' },
  slider: { mass: [0.2, 60], share: 0.003, eats: 'prey', where: 'warm rocks' }, swimmer: { mass: [0.5, 200], share: 0.01, eats: 'small life', where: 'the shallows' }, sitter: { mass: [1, 150], share: 0.005, eats: 'what the water brings', where: 'the shore' },
  soarer: { mass: [4, 40], share: 0.002, eats: 'the dead', where: 'the air' }, drifter: { mass: [0.4, 60], share: 0.003, eats: 'light', where: 'the air' },
  tree: { mass: [400, 60000], share: 0, eats: 'light', where: 'wet valleys' }, mat: { mass: [0.01, 0.4], share: 0, eats: 'light', where: 'open ground' }, reed: { mass: [0.2, 9], share: 0, eats: 'light', where: 'the marsh' }, 'climbing plant': { mass: [1, 300], share: 0, eats: 'light', where: 'the trees' },
};
export const TINT = ['slate', 'rust', 'sand', 'charcoal', 'moss', 'cream', 'umber', 'plum', 'ash'], SIGN = ['orange', 'yellow', 'scarlet', 'white', 'blue', 'violet'];

export function speciesOf(s: State): Species[] {
  if (!s.life) return [];
  const n = child(s.name, 7400), u = (l: number) => uniform(n, l), g = growth(s), cover = Math.min(1, pow(g / 1300, 0.7)), high = 120 * pow(9.81 / s.g, 0.75) * 0.27 * Math.min(1, Math.max(0, (g - 350) / 1850)), wood = Math.min(1, high / 12) * cover, open = 1 - 0.7 * wood;
  const heaviest = 12000 * pow(9.81 / s.g, 2.2) * pow(s.o2 / 0.21, 0.3), flier = Math.min(250, 14 * pow(9.81 / s.g, 4.5) * pow(s.air / 1.2, 1.5) * s.o2 / 0.21), wind = 0.5 * s.air * s.wind ** 3 / 500, legs0 = 2 * (1 + Math.floor(3.4 * u(1) * Math.min(1.3, 0.6 + s.g / 20))), eyes = [2, 4, 6][Math.floor(2.9 * u(2) * u(2))]!, shell = u(3) < 0.3, dim = s.star < 3900;
  const here: Partial<Record<Life, number>> = { grazer: open, browser: wood, giant: 0.8, leaper: 1, digger: 1, chaser: open, lurker: 0.6 + 0.4 * wood, sifter: wind, flier: s.air / 0.6, climber: wood, wader: s.marsh / 0.05, tank: 0.9, slider: s.t > 8 ? 1 : 0.2, swimmer: s.sea > 0.1 ? 1 : 0, sitter: s.sea > 0.1 ? 1 : 0, soarer: s.air / 1.2, drifter: s.air > 2.5 ? 1 : 0, tree: wood * 1.5, mat: 1, reed: s.marsh / 0.03, 'climbing plant': wood };
  const list: Species[] = [], kinds = Object.keys(LAWS) as Life[];
  for (const life of [...PLANTS, ...kinds.filter(k => !PLANTS.includes(k))]) for (let q = 0; q < 2; q++) {
    const c = child(child(n, kinds.indexOf(life) + 40), q), v = (l: number) => uniform(c, l), L = LAWS[life], w = Math.min(1, here[life] ?? 0) * (q ? 0.34 : 0.92) * Math.min(1, 0.45 + g / 1400);
    if (v(1) > w) continue;
    const plant = PLANTS.includes(life), air = life === 'flier' || life === 'soarer' || life === 'drifter', top = Math.min(L.mass[1], air ? flier : plant ? 6e4 : heaviest); if (top <= L.mass[0]) continue;
    const mass = plant && life === 'tree' ? 260 * pow(Math.max(2, high * (0.4 + 0.6 * v(2))), 2) / 4 : exp(log(L.mass[0]) + (log(top) - log(L.mass[0])) * (0.08 + 0.84 * v(2)));
    const legs = plant || ['slider', 'swimmer', 'sitter', 'drifter'].includes(life) ? 0 : air ? 2 : legs0, size = life === 'tree' ? Math.max(2, high * (0.4 + 0.6 * v(2))) : life === 'reed' ? 0.6 + 3 * v(3) : life === 'climbing plant' ? 4 + 25 * v(3) : life === 'mat' ? 0.03 + 0.3 * v(3) : (life === 'slider' ? 1.5 : 0.36) * pow(mass, 0.33) * pow(9.81 / s.g, 0.2) * (0.85 + 0.3 * v(3));
    const bolds: [Bold, number][] = plant ? [['none', 1]] : [['sail', 0.6 + 1.4 * Math.max(0, (s.t - 14) / 14)], ['horns', life === 'grazer' || life === 'browser' || life === 'tank' ? 1.2 : 0], ['comb', life === 'sifter' || life === 'sitter' ? 4 : 0], ['pouch', 0.5 + 0.6 * wood], ['hump', s.rain < 0.6 && mass > 20 ? 1.2 : 0], ['plates', life === 'tank' ? 4 : 0.5], ['fan', 0.8], ['frill', s.o2 < 0.17 ? 1.5 : 0.2], ['crest', 0.8], ['lamps', dim || life === 'swimmer' ? 1 : 0.15], ['none', 1.3]];
    for (const b of bolds) b[1] /= 1 + 3 * list.filter(o => o.bold === b[0] && b[0] !== 'none').length;
    let x = v(4) * bolds.reduce((a, b) => a + b[1], 0), bold: Bold = 'none'; for (const [b, p] of bolds) { x -= p; if (x < 0) { bold = b; break; } }
    const lone = ['lurker', 'slider', 'digger', 'soarer', 'tree'].includes(life), per = 3.4 * pow(mass, 0.75) * 9, meat = life === 'chaser' || life === 'lurker' || life === 'slider';
    list.push({
      seed: c, life, mass, size, crowd: plant ? 0 : g * 17500 / 3.156e7 * L.share * Math.min(1, here[life] ?? 0) * 1e6 / per, legs, eyes: plant ? 0 : eyes,
      cover: plant ? life === 'tree' ? 'bark' : 'fronds' : bold === 'plates' ? 'plates' : shell ? (v(5) < 0.6 ? 'plates' : 'scales') : ['swimmer', 'sitter', 'slider', 'drifter'].includes(life) ? (v(5) < 0.5 ? 'bare skin' : 'scales') : v(5) < 0.55 ? (s.t < 16 ? 'fur' : 'bare skin') : v(5) < 0.8 ? 'down' : 'scales',
      mark: (['plain', 'bars', 'spots', 'net', 'saddle', 'bands'] as const)[Math.floor(6 * v(6))]!, tone: plant && dim ? ['slate', 'charcoal', 'umber', 'plum'][Math.floor(4 * v(7))]! : TINT[Math.floor(TINT.length * v(7))]!, sign: SIGN[Math.floor(SIGN.length * v(8))]!, bold, warm: !shell && s.o2 > 0.13,
      when: s.locked || plant ? 'day' : v(9) < 0.6 ? 'day' : v(9) < 0.82 ? 'night' : 'dusk', group: plant || lone ? 1 : Math.max(1, Math.round(exp(4.6 * v(10) * (meat ? 0.5 : 1)))), years: Math.max(1, Math.round((life === 'tree' ? 90 : plant ? 4 : 9) * pow(Math.max(0.2, mass), plant ? 0.16 : 0.2) * (0.7 + 0.6 * v(11)))), young: Math.max(1, Math.round((plant ? 200 : 9) / pow(1 + mass, 0.25) * (0.5 + v(12)))),
      where: L.where, eats: L.eats, hunter: -1, pace: legs ? Math.min(28, Math.sqrt(2.2 * s.g * 0.215 * pow(mass, 0.33)) * (life === 'chaser' || life === 'leaper' ? 2.2 : life === 'tank' || life === 'giant' ? 0.9 : 1.5)) : 0,
      hides: !plant && (life === 'lurker' || v(13) < 0.1), act: plant ? 'flower' : (meat && life === 'chaser' ? 'chase' : ([life === 'drifter' ? 'bask' : 'feeding', 'moult', 'dance', 'nest', 'call', 'bask'] as const)[Math.floor(6 * v(14))]!), call: bold === 'pouch' ? 900 + 4000 * v(15) : 60 + 500 * v(15) * v(16),
      ...(air && life !== 'drifter' && { wing: 2.2 * Math.sqrt(0.185 * pow(mass, 0.667) * 1.2 / s.air), beat: Math.max(0.4, 4.2 * pow(mass, -0.33) * Math.sqrt(s.g / 9.81)) }), glows: bold === 'lamps' || plant && dim && v(17) < 0.1,
    });
  }
  // Who eats whom: a hunter takes the commonest thing between a tenth and three times its weight that shares its ground.
  list.forEach((a, i) => { if (a.eats === 'prey') { let best = -1, much = 0; list.forEach((b, j) => { if (i !== j && !PLANTS.includes(b.life) && b.eats !== 'prey' && b.mass > a.mass * 0.08 && b.mass < a.mass * 3 && !['swimmer', 'sitter', 'flier', 'soarer', 'drifter'].includes(b.life) && b.crowd > much) { much = b.crowd; best = j; } }); if (best >= 0) { a.eats = best; if (list[best]!.hunter < 0) list[best]!.hunter = i; } else a.eats = 'small life'; } else if (typeof a.eats === 'string' && (PLANTS as string[]).includes(a.eats)) { const j = list.findIndex(b => b.life === a.eats); a.eats = j >= 0 ? j : 'whatever grows'; } });
  return list;
}
