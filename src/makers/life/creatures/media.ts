import { exp, pow } from '../../../core/math/det';
import type { BodyKind, CoatWord, WorldLimitsInput } from './growth/types';

export const MEDIA = ['land', 'water', 'climb', 'air', 'burrow'] as const;
export type Medium = (typeof MEDIA)[number];
export type Shares = Readonly<Record<Medium, number>>;
export interface Breath { readonly lungs: number; readonly gills: number; readonly skin: number }
export interface Habits { readonly breath?: Breath; readonly youngBreath?: Breath; readonly feeds?: Medium; readonly rests?: Medium; readonly breeds?: Medium }

export interface MediumWay {
  readonly can: boolean;
  readonly share: number;
  readonly speedMS: number;
  readonly costJPerKgM: number;
  readonly overBest: number;
  readonly cause: string;
}
export interface Living {
  readonly ways: Readonly<Record<Medium, MediumWay>>;
  readonly now: Shares;
  readonly breath: Breath;
  readonly holdsBreathS: number;
  readonly feeds: Medium;
  readonly rests: Medium;
  readonly breeds: Medium;
}

export interface LimbSums {
  readonly legs: number;
  readonly legLengthM: number;
  readonly hipM: number;
  readonly footAcrossM: number;
  readonly clawed: boolean;
  readonly hands: number;
  readonly diggers: number;
  readonly digStoutness: number;
  readonly paddles: number;
  readonly bladeM2: number;
  readonly wingM2: number;
  readonly gas: boolean;
  readonly rooted: boolean;
  readonly slender: number;
  readonly lengthM: number;
}
export interface LivingAsk {
  readonly kind: BodyKind;
  readonly massKg: number;
  readonly coat: CoatWord;
  readonly limbs: LimbSums;
  readonly world: WorldLimitsInput;
  readonly wants?: Partial<Shares>;
  readonly habits?: Habits;
  readonly mostFlierKg: number;
  readonly ageShare: number;
  readonly seasonPhase: number;
}

const between = (x: number, least: number, most: number): number => Math.min(most, Math.max(least, x));
const smooth = (from: number, to: number, x: number): number => { const t = between((x - from) / (to - from), 0, 1); return t * t * t * (t * (t * 6 - 15) + 10); };
const share = <T>(of: (m: Medium) => T): Record<Medium, T> => ({ land: of('land'), water: of('water'), climb: of('climb'), air: of('air'), burrow: of('burrow') });
const NO: Omit<MediumWay, 'share' | 'cause'> = { can: false, speedMS: 0, costJPerKgM: 0, overBest: 0 };
const cannot = (cause: string): MediumWay => ({ ...NO, share: 0, cause });
const way = (speedMS: number, bestJPerKgM: number, overBest: number, cause: string): MediumWay => ({ can: true, share: 0, speedMS, costJPerKgM: bestJPerKgM * overBest, overBest, cause });

const EARTH_PULL = 9.81, EARTH_AIR = 1.225;
// source: Alexander 2005, J. Exp. Biol. 208:1645, cost of transport in J per kg and m: running 10.7 M^-0.32, swimming 1.1 M^-0.38, flying 3.6 M^-0.31
const COST = { run: [10.7, -0.32], swim: [1.1, -0.38], fly: [3.6, -0.31] } as const;
const best = ([k, power]: readonly [number, number], massKg: number): number => k * pow(massKg, power);

// source: ours: what a foot that is also a blade, and a body dragged on its paddles, cost on land beside a runner's legs
const WEBBED_STEP = 1.5, DRAGGED = 4, CREEPING = 12;
// source: Eckert and Luginbuhl 1988, Mar. Turtle Newsl. 43:2: the heaviest leatherback that came ashore, 916 kg
const HEAVIEST_ASHORE_KG = 916;
const SLENDER = 14;
function onLand({ limbs: l, massKg, world: { gravityMS2 } }: LivingAsk): MediumWay {
  if (l.gas) return cannot('its gas holds it up');
  const running = best(COST.run, massKg) * gravityMS2 / EARTH_PULL;
  if (l.legs) return way(0.68 * Math.sqrt(gravityMS2 * l.hipM), running, 1 + WEBBED_STEP * between(l.footAcrossM / Math.max(l.legLengthM, 1e-6), 0, 1), `walks on ${l.legs}`);
  // source: Walton, Jayne and Bennett 1990, Science 249:524: a snake's undulation costs what running does
  if (l.slender > SLENDER && !l.paddles) return way(0.12 * Math.sqrt(gravityMS2 * l.lengthM), running, 1, 'winds along the ground');
  if (l.paddles >= 2 && massKg < HEAVIEST_ASHORE_KG) return way(0.05 * Math.sqrt(gravityMS2 * l.lengthM), running, DRAGGED, `drags itself on ${l.paddles} paddles`);
  if (l.hands >= 2 && massKg < HEAVIEST_ASHORE_KG) return way(0.05 * Math.sqrt(gravityMS2 * l.lengthM), running, DRAGGED, `drags itself on ${l.hands} arms`);
  // source: Denny 1980, Science 208:1288: to creep on a foot of slime costs some twelve times what running does
  return l.wingM2 || l.bladeM2 ? cannot('nothing that carries it on the ground') : way(0.002 * Math.sqrt(l.lengthM), running, CREEPING, 'creeps on its underside');
}

// source: Williams 1999, Phil. Trans. R. Soc. B 354:193: swimming costs half-aquatic mammals 2.4 to 5.1 times what it costs marine ones
const PADDLING_WORST = 5.1;
// source: ours: the blade a swimmer of one kilogram needs, m2, and how much of a body is limbs that only drag
const FULL_BLADE_M2 = 0.005, LIMB_DRAG = 0.5, WAVE_BLADE = 0.8;
function inWater({ limbs: l, massKg, habits }: LivingAsk): MediumWay {
  if (l.gas) return cannot('its gas holds it up');
  // source: Gemmell et al. 2013, PNAS 110:17904: a pulsing bell is as cheap a way to swim as any
  if (!l.legs && !l.hands && !l.paddles && !l.wingM2 && !l.bladeM2 && habits?.breath?.gills) return way(0.3 * pow(massKg, 0.18), best(COST.swim, massKg), 1, 'pulses its body');
  const wave = l.slender > SLENDER ? WAVE_BLADE : 0, blade = Math.max(wave, between(l.bladeM2 / (FULL_BLADE_M2 * pow(massKg, 2 / 3)), 0, 1));
  if (!blade && !l.legs && !l.hands) return cannot('nothing to push the water with');
  const legs = l.legs ? LIMB_DRAG * between(l.legLengthM / l.lengthM, 0, 1) : 0, sails = LIMB_DRAG * between(l.wingM2 / Math.max(usualWingM2(massKg), 1e-9), 0, 2);
  const over = 1 + (PADDLING_WORST - 1) * (1 - blade) + legs + sails;
  // source: Bainbridge 1958, J. Exp. Biol. 35:109: cruising fish go some two lengths a second, falling with size
  return way(1.4 * pow(massKg, 0.18) / Math.sqrt(over), best(COST.swim, massKg), over, blade ? `swims with ${(100 * blade).toFixed(0)} % of a full blade` : 'paddles with its limbs');
}

// source: Greenewalt 1975, Trans. Am. Phil. Soc. 65(4): wing area of flying animals grows as 0.16 M^0.72 m2
export const usualWingM2 = (massKg: number): number => 0.16 * pow(massKg, 0.72);
const MOST_LOADED = 6;
function inAir({ limbs: l, massKg, world: { gravityMS2, airDensityKgM3 }, mostFlierKg, kind }: LivingAsk): MediumWay {
  if (l.gas) return kind === 'plant' ? cannot('rooted') : way(0.5, best(COST.fly, massKg), 0.1, 'floats on its gas');
  if (!l.wingM2) return cannot('no wings');
  if (massKg > mostFlierKg) return cannot(`too heavy to fly here: ${massKg.toFixed(1)} of ${mostFlierKg.toFixed(1)} kg`);
  const loaded = usualWingM2(massKg) / l.wingM2 * gravityMS2 / EARTH_PULL * EARTH_AIR / Math.max(airDensityKgM3, 1e-6);
  if (loaded > MOST_LOADED) return cannot(`wings ${loaded.toFixed(1)} times too small here`);
  // source: Elliott et al. 2013, PNAS 110:9380: small wings that also swim make an auk's flight the dearest known; induced power goes with the square root of loading
  const over = Math.sqrt(Math.max(1, loaded)) * (l.footAcrossM ? 1 + 0.2 * between(l.footAcrossM / l.legLengthM, 0, 1) : 1);
  return way(6 * pow(massKg, 1 / 6) * Math.sqrt(Math.max(loaded, 0.2)), best(COST.fly, massKg) * gravityMS2 / EARTH_PULL, over, `flies on ${l.wingM2.toFixed(2)} m2 of wing`);
}

const MUSCLE = 0.2, HEAVY_CLIMBER_KG = 40, HEAVIEST_CLIMBER_KG = 200;
function inTrees({ limbs: l, massKg, world: { gravityMS2 } }: LivingAsk): MediumWay {
  const grips = l.hands || (l.clawed && l.legs >= 4 ? l.legs : 0);
  if (!grips) return cannot('nothing that grips');
  if (massKg > HEAVIEST_CLIMBER_KG) return cannot('too heavy for boughs');
  // source: Hanna, Schmitt and Griffin 2008, Science 320:898: a kilogram costs the same to lift whatever the climber's size; muscle gives a fifth of what it burns
  return way(0.3 * Math.sqrt(EARTH_PULL / gravityMS2), gravityMS2 / MUSCLE, (l.hands ? 1 : 1.4) * (1 + massKg / HEAVY_CLIMBER_KG), l.hands ? `climbs with ${l.hands} hands` : 'climbs on its claws');
}

// source: Vleck 1979, Physiol. Zool. 52:122: digging a way costs 360 to 3,400 times walking it
const DUG = 360, STOUT = 0.16, HEAVIEST_DIGGER_KG = 80;
function underGround({ limbs: l, massKg, world: { gravityMS2 } }: LivingAsk): MediumWay {
  if (massKg > HEAVIEST_DIGGER_KG) return cannot('too heavy to dig its way');
  if (!l.diggers) return cannot('nothing that digs');
  if (l.digStoutness < STOUT / 2) return cannot('its digging limbs are too thin');
  return way(0.02, DUG * best(COST.run, massKg) * gravityMS2 / EARTH_PULL, Math.max(1, STOUT / l.digStoutness) ** 2, `digs with ${l.diggers} limbs`);
}

export const LUNGS: Breath = { lungs: 1, gills: 0, skin: 0 }, GILLS: Breath = { lungs: 0, gills: 1, skin: 0 };
const mixed = (a: Breath, b: Breath, t: number): Breath => ({ lungs: a.lungs + (b.lungs - a.lungs) * t, gills: a.gills + (b.gills - a.gills) * t, skin: a.skin + (b.skin - a.skin) * t });
const inThere = (b: Breath, m: Medium): number => m === 'water' ? b.gills + b.skin : b.lungs + b.skin;

export const COLD: ReadonlySet<CoatWord> = new Set(['scale', 'plate', 'shell', 'chitin', 'jelly']);
// source: Kooyman 1989, Diverse Divers: 20 ml of oxygen a kilogram in land animals to 60 in divers, 20.1 J a ml; Kleiber 1932: 3.4 M^0.75 W; Schmidt-Nielsen 1984, Scaling: reptiles at rest burn about a seventh
function holdS(massKg: number, coat: CoatWord, inWaterShare: number): number {
  const stored = (20 + 40 * inWaterShare) * 20.1, burnt = 2 * 3.4 * pow(massKg, -0.25) / (COLD.has(coat) ? 7 : 1);
  return stored / burnt;
}

function offered({ medium, airDensityKgM3, waterShare = 0 }: WorldLimitsInput): Shares {
  if (medium === 'water') return { land: 0, water: 1, climb: 0, air: 0, burrow: 0 };
  return { land: 1, water: between(waterShare, 0.05, 1), climb: 1, air: airDensityKgM3 > 0 ? 1 : 0, burrow: 1 };
}
// source: ours: how strongly what is cheap is chosen, the least share that is kept, and how rarely a body that is not made for it climbs or digs
const CHOOSES = 2, LEAST = 0.02, UNASKED: Shares = { land: 1, water: 0.6, climb: 0.15, air: 1, burrow: 0.1 };
function sharesOf(ask: LivingAsk, ways: Readonly<Record<Medium, MediumWay>>, breath: Breath): Shares {
  const there = offered(ask.world), raw = share(m => {
    const w = ways[m], wanted = ask.wants ? ask.wants[m] ?? 0 : UNASKED[m], air = m === 'water' ? 1 : inThere(breath, m);
    return w.can ? wanted * there[m] * air / w.overBest ** (ask.wants ? 1 : CHOOSES) : 0;
  });
  const total = MEDIA.reduce((sum, m) => sum + raw[m], 0), kept = share(m => total && raw[m] * smooth(LEAST / 2, LEAST, raw[m] / total)), left = MEDIA.reduce((sum, m) => sum + kept[m], 0);
  return share(m => left ? kept[m] / left : 0);
}

// source: ours: the share of a life in which young with gills change, and when in the year and how much of it breeding takes
const CHANGES = [0.03, 0.1] as const, GROWN = [0.2, 0.35] as const, BREEDS_AT = 0.05, BREEDS_WIDE = 0.1, BREEDS_SHARE = 0.5;
const pulse = (phase: number): number => { const off = Math.abs(((phase - BREEDS_AT + 1.5) % 1) - 0.5) / BREEDS_WIDE; return exp(-off * off); };

const topOf = (s: Shares, of: readonly Medium[] = MEDIA): Medium | undefined => of.filter(m => s[m] > 0).sort((a, b) => s[b] - s[a])[0];
const toward = (s: Shares, m: Medium, t: number): Shares => share(k => s[k] * (1 - t) + (k === m ? t : 0));

export function livingOf(ask: LivingAsk): Living {
  const { kind, limbs, habits = {} } = ask, onlyWater = ask.world.medium === 'water';
  if (kind === 'plant' || kind === 'lith' || limbs.rooted) {
    const at: Medium = onlyWater ? 'water' : 'land', still = { ...NO, share: 0, cause: 'stays where it grew' };
    return { ways: share(m => m === at ? { ...still, share: 1 } : still), now: share(m => m === at ? 1 : 0), breath: { lungs: 0, gills: 0, skin: 1 }, holdsBreathS: 0, feeds: at, rests: at, breeds: at };
  }
  const able: Readonly<Record<Medium, MediumWay>> = { land: onLand(ask), water: inWater(ask), climb: inTrees(ask), air: inAir(ask), burrow: underGround(ask) };
  const outOfWater = able.land.can || able.air.can, breath = habits.breath ?? (outOfWater ? LUNGS : GILLS), shares = sharesOf(ask, able, breath);
  const feeds = habits.feeds ?? topOf(shares) ?? (onlyWater ? 'water' : 'land');
  const rests = habits.rests ?? topOf(shares, ['climb', 'burrow']) ?? topOf(shares, ['land', 'water', 'air']) ?? feeds;
  const young = habits.youngBreath ?? breath, breeds = habits.breeds ?? (inThere(young, 'water') > 0.5 ? 'water' : able.land.can && !onlyWater ? 'land' : feeds);
  const changed = smooth(...CHANGES, ask.ageShare), nursery = inThere(young, 'water') > 0.5 && inThere(breath, 'land') > 0 ? 1 - changed : 0;
  const bred = BREEDS_SHARE * pulse(ask.seasonPhase) * smooth(...GROWN, ask.ageShare);
  return {
    ways: share(m => ({ ...able[m], share: shares[m] })), now: toward(toward(shares, breeds, bred), 'water', nursery),
    breath: mixed(young, breath, changed), holdsBreathS: holdS(ask.massKg, ask.coat, shares.water), feeds, rests, breeds,
  };
}
