import { draw } from '../../../../core/random/chain';
import type { SpeciesRecord } from '../../biospheres/record';
import { castBodies } from '../cast/bodies';
import type { BaseBodyDesign } from './bases/design';
import type { CoatWord, PatternWord } from './types';

const COATS: Readonly<Record<string, CoatWord>> = { fur: 'fur', 'dense-fur': 'fur', hide: 'skin', plates: 'plate', scales: 'scale' };
const PATTERNS: readonly PatternWord[] = ['countershaded', 'countershaded', 'mottled', 'spotted', 'banded', 'striped'];
// source: ESTIMATE, a factor of e in mass counts as much as one in how tall a body is for its length; chance adds as much as a third of that
const CHANCE = 0.35;

let walkers: readonly BaseBodyDesign[] | undefined;
const walking = () => walkers ??= castBodies().filter(({ id, imagined, parts }) =>
  !imagined && id !== 'person' && parts.some(part => part.role === 'leg') && !parts.some(({ role }) => role === 'wing' || role === 'fin' || role === 'arm'));

// source: ESTIMATE, the same form carries a body of an eighth to eight times the mass, half to twice the size; past that the legs and the head are others
const MASS_FACTOR = 8;
// source: src/makers/life/biospheres/grown.ts, LIMBS: the limbs of a body that only walks, climbs or digs
const WALKS: ReadonlySet<string> = new Set(['legs', 'grasping toes', 'digging claws']);

export function kinDesign({ seed, body, coat, role, origin, parts }: SpeciesRecord): BaseBodyDesign | undefined {
  if (origin === 'imagined' || parts.some(({ name, kind }) => (kind === 'locomotion' || kind === 'limbs') && !WALKS.has(name))) return undefined;
  const word = COATS[coat.kind], { massKg, heightM, lengthM } = body, { reflectR, reflectG, reflectB } = coat.quantities;
  if (!word || !reflectR || !reflectG || !reflectB) return undefined;
  const furred = word === 'fur', legs = parts.find(({ name }) => name === 'legs')?.quantities.count?.value ?? 4, kin = walking().filter(base => 2 * base.parts.filter(part => part.role === 'leg').length === legs && (base.coatWord === 'fur') === furred && (base.trophic === 'carnivore') === (role === 'hunter') && Math.abs(Math.log(massKg.value / base.referenceMassKg)) < Math.log(MASS_FACTOR));
  const far = (base: BaseBodyDesign) => Math.abs(Math.log(massKg.value / base.referenceMassKg)) * 0.5
    + Math.abs(Math.log(heightM.value * base.referenceLengthM / (lengthM.value * base.referenceHeightM)))
    + CHANCE * draw(seed, 'kin.' + base.id);
  const base = kin.reduce<BaseBodyDesign | undefined>((best, one) => !best || far(one) < far(best) ? one : best, undefined);
  if (!base) return undefined;
  const back = [reflectR.value, reflectG.value, reflectB.value] as const, paler = 1.2 + 0.5 * draw(seed, 'kin.belly');
  return { ...base, coatWord: word, patternWord: PATTERNS[Math.floor(draw(seed, 'kin.pattern') * PATTERNS.length)]!, primaryRgb: back,
    secondaryRgb: [Math.min(0.8, back[0] * paler), Math.min(0.8, back[1] * paler), Math.min(0.8, back[2] * paler)] };
}
