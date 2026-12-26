/**
 * STAND-IN. A people and its past. `Folk` has the fields of the settlements branch's `People` (tools/objects/settlements/people.ts, version 1) that a
 * page can speak of, under the same names and units, so a real record can be passed as it is; the chronicle is the dated list that clock.md (class C2) asks of settlements.
 */
import { child, uniform, type Name } from '../../photometric/census/chance';
import { exp, log } from '../../universe/det';
import type { State } from './world';

export interface Folk {
  seed: number;
  body: { height: number; mass: number; door: [number, number]; step: number; limbs: number; plan: 'two' | 'radial' | 'none' };
  senses: { sight: number; smell: number; sound: number; touch: number };
  time: { now: number; came: number; age: number; here: boolean; left?: number };
  number: { dense: number; house: number; town: number };
  food: { grain: number; paddy: number; herd: number; garden: number; orchard: number; fish: number; brought: number };
  craft: { earth: number; wood: number; stone: number; brick: number; lime: number; glass: number; iron: number; concrete: number; steel: number; beyond: number };
  carry: string[]; piece: number; power: number;
  share: { enclosed: number; split: number; order: number; rich: number; war: number };
  sacred: { much: number; high: number; water: number; face: number | null; dead: 'beside' | 'apart' | 'none' };
  habits: { green: number; closed: number; yard: number; straight: number; hedge: number; curl: number; avenue: number; open: number };
}
export type Deed = 'founding' | 'moved' | 'bridge' | 'wall' | 'great work' | 'drowned' | 'burnt' | 'left' | 'silted' | 'quarry' | 'first ship' | 'canal';
export interface Past { deed: Deed; /** Years before now. */ ago: number; v: Record<string, number | string>; seed: Name }
const mainOf = (c: Folk['craft']) => (Object.entries(c) as [keyof Folk['craft'], number][]).filter(([k]) => k !== 'lime' && k !== 'glass').sort((a, b) => b[1] - a[1])[0]![0];
export { mainOf };

export function folkOf(s: State): { folk: Folk; past: Past[] } | null {
  if (!s.people) return null;
  const n = child(s.name, 7500), u = (l: number) => uniform(n, l), far = u(1) * u(2) * 1.6, tall = 0.35 + 2.6 * u(3) * u(4) + 0.4 * u(5), tree = s.rain > 0.5 ? 1 : 0.3, gone = u(6) < 0.24, sea = s.sea > 0.15;
  const c = (l: number, from: number, k: number) => Math.min(1.3, Math.max(0, (far - from) * k * (0.5 + u(l)))), stone = 0.25 + 0.7 * u(11), iron = c(12, 0.2, 1.2);
  const craft = { earth: 0.3 + 0.5 * u(13) * (1.4 - tree), wood: tree * (0.35 + 0.5 * u(14)), stone, brick: c(15, 0.05, 1.1), lime: c(16, 0.08, 1.3), glass: c(17, 0.15, 1), iron, concrete: c(18, 0.55, 1.4), steel: Math.min(iron + 0.2, c(19, 0.5, 1.4)), beyond: c(20, 1.1, 1.5) };
  const f = [u(21), s.rain > 0.8 ? u(22) : 0, u(23), 0.4 * u(24), 0.5 * u(25), sea ? u(26) : 0, craft.steel > 0.5 ? 0.6 * u(27) : 0], all = f.reduce((a, b) => a + b, 0), sense = [u(31) * (s.locked ? 0.7 : 1.4), 0.5 * u(32), 0.8 * u(33), 0.6 * u(34)], sAll = sense.reduce((a, b) => a + b, 0);
  const folk: Folk = {
    seed: n.lo, body: { height: tall, mass: 21 * tall * tall * (0.7 + 0.8 * u(7)), door: [0.45 * tall * (0.8 + 0.8 * u(8)), tall * 1.14], step: tall * 0.1, limbs: 4 + 2 * Math.floor(3 * u(9) * u(9)), plan: u(10) < 0.72 ? 'two' : 'radial' },
    senses: { sight: sense[0]! / sAll, smell: sense[1]! / sAll, sound: sense[2]! / sAll, touch: sense[3]! / sAll },
    time: { now: 0, came: -Math.round(exp(log(700) + 4.2 * u(41))), age: Math.round(14 + 60 * u(42) * u(43)), here: !gone, ...(gone && { left: -Math.round(exp(log(40) + 5 * u(44))) }) }, number: { dense: 5 + 90 * u(45) * u(46), house: 2 + Math.round(26 * u(47) * u(48)), town: Math.min(0.9, 0.05 + far * 0.6 * u(49)) },
    food: { grain: f[0]! / all, paddy: f[1]! / all, herd: f[2]! / all, garden: f[3]! / all, orchard: f[4]! / all, fish: f[5]! / all, brought: f[6]! / all },
    craft, carry: ['foot', ...(far > 0.05 ? ['pack'] : []), ...(far > 0.12 && u(51) < 0.8 ? ['cart'] : []), ...(sea ? ['boat'] : []), ...(sea && far > 0.15 ? ['sail'] : []), ...(iron > 0.4 ? ['train'] : []), ...(craft.steel > 0.5 && sea ? ['ship'] : [])], piece: exp(log(0.4) + 6 * u(52) * Math.min(1, 0.4 + far)), power: 200 * exp(4 * Math.min(1.4, far)),
    share: { enclosed: u(53), split: u(54), order: u(55), rich: 0.2 + 0.7 * u(56), war: u(57) * 0.8 }, sacred: { much: 0.25 * u(58) * u(59), high: u(60), water: u(61), face: u(62) < 0.55 ? Math.round(360 * u(63)) : null, dead: (['beside', 'apart', 'none'] as const)[Math.floor(3 * u(64))]! },
    habits: { green: u(65), closed: u(66), yard: u(67), straight: u(68), hedge: u(69), curl: u(70), avenue: u(71), open: u(72) },
  };
  const end = folk.time.left ? -folk.time.left : 0, start = Math.max(end + 200, -folk.time.came), past: Past[] = [], say = (deed: Deed, share: number, v: Past['v'] = {}) => past.push({ deed, ago: Math.round(end + (start - end) * share), v, seed: child(n, 200 + past.length) });
  say('founding', 1); say('great work', 0.15 + 0.6 * u(80), { years: Math.round(8 + 130 * u(81) * u(82)), face: folk.sacred.face ?? -1, heavy: folk.piece * (1 + 2 * u(83)), high: 6 + 55 * craft.stone * u(84), use: folk.sacred.much > 0.05 ? 'sacred' : sea && u(85) < 0.4 ? 'light' : 'meeting' });
  if (s.rain > 0.2) say('bridge', 0.1 + 0.5 * u(86), { span: 12 + 60 * u(87) + (craft.steel > 0.5 ? 900 * u(88) : 0), of: craft.steel > 0.5 ? 'steel' : craft.stone > craft.wood ? 'stone' : 'wood' });
  if (folk.share.war > 0.32) say('wall', 0.3 + 0.4 * u(89), { km: 1 + 12 * u(90), high: 3 + 8 * u(91) });
  if (sea && u(92) < 0.4) say('drowned', 0.4 + 0.4 * u(93), { deep: 3 + 18 * u(94) }); else if (sea && u(95) < 0.4) say('silted', 0.2 + 0.5 * u(96), { km: 2 + 20 * u(97) });
  if (folk.share.war > 0.5) say('burnt', 0.15 + 0.4 * u(98)); if (u(99) < 0.4) say('moved', 0.5 * u(100) + 0.2, { km: 20 + 300 * u(101) }); if (craft.stone > 0.5) say('quarry', 0.3 * u(102) + 0.3, { t: folk.piece * (3 + 6 * u(103)) }); if (folk.food.paddy > 0.25 || folk.food.grain > 0.4 && u(104) < 0.4) say('canal', 0.6 * u(105) + 0.2, { km: 8 + 90 * u(106) });
  if (gone) say('left', 0);
  return { folk, past };
}
