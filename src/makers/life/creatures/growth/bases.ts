import { byName, draw } from '../../../../core/random/chain';
import { failed, succeeded, type Result } from '../../../../core/result';
import { KINDS as ALOFT_KINDS } from '../../fauna/aloft/kinds';
import { DESIGNS } from '../../fauna/plans/bodies';
import { BUSHES, SPECIES as FLORA_SPECIES } from '../../flora/growth/species';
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

const baseCache = new Map<string, BaseBodyDesign>();

function populateStaticBases(): void {
  if (baseCache.size > 0) return;

  for (const id of Object.keys(DESIGNS)) {
    if (isParkedDesignId(id)) continue;
    baseCache.set(id, designOfPlan(id, DESIGNS[id]!));
  }

  for (const design of castBodies()) baseCache.set(design.id, design);

  for (const [id, sp] of Object.entries(FLORA_SPECIES)) {
    if (isParkedDesignId(id)) continue;
    const imagined = id.startsWith('dusk-') || id.startsWith('heavy-');
    baseCache.set(id, adaptTreeSpeciesBase(id, sp, imagined));
  }

  for (const [id, sp] of Object.entries(BUSHES)) {
    if (isParkedDesignId(id)) continue;
    baseCache.set(id, adaptTreeSpeciesBase(id, sp, false));
  }

  for (const reef of REEF_SPECIES_BASES) {
    baseCache.set(reef.id, adaptReefSpeciesBase(reef));
  }

  for (const name of Object.keys(ALOFT_KINDS)) {
    baseCache.set(`aloft-${name}`, adaptAloftKindBase(name));
  }

  const windLogics: readonly WindBodyLogic[] = ['reed-organ', 'ripple-lattice', 'cilia-mat', 'whorl-crown', 'gorge-span', 'bellows-bladder'];
  for (const logic of windLogics) {
    baseCache.set(`wind-${logic}`, makeWindLifeBase(logic, byName(0x57494e44, 'species', logic)));
  }

  baseCache.set('nest-mound', {
    ...makeWindLifeBase('whorl-crown', 0x4e455354),
    id: 'nest-mound',
    sourceKind: 'other-chemistry',
    kind: 'builder',
    trophic: 'detritivore',
    builderKind: 'nest',
    imagined: false,
    coatWord: 'bark',
    mouthKind: 'none',
  });
}

export function getBaseBodyDesign(baseId: string): Result<BaseBodyDesign, BodyBuildFault> {
  if (isParkedDesignId(baseId)) {
    return failed({ kind: 'parked-design', designId: baseId, reason: 'birds and deer are parked and excluded' });
  }
  populateStaticBases();
  const cached = baseCache.get(baseId);
  if (cached) return succeeded(cached);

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
  populateStaticBases();
  const includeImagined = options.includeImagined ?? true;
  const includeHidden = options.includeInternalHidden ?? false;
  const out: BaseBodyDesign[] = [];
  for (const design of baseCache.values()) {
    if (isParkedDesignId(design.id)) continue;
    if (!includeImagined && design.imagined) continue;
    if (!includeHidden && !design.playerVisible) continue;
    out.push(design);
  }
  return out;
}
