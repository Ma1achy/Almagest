import { BoundedMap } from '../../../core/memory/cache';
import { byName, childOf, draw } from '../../../core/random/chain';
import type { Moment } from '../../../universe/time/clock';
import type { BarrierGraph, RegionInfo } from './habitat/barriers';
import { earthFloraBases, earthFungiBases } from './bases/flora';
import { imaginedBases } from './bases/imagined';
import { earthLandFaunaBases } from './bases/land-fauna';
import { earthMicrobeBases } from './bases/microbes';
import { earthSeaBases } from './bases/sea';
import type { ConditionsDoor } from './habitat/conditions';
import { branchGrown, mediaDrawn } from './grown';
import { alike, type MediaUse } from './habitat/media';
import { homeRealm, reachability } from './habitat/niche';
import { varySpecies, type LifeStage, type Role, type SpeciesOrigin, type SpeciesRecord } from './record';
import { earthLikeness, lifeStageAt, spanStart, worldAgeAt, type EraTimeline, type LifeWorld } from './habitat/world';

export interface CladeNode {
  readonly id: string;
  readonly name: string;
  readonly parentId: string | null;
  readonly role: Role;
  readonly divergedGyr: number;
  readonly origin: SpeciesOrigin;
}

export interface RegionKind { readonly species: SpeciesRecord; readonly reachScore: number; readonly reason: string }

export interface EraList {
  readonly ageGyr: number;
  readonly stage: LifeStage;
  readonly stageWhy: string;
  readonly timeline: EraTimeline;
  readonly earthSimilarity: number;
  readonly clades: readonly CladeNode[];
  readonly listed: readonly SpeciesRecord[];
  ofRegion(region: RegionInfo): readonly RegionKind[];
  find(id: string): SpeciesRecord | undefined;
}

const ERA_ORDER: Readonly<Record<LifeStage, number>> = { lifeless: 0, slime: 1, reef: 2, forest: 3, complex: 4 };
const SYLLABLES_A = ['al', 'ber', 'cor', 'dar', 'el', 'fen', 'gal', 'hal', 'ir', 'kel', 'lor', 'mar', 'nor', 'or', 'pel', 'ran', 'sel', 'tar', 'ul', 'ver'] as const;
const SYLLABLES_B = ['an', 'en', 'il', 'on', 'ur', 'is', 'os', 'ar', 'em', 'et', 'in', 'ol'] as const;
const ROLE_NOUNS: Readonly<Record<Role, readonly string[]>> = {
  producer: ['frond', 'crown', 'spire', 'cane', 'mat', 'reed', 'moss', 'bough'],
  eater: ['grazer', 'browser', 'sifter', 'nibbler', 'strider', 'glider'],
  hunter: ['stalker', 'chaser', 'lurker', 'snapper', 'reaper', 'dart'],
  decomposer: ['cap', 'shelf', 'sponge', 'weft', 'crust'],
};

function generatedName(seed: number, role: Role, prefix?: string): string {
  const pick = <T>(from: readonly T[], use: string) => from[Math.floor(draw(seed, use) * from.length)]!;
  const name = `${pick(SYLLABLES_A, 'name.a')}${pick(SYLLABLES_B, 'name.b')} ${pick(ROLE_NOUNS[role], 'name.noun')}`;
  return prefix ? `${prefix} ${name}` : name;
}

interface Branch { readonly key: string; readonly role: Role; readonly minEra: LifeStage; readonly size: number; readonly mixed?: true }
const LAND_BRANCHES: readonly Branch[] = [
  { key: 'tall', role: 'producer', minEra: 'forest', size: 0.72 }, { key: 'low', role: 'producer', minEra: 'forest', size: 0.25 },
  { key: 'rot', role: 'decomposer', minEra: 'forest', size: 0.35 }, { key: 'small-grazer', role: 'eater', minEra: 'forest', size: 0.05 },
  { key: 'grazer', role: 'eater', minEra: 'complex', size: 0.45 }, { key: 'browser', role: 'eater', minEra: 'complex', size: 0.78 },
  { key: 'small-chaser', role: 'hunter', minEra: 'forest', size: 0.2 }, { key: 'chaser', role: 'hunter', minEra: 'complex', size: 0.68 },
  ...(['first', 'second', 'third', 'fourth', 'fifth', 'sixth'] as const).map(
    (key, i): Branch => ({ key: `mixed-${key}`, role: i % 2 ? 'hunter' : 'eater', minEra: i < 2 ? 'forest' : 'complex', size: -1, mixed: true }),
  ),
];
const SEA_BRANCHES: readonly Branch[] = [
  { key: 'weed', role: 'producer', minEra: 'reef', size: 0.4 }, { key: 'small-sifter', role: 'eater', minEra: 'reef', size: 0.1 }, { key: 'sifter', role: 'eater', minEra: 'reef', size: 0.45 },
  { key: 'snapper', role: 'hunter', minEra: 'reef', size: 0.55 }, { key: 'great-hunter', role: 'hunter', minEra: 'reef', size: 0.8 },
];
const CLADES: Readonly<Record<'land' | 'sea', Readonly<Record<Role, string>>>> = {
  land: { producer: 'clade:phototroph:vascular', decomposer: 'clade:decomposer:fungi', eater: 'clade:motile:land', hunter: 'clade:motile:land' },
  sea: { producer: 'clade:sea:algae', decomposer: 'clade:decomposer:microbe', eater: 'clade:sea:swimmer', hunter: 'clade:sea:hunter' },
};
const ON_LAND: MediaUse = alike({ land: 1 }), IN_SEA: MediaUse = alike({ water: 1 });

function homeFor(species: SpeciesRecord, regions: readonly RegionInfo[]): RegionInfo | undefined {
  const waits = (region: RegionInfo) => -Math.log(1 - draw(byName(species.seed, 'community', region.address), 'home.region')) / region.areaShare;
  return regions.reduce<RegionInfo | undefined>((best, region) => !best || waits(region) < waits(best) ? region : best, undefined);
}

function cladesOf(stage: LifeStage, timeline: EraTimeline): CladeNode[] {
  const clades: CladeNode[] = [
    { id: 'clade:luca', name: 'First Cells', parentId: null, role: 'producer', divergedGyr: timeline.genesisGyr, origin: 'ordinary' },
    { id: 'clade:phototroph:mat', name: 'Photosynthetic Mats', parentId: 'clade:luca', role: 'producer', divergedGyr: timeline.genesisGyr + 0.08, origin: 'ordinary' },
    { id: 'clade:chemotroph:vent', name: 'Vent Chemotrophs', parentId: 'clade:luca', role: 'producer', divergedGyr: timeline.genesisGyr + 0.04, origin: 'ordinary' },
    { id: 'clade:decomposer:microbe', name: 'Decay Microbes', parentId: 'clade:luca', role: 'decomposer', divergedGyr: timeline.genesisGyr + 0.12, origin: 'ordinary' },
  ];

  const rank = ERA_ORDER[stage];
  if (rank >= ERA_ORDER.reef) {
    clades.push(
      { id: 'clade:sea:algae', name: 'Seaweeds', parentId: 'clade:phototroph:mat', role: 'producer', divergedGyr: timeline.reefGyr, origin: 'ordinary' },
      { id: 'clade:sea:plankton', name: 'Plankton', parentId: 'clade:phototroph:mat', role: 'producer', divergedGyr: timeline.genesisGyr + 0.4, origin: 'ordinary' },
      { id: 'clade:sea:coral', name: 'Reef Builders', parentId: 'clade:sea:plankton', role: 'producer', divergedGyr: timeline.reefGyr + 0.1, origin: 'ordinary' },
      { id: 'clade:motile:sea', name: 'Sea Motiles', parentId: 'clade:luca', role: 'eater', divergedGyr: timeline.reefGyr + 0.05, origin: 'ordinary' },
      { id: 'clade:sea:swimmer', name: 'Swimmers', parentId: 'clade:motile:sea', role: 'eater', divergedGyr: timeline.reefGyr + 0.15, origin: 'ordinary' },
      { id: 'clade:sea:hunter', name: 'Sea Hunters', parentId: 'clade:motile:sea', role: 'hunter', divergedGyr: timeline.reefGyr + 0.22, origin: 'ordinary' },
    );
  }
  if (rank >= ERA_ORDER.forest) {
    clades.push(
      { id: 'clade:phototroph:vascular', name: 'Land Plants', parentId: 'clade:phototroph:mat', role: 'producer', divergedGyr: timeline.forestGyr, origin: 'ordinary' },
      { id: 'clade:flora:moss', name: 'Mosses', parentId: 'clade:phototroph:vascular', role: 'producer', divergedGyr: timeline.reefGyr + 0.4, origin: 'ordinary' },
      { id: 'clade:flora:fern', name: 'Ferns', parentId: 'clade:phototroph:vascular', role: 'producer', divergedGyr: timeline.forestGyr, origin: 'ordinary' },
      { id: 'clade:flora:conifer', name: 'Conifers', parentId: 'clade:phototroph:vascular', role: 'producer', divergedGyr: timeline.forestGyr + 0.05, origin: 'ordinary' },
      { id: 'clade:flora:broadleaf', name: 'Broadleaf Trees', parentId: 'clade:phototroph:vascular', role: 'producer', divergedGyr: timeline.forestGyr + 0.2, origin: 'ordinary' },
      { id: 'clade:flora:shrub', name: 'Shrubs', parentId: 'clade:phototroph:vascular', role: 'producer', divergedGyr: timeline.forestGyr + 0.18, origin: 'ordinary' },
      { id: 'clade:flora:herb', name: 'Grasses and Herbs', parentId: 'clade:phototroph:vascular', role: 'producer', divergedGyr: timeline.forestGyr + 0.22, origin: 'ordinary' },
      { id: 'clade:decomposer:fungi', name: 'Fungi', parentId: 'clade:decomposer:microbe', role: 'decomposer', divergedGyr: timeline.forestGyr - 0.05, origin: 'ordinary' },
      { id: 'clade:motile:land', name: 'Land Animals', parentId: 'clade:motile:sea', role: 'eater', divergedGyr: timeline.forestGyr + 0.08, origin: 'ordinary' },
      { id: 'clade:fauna:arthropod', name: 'Land Arthropods', parentId: 'clade:motile:land', role: 'eater', divergedGyr: timeline.forestGyr + 0.08, origin: 'ordinary' },
      { id: 'clade:fauna:arachnid', name: 'Land Arachnids', parentId: 'clade:motile:land', role: 'hunter', divergedGyr: timeline.forestGyr + 0.1, origin: 'ordinary' },
      { id: 'clade:fauna:amphibian', name: 'Amphibians', parentId: 'clade:motile:land', role: 'hunter', divergedGyr: timeline.forestGyr + 0.14, origin: 'ordinary' },
      { id: 'clade:fauna:reptile', name: 'Reptiles', parentId: 'clade:motile:land', role: 'hunter', divergedGyr: timeline.forestGyr + 0.2, origin: 'ordinary' },
      { id: 'clade:fauna:dinosaur', name: 'Great Reptiles', parentId: 'clade:fauna:reptile', role: 'eater', divergedGyr: timeline.forestGyr + 0.3, origin: 'ordinary' },
    );
  }
  if (rank >= ERA_ORDER.complex) {
    clades.push(
      { id: 'clade:fauna:grazer', name: 'Plains Grazers', parentId: 'clade:motile:land', role: 'eater', divergedGyr: timeline.complexGyr, origin: 'ordinary' },
      { id: 'clade:fauna:browser', name: 'Woodland Browsers', parentId: 'clade:motile:land', role: 'eater', divergedGyr: timeline.complexGyr, origin: 'ordinary' },
      { id: 'clade:fauna:small-grazer', name: 'Cold Grazers', parentId: 'clade:motile:land', role: 'eater', divergedGyr: timeline.complexGyr + 0.02, origin: 'ordinary' },
      { id: 'clade:fauna:carnivore', name: 'Pack and Stalking Hunters', parentId: 'clade:motile:land', role: 'hunter', divergedGyr: timeline.complexGyr + 0.04, origin: 'ordinary' },
    );
  }

  return clades;
}

const existsAt = (species: SpeciesRecord, ageGyr: number): boolean =>
  species.divergedGyr <= ageGyr && (species.extinctGyr === null || ageGyr <= species.extinctGyr);

function listedAt(world: LifeWorld, barriers: BarrierGraph, stage: LifeStage, ageGyr: number): SpeciesRecord[] {
  const imagined = world.imagined > 0, similar = earthLikeness(world), earthOn = world.earthLike ?? (!imagined || similar > 0.35), rank = ERA_ORDER[stage];
  const alive = (sp: SpeciesRecord) => ERA_ORDER[sp.minEra] <= rank && existsAt(sp, ageGyr);
  const settled = (sp: SpeciesRecord): SpeciesRecord[] => {
    const home = homeFor(sp, homeRealm(sp) === 'wet' ? barriers.seaRegions : barriers.landRegions);
    return home ? [{ ...sp, regionHome: home.id }] : [];
  };
  const mats = earthMicrobeBases(world.worldSeed, world.starTempK);
  const earth = earthOn
    ? [
        ...mats,
        ...earthSeaBases(world.worldSeed, world.starTempK),
        ...earthFloraBases(world.worldSeed, world.starTempK),
        ...earthFungiBases(world.worldSeed),
        ...earthLandFaunaBases(world.worldSeed, world.gravityMS2),
      ]
    : mats;
  const known = earth.filter(alive).map((base): SpeciesRecord => {
    if (!earthOn) return { ...base, origin: 'ordinary' };
    if (similar >= 0.85 || base.minEra === 'slime') return base;
    const seed = childOf(base.seed, 'species', 7);
    return varySpecies(base, seed, generatedName(seed, base.role, base.name.split(' ')[0]), {
      id: `life:${world.worldSeed}:changed:${base.id}`, origin: 'earth-changed', tempShiftC: (world.meanWarmthK - 288) * 0.55, gravityMS2: world.gravityMS2,
      cause: `An Earth line under ${world.gravityMS2.toFixed(1)} m/s2 and ${(world.meanWarmthK - 273.15).toFixed(1)} C`,
    });
  });
  const strange = imagined && world.imaginedLand
    ? imaginedBases(world.worldSeed, world.gravityMS2, world.pressurePa, world.starTempK, world.imaginedLand)
      .filter(sp => alive(sp) && draw(sp.seed, 'imagined.present') < world.imagined)
    : [];
  return [...known, ...strange].flatMap(settled).sort((a, b) => a.id < b.id ? -1 : 1);
}

// source: PRIOR, the regional radiation spans the first 200 million years of each new habitat.
export const RADIATION_GYR = 0.2;

function nativesOf(world: LifeWorld, barriers: BarrierGraph, conditions: ConditionsDoor, stage: LifeStage, timeline: EraTimeline, region: RegionInfo): SpeciesRecord[] {
  const place = !region.isSea && conditions.dryAt ? conditions.dryAt(region.centerDir, PRESENT) : conditions.at(region.centerDir, PRESENT);
  const home = place.ok ? region.isSea ? place.value.wet : place.value.dry : undefined;
  if (!home) return [];
  const regionSeed = byName(world.worldSeed, 'community', region.address), clades = CLADES[region.isSea ? 'sea' : 'land'], coast = barriers.byTheSea(region.id);
  return (region.isSea ? SEA_BRANCHES : LAND_BRANCHES).filter(b => ERA_ORDER[b.minEra] <= ERA_ORDER[stage]).map(({ key, role, minEra, size, mixed }) => {
    const seed = byName(regionSeed, 'species', key);
    return branchGrown(world, seed, {
      id: `life:${world.worldSeed}:${region.address}:${key}`, name: generatedName(seed, role), cladeId: clades[role], parentId: clades[role], role,
      media: mixed ? mediaDrawn(seed, home, coast) : region.isSea ? IN_SEA : ON_LAND, origin: world.imagined > 0 ? 'imagined' : 'ordinary', minEra,
      divergedGyr: (region.isSea ? timeline.reefGyr : minEra === 'complex' ? timeline.complexGyr : timeline.forestGyr) + RADIATION_GYR * draw(seed, 'branch.since'),
      regionHome: region.id, home, warmerC: 8 * (draw(seed, 'branch.warmer') - 0.5), sizeClass: size < 0 ? draw(seed, 'branch.size') : clamp01(size + 0.2 * (draw(seed, 'branch.size') - 0.5)),
    });
  });
}
const clamp01 = (x: number) => Math.min(1, Math.max(0, x));

// source: PRIOR, half of the great lines of plants and animals stood on every land before the lands parted
const OLD_LINES = 0.5, SMALL_LAND = 0.001;
const PRESENT: Moment = 0n;
interface Tables { readonly listed: readonly SpeciesRecord[]; readonly natives: Map<number, SpeciesRecord[]>; readonly regions: Map<number, readonly RegionKind[]> }

export function kindsListedByEra(world: LifeWorld, barriers: BarrierGraph, conditions: ConditionsDoor): (date: Moment) => EraList {
  const kept = new BoundedMap<string, Tables>(6), earthSimilarity = earthLikeness(world);
  let last: { readonly since: Moment; readonly list: EraList } | undefined;
  const listAt = (ageGyr: number): EraList => {
    const { stage, timeline, why: stageWhy } = lifeStageAt(world, ageGyr);
    const listed = stage === 'lifeless' ? [] : listedAt(world, barriers, stage, ageGyr), key = `${stage} ${listed.map(sp => sp.id).join()}`;
    const tables = kept.getOrMake(key, () => ({ listed, natives: new Map<number, SpeciesRecord[]>(), regions: new Map<number, readonly RegionKind[]>() }));
    const nativesHere = (region: RegionInfo): SpeciesRecord[] => {
      if (stage === 'lifeless') return [];
      const had = tables.natives.get(region.id) ?? nativesOf(world, barriers, conditions, stage, timeline, region);
      tables.natives.set(region.id, had);
      return had;
    };
    const reached = (region: RegionInfo): readonly RegionKind[] => {
      const had = tables.regions.get(region.id);
      if (had) return had;
      const listedIds = new Set(tables.listed.map(sp => sp.id)), all = [...tables.listed, ...(region.isSea ? barriers.seaRegions : barriers.landRegions).flatMap(nativesHere)];
      const made = all.flatMap(species => {
        if ((homeRealm(species) === 'wet') !== region.isSea) return [];
        const { reaches, score, reason } = reachability(species, region, barriers, world.worldSeed);
        if (reaches) return [{ species, reachScore: score, reason }];
        const oldLine = listedIds.has(species.id)
          && region.areaShare > SMALL_LAND
          && draw(byName(species.seed, 'community', region.address), 'line.old') < OLD_LINES;
        return oldLine ? [{ species, reachScore: 0.6, reason: 'Its line is older than what parts these lands' }] : [];
      });
      tables.regions.set(region.id, made);
      return made;
    };
    return {
      ageGyr, stage, stageWhy, timeline, earthSimilarity, listed: tables.listed, clades: stage === 'lifeless' ? [] : cladesOf(stage, timeline).filter(clade => clade.divergedGyr <= ageGyr),
      ofRegion: region => reached(region).filter(kind => existsAt(kind.species, ageGyr)),
      find: id => tables.listed.find(sp => sp.id === id) ?? barriers.regions.filter(r => id.includes(`:${r.address}:`)).flatMap(nativesHere).find(sp => sp.id === id && existsAt(sp, ageGyr)),
    };
  };
  return date => {
    const since = spanStart(date);
    if (last?.since !== since) last = { since, list: listAt(worldAgeAt(world.ageGyr, since)) };
    return last.list;
  };
}
