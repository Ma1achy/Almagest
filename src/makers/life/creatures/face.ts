import { failed, succeeded, type Result } from '../../../core/result';
import { pow } from '../../../core/math/det';
import type { Moment } from '../../../universe/time/clock';
import type { Skeleton } from '../../shared/skeleton/index';
import { buildExactAnatomyOriginalGraph } from './make/exact-anatomy';
import { buildFleshAndJoints } from './make/flesh';
import { buildSkeletonLevels, materialForBody, standInRows, type RawJointEntry } from './make/graph';
import { IMAGINED_HOMES, isFullSpeciesRecord, normalizeSpecies, resolveBaseForSpecies } from './make/normalize';
import { buildOrgans } from './make/organs';
import { buildPartsGraph } from './make/parts-graph';
import { limbSums } from './cast/limb-sums';
import { inWhole } from './growth/grown-base';
import { REFERENCE_ADULT_INDIVIDUAL, evaluateIndividual, type EvaluatedIndividual } from './growth/individual';
import { checkWorldLimits, mostFlierKg, resolveWorldLimits } from './growth/limits';
import type {
  AnySpeciesInput,
  BodyBuildFault,
  BodyKind,
  BoneSegment,
  ChainRecord,
  FootOrgan,
  GrownBody,
  IndividualSpec,
  Vec3,
} from './growth/types';
import { livingOf, MEDIA } from './media';

export function bodyOf(
  speciesInput: AnySpeciesInput,
  individualInput: IndividualSpec = REFERENCE_ADULT_INDIVIDUAL,
  moment: Moment = 0n,
): Result<GrownBody, BodyBuildFault> {
  const asked = normalizeSpecies(speciesInput);

  if (asked.homeKind && IMAGINED_HOMES.has(asked.homeKind) && asked.world.imaginedLife === false) {
    return failed({
      kind: 'imagined-life-disabled',
      speciesId: asked.id,
      homeKind: asked.homeKind,
      reason: 'imagined life is switched off on this world',
    });
  }

  const baseRes = resolveBaseForSpecies(asked);
  if (!baseRes.ok) return failed(baseRes.error);
  const base = baseRes.value;
  const norm = base.home && !isFullSpeciesRecord(speciesInput) && !speciesInput.world
    ? { ...asked, world: resolveWorldLimits(base.home) }
    : asked;

  const kind: BodyKind = norm.kind;
  const preserveExact = norm.preserveOriginalExact && !!base.anatomyPlan;
  const baseScaleToSpecies = pow(Math.max(1e-4, norm.massKg / Math.max(1e-4, base.referenceMassKg)), 1 / 3);
  const rawLimbPart = base.parts.find(p => p.role === 'leg' || p.role === 'stem') ?? base.parts[0]!;
  const rawLimbRadiusM = Math.max(0.002, (rawLimbPart.segments[0]?.radiusM ?? 0.025) * baseScaleToSpecies);
  const rawLimbLenM = Math.max(0.02, rawLimbPart.segments.reduce((s, x) => s + x.lengthM, 0) * baseScaleToSpecies);
  const raw = limbSums(base, norm.heightM / Math.max(0.04, base.referenceHeightM), norm.massKg);
  const legCount = raw.legs;
  const wings = base.parts.find(p => p.role === 'wing');
  const rawWingAreaM2 = raw.wingM2;
  const rawWingSpanM = wings
    ? 2 * wings.segments.reduce((sum, x) => sum + x.lengthM, 0) * norm.heightM / Math.max(0.04, base.referenceHeightM)
    : 0;
  const wanted = norm.media && inWhole(norm.media);
  const onlyWater = norm.world.medium === 'water';

  const checkedRes = checkWorldLimits(
    {
      speciesId: norm.id,
      kind,
      flies: rawWingAreaM2 > 0 && !onlyWater,
      onlyFlies: wanted ? wanted.air >= 0.5 : !legCount,
      gas: raw.gas,
      needsOxygen: base.home?.oxygenShare !== 0,
      still: raw.rooted,
      swims: onlyWater || (!legCount && !rawWingAreaM2 && raw.bladeM2 > 0),
      trophic: norm.trophic,
      massKg: preserveExact ? base.referenceMassKg : norm.massKg,
      heightM: preserveExact ? base.referenceHeightM : norm.heightM,
      lengthM: preserveExact ? base.referenceLengthM : norm.lengthM,
      legCount,
      limbRadiusM: rawLimbRadiusM,
      limbLengthM: rawLimbLenM,
      wingSpanM: rawWingSpanM,
      wingAreaM2: rawWingAreaM2,
      floatRadiusM: norm.canopyRadiusM,
      eyeRadiusM: base.eyeRadiusM * baseScaleToSpecies,
      headRadiusM: Math.max(0.015, norm.heightM * 0.11),
      gillShare: norm.world.medium === 'water' ? 0.14 : 0.04,
      coatWord: base.coatWord,
      strictLimits: norm.strictLimits,
    },
    norm.world,
  );
  if (!checkedRes.ok) return failed(checkedRes.error);
  const checked = checkedRes.value;

  const ind: EvaluatedIndividual = evaluateIndividual(base, individualInput, moment, norm.world, norm.lifespanYr, preserveExact);

  const totalMassKg = Math.max(1e-5, checked.massKg * ind.massMultiplier);
  const heightScale = (checked.heightM / Math.max(0.04, base.referenceHeightM)) * ind.linearScale;
  const limbRadiusBoost = Math.max(0.6, checked.limbRadiusM / Math.max(1e-4, rawLimbRadiusM));
  const wingSpanBoost = rawWingSpanM > 0 ? checked.wingSpanM / rawWingSpanM : 1;

  const slithers = !legCount && !raw.paddles && !raw.gas && !raw.rooted;
  const winds = slithers || (!legCount && raw.bladeM2 > 0);
  const sums = limbSums(base, heightScale, totalMassKg);
  const living = livingOf({
    kind,
    massKg: totalMassKg,
    coat: base.coatWord,
    limbs: { ...sums, wingM2: sums.wingM2 * (rawWingAreaM2 ? checked.wingAreaM2 / rawWingAreaM2 : 0) },
    world: norm.world,
    ...(norm.media ? { wants: norm.media } : {}),
    ...(norm.habits ?? base.habits ? { habits: (norm.habits ?? base.habits)! } : {}),
    mostFlierKg: mostFlierKg(norm.world, sums.wingM2) * 1.001,
    ageShare: ind.ageShare,
    seasonPhase: ind.seasonPhase,
  });

  const rawJoints: RawJointEntry[] = [];
  const bones: BoneSegment[] = [];
  const chains: ChainRecord[] = [];
  const feet: FootOrgan[] = [];
  const leavesPts: Vec3[] = [];

  const { headJointId, neckJointId } = preserveExact && base.anatomyPlan
    ? buildExactAnatomyOriginalGraph(base, checked, rawJoints, bones, chains, feet, norm.world)
    : buildPartsGraph(
        {
          base,
          norm,
          kind,
          checked,
          ind,
          totalMassKg,
          heightScale,
          limbRadiusBoost,
          wingSpanBoost,
          legCount,
          rooted: raw.rooted,
          slithers,
          winds,
        },
        rawJoints,
        bones,
        chains,
        feet,
        leavesPts,
      );

  const jointById = new Map<string, RawJointEntry>();
  for (const j of rawJoints) jointById.set(j.id, j);

  if (!preserveExact) {
    let minFootZ = Infinity;
    for (const f of feet) {
      const fj = jointById.get(f.jointId);
      if (fj) minFootZ = Math.min(minFootZ, fj.worldPosM[2] - f.soleRadiusM);
    }
    if (Number.isFinite(minFootZ) && !raw.rooted && Math.abs(minFootZ) > 1e-4) {
      for (const j of rawJoints) {
        j.worldPosM = [j.worldPosM[0], j.worldPosM[1], j.worldPosM[2] - minFootZ];
      }
      for (let bi = 0; bi < bones.length; bi++) {
        const b = bones[bi]!;
        bones[bi] = {
          ...b,
          startM: [b.startM[0], b.startM[1], b.startM[2] - minFootZ],
          endM: [b.endM[0], b.endM[1], b.endM[2] - minFootZ],
        };
      }
    }
    standInRows(chains, jointById);
  }

  const material = materialForBody(base, kind);
  const { flesh, joints, minX, maxX, minY, maxY, minZ, maxZ } = buildFleshAndJoints({
    base,
    kind,
    ind,
    world: norm.world,
    totalMassKg,
    heightScale,
    gas: raw.gas,
    bones,
    leavesPts,
    rawJoints,
    jointById,
  });

  const headEntry = jointById.get(headJointId) ?? rawJoints[0]!;
  const { senses, voice, mouth, coat } = buildOrgans({
    base,
    norm,
    kind,
    preserveExact,
    checked,
    ind,
    totalMassKg,
    heightScale,
    headEntry,
    neckJointId,
  });

  const measuredHeightM = Number.isFinite(maxZ - minZ) ? Math.max(0.04, maxZ - Math.min(0, minZ)) : checked.heightM * ind.linearScale;
  const measuredLengthM = Number.isFinite(maxX - minX) ? Math.max(0.04, maxX - minX) : checked.lengthM * ind.linearScale;
  const measuredWidthM = Number.isFinite(maxY - minY) ? Math.max(0.04, maxY - minY) : measuredLengthM * 0.35;
  const boundingRadiusM = 0.5 * Math.hypot(measuredLengthM, measuredWidthM, measuredHeightM);

  const crownM: Skeleton['crownM'] = kind === 'plant' && ind.foliageShare > 0.05
    ? [Math.max(0.08, base.canopyRadiusM * heightScale * ind.treeCrownNarrowScale), measuredHeightM * 0.24, measuredHeightM]
    : null;
  const axes = buildSkeletonLevels(bones, leavesPts, crownM);

  const rootJoint = joints[0]!;
  const bellyClearanceM = legCount
    ? Math.max(0.01, rootJoint.restOffsetM[2] - rootJoint.radiusM * 1.1)
    : Math.max(0.01, measuredHeightM * 0.15);

  const mediaLine = MEDIA
    .filter(m => living.ways[m].share > 0)
    .map(m => `${m} ${(100 * living.ways[m].share).toFixed(0)} % (${living.ways[m].cause})`)
    .join(', ') || 'none';

  const causes: string[] = [
    `base:${base.id} (${base.sourceKind})`,
    `mass:${totalMassKg.toFixed(3)} kg from ${flesh.length} flesh masses (species ${norm.massKg.toFixed(3)} kg)`,
    `media:${mediaLine}`,
    `age:${ind.ageShare.toFixed(3)} sex:${ind.sex} season:${ind.seasonPhase.toFixed(2)}`,
    ...checked.notes.filter(n => n.action === 'mended').map(n => `${n.law}: ${n.before.toFixed(3)} -> ${n.after.toFixed(3)} ${n.unit} (${n.cause})`),
  ];

  return succeeded({
    id: `${norm.id}:${ind.id}`,
    speciesId: norm.id,
    baseId: base.id,
    individualId: ind.id,
    kind,
    living,
    ...(norm.builderKind || base.builderKind ? { builderKind: (norm.builderKind ?? base.builderKind)! } : {}),
    ...(norm.homeKind || base.homeKind ? { homeKind: (norm.homeKind ?? base.homeKind)! } : {}),
    playerVisible: norm.playerVisible && base.playerVisible && kind !== 'lith',
    ageShare: ind.ageShare,
    speciesMassKg: norm.massKg,
    totalMassKg,
    massScale: totalMassKg / Math.max(1e-9, norm.massKg),
    heightM: measuredHeightM,
    lengthM: measuredLengthM,
    boundingRadiusM,
    material,
    grounded: raw.rooted || (living.ways.land.can && living.feeds !== 'water'),
    trunkHalfLengthM: Math.max(0.02, measuredLengthM * 0.36),
    trunkHalfWidthM: Math.max(0.015, measuredWidthM * 0.32),
    bellyClearanceM,
    spineFlexRad: kind === 'plant' || kind === 'lith' ? 0.04 : 0.24,
    spineSideBendRad: winds ? 0.42 : kind === 'plant' || kind === 'lith' ? 0.04 : 0.18,
    joints,
    chains,
    ranges: {
      massKg: [norm.massKg * 0.02, norm.massKg * 1.35],
      heightM: [norm.heightM * 0.08, norm.heightM * 1.18],
    },
    bones,
    flesh,
    coat,
    senses,
    voice,
    mouth,
    feet,
    axes,
    lawNotes: checked.notes,
    causes,
  });
}
