import { gasConstantJMolK } from '../../../../core/physics/constants';
import { byName } from '../../../../core/random/chain';
import { failed, succeeded, type Result } from '../../../../core/result';
import { pow } from '../../../../core/math/det';
import { invent as inventTree } from '../../flora/growth/species/invent';
import { getBaseBodyDesign, isParkedDesignId, type BaseBodyDesign } from '../growth/bases';
import { adaptTreeSpeciesBase } from '../growth/bases/tree';
import { inWhole, makeProceduralCreatureBase } from '../growth/grown-base';
import { resolveWorldLimits } from '../growth/limits';
import { lifespanFromGenerationYr } from '../growth/web-species';
import type {
  AnySpeciesInput,
  BodyBuildFault,
  BodyKind,
  BuilderKind,
  HomeKind,
  PartRecord,
  SpeciesRecord,
  WorldLimitsInput,
} from '../growth/types';
import type { Habits, Shares } from '../media';

export function isFullSpeciesRecord(input: AnySpeciesInput): input is SpeciesRecord {
  return 'needs' in input && 'body' in input && typeof input.body === 'object' && 'massKg' in input.body;
}

export interface NormalizedSpecies {
  readonly id: string;
  readonly seed: number;
  readonly baseId?: string;
  readonly kind: BodyKind;
  readonly media?: Partial<Shares>;
  readonly habits?: Habits;
  readonly design?: BaseBodyDesign;
  readonly trophic: SpeciesRecord['trophic'];
  readonly massKg: number;
  readonly heightM: number;
  readonly lengthM: number;
  readonly canopyRadiusM: number;
  readonly lifespanYr: number;
  readonly partNames: readonly string[];
  readonly partRecords: readonly PartRecord[];
  readonly world: WorldLimitsInput;
  readonly builderKind?: BuilderKind;
  readonly homeKind?: HomeKind;
  readonly playerVisible: boolean;
  readonly strictLimits: boolean;
  readonly preserveOriginalExact: boolean;
}

export const IMAGINED_HOMES = new Set<HomeKind>(['giants-air', 'rock-world', 'other-chemistry', 'wild-seas', 'wind-fed']);

export function normalizeSpecies(input: AnySpeciesInput): NormalizedSpecies {
  if (isFullSpeciesRecord(input)) {
    const mid = (lo: number, hi: number, fallback: number) => (Number.isFinite(lo) && Number.isFinite(hi) ? 0.5 * (lo + hi) : fallback);
    const kind: BodyKind = input.homeKind === 'rock-world' || input.kingdom === 'mineral'
      ? 'lith'
      : input.builderKind
        ? 'builder'
        : input.kingdom === 'plant' || input.kingdom === 'fungus'
          ? 'plant'
          : 'animal';
    const tempC = mid(input.needs.warmthC.optLo, input.needs.warmthC.optHi, 15);
    const pressurePa = mid(input.needs.pressurePa.optLo, input.needs.pressurePa.optHi, 101325);
    const gravityMS2 = mid(input.needs.gravityMS2.optLo, input.needs.gravityMS2.optHi, 9.81);
    const oxygenShare = mid(input.needs.oxygenShare.optLo, input.needs.oxygenShare.optHi, 0.2095);
    const lightShare = mid(input.needs.lightShare.optLo, input.needs.lightShare.optHi, 0.7);
    const medium: WorldLimitsInput['medium'] = kind === 'lith' ? 'stone' : inWhole(input.media).water > 0.99 ? 'water' : 'air';
    const airDensityKgM3 = medium === 'water'
      ? 1025
      : Math.max(0.01, (pressurePa * 0.029) / (gasConstantJMolK * Math.max(80, tempC + 273.15)));

    return {
      id: input.id,
      seed: input.seed,
      baseId: input.base,
      kind,
      media: input.media,
      trophic: input.trophic,
      massKg: input.body.massKg.value,
      heightM: input.body.heightM.value,
      lengthM: input.body.lengthM.value > 0 ? input.body.lengthM.value : input.body.heightM.value * 1.3,
      canopyRadiusM: input.body.canopyRadiusM.value > 0 ? input.body.canopyRadiusM.value : input.body.heightM.value * 0.4,
      lifespanYr: lifespanFromGenerationYr(input.body.generationYr.value),
      partNames: input.parts.map(p => p.name.toLowerCase()),
      partRecords: input.parts,
      world: resolveWorldLimits({
        gravityMS2,
        pressurePa,
        airDensityKgM3,
        oxygenShare,
        temperatureK: tempC + 273.15,
        lightFluxWM2: lightShare * 680,
        depthM: mid(input.needs.depthM.optLo, input.needs.depthM.optHi, 0),
        medium,
        imaginedLife: true,
      }),
      ...(input.builderKind ? { builderKind: input.builderKind } : {}),
      ...(input.homeKind ? { homeKind: input.homeKind } : {}),
      playerVisible: input.playerVisible ?? (input.homeKind !== 'rock-world' && input.kingdom !== 'mineral'),
      strictLimits: false,
      preserveOriginalExact: false,
    };
  }

  const partNames: string[] = [];
  const partRecords: PartRecord[] = [];
  for (const p of input.parts ?? []) {
    if (typeof p === 'string') partNames.push(p.toLowerCase());
    else {
      partNames.push(p.name.toLowerCase());
      partRecords.push(p);
    }
  }
  const world = resolveWorldLimits({
    ...input.world,
    imaginedLife: input.world?.imaginedLife ?? true,
  });
  const kind: BodyKind = input.kind ?? (input.homeKind === 'rock-world' ? 'lith' : input.builderKind ? 'builder' : 'animal');
  return {
    id: input.id,
    seed: input.seed,
    ...(input.baseId ? { baseId: input.baseId } : {}),
    kind,
    ...(input.media ? { media: input.media } : {}),
    ...(input.habits ? { habits: input.habits } : {}),
    ...(input.design ? { design: input.design } : {}),
    trophic: input.trophic ?? (kind === 'plant' ? 'autotroph' : 'herbivore'),
    massKg: input.massKg,
    heightM: input.heightM,
    lengthM: input.lengthM ?? input.heightM * 1.35,
    canopyRadiusM: input.canopyRadiusM ?? input.heightM * 0.42,
    lifespanYr: input.lifespanYr ?? Math.max(1, 2.8 * pow(Math.max(0.05, input.massKg), 0.25)),
    partNames,
    partRecords,
    world,
    ...(input.builderKind ? { builderKind: input.builderKind } : {}),
    ...(input.homeKind ? { homeKind: input.homeKind } : {}),
    playerVisible: input.playerVisible ?? (kind !== 'lith' && input.homeKind !== 'rock-world'),
    strictLimits: input.strictLimits ?? false,
    preserveOriginalExact: input.preserveOriginalExact ?? false,
  };
}

export function resolveBaseForSpecies(norm: NormalizedSpecies): Result<BaseBodyDesign, BodyBuildFault> {
  if (isParkedDesignId(norm.id) || (norm.baseId && isParkedDesignId(norm.baseId))) {
    return failed({
      kind: 'parked-design',
      designId: norm.baseId && isParkedDesignId(norm.baseId) ? norm.baseId : norm.id,
      reason: 'birds and deer are parked and excluded',
    });
  }

  if (norm.design) return succeeded(norm.design);
  const candidateId = norm.baseId ?? norm.id;
  const existing = getBaseBodyDesign(candidateId);
  if (existing.ok) return existing;
  if (existing.error.kind === 'parked-design') return existing;

  if (norm.kind === 'plant') {
    const treeSp = inventTree(
      norm.id,
      {
        T: norm.world.temperatureK - 273.15,
        wet: Math.min(1, Math.max(0.08, norm.world.waterShare ?? 0.55)),
        g: norm.world.gravityMS2 / 9.81,
        air: norm.world.airDensityKgM3 / 1.225,
        star: norm.world.starTempK,
        wind: Math.min(1, (norm.world.windSpeedMS ?? 3) / 24),
      },
      norm.seed || byName(0x504c4e54, 'species', norm.id),
    );
    return succeeded(adaptTreeSpeciesBase(norm.id, { ...treeSp, H: norm.heightM, R: norm.canopyRadiusM }, true));
  }

  if (norm.kind === 'lith') {
    return getBaseBodyDesign(`lith-${norm.id}`);
  }

  const legCount = norm.partRecords.find(p => p.kind === 'leg' || p.name.includes('leg'))?.quantities.count?.value;
  const media = norm.media ?? (norm.world.medium === 'water' ? { water: 1 } : { land: 1 });
  return succeeded(makeProceduralCreatureBase(norm.id, norm.seed || byName(0x424f4459, 'species', norm.id), {
    massKg: norm.massKg,
    heightM: norm.heightM,
    lengthM: norm.lengthM,
    media,
    trophic: norm.trophic,
    ...(legCount !== undefined ? { legPairs: Math.max(0, Math.round(legCount / 2)) } : {}),
    shown: {
      ...(norm.builderKind ? { builderKind: norm.builderKind } : {}),
      ...(norm.homeKind ? { homeKind: norm.homeKind } : {}),
      playerVisible: norm.playerVisible,
    },
  }));
}
