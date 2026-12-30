import { byName } from '../../../../core/random/chain';
import { branchGrown, mediaDrawn } from '../grown';
import { alike } from '../habitat/media';
import type { Role, SpeciesRecord } from '../record';
import type { LifeWorld } from '../habitat/world';
import { faceOfProvince } from './food';
import type { Atlas } from './planet/places';
import type { LineageWorld } from './planet/setting';
import { traitsAt } from './traits';
import { GUILDS, STEP_GYR, type Branch, type Guild, type Occupancy } from './tree';

const ROLE: Readonly<Record<Guild, Role>> = { mat: 'producer', weed: 'producer', sifter: 'eater', snapper: 'hunter', plant: 'producer', rot: 'decomposer', grazer: 'eater', hunter: 'hunter' };
const WORD: Readonly<Record<Guild, string>> = { mat: 'mat', weed: 'weed', sifter: 'sifter', snapper: 'snapper', plant: 'frond', rot: 'crust', grazer: 'grazer', hunter: 'stalker' };

function lifeWorldOf(world: LineageWorld, occupied: Occupancy): LifeWorld {
  return {
    worldSeed: world.seed, address: 'lineage', radiusM: world.radiusM, gravityMS2: world.gravityMS2, pressurePa: world.pressurePa, meanWarmthK: occupied.climate.meanK,
    liquidSea: occupied.climate.seaShare > 0, starTempK: world.starTempK, dayS: 86400, yearS: 31557600, tidallyLocked: false, ageGyr: world.ageGyr, oxygenShare: world.oxygenShare, imagined: 0,
  };
}

export function recordOfBranch(world: LineageWorld, atlas: Atlas, occupied: Occupancy, branch: Branch): SpeciesRecord {
  const ageGyr = occupied.climate.ageGyr, traits = traitsAt(world, atlas, occupied.branches, branch.id, ageGyr);
  const home = faceOfProvince(world, atlas, branch.home, occupied.climate), life = lifeWorldOf(world, occupied);
  const sea = atlas.provinces[branch.home]!.sea, seed = byName(world.seed, 'species', branch.id);
  const name = `${WORD[branch.guild]} ${(seed >>> 0).toString(36).slice(0, 4)}`;
  const record = GUILDS.find(g => g.guild === branch.guild)!;
  return branchGrown(life, seed, {
    id: `tree:${world.seed}:${branch.id}`, name, cladeId: `clade:tree:${branch.guild}`, parentId: branch.parent ? `tree:${world.seed}:${branch.parent}` : 'clade:luca',
    role: ROLE[branch.guild], media: sea ? alike({ water: 1 }) : mediaDrawn(seed, { ...home, wetness: 1 - traits.dryness }, false),
    origin: 'ordinary', minEra: record.from, divergedGyr: branch.bornStep * STEP_GYR, regionHome: branch.home,
    home, warmerC: traits.warmthC - home.meanWarmthC, sizeClass: traits.sizeClass,
  });
}
