import { BoundedMap } from '../../../../core/memory/cache';
import { byName, draw } from '../../../../core/random/chain';
import { failed, succeeded, type Result } from '../../../../core/result';
import { KINDS as ALOFT_KINDS } from '../../fauna/aloft/kinds';
import { DESIGNS } from '../../fauna/plans/bodies';
import { earthBushes, earthTrees, imaginedTrees } from '../../flora/growth/species/earth';
import { castBodies } from '../cast/bodies';
import { REEF_SPECIES_BASES } from '../reef-records';
import { adaptAloftKindBase } from './bases/aloft';
import { designOfPlan } from './bases/plan';
import { adaptReefSpeciesBase } from './bases/reef';
import { adaptTreeSpeciesBase } from './bases/tree';
import { makeHiddenLithBase, makeWindLifeBase, type WindBodyLogic } from './bases/wind-lith';
import type { BaseBodyDesign } from './bases/design';
import type { BodyBuildFault } from './types';

export * from './bases/design';

const PARKED_EXACT = new Set([
  'red-deer', 'deer', 'roe-deer', 'fallow-deer', 'stag', 'hind', 'fawn',
  'pigeon', 'rock-dove', 'bird', 'birds', 'earth-birds', 'sparrow', 'crow',
  'raven', 'gull', 'hawk', 'eagle', 'owl', 'duck', 'mallard', 'swan', 'goose',
]);

export function isParkedDesignId(designId: string): boolean {
  const clean = designId.trim().toLowerCase();
  if (PARKED_EXACT.has(clean)) return true;
  return /(^|[-_\s])(deer|red-deer|stag|hind|pigeon|bird|birds|sparrow|gull|eagle|owl)($|[-_\s])/.test(clean);
}

type Make = () => BaseBodyDesign;
let makers: ReadonlyMap<string, Make> | undefined;
// source: ESTIMATE, a herd wears a few designs, and a hand makes the herds of some tiles
const MOST_MADE = 64;
const made = new BoundedMap<string, BaseBodyDesign>(MOST_MADE);

// source: .14 to .23 s of the first herd of each hand for all of them at once, in Node on an M3, seed 1 A2; a herd wears a few, so each is made when it is asked for
function makersOf(): ReadonlyMap<string, Make> {
  const all = new Map<string, Make>(), known = (ids: readonly string[]) => ids.filter(id => !isParkedDesignId(id));
  for (const id of known(Object.keys(DESIGNS))) all.set(id, () => designOfPlan(id, DESIGNS[id]!));
  for (const design of castBodies()) all.set(design.id, () => design);
  for (const sp of [...earthTrees, ...earthBushes]) all.set(sp.name, () => adaptTreeSpeciesBase(sp.name, sp, false));
  for (const sp of imaginedTrees) all.set(sp.name, () => adaptTreeSpeciesBase(sp.name, sp, true));
  for (const reef of REEF_SPECIES_BASES) all.set(reef.id, () => adaptReefSpeciesBase(reef));
  for (const name of Object.keys(ALOFT_KINDS)) all.set(`aloft-${name}`, () => adaptAloftKindBase(name));
  const windLogics: readonly WindBodyLogic[] = ['reed-organ', 'ripple-lattice', 'cilia-mat', 'whorl-crown', 'gorge-span', 'bellows-bladder'];
  for (const logic of windLogics) all.set(`wind-${logic}`, () => makeWindLifeBase(logic, byName(0x57494e44, 'species', logic)));
  all.set('nest-mound', () => ({
    ...makeWindLifeBase('whorl-crown', 0x4e455354),
    id: 'nest-mound',
    sourceKind: 'other-chemistry',
    kind: 'builder',
    trophic: 'detritivore',
    builderKind: 'nest',
    imagined: false,
    coatWord: 'bark',
    mouthKind: 'none',
  }));
  return all;
}

function designNamed(id: string): BaseBodyDesign | undefined {
  const known = made.get(id) ?? (makers ??= makersOf()).get(id)?.();
  if (known) made.set(id, known);
  return known;
}

// source: OURS, a body may be grown from no design at all, and then it has none of their flesh
export const designWorn = (id: string): BaseBodyDesign | undefined => isParkedDesignId(id) ? undefined : designNamed(id);

export function getBaseBodyDesign(baseId: string): Result<BaseBodyDesign, BodyBuildFault> {
  if (isParkedDesignId(baseId)) {
    return failed({ kind: 'parked-design', designId: baseId, reason: 'birds and deer are parked and excluded' });
  }
  const design = designNamed(baseId);
  if (design) return succeeded(design);

  if (baseId.startsWith('lith-')) {
    const seed = byName(0x4c495448, 'species', baseId);
    const lithBase = makeHiddenLithBase(baseId, seed, 0.28 + 0.36 * draw(seed, 'lith.r'), 4 + Math.floor(5 * draw(seed, 'lith.k')));
    return succeeded(lithBase);
  }

  return failed({ kind: 'unknown-base', baseId });
}

export function listBaseBodyDesigns(
  options: { readonly includeImagined?: boolean; readonly includeInternalHidden?: boolean } = {},
): readonly BaseBodyDesign[] {
  const includeImagined = options.includeImagined ?? true;
  const includeHidden = options.includeInternalHidden ?? false;
  const out: BaseBodyDesign[] = [];
  for (const id of (makers ??= makersOf()).keys()) {
    const design = designNamed(id)!;
    if (isParkedDesignId(design.id)) continue;
    if (!includeImagined && design.imagined) continue;
    if (!includeHidden && !design.playerVisible) continue;
    out.push(design);
  }
  return out;
}
