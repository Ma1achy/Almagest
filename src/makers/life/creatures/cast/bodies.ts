import ossar from '../../fauna/cast/records/dinosaurs/elsewhere/ossar.body?raw';
import kilnback from '../../fauna/cast/records/dinosaurs/elsewhere/kilnback.body?raw';
import reedhorn from '../../fauna/cast/records/dinosaurs/elsewhere/reedhorn.body?raw';
import spanneck from '../../fauna/cast/records/dinosaurs/elsewhere/spanneck.body?raw';
import tallwalker from '../../fauna/cast/records/dinosaurs/elsewhere/tallwalker.body?raw';
import twintail from '../../fauna/cast/records/dinosaurs/elsewhere/twintail.body?raw';
import borealopelta from '../../fauna/cast/records/dinosaurs/records/bodies/borealopelta.body?raw';
import brachiosaurus from '../../fauna/cast/records/dinosaurs/records/bodies/brachiosaurus.body?raw';
import edmontosaurus from '../../fauna/cast/records/dinosaurs/records/bodies/edmontosaurus.body?raw';
import elasmosaurus from '../../fauna/cast/records/dinosaurs/records/bodies/elasmosaurus.body?raw';
import microraptor from '../../fauna/cast/records/dinosaurs/records/bodies/microraptor.body?raw';
import person from '../../fauna/cast/records/dinosaurs/records/bodies/person.body?raw';
import quetzalcoatlus from '../../fauna/cast/records/dinosaurs/records/bodies/quetzalcoatlus.body?raw';
import stegosaurus from '../../fauna/cast/records/dinosaurs/records/bodies/stegosaurus.body?raw';
import triceratops from '../../fauna/cast/records/dinosaurs/records/bodies/triceratops.body?raw';
import tyrannosaurus from '../../fauna/cast/records/dinosaurs/records/bodies/tyrannosaurus.body?raw';
import horse from '../../fauna/cast/records/body/horse.body?raw';
import lizard from '../../fauna/cast/records/body/lizard.body?raw';
import sixLegs from '../../fauna/cast/records/body/six-legs.body?raw';
import trout from '../../fauna/cast/records/body/trout.body?raw';
import wolf from '../../fauna/cast/records/body/wolf.body?raw';
import chameleon from '../../fauna/cast/records/reptiles/chameleon.body?raw';
import cistern from '../../fauna/cast/records/reptiles/cistern.body?raw';
import frog from '../../fauna/cast/records/reptiles/common-frog.body?raw';
import crocodile from '../../fauna/cast/records/reptiles/crocodile.body?raw';
import diplodocus from '../../fauna/cast/records/reptiles/diplodocus.body?raw';
import glassSail from '../../fauna/cast/records/reptiles/glass-sail.body?raw';
import snake from '../../fauna/cast/records/reptiles/grass-snake.body?raw';
import greenLizard from '../../fauna/cast/records/reptiles/green-lizard.body?raw';
import turtle from '../../fauna/cast/records/reptiles/green-turtle.body?raw';
import streamer from '../../fauna/cast/records/reptiles/streamer.body?raw';
import tortoise from '../../fauna/cast/records/reptiles/tortoise.body?raw';
import newt from '../../fauna/cast/records/reptiles/tripod-newt.body?raw';
import hoofed from '../../fauna/cast/records/body/hoofed.body?raw';
import { fleshOf, type JointOf } from './flesh';
import { limitsOver, rangedLeg } from './limits';
import { readBones, type TextBody, type TextBone } from './bones';
import type { BaseBodyDesign, BasePartSpec, BaseSegmentSpec } from '../growth/bases';
import { GILLS, LUNGS, type Breath, type Habits } from '../media';
import type { CoatWord, FootOrgan, SpeciesRecord, Vec3 } from '../growth/types';

type Role = BasePartSpec['role'];
export interface Cast { readonly text: string; readonly metres?: number; readonly coat: CoatWord; readonly rgb: Vec3; readonly eats?: SpeciesRecord['trophic']; readonly invented?: true; readonly limbs?: Readonly<Record<string, Role>>; readonly webbed?: true; readonly chord?: number; readonly habits?: Habits; readonly longHairM?: Readonly<Record<string, number>> }
const MM = 0.001;
// source: Tattersall and Ultsch 2008, Biol. Rev. 83:119: at rest a frog of this kind takes about a third of its oxygen through the skin, all of it when it winters under water
const FROG: Breath = { lungs: 0.65, gills: 0, skin: 0.35 }, NEWT: Breath = { lungs: 0.2, gills: 0.5, skin: 0.3 };
const MADE_BY_PATH = { a1x: 'tail', a2x: 'leg', a3x: 'leg', a4x: 'leg' } as const;

export const CASTS: Readonly<Record<string, Cast>> = {
  // source: ESTIMATE from photographs of wild horses in summer: a tail to the hock, an upright mane and a short coat
  horse: { text: horse, coat: 'fur', rgb: [0.34, 0.23, 0.15], longHairM: { tail: 0.6, mane: 0.14, body: 0.012 } },
  wolf: { text: wolf, coat: 'fur', rgb: [0.41, 0.37, 0.32], eats: 'carnivore', longHairM: { tail: 0.07, body: 0.035 } },
  person: { text: person, coat: 'skin', rgb: [0.54, 0.39, 0.29], eats: 'omnivore', limbs: { arma: 'arm' } },
  lizard: { text: lizard, coat: 'scale', rgb: [0.32, 0.38, 0.21], eats: 'carnivore' },
  'six-legs': { text: sixLegs, coat: 'chitin', rgb: [0.24, 0.18, 0.12], invented: true },
  trout: { text: trout, coat: 'scale', rgb: [0.31, 0.38, 0.34], eats: 'carnivore', limbs: { 'breast-fin': 'fin' }, habits: { breath: GILLS } },
  'common-frog': { text: frog, metres: MM, coat: 'skin', rgb: [0.3, 0.3, 0.14], eats: 'carnivore', webbed: true, habits: { breath: FROG, youngBreath: GILLS } },
  'green-turtle': { text: turtle, metres: MM, coat: 'scale', rgb: [0.24, 0.25, 0.14], limbs: { humerus: 'fin', femur: 'fin' }, habits: { breath: LUNGS } },
  tortoise: { text: tortoise, metres: MM, coat: 'plate', rgb: [0.36, 0.3, 0.13] },
  crocodile: { text: crocodile, metres: MM, coat: 'scale', rgb: [0.2, 0.2, 0.12], eats: 'carnivore', webbed: true },
  chameleon: { text: chameleon, metres: MM, coat: 'scale', rgb: [0.25, 0.4, 0.14], eats: 'carnivore' },
  'green-lizard': { text: greenLizard, metres: MM, coat: 'scale', rgb: [0.2, 0.42, 0.12], eats: 'carnivore' },
  'grass-snake': { text: snake, metres: MM, coat: 'scale', rgb: [0.27, 0.29, 0.18], eats: 'carnivore' },
  diplodocus: { text: diplodocus, metres: MM, coat: 'scale', rgb: [0.3, 0.26, 0.2] },
  triceratops: { text: triceratops, coat: 'scale', rgb: [0.28, 0.23, 0.16] },
  tyrannosaurus: { text: tyrannosaurus, coat: 'scale', rgb: [0.26, 0.21, 0.15], eats: 'carnivore', limbs: { humerus: 'arm' } },
  edmontosaurus: { text: edmontosaurus, coat: 'scale', rgb: [0.33, 0.26, 0.17] },
  brachiosaurus: { text: brachiosaurus, coat: 'scale', rgb: [0.31, 0.26, 0.19] },
  stegosaurus: { text: stegosaurus, coat: 'plate', rgb: [0.34, 0.25, 0.14] },
  borealopelta: { text: borealopelta, coat: 'plate', rgb: [0.31, 0.19, 0.12] },
  // source: Witton and Habib 2010, PLoS ONE 5:e13982: wings of 9 to 11 m2 over a span of 10 m
  quetzalcoatlus: { text: quetzalcoatlus, coat: 'fur', rgb: [0.42, 0.36, 0.27], eats: 'carnivore', limbs: { wing0: 'wing', body0: 'rib' }, chord: 0.2 },
  // source: Dyke et al. 2013, Nature Comm. 4:2489: its feathered wings are deep, some 0.09 m2 a kilogram in all
  microraptor: { text: microraptor, coat: 'fur', rgb: [0.11, 0.1, 0.09], eats: 'carnivore', limbs: { humerus: 'wing' }, chord: 0.8 },
  elasmosaurus: { text: elasmosaurus, coat: 'skin', rgb: [0.26, 0.3, 0.34], eats: 'carnivore', limbs: { fore: 'fin', hind: 'fin' }, habits: { breath: LUNGS } },
  ossar: { text: ossar, coat: 'skin', rgb: [0.26, 0.21, 0.16], eats: 'omnivore', invented: true, limbs: { arma: 'arm', finea: 'arm' } },
  tallwalker: { text: tallwalker, coat: 'skin', rgb: [0.24, 0.2, 0.17], invented: true },
  spanneck: { text: spanneck, coat: 'plate', rgb: [0.25, 0.19, 0.14], invented: true },
  twintail: { text: twintail, coat: 'skin', rgb: [0.28, 0.29, 0.22], eats: 'carnivore', invented: true, limbs: { whip: 'tail', whip1: 'tail', arma: 'arm' } },
  kilnback: { text: kilnback, coat: 'plate', rgb: [0.35, 0.24, 0.12], invented: true },
  reedhorn: { text: reedhorn, coat: 'fur', rgb: [0.28, 0.2, 0.13], invented: true, limbs: { pipe1: 'horn', pipe2: 'horn', pipe3: 'horn' } },
  'tripod-newt': { text: newt, metres: MM, coat: 'skin', rgb: [0.3, 0.24, 0.2], eats: 'carnivore', invented: true, habits: { breath: NEWT, youngBreath: GILLS } },
  'glass-sail': { text: glassSail, metres: MM, coat: 'skin', rgb: [0.35, 0.36, 0.3], eats: 'carnivore', invented: true },
  streamer: { text: streamer, metres: MM, coat: 'skin', rgb: [0.33, 0.27, 0.2], eats: 'carnivore', invented: true },
  cistern: { text: cistern, metres: MM, coat: 'scale', rgb: [0.3, 0.26, 0.2], invented: true },
};

const apart = (a: Vec3, b: Vec3): number => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
const MIDDLE: readonly (readonly [RegExp, Role])[] = [[/^neck/, 'neck'], [/^(head|jaw|skull)/, 'head'], [/^(tail|paddle)/, 'tail'], [/horn|frill|crest|plate|spike|fin|pipe/, 'horn']];
const DIGIT = /^(finger|toe[a-e]|grip|[fh]a[a-e]|gill)/;

function roleOf(bones: readonly TextBone[], i: number, limbs: Readonly<Record<string, Role>>): Role {
  const b = bones[i]!, up = bones[b.up], path = Object.entries(MADE_BY_PATH).find(([name]) => b.name.startsWith(name));
  if (limbs[b.name]) return limbs[b.name]!;
  if (b.name.startsWith('gill')) return 'feeler';
  if (DIGIT.test(b.name)) return 'digit';
  if (path) return path[1];
  if (!b.paired) return MIDDLE.find(([name]) => name.test(b.name))?.[1] ?? 'trunk';
  if (b.name.startsWith('ear')) return 'ear';
  return up?.paired ? roleOf(bones, b.up, limbs) : 'leg';
}

interface Line { readonly role: Role; readonly at: readonly number[] }
const LIMBS: ReadonlySet<Role> = new Set<Role>(['leg', 'arm', 'wing', 'fin']);
const NEAR = 1e-6, MOST_PIECES = 16;
function linesOf(bones: readonly TextBone[], roles: readonly Role[]): Line[] {
  const taken = new Set<number>(), lines: Line[] = [];
  bones.forEach((_, first) => {
    if (taken.has(first)) return;
    const at: number[] = [];
    for (let here: number | undefined = first; here !== undefined;) {
      const now: number = here;
      at.push(now); taken.add(now);
      const next = bones.findIndex((b, i) => b.up === now && !taken.has(i) && roles[i] === roles[now] && b.paired === bones[now]!.paired && apart(b.fromM, bones[now]!.toM) < NEAR);
      here = next < 0 ? undefined : next;
    }
    lines.push({ role: roles[first]!, at });
  });
  return lines.map(l => { const up = bones[l.at[0]!]!.up; return LIMBS.has(l.role) && up >= 0 && roles[up] === l.role ? { ...l, role: 'digit' as const } : l; });
}

const stepOf = (l: Line): number => Math.ceil(l.at.length / MOST_PIECES);
const DEG = 180 / Math.PI;
function pieceOf(bones: readonly TextBone[], from: number, to: number, acrossM: number): BaseSegmentSpec {
  const a = bones[from]!.fromM, b = bones[to]!.toM, long = Math.max(apart(a, b), 1e-9), mean = bones.slice(from, to + 1);
  return { lengthM: long, pitchDeg: Math.asin((b[2] - a[2]) / long) * DEG, yawDeg: Math.atan2(b[1] - a[1], b[0] - a[0]) * DEG, radiusM: mean.reduce((sum, x) => sum + x.radiusM, 0) / mean.length, ...acrossM > 0 && { acrossM } };
}

function footOf(body: TextBody, digits: readonly TextBone[], last: TextBone): FootOrgan['kind'] {
  if (body.hoofed.has(last.id)) return 'hoof';
  return [last, ...digits].some(b => body.clawed.has(b.id)) || digits.length ? 'claw' : 'pad';
}

function partsOf(cast: Cast, body: TextBody): BasePartSpec[] {
  const { bones } = body, roles = bones.map((_, i) => roleOf(bones, i, cast.limbs ?? {})), lines = linesOf(bones, roles), lineOf = new Map(lines.flatMap(l => l.at.map((i, k) => [i, { line: l, k }] as const)));
  const idOf = (n: number): string => `${bones[lines[n]!.at[0]!]!.id}_${n}`;
  let pairs = 0;
  return lines.map((line, n): BasePartSpec => {
    const first = bones[line.at[0]!]!, last = bones[line.at.at(-1)!]!, up = lineOf.get(first.up), step = stepOf(line);
    const toesOf = (i: number) => lines.filter(l => l.role === 'digit' && line.at.includes(i) && bones[l.at[0]!]!.up === i), digits = line.at.flatMap(toesOf).map(l => bones[l.at[0]!]!);
    const sisters = line.role === 'digit' ? lines.filter(l => l.role === 'digit' && bones[l.at[0]!]!.up === first.up).map(l => bones[l.at.at(-1)!]!.toM) : [];
    const spreadM = Math.max(0, ...sisters.flatMap(a => sisters.map(b => apart(a, b)))), webM = !cast.webbed ? 0 : line.role === 'digit' ? spreadM / 2 / sisters.length : line.role === 'leg' && !digits.length ? last.radiusM * 5 : 0;
    const half = line.at.reduce((sum, i) => sum + bones[i]!.lengthM, 0), segments: BaseSegmentSpec[] = [], own = line.at.map(i => bones[i]!), limbed = line.role === 'leg' ? rangedLeg(own) : own;
    for (let k = 0; k < line.at.length; k += step) {
      const from = line.at[k]!, to = line.at[Math.min(k + step, line.at.length) - 1]!, flat = line.role === 'fin' || line.role === 'tail' ? bones[to]!.acrossM : 0;
      segments.push({ ...pieceOf(bones, from, to, line.role === 'wing' ? half * (cast.chord ?? 0.25) : line.role === 'digit' || to === line.at.at(-1) ? Math.max(webM, flat) : flat), limitsRad: limitsOver(limbed.slice(k, k + step), limbed[k - 1]) });
    }
    const [limitsMinRad, limitsMaxRad] = segments[0]!.limitsRad!;
    const bearer = up && lines.indexOf(up.line), piece = up ? Math.floor(up.k / stepOf(up.line)) : 0, attachShare = up ? piece / Math.ceil(up.line.at.length / stepOf(up.line)) : 0;
    const anchor = up ? bones[up.line.at[piece * stepOf(up.line)]!]!.fromM : first.fromM, bears = line.role === 'leg';
    return {
      id: idOf(n), role: line.role, parentPartId: bearer === undefined ? null : idOf(bearer), attachShare,
      forwardOffsetM: first.fromM[0] - anchor[0], sideOffsetM: first.fromM[1] - anchor[1], upOffsetM: first.fromM[2] - anchor[2],
      mirrorPair: first.paired, pairIndex: bears ? pairs++ : 0, ringCount: 1, sproutAgeShare: line.role === 'horn' ? 0.22 : 0, segments,
      limitsMinRad, limitsMaxRad, ...bears && { footKind: footOf(body, digits, last) },
    };
  });
}

function jointsOf(bones: readonly TextBone[], roles: readonly Role[]): JointOf {
  const lines = linesOf(bones, roles), placed = new Map(lines.flatMap((line, n) => line.at.map((i, k) => [i, { line, n, k }] as const)));
  return (i, side) => {
    const { line, n, k } = placed.get(i)!, step = stepOf(line), piece = Math.floor(k / step), first = bones[line.at[0]!]!, start = bones[line.at[piece * step]!]!;
    const joint = piece === 0 && first.up < 0 ? 'root' : `${first.id}_${n}${first.paired ? side < 0 ? '_r' : '_l' : ''}_${piece}`;
    return { joint, fromM: start.fromM };
  };
}

const DENSITY = 1000, EYE_SHARE = 0.015;
export function designOf(id: string, cast: Cast): BaseBodyDesign {
  const body = readBones(cast.text, cast.metres ?? 1), { bones } = body, parts = partsOf(cast, body), ends = bones.flatMap(b => [b.fromM, b.toM]), over = (axis: 0 | 1 | 2) => [Math.min(...ends.map(p => p[axis])), Math.max(...ends.map(p => p[axis]))] as const;
  const [back, fore] = over(0), [low, high] = over(2), wide = over(1)[1], thick = Math.max(...bones.map(b => b.radiusM));
  const volumeKg = DENSITY * bones.reduce((sum, b) => sum + Math.PI * b.radiusM ** 2 * b.lengthM * (b.paired ? 2 : 1), 0);
  const eats = cast.eats ?? 'herbivore', heightM = high - low + thick, bodyRgb = cast.rgb;
  let flesh: BaseBodyDesign['flesh'];
  return {
    // source: OURS, a world looks through all the cast bodies for the nearest of its kinds and wears one or two of them
    get flesh() { return flesh ??= fleshOf(cast.text, { hoofed }, cast.metres ?? 1, bones, jointsOf(bones, bones.map((_, i) => roleOf(bones, i, cast.limbs ?? {}))), cast.longHairM); },
    id, sourceKind: 'cast-body', kind: 'animal', trophic: eats, playerVisible: true, imagined: cast.invented ?? false,
    referenceMassKg: body.saysKg ?? volumeKg, referenceHeightM: heightM, referenceLengthM: fore - back, canopyRadiusM: Math.max(fore - back, 2 * wide) / 2, densityKgM3: DENSITY, rootPosM: bones[0]!.fromM, parts,
    coatWord: cast.coat, patternWord: eats === 'carnivore' ? 'mottled' : 'countershaded', primaryRgb: bodyRgb, secondaryRgb: [bodyRgb[0] * 1.28, bodyRgb[1] * 1.24, bodyRgb[2] * 1.2], bioluminescenceWPerSr: 0,
    eyeCount: body.eyes.count, eyeRadiusM: body.eyes.radiusM || heightM * EYE_SHARE, voiceKind: cast.habits?.breath === GILLS ? 'swim-bladder' : cast.coat === 'chitin' ? 'stridulation' : 'larynx', mouthKind: cast.coat === 'chitin' ? 'beak-plate' : 'jaw',
    coatRoughness: 0.62, ...cast.habits && { habits: cast.habits },
  };
}
let cast: readonly BaseBodyDesign[] | undefined;
export const castBodies = (): readonly BaseBodyDesign[] => cast ??= Object.entries(CASTS).map(([id, one]) => designOf(id, one));
