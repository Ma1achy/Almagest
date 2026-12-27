import { byName, draw } from '../../core/chain';
import { failed, succeeded, type Result } from '../../core/result';
import type { Moment } from '../../universe/time/clock';
import { cos, pow, sin } from '../../universe/det';
import { bonesOf, eyes as anatomyEyes, limbs as growAnatomyLimbs } from '../fauna/plans/anatomy';
import type { Lines, Skeleton } from '../skeleton';
import {
  getBaseBodyDesign,
  isParkedDesignId,
  adaptTreeSpeciesBase,
  type BaseBodyDesign,
  type BasePartSpec,
} from './growth/bases';
import { inWhole, makeProceduralCreatureBase } from './growth/grown-base';
import { limbSums } from './cast/limb-sums';
import { livingOf, MEDIA, type Habits, type Shares } from './media';
import {
  REFERENCE_ADULT_INDIVIDUAL,
  evaluateIndividual,
  partSproutScale,
  type EvaluatedIndividual,
} from './growth/individual';
import { checkWorldLimits, mostFlierKg, resolveWorldLimits, type CheckedPlanMetrics } from './growth/limits';
import { varyTreePoint } from './growth/vary-tree';
import { invent as inventTree } from '../flora/growth/invent';
import type {
  AnySpeciesInput,
  BodyBuildFault,
  BodyJoint,
  BodyKind,
  BoneSegment,
  BuilderKind,
  ChainRecord,
  CoatSpec,
  FleshMass,
  FootOrgan,
  GrownBody,
  HomeKind,
  IndividualSpec,
  MaterialRecord,
  MouthOrgan,
  PartRecord,
  SenseOrgan,
  SpeciesRecord,
  Vec3,
  VoiceOrgan,
  WorldLimitsInput,
} from './growth/types';

function isFullSpeciesRecord(input: AnySpeciesInput): input is SpeciesRecord {
  return 'needs' in input && 'body' in input && typeof input.body === 'object' && 'massKg' in input.body;
}

interface NormalizedSpecies {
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

const IMAGINED_HOMES = new Set<HomeKind>(['giants-air', 'rock-world', 'other-chemistry', 'wild-seas', 'wind-fed']);

function normalizeSpecies(input: AnySpeciesInput): NormalizedSpecies {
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
      : Math.max(0.01, (pressurePa * 0.029) / (8.314 * Math.max(80, tempC + 273.15)));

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
      lifespanYr: Math.max(0.25, input.body.generationYr.value * 3.2),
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

function resolveBaseForSpecies(norm: NormalizedSpecies): Result<BaseBodyDesign, BodyBuildFault> {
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
    massKg: norm.massKg, heightM: norm.heightM, lengthM: norm.lengthM, media, trophic: norm.trophic,
    ...(legCount !== undefined ? { legPairs: Math.max(0, Math.round(legCount / 2)) } : {}),
    shown: { ...(norm.builderKind ? { builderKind: norm.builderKind } : {}), ...(norm.homeKind ? { homeKind: norm.homeKind } : {}), playerVisible: norm.playerVisible },
  }));
}

const chainId = (role: string, key: string): string => `${role}-${key}`.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/-+$/, '');

function directionFromAngles(pitchDeg: number, yawDeg: number, side: -1 | 0 | 1): Vec3 {
  const p = (pitchDeg * Math.PI) / 180;
  const y = ((side === -1 ? -yawDeg : yawDeg) * Math.PI) / 180;
  return [cos(p) * cos(y), cos(p) * sin(y), sin(p)];
}

function sub3(a: Vec3, b: Vec3): Vec3 {
  return [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
}

function add3(a: Vec3, b: Vec3): Vec3 {
  return [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
}

function scale3(a: Vec3, s: number): Vec3 {
  return [a[0] * s, a[1] * s, a[2] * s];
}

function lerp3(a: Vec3, b: Vec3, t: number): Vec3 {
  return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
}

function norm3(a: Vec3): Vec3 {
  const l = Math.hypot(a[0], a[1], a[2]);
  return l > 1e-9 ? [a[0] / l, a[1] / l, a[2] / l] : [1, 0, 0];
}

function buildSkeletonLevels(bones: readonly BoneSegment[], leavesPts: readonly Vec3[], crownM: Skeleton['crownM']): Skeleton {
  const maxLen = bones.reduce((m, b) => Math.max(m, b.lengthM), 0.1);
  const thresholds = [maxLen * 0.55, maxLen * 0.25, maxLen * 0.08, 0];
  const levels: Lines[] = thresholds.map(errM => {
    const kept = errM <= 0 ? bones : bones.filter(b => b.lengthM >= errM || b.parentBoneId === null);
    const active = kept.length > 0 ? kept : bones.slice(0, 1);
    const ends = new Float32Array(active.length * 6);
    const radiiM = new Float32Array(active.length);
    active.forEach((b, i) => {
      ends[6 * i] = b.startM[0];
      ends[6 * i + 1] = b.startM[1];
      ends[6 * i + 2] = b.startM[2];
      ends[6 * i + 3] = b.endM[0];
      ends[6 * i + 4] = b.endM[1];
      ends[6 * i + 5] = b.endM[2];
      radiiM[i] = 0.5 * (b.radiusStartM + b.radiusEndM);
    });
    return { errorM: errM, ends, radiiM };
  });

  const leaves = new Float32Array(leavesPts.length * 3);
  leavesPts.forEach((pt, i) => {
    leaves[3 * i] = pt[0];
    leaves[3 * i + 1] = pt[1];
    leaves[3 * i + 2] = pt[2];
  });
  return { levels, leaves, crownM };
}

function materialForBody(base: BaseBodyDesign, kind: BodyKind): MaterialRecord {
  if (kind === 'plant') {
    // source: Niklas 1992 Plant Biomechanics green hardwood density ~640 kg/m^3, E ~ 9.5 GPa, damping ~0.08
    return { substance: 'wood', densityKgM3: base.densityKgM3, modulusPa: 9.5e9, dampingRatio: 0.08 };
  }
  if (kind === 'lith') {
    // source: lith.ts basalt-silicone composite density ~1800 kg/m^3, shear/elastic modulus ~1.8 GPa
    return { substance: 'silicone-stone', densityKgM3: base.densityKgM3, modulusPa: 1.8e9, dampingRatio: 0.35 };
  }
  if (base.coatWord === 'shell') {
    // source: Currey 2002 Bones & Aragonite Coral Skeleton density ~1950 kg/m^3, E ~ 35 GPa
    return { substance: 'aragonite', densityKgM3: base.densityKgM3, modulusPa: 3.5e10, dampingRatio: 0.05 };
  }
  if (base.coatWord === 'chitin') {
    // source: Vincent & Wegst 2004 Arthropod cuticle E ~ 4.5 GPa
    return { substance: 'chitin', densityKgM3: base.densityKgM3, modulusPa: 4.5e9, dampingRatio: 0.16 };
  }
  if (base.coatWord === 'jelly') {
    return { substance: 'mesoglea', densityKgM3: base.densityKgM3, modulusPa: 1.2e5, dampingRatio: 0.45 };
  }
  // source: Currey 2002 vertebrate bone-and-flesh composite whole-body density ~1030 kg/m^3, bone E ~ 17 GPa
  return { substance: 'flesh-and-bone', densityKgM3: base.densityKgM3, modulusPa: 1.7e10, dampingRatio: 0.22 };
}

interface RawJointEntry {
  readonly id: string;
  readonly parent: string | null;
  worldPosM: Vec3;
  readonly restDir: Vec3;
  readonly lengthM: number;
  readonly radiusM: number;
  readonly limitsMinRad: Vec3;
  readonly limitsMaxRad: Vec3;
  readonly foot?: FootOrgan;
  readonly cause: string;
  massAccKg: number;
}

function mapBaseRoleToBoneRole(role: BasePartSpec['role']): BoneSegment['role'] {
  if (role === 'ear' || role === 'feeler') return 'head';
  if (role === 'float') return 'trunk';
  return role;
}

function buildExactAnatomyOriginalGraph(
  base: BaseBodyDesign,
  checked: CheckedPlanMetrics,
  rawJoints: RawJointEntry[],
  bones: BoneSegment[],
  chains: ChainRecord[],
  feet: FootOrgan[],
  world: WorldLimitsInput,
): { rootWorldM: Vec3; headJointId: string; neckJointId: string } {
  const plan = base.anatomyPlan!;
  const grownLimbs = growAnatomyLimbs(plan);
  const exactBones = bonesOf(grownLimbs);
  const rootPosM = grownLimbs[0]?.joints[0] ?? base.rootPosM;

  rawJoints.push({
    id: 'root',
    parent: null,
    worldPosM: [rootPosM[0], rootPosM[1], rootPosM[2]],
    restDir: [1, 0, 0],
    lengthM: 0.02,
    radiusM: Math.max(0.01, grownLimbs[0]?.st[0]?.w ?? 0.08),
    limitsMinRad: [-0.25, -0.25, -0.2],
    limitsMaxRad: [0.25, 0.25, 0.2],
    cause: `original ${base.id} root`,
    massAccKg: 0,
  });

  const limbJointIds = new Map<string, string[]>();
  let headJointId = 'root';
  let neckJointId = 'root';
  let legPairIdx = 0;

  for (const limb of grownLimbs) {
    const role = limb.a.does === 'bear'
      ? 'leg'
      : limb.a.does === 'head'
        ? 'head'
        : limb.a.does === 'neck'
          ? 'neck'
          : limb.a.does === 'reach' || limb.a.does === 'hold'
            ? 'arm'
            : limb.a.does === 'sail'
              ? 'wing'
              : limb.a.does === 'steer'
                ? 'tail'
                : 'trunk';
    let parentJointId = 'root';
    if (limb.parent) {
      const pIds = limbJointIds.get(limb.parent.key);
      if (pIds && pIds.length > 0) {
        const idx = Math.min(pIds.length - 1, Math.max(0, Math.round(limb.at * (pIds.length - 1))));
        parentJointId = pIds[idx]!;
      }
    }

    const ids: string[] = [];
    for (let j = 0; j < limb.joints.length; j++) {
      const pt = limb.joints[j]!;
      const nextPt = limb.joints[Math.min(limb.joints.length - 1, j + 1)]!;
      const prevPt = limb.joints[Math.max(0, j - 1)]!;
      const segLen = j < limb.joints.length - 1
        ? Math.hypot(nextPt[0] - pt[0], nextPt[1] - pt[1], nextPt[2] - pt[2])
        : Math.hypot(pt[0] - prevPt[0], pt[1] - prevPt[1], pt[2] - prevPt[2]) * 0.25;
      const stIdx = Math.min(limb.st.length - 1, Math.round((j / Math.max(1, limb.joints.length - 1)) * (limb.st.length - 1)));
      const rad = Math.max(0.002, limb.st[stIdx]?.w ?? 0.02);
      const jId = `${limb.key}_j${j}`;
      const isFoot = role === 'leg' && j === limb.joints.length - 1;
      const side: -1 | 0 | 1 = limb.a.pair ? limb.side : 0;

      let footOrgan: FootOrgan | undefined;
      if (isFoot) {
        footOrgan = {
          id: `foot_${limb.key}`,
          jointId: jId,
          side,
          pair: limb.i,
          kind: limb.a.sole !== undefined ? 'pad' : 'claw',
          soleRadiusM: Math.max(0.012, rad * 1.6),
          printLengthM: Math.max(0.02, rad * 2.8),
          grip: 0.85,
          maxLoadN: checked.massKg * world.gravityMS2 * 1.8,
          cause: `ground contact of ${limb.key}`,
        };
        feet.push(footOrgan);
      }

      rawJoints.push({
        id: jId,
        parent: j === 0 ? parentJointId : ids[j - 1]!,
        worldPosM: [pt[0], pt[1], pt[2]],
        restDir: norm3(sub3(nextPt, pt)),
        lengthM: Math.max(0.002, segLen),
        radiusM: rad,
        limitsMinRad: role === 'leg' ? [-1.15, -0.35, -0.28] : [-0.55, -0.55, -0.4],
        limitsMaxRad: role === 'leg' ? [1.05, 0.38, 0.28] : [0.55, 0.55, 0.4],
        ...(footOrgan ? { foot: footOrgan } : {}),
        cause: `original axis ${limb.key}`,
        massAccKg: 0,
      });
      ids.push(jId);
      if (role === 'head') headJointId = jId;
      if (role === 'neck') neckJointId = jId;
    }
    limbJointIds.set(limb.key, ids);

    if (ids.length >= 2) {
      if (role === 'leg') {
        chains.push({
          id: chainId('leg', limb.key),
          role: 'leg',
          joints: ids,
          side: limb.a.pair ? limb.side : 0,
          pair: limb.a.row ? limb.i : legPairIdx++,
          poleDir: [1, 0, 0],
        });
      } else if (role === 'arm') {
        chains.push({
          id: chainId('arm', limb.key),
          role: 'arm',
          joints: ids,
          poleDir: [0, 0, -1],
          gripperJoint: ids[ids.length - 1]!,
        });
      } else if (role === 'wing') {
        chains.push({
          id: chainId('wing', limb.key),
          role: 'wing',
          joints: ids,
          side: limb.side,
          spanM: checked.wingSpanM * 0.5 || checked.lengthM * 0.7,
          areaM2: (checked.wingAreaM2 || checked.lengthM * checked.heightM * 0.3) * 0.5,
          glideShare: 0.35,
        });
      } else if (role === 'tail') {
        chains.push({
          id: chainId('tail', limb.key),
          role: 'swing',
          kind: 'tail',
          joints: ids,
          naturalHz: 1.8,
          dampingRatio: 0.32,
        });
      }
    }
  }

  exactBones.forEach((b, bi) => {
    const ids = limbJointIds.get(b.limb.key) ?? ['root'];
    const localIdx = bi - b.limb.bone0;
    const fromId = ids[Math.max(0, Math.min(ids.length - 1, localIdx))]!;
    const toId = ids[Math.max(0, Math.min(ids.length - 1, localIdx + 1))]!;
    const stA = b.limb.st[Math.min(b.limb.st.length - 1, Math.round((localIdx / Math.max(1, b.limb.a.pieces.length)) * (b.limb.st.length - 1)))]!;
    const stB = b.limb.st[Math.min(b.limb.st.length - 1, Math.round(((localIdx + 1) / Math.max(1, b.limb.a.pieces.length)) * (b.limb.st.length - 1)))]!;
    const boneRole: BoneSegment['role'] = b.limb.a.does === 'bear'
      ? 'leg'
      : b.limb.a.does === 'head'
        ? 'head'
        : b.limb.a.does === 'neck'
          ? 'neck'
          : b.limb.a.does === 'reach' || b.limb.a.does === 'hold'
            ? 'arm'
            : b.limb.a.does === 'sail'
              ? 'wing'
              : b.limb.a.does === 'steer'
                ? 'tail'
                : 'trunk';
    bones.push({
      id: `bone_${bi}`,
      parentBoneId: b.parent >= 0 ? `bone_${b.parent}` : null,
      jointFromId: fromId,
      jointToId: toId,
      startM: [b.a[0], b.a[1], b.a[2]],
      endM: [b.b[0], b.b[1], b.b[2]],
      lengthM: Math.hypot(b.b[0] - b.a[0], b.b[1] - b.a[1], b.b[2] - b.a[2]),
      radiusStartM: Math.max(0.002, stA.w),
      radiusEndM: Math.max(0.002, stB.w),
      role: boneRole,
      safetyFactor: checked.boneSafetyFactor,
      cause: `exact bone ${bi} of ${b.limb.key}`,
    });
  });

  if (headJointId !== 'root') {
    chains.push({
      id: 'look-head',
      role: 'look',
      joints: neckJointId !== 'root' && neckJointId !== headJointId ? [neckJointId, headJointId] : ['root', headJointId],
      meanSaccadeS: 1.4,
      rangeRad: 0.85,
    });
  }

  return { rootWorldM: [rootPosM[0], rootPosM[1], rootPosM[2]], headJointId, neckJointId };
}

// source: ours: legs whose feet stand this near one line across the body, in leg lengths, step as one row
const ONE_ROW = 0.15;
function standInRows(chains: ChainRecord[], jointById: ReadonlyMap<string, RawJointEntry>): void {
  const at = (id: string): Vec3 => jointById.get(id)!.worldPosM, single = chains.flatMap((chain, i) => chain.role === 'leg' && chain.side === 0 ? [{ i, chain, foot: at(chain.joints.at(-1)!), longM: Math.hypot(...sub3(at(chain.joints[0]!), at(chain.joints.at(-1)!))) }] : []);
  if (single.length < 2) return;
  const paired = new Set(chains.flatMap(c => c.role === 'leg' && c.side !== 0 ? [c.pair] : [])), widest = Math.max(...single.map(l => Math.abs(l.foot[1])));
  let pair = -1, rowX = Infinity;
  for (const { i, chain, foot, longM } of single.sort((a, b) => b.foot[0] - a.foot[0])) {
    if (rowX - foot[0] > ONE_ROW * longM) { rowX = foot[0]; do pair++; while (paired.has(pair)); }
    chains[i] = { ...chain, pair, side: Math.abs(foot[1]) > ONE_ROW * widest ? foot[1] > 0 ? 1 : -1 : 0 };
  }
}

// source: ours: a foot whose last joint is drawn on the ground itself still has this much of its half width under it
const THIN_SOLE = 0.1;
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
  const base = baseRes.value, norm = base.home && !isFullSpeciesRecord(speciesInput) && !speciesInput.world ? { ...asked, world: resolveWorldLimits(base.home) } : asked;

  const kind: BodyKind = norm.kind;
  const preserveExact = norm.preserveOriginalExact && !!base.anatomyPlan;

  const baseScaleToSpecies = pow(Math.max(1e-4, norm.massKg / Math.max(1e-4, base.referenceMassKg)), 1 / 3);
  const rawLimbPart = base.parts.find(p => p.role === 'leg' || p.role === 'stem') ?? base.parts[0]!;
  const rawLimbRadiusM = Math.max(0.002, (rawLimbPart.segments[0]?.radiusM ?? 0.025) * baseScaleToSpecies);
  const rawLimbLenM = Math.max(0.02, rawLimbPart.segments.reduce((s, x) => s + x.lengthM, 0) * baseScaleToSpecies);
  const raw = limbSums(base, norm.heightM / Math.max(0.04, base.referenceHeightM), norm.massKg), legCount = raw.legs, wings = base.parts.find(p => p.role === 'wing');
  const rawWingAreaM2 = raw.wingM2, rawWingSpanM = wings ? 2 * wings.segments.reduce((sum, x) => sum + x.lengthM, 0) * norm.heightM / Math.max(0.04, base.referenceHeightM) : 0;
  const wanted = norm.media && inWhole(norm.media), onlyWater = norm.world.medium === 'water';

  const checkedRes = checkWorldLimits(
    {
      speciesId: norm.id,
      kind,
      flies: rawWingAreaM2 > 0 && !onlyWater,
      onlyFlies: wanted ? wanted.air >= 0.5 : !legCount,
      gas: raw.gas,
      needsOxygen: base.home?.oxygenShare !== 0,
      still: raw.rooted,
      swims: onlyWater || !legCount && !rawWingAreaM2 && raw.bladeM2 > 0,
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

  const ind: EvaluatedIndividual = evaluateIndividual(
    base,
    individualInput,
    moment,
    norm.world,
    norm.lifespanYr,
    preserveExact,
  );

  const totalMassKg = Math.max(1e-5, checked.massKg * ind.massMultiplier);
  const heightScale = (checked.heightM / Math.max(0.04, base.referenceHeightM)) * ind.linearScale;
  const limbRadiusBoost = Math.max(0.6, checked.limbRadiusM / Math.max(1e-4, rawLimbRadiusM));
  const wingSpanBoost = rawWingSpanM > 0 ? checked.wingSpanM / rawWingSpanM : 1;

  const slithers = !legCount && !raw.paddles && !raw.gas && !raw.rooted, winds = slithers || !legCount && raw.bladeM2 > 0;
  const sums = limbSums(base, heightScale, totalMassKg), living = livingOf({
    kind, massKg: totalMassKg, coat: base.coatWord, limbs: { ...sums, wingM2: sums.wingM2 * (rawWingAreaM2 ? checked.wingAreaM2 / rawWingAreaM2 : 0) }, world: norm.world, ...(norm.media ? { wants: norm.media } : {}), ...(norm.habits ?? base.habits ? { habits: (norm.habits ?? base.habits)! } : {}),
    mostFlierKg: mostFlierKg(norm.world, sums.wingM2) * 1.001, ageShare: ind.ageShare, seasonPhase: ind.seasonPhase,
  });

  const rawJoints: RawJointEntry[] = [];
  const bones: BoneSegment[] = [];
  const chains: ChainRecord[] = [];
  const feet: FootOrgan[] = [];
  const leavesPts: Vec3[] = [];

  let headJointId = 'root';
  let neckJointId = 'root';

  if (preserveExact && base.anatomyPlan) {
    const exact = buildExactAnatomyOriginalGraph(base, checked, rawJoints, bones, chains, feet, norm.world);
    headJointId = exact.headJointId;
    neckJointId = exact.neckJointId;
  } else {
    const rootZ = raw.rooted
      ? 0
      : base.rootPosM[2] * heightScale * ind.limbProportionScale;
    const rootWorldM: Vec3 = [0, 0, rootZ];
    const rootRadiusM = Math.max(0.006, (base.parts[0]?.segments[0]?.radiusM ?? 0.05) * heightScale);

    rawJoints.push({
      id: 'root',
      parent: null,
      worldPosM: rootWorldM,
      restDir: kind === 'plant' ? [0, 0, 1] : [1, 0, 0],
      lengthM: Math.max(0.01, rootRadiusM),
      radiusM: rootRadiusM,
      limitsMinRad: [-0.2, -0.2, -0.15],
      limitsMaxRad: [0.2, 0.2, 0.15],
      cause: kind === 'plant' ? 'root collar anchored in soil' : 'pelvic-lumbar centre of mass frame',
      massAccKg: 0,
    });

    interface ExpandedPart {
      readonly key: string;
      readonly spec: BasePartSpec;
      readonly side: -1 | 0 | 1;
      readonly ringIdx: number;
      readonly jointIds: readonly string[];
      readonly boneIds: readonly string[];
      readonly jointPositionsM: readonly Vec3[];
    }
    const expandedByPartId = new Map<string, ExpandedPart[]>();
    const spineJointIds: string[] = ['root'];
    const lookJointIds: string[] = [];

    const treeFrame = {
      R: Math.max(0.15, base.canopyRadiusM * heightScale * ind.treeCrownNarrowScale),
      H: Math.max(0.15, checked.heightM * ind.linearScale),
    };
    const transformPlantPoint = (pt: Vec3): Vec3 => {
      if (kind !== 'plant') return pt;
      const varied = varyTreePoint(pt, ind.treeNumber, treeFrame, ind.treeLean);
      return [varied[0], varied[1], varied[2] * ind.treeBrokenTopShare];
    };

    for (const part of base.parts) {
      const sprout = partSproutScale(ind.ageShare, part.sproutAgeShare);
      const sides: readonly (-1 | 0 | 1)[] = part.mirrorPair ? [1, -1] : [0];
      const rings = Math.max(1, part.ringCount);
      const parentList = part.parentPartId ? expandedByPartId.get(part.parentPartId) : undefined;
      const created: ExpandedPart[] = [];

      for (const side of sides) {
        for (let rIdx = 0; rIdx < rings; rIdx++) {
          const beside = parentList?.filter(p => p.side === side || p.side === 0) ?? [], matchedParent = (beside.length === rings ? beside[rIdx] : beside[0]) ?? parentList?.[0];

          let anchorJointId = 'root';
          let anchorPosM: Vec3 = rootWorldM;
          if (matchedParent && matchedParent.jointIds.length > 0) {
            const maxJ = matchedParent.jointIds.length - 1;
            const exactPos = part.attachShare * maxJ;
            const loIdx = Math.min(maxJ, Math.max(0, Math.floor(exactPos)));
            const hiIdx = Math.min(maxJ, loIdx + 1);
            const frac = exactPos - loIdx;
            anchorJointId = matchedParent.jointIds[Math.round(exactPos)]!;
            anchorPosM = lerp3(matchedParent.jointPositionsM[loIdx]!, matchedParent.jointPositionsM[hiIdx]!, frac);
          }

          const ringSpinDeg = rings > 1 ? (360 * rIdx) / rings : 0;
          const sideSign = side === 0 ? 1 : side;
          const spin = ringSpinDeg * Math.PI / 180, ahead = (part.forwardOffsetM ?? 0) * heightScale, aside = part.sideOffsetM * heightScale * sideSign;
          const offsetWorldM: Vec3 = [ahead * cos(spin) - aside * sin(spin), ahead * sin(spin) + aside * cos(spin), part.upOffsetM * heightScale];

          const suffix = `${part.mirrorPair ? (side === 1 ? '_l' : '_r') : ''}${rings > 1 ? `_c${rIdx}` : ''}`;
          const partKey = `${part.id}${suffix}`;
          const wound = ind.woundsByTarget.get(partKey) ?? ind.woundsByTarget.get(part.id);
          const woundLenFactor = wound ? 1 - 0.55 * wound.severityShare : 1;
          const woundStiffFactor = wound ? 1 - 0.6 * wound.severityShare * (1 - 0.5 * wound.healedShare) : 1;

          let roleLenScale = heightScale * sprout * woundLenFactor;
          let roleRadScale = heightScale * Math.sqrt(sprout);
          if (part.role === 'leg') {
            roleLenScale *= ind.limbProportionScale;
            roleRadScale *= limbRadiusBoost * Math.sqrt(ind.muscleConditionScale);
          } else if (part.role === 'stem') {
            roleRadScale *= limbRadiusBoost;
          } else if (part.role === 'bough') {
            roleLenScale *= ind.treeCrownNarrowScale;
          } else if (part.role === 'head') {
            roleLenScale *= ind.headNeotenyScale;
            roleRadScale *= ind.headNeotenyScale;
          } else if (part.role === 'horn') {
            roleLenScale *= Math.max(0.1, ind.hornDimorphismScale);
            roleRadScale *= Math.max(0.2, Math.sqrt(Math.max(0.04, ind.hornDimorphismScale)));
          } else if (part.role === 'wing') {
            roleLenScale *= wingSpanBoost;
          }

          const jIds: string[] = [];
          const bIds: string[] = [];
          const jPos: Vec3[] = [];

          let curPos = transformPlantPoint(add3(anchorPosM, offsetWorldM));
          let prevJointId = anchorJointId;
          let prevBoneId: string | null = matchedParent?.boneIds[matchedParent.boneIds.length - 1] ?? null;

          if (part.parentPartId !== null) {
            const proxId = `${partKey}_0`;
            const firstSeg = part.segments[0]!;
            const dir0 = directionFromAngles(
              firstSeg.pitchDeg - (ind.postureStoopRad * 180) / Math.PI * (part.role === 'neck' || part.role === 'trunk' ? 1 : 0),
              firstSeg.yawDeg + ringSpinDeg,
              side,
            );
            rawJoints.push({
              id: proxId,
              parent: prevJointId,
              worldPosM: curPos,
              restDir: dir0,
              lengthM: Math.max(0.002, firstSeg.lengthM * roleLenScale),
              radiusM: Math.max(0.0012, firstSeg.radiusM * roleRadScale),
              limitsMinRad: scale3(part.limitsMinRad, woundStiffFactor),
              limitsMaxRad: scale3(part.limitsMaxRad, woundStiffFactor),
              cause: `${part.role} proximal joint (${norm.id})`,
              massAccKg: 0,
            });
            jIds.push(proxId);
            jPos.push(curPos);
            prevJointId = proxId;
          } else {
            jIds.push('root');
            jPos.push(rootWorldM);
            curPos = rootWorldM;
          }

          for (let si = 0; si < part.segments.length; si++) {
            const seg = part.segments[si]!;
            const segLenM = Math.max(0.002, seg.lengthM * roleLenScale);
            const segRadM = Math.max(0.0012, seg.radiusM * roleRadScale);
            const stoopDeg = (part.role === 'neck' || part.role === 'trunk') ? (ind.postureStoopRad * 180) / Math.PI : 0;
            const dir = directionFromAngles(seg.pitchDeg - stoopDeg, seg.yawDeg + ringSpinDeg, side);
            const rawEnd = add3(curPos, scale3(dir, segLenM));
            const nextPos = kind === 'plant' ? transformPlantPoint(rawEnd) : rawEnd;
            const tipJointId = `${partKey}_${si + 1}`;
            const isLast = si === part.segments.length - 1;

            let footOrgan: FootOrgan | undefined;
            if (isLast && part.footKind) {
              const soleWideM = Math.max(0.008, segRadM * (part.footKind === 'pad' ? 1.8 : part.footKind === 'hoof' ? 1.25 : 1.45)), soleRadiusM = Math.min(soleWideM, Math.max(nextPos[2], soleWideM * THIN_SOLE));
              footOrgan = {
                id: `foot_${partKey}`,
                jointId: tipJointId,
                side,
                pair: part.pairIndex,
                kind: part.footKind,
                soleRadiusM,
                printLengthM: soleWideM * (part.footKind === 'hoof' ? 1.9 : 2.3),
                grip: part.footKind === 'claw' ? 0.92 : part.footKind === 'holdfast' || part.footKind === 'root-crown' ? 0.98 : 0.82,
                maxLoadN: (totalMassKg * norm.world.gravityMS2 * 2.4) / Math.max(1, legCount),
                cause: `${part.footKind} sized to bear peak ground reaction in ${norm.world.gravityMS2.toFixed(2)} m/s^2`,
              };
              feet.push(footOrgan);
            }

            rawJoints.push({
              id: tipJointId,
              parent: prevJointId,
              worldPosM: nextPos,
              restDir: dir,
              lengthM: isLast ? Math.max(0.002, segRadM) : segLenM,
              radiusM: segRadM * 0.84,
              limitsMinRad: scale3(part.limitsMinRad, woundStiffFactor),
              limitsMaxRad: scale3(part.limitsMaxRad, woundStiffFactor),
              ...(footOrgan ? { foot: footOrgan } : {}),
              cause: `${part.role} segment ${si + 1} (${wound ? 'healed scar' : 'grown'})`,
              massAccKg: 0,
            });

            const boneId = `bone_${partKey}_${si}`;
            const actualLenM = Math.max(0.001, Math.hypot(nextPos[0] - curPos[0], nextPos[1] - curPos[1], nextPos[2] - curPos[2]));
            bones.push({
              id: boneId,
              parentBoneId: prevBoneId,
              jointFromId: prevJointId,
              jointToId: tipJointId,
              startM: curPos,
              endM: nextPos,
              lengthM: actualLenM,
              radiusStartM: segRadM,
              radiusEndM: segRadM * 0.82,
              ...(seg.acrossM ? { acrossM: seg.acrossM * roleRadScale } : {}),
              role: mapBaseRoleToBoneRole(part.role),
              safetyFactor: checked.boneSafetyFactor,
              cause: part.role === 'leg' || part.role === 'stem'
                ? `supports ${totalMassKg.toFixed(2)} kg under ${norm.world.gravityMS2.toFixed(2)} m/s^2 (SF ${checked.boneSafetyFactor.toFixed(1)})`
                : `${part.role} lever segment`,
            });

            jIds.push(tipJointId);
            bIds.push(boneId);
            jPos.push(nextPos);
            if (part.role === 'trunk' || part.role === 'stem') spineJointIds.push(tipJointId);
            if (part.role === 'neck') {
              neckJointId = tipJointId;
              lookJointIds.push(tipJointId);
            }
            if (part.role === 'head') {
              headJointId = tipJointId;
              lookJointIds.push(tipJointId);
            }
            if (kind === 'plant' && part.role === 'bough' && ind.foliageShare > 0.05) {
              leavesPts.push(nextPos);
              if (si === 0) leavesPts.push(lerp3(curPos, nextPos, 0.65));
            }

            prevJointId = tipJointId;
            prevBoneId = boneId;
            curPos = nextPos;
          }

          created.push({
            key: partKey,
            spec: part,
            side,
            ringIdx: rIdx,
            jointIds: jIds,
            boneIds: bIds,
            jointPositionsM: jPos,
          });

          if (jIds.length >= 2) {
            if (part.role === 'leg') {
              const chainJoints = jIds.length >= 3 ? jIds : [anchorJointId, ...jIds];
              chains.push({
                id: chainId('leg', partKey),
                role: 'leg',
                joints: chainJoints,
                side,
                pair: part.pairIndex,
                canGallop: legCount === 4 && part.footKind !== 'pad',
                poleDir: [1, 0, 0],
              });
            } else if (part.role === 'arm') {
              chains.push({
                id: chainId('arm', partKey),
                role: 'arm',
                joints: jIds,
                poleDir: [0, 0, -1],
                gripperJoint: jIds[jIds.length - 1]!,
              });
            } else if (part.role === 'wing' && side !== 0) {
              chains.push({
                id: chainId('wing', partKey),
                role: 'wing',
                joints: jIds,
                side,
                spanM: checked.wingSpanM * 0.5,
                areaM2: checked.wingAreaM2 * 0.5,
                glideShare: 0.32,
              });
            } else if (part.role === 'fin') {
              chains.push({
                id: chainId('fin', partKey),
                role: side === 0 ? 'swim' : 'fin',
                joints: jIds,
                side,
                amplitudeShare: 0.18,
                eelShare: 0.35,
              });
            } else if (part.role === 'tail' || part.role === 'ear' || part.role === 'feeler' || part.role === 'bough') {
              const swingKind = part.role === 'tail'
                ? 'tail'
                : part.role === 'ear'
                  ? 'ear'
                  : part.role === 'bough'
                    ? 'bough'
                    : 'tentacle';
              const totalLen = part.segments.reduce((s, x) => s + x.lengthM, 0) * roleLenScale;
              // source: natural pendulum/cantilever frequency f ~ (1 / 2pi) * sqrt(g / L)
              const naturalHz = Math.max(0.18, Math.min(8, (1 / (2 * Math.PI)) * Math.sqrt(norm.world.gravityMS2 / Math.max(0.05, totalLen)) * 2.2));
              chains.push({
                id: chainId('swing', partKey),
                role: 'swing',
                kind: swingKind,
                joints: jIds,
                naturalHz,
                dampingRatio: part.role === 'bough' ? 0.18 : 0.3,
                windAreaM2: part.role === 'bough' ? Math.max(0.02, totalLen * totalLen * 0.28 * ind.foliageShare) : totalLen * 0.04,
              });
            }
          }
        }
      }
      expandedByPartId.set(part.id, created);
    }

    if (kind === 'animal' && winds) {
      const swimJoints = [...spineJointIds];
      for (const c of chains) if (c.role === 'swing' && c.kind === 'tail') for (const tj of c.joints) if (!swimJoints.includes(tj)) swimJoints.push(tj);
      if (swimJoints.length >= 2) {
        chains.push({
          id: 'body-wave',
          role: 'swim',
          joints: swimJoints,
          side: 0,
          amplitudeShare: slithers ? 0.24 : 0.16,
          eelShare: slithers ? 0.85 : 0.45,
        });
      }
    }

    if (lookJointIds.length >= 1) {
      const lookChain = lookJointIds.length >= 2 ? lookJointIds : ['root', lookJointIds[0]!];
      chains.push({
        id: 'look-head',
        role: 'look',
        joints: lookChain,
        meanSaccadeS: 1.3,
        rangeRad: 0.9,
      });
    }
  }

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
  }

  if (!preserveExact) standInRows(chains, jointById);

  const rawFlesh: {
    readonly id: string;
    readonly attachedJointId: string;
    readonly centerM: Vec3;
    readonly radiiM: Vec3;
    readonly rawMass: number;
    readonly densityKgM3: number;
    readonly role: FleshMass['role'];
    readonly cause: string;
  }[] = [];

  const bodyDensity = base.densityKgM3;
  for (const b of bones) {
    const mid = lerp3(b.startM, b.endM, 0.48);
    const meanR = Math.max(0.002, 0.5 * (b.radiusStartM + b.radiusEndM));
    const bulkInflate = b.role === 'trunk' ? 1.55 : b.role === 'leg' || b.role === 'arm' ? 1.28 * Math.sqrt(ind.muscleConditionScale) : 1.12;
    const rx = Math.max(0.004, b.lengthM * 0.54);
    const ry = meanR * bulkInflate;
    const rz = meanR * bulkInflate * (b.role === 'trunk' ? 1.12 : 1);
    const vol = (4 / 3) * Math.PI * rx * ry * rz;
    const fleshRole: FleshMass['role'] = kind === 'plant'
      ? 'wood'
      : kind === 'lith'
        ? 'stone'
        : base.coatWord === 'shell'
          ? 'shell'
          : raw.gas && b.role === 'trunk'
            ? 'float-gas'
            : b.role === 'trunk'
              ? 'trunk'
              : b.role === 'head'
                ? 'organ'
                : 'muscle';
    rawFlesh.push({
      id: `flesh_${b.id}`,
      attachedJointId: b.jointFromId,
      centerM: mid,
      radiiM: [rx, ry, rz],
      rawMass: Math.max(1e-7, vol * bodyDensity),
      densityKgM3: bodyDensity,
      role: fleshRole,
      cause: `${fleshRole} envelope around ${b.id}`,
    });
  }

  if (kind === 'animal' && ind.fatReserveShare > 0.03) {
    const rootJ = jointById.get('root')!;
    const rFat = Math.max(0.01, rootJ.radiusM * (0.9 + ind.fatReserveShare));
    rawFlesh.push({
      id: 'flesh_seasonal_fat',
      attachedJointId: 'root',
      centerM: [rootJ.worldPosM[0], rootJ.worldPosM[1], rootJ.worldPosM[2] - rFat * 0.25],
      radiiM: [rFat * 1.4, rFat, rFat * 0.85],
      rawMass: Math.max(1e-6, (4 / 3) * Math.PI * rFat * rFat * rFat * bodyDensity * ind.fatReserveShare * 2),
      densityKgM3: bodyDensity,
      role: 'fat',
      cause: `seasonal & trophic adipose store (${(ind.fatReserveShare * 100).toFixed(0)}%)`,
    });
  }

  if (kind === 'plant' && leavesPts.length > 0 && ind.foliageShare > 0.05) {
    const clumpStep = Math.max(1, Math.floor(leavesPts.length / 8));
    for (let li = 0; li < leavesPts.length; li += clumpStep) {
      const pt = leavesPts[li]!;
      const cr = Math.max(0.04, base.canopyRadiusM * heightScale * 0.24 * Math.sqrt(ind.foliageShare));
      let nearestId = 'root';
      let nearestDist = Infinity;
      for (const j of rawJoints) {
        const d = Math.hypot(j.worldPosM[0] - pt[0], j.worldPosM[1] - pt[1], j.worldPosM[2] - pt[2]);
        if (d < nearestDist) {
          nearestDist = d;
          nearestId = j.id;
        }
      }
      const clumpKg = Math.max(1e-6, cr * cr * 0.45 * ind.foliageShare), radiiM: Vec3 = [cr, cr, cr * 0.72];
      rawFlesh.push({
        id: `foliage_clump_${li}`,
        attachedJointId: nearestId,
        centerM: pt,
        radiiM,
        rawMass: clumpKg,
        densityKgM3: clumpKg / ((4 / 3) * Math.PI * radiiM[0] * radiiM[1] * radiiM[2]),
        role: 'foliage',
        cause: `photosynthetic crown foliage (season share ${ind.foliageShare.toFixed(2)})`,
      });
    }
  }

  const rawMassSum = rawFlesh.reduce((s, f) => s + f.rawMass, 0);
  const massNormFactor = rawMassSum > 0 ? totalMassKg / rawMassSum : 1;

  const flesh: FleshMass[] = [];
  let runningMassKg = 0;
  for (let i = 0; i < rawFlesh.length; i++) {
    const rf = rawFlesh[i]!;
    const exactPieceKg = i === rawFlesh.length - 1
      ? Math.max(1e-9, totalMassKg - runningMassKg)
      : rf.rawMass * massNormFactor;
    runningMassKg += exactPieceKg;
    flesh.push({
      id: rf.id,
      attachedJointId: rf.attachedJointId,
      centerM: rf.centerM,
      radiiM: rf.radiiM,
      massKg: exactPieceKg,
      densityKgM3: rf.densityKgM3,
      role: rf.role,
      cause: rf.cause,
    });
    const hostJoint = jointById.get(rf.attachedJointId) ?? rawJoints[0]!;
    hostJoint.massAccKg += exactPieceKg;
  }

  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;
  let minZ = Infinity;
  let maxZ = -Infinity;

  const material = materialForBody(base, kind);
  // source: Alexander 2003 Principles of Animal Locomotion vertebrate skeletal muscle peak isometric stress ~250 kPa
  const peakMuscleStressPa = kind === 'lith' ? 1.8e6 : 2.5e5;
  const maxMaterialStressPa = kind === 'lith' ? 7.0e6 : base.coatWord === 'chitin' ? 9.5e7 : kind === 'plant' ? 4.5e7 : 1.9e8;

  const joints: BodyJoint[] = rawJoints.map(rj => {
    const parentEntry = rj.parent ? jointById.get(rj.parent) : undefined;
    const restOffsetM: Vec3 = parentEntry ? sub3(rj.worldPosM, parentEntry.worldPosM) : rj.worldPosM;
    minX = Math.min(minX, rj.worldPosM[0] - rj.radiusM);
    maxX = Math.max(maxX, rj.worldPosM[0] + rj.radiusM);
    minY = Math.min(minY, rj.worldPosM[1] - rj.radiusM);
    maxY = Math.max(maxY, rj.worldPosM[1] + rj.radiusM);
    minZ = Math.min(minZ, rj.worldPosM[2] - rj.radiusM);
    maxZ = Math.max(maxZ, rj.worldPosM[2] + rj.radiusM);

    const muscleAreaM2 = Math.PI * rj.radiusM * rj.radiusM * 1.45 * ind.muscleConditionScale;
    const leverArmM = Math.max(0.004, 0.32 * rj.radiusM + 0.08 * rj.lengthM);
    const posturalFloorNm = totalMassKg * norm.world.gravityMS2 * Math.max(0.02, rj.lengthM * 0.38);
    const strengthNm = Math.max(0.05, muscleAreaM2 * peakMuscleStressPa * leverArmM, posturalFloorNm * 0.65);

    const footSpec = rj.foot
      ? {
          soleRadiusM: rj.foot.soleRadiusM,
          printLengthM: rj.foot.printLengthM,
          grip: rj.foot.grip,
          pad: rj.foot.kind === 'pad',
        }
      : undefined;

    return {
      id: rj.id,
      parent: rj.parent,
      restOffsetM,
      restDir: rj.restDir,
      lengthM: rj.lengthM,
      radiusM: rj.radiusM,
      massKg: rj.massAccKg,
      limitsRad: {
        min: [
          Math.min(rj.limitsMinRad[0], rj.limitsMaxRad[0]),
          Math.min(rj.limitsMinRad[1], rj.limitsMaxRad[1]),
          Math.min(rj.limitsMinRad[2], rj.limitsMaxRad[2]),
        ],
        max: [
          Math.max(rj.limitsMinRad[0], rj.limitsMaxRad[0]),
          Math.max(rj.limitsMinRad[1], rj.limitsMaxRad[1]),
          Math.max(rj.limitsMinRad[2], rj.limitsMaxRad[2]),
        ],
      },
      ...(footSpec ? { foot: footSpec } : {}),
      strengthNm,
      maxStressPa: maxMaterialStressPa,
      cause: rj.cause,
    };
  });

  const senses: SenseOrgan[] = [];
  const headEntry = jointById.get(headJointId) ?? rawJoints[0]!;
  if (preserveExact && base.anatomyPlan) {
    const grown = growAnatomyLimbs(base.anatomyPlan);
    const exactEyes = anatomyEyes(base.anatomyPlan, grown);
    exactEyes.forEach((ey, ei) => {
      senses.push({
        id: `eye_${ei}`,
        kind: 'eye',
        jointId: headEntry.id,
        offsetM: sub3(ey.c, headEntry.worldPosM),
        aimDir: [ey.look[0], ey.look[1], ey.look[2]],
        apertureRadiusM: ey.r,
        peakWavelengthNm: checked.peakWavelengthNm,
        fieldOfViewRad: 2.1,
        acuityCyclesPerDeg: Math.max(2, ey.r * 1200),
        sensitivityShare: 0.8,
        cause: `exact design eye on ${ey.l.key}`,
      });
    });
  } else if (kind === 'animal') {
    if (!checked.blind && base.eyeCount > 0 && checked.eyeRadiusM > 0) {
      const eyeR = checked.eyeRadiusM * ind.linearScale * ind.headNeotenyScale;
      const predatorForward = norm.trophic === 'carnivore';
      const pairs = Math.max(1, Math.floor(base.eyeCount / 2));
      for (let p = 0; p < pairs; p++) {
        for (const sd of [1, -1] as const) {
          senses.push({
            id: `eye_${p}_${sd > 0 ? 'l' : 'r'}`,
            kind: 'eye',
            jointId: headEntry.id,
            offsetM: [headEntry.radiusM * 0.55, sd * headEntry.radiusM * (predatorForward ? 0.45 : 0.82), headEntry.radiusM * (0.28 + 0.15 * p)],
            aimDir: norm3([predatorForward ? 0.92 : 0.45, sd * (predatorForward ? 0.35 : 0.88), 0.08]),
            apertureRadiusM: eyeR,
            peakWavelengthNm: checked.peakWavelengthNm,
            fieldOfViewRad: predatorForward ? 2.05 : 2.75,
            // source: Land & Nilsson 2012 Animal Eyes diffraction & receptor acuity scales with focal length ~ eyeRadiusM / (lambda)
            acuityCyclesPerDeg: Math.max(1.2, (eyeR / Math.max(350e-9, checked.peakWavelengthNm * 1e-9)) * 0.0014),
            sensitivityShare: Math.min(1, Math.max(0.15, 1 - Math.log10(Math.max(1e-9, norm.world.lightFluxWM2 / 680)) / -10)),
            cause: `tuned to ${norm.world.starTempK} K star peak (${checked.peakWavelengthNm.toFixed(0)} nm) at ${norm.world.lightFluxWM2.toFixed(2)} W/m^2`,
          });
        }
      }
    } else {
      for (const sd of [1, -1] as const) {
        senses.push({
          id: `feeler_${sd > 0 ? 'l' : 'r'}`,
          kind: norm.world.medium === 'water' ? 'lateral-line' : 'feeler',
          jointId: headEntry.id,
          offsetM: [headEntry.radiusM * 0.8, sd * headEntry.radiusM * 0.5, 0],
          aimDir: norm3([0.8, sd * 0.6, 0]),
          apertureRadiusM: Math.max(0.01, headEntry.radiusM * 0.8),
          peakWavelengthNm: 0,
          fieldOfViewRad: Math.PI,
          acuityCyclesPerDeg: 0,
          sensitivityShare: 0.96,
          cause: 'mechanosensory array compensating for dark habitat',
        });
      }
    }

    for (const sd of [1, -1] as const) {
      senses.push({
        id: `ear_${sd > 0 ? 'l' : 'r'}`,
        kind: 'ear',
        jointId: headEntry.id,
        offsetM: [-headEntry.radiusM * 0.15, sd * headEntry.radiusM * 0.85, headEntry.radiusM * 0.55],
        aimDir: [0, sd, 0.2],
        apertureRadiusM: Math.max(0.004, headEntry.radiusM * 0.35),
        peakWavelengthNm: 0,
        fieldOfViewRad: Math.PI,
        acuityCyclesPerDeg: 0,
        sensitivityShare: Math.min(1, 0.45 + 0.35 * (norm.world.airDensityKgM3 / 1.225)),
        cause: `acoustic Coupling in ${norm.world.airDensityKgM3.toFixed(2)} kg/m^3 medium`,
      });
    }
    senses.push({
      id: 'olfactory_nares',
      kind: 'nostril',
      jointId: headEntry.id,
      offsetM: [headEntry.radiusM * 0.95, 0, headEntry.radiusM * 0.05],
      aimDir: [1, 0, 0],
      apertureRadiusM: Math.max(0.002, headEntry.radiusM * 0.16),
      peakWavelengthNm: 0,
      fieldOfViewRad: 1.8,
      acuityCyclesPerDeg: 0,
      sensitivityShare: 0.82,
      cause: 'chemoreceptive intake along respiratory stream',
    });
  }

  // source: Fletcher 1992 Acoustic Systems in Biology — vocal tract length L ~ 0.14 * M^(1/3), quarter-wave resonance f0 ~ c / (4 * L), lung volume ~ 0.055 * M / rho_tissue
  const soundSpeedMS = norm.world.medium === 'water' ? 1480 : 343 * Math.sqrt(Math.max(120, norm.world.temperatureK) / 293);
  const tractLengthM = kind === 'animal' ? Math.max(0.015, 0.14 * pow(totalMassKg, 1 / 3)) : Math.max(0.08, checked.heightM * 0.35);
  const vocalActive = base.voiceKind !== 'silent' && (kind === 'animal' || base.voiceKind === 'reed-flute');
  const fundamentalHz = vocalActive
    ? Math.max(14, Math.min(9000, (soundSpeedMS / (4 * tractLengthM)) * 0.52 * ind.voicePitchScale))
    : 0;
  const breathCapacityM3 = kind === 'animal'
    ? (0.055 * totalMassKg) / 1000 * (1 + checked.gillShare)
    : 0;
  const voice: VoiceOrgan = {
    kind: base.voiceKind,
    jointId: neckJointId !== 'root' ? neckJointId : headEntry.id,
    fundamentalHz,
    rangeHz: vocalActive ? [fundamentalHz * 0.62, fundamentalHz * 2.45] : [0, 0],
    maxAcousticW: vocalActive ? Math.max(1e-5, 0.0022 * pow(totalMassKg, 0.75) * Math.min(2, norm.world.airDensityKgM3 / 1.225)) : 0,
    breathCapacityM3,
    tractLengthM: vocalActive ? tractLengthM : 0,
    cause: vocalActive
      ? `${base.voiceKind} quarter-wave resonator (tract ${tractLengthM.toFixed(3)} m, mass ${totalMassKg.toFixed(2)} kg)`
      : 'non-vocal organism',
  };

  // source: Wroe et al. 2005 Proc. R. Soc. B 272:619-625 mammalian/reptilian bite force allometry F_bite ~ 110 * M^(2/3) N for carnivores, ~65 * M^(2/3) N for herbivores
  const gapeWidthM = kind === 'animal' ? Math.max(0.006, headEntry.radiusM * (norm.trophic === 'filter' ? 1.65 : 1.05)) : 0;
  const biteCoeff = norm.trophic === 'carnivore' ? 115 : norm.trophic === 'omnivore' ? 82 : 64;
  const intakeAreaM2 = kind === 'plant'
    ? Math.PI * pow(Math.max(0.08, base.canopyRadiusM * heightScale), 2) * ind.foliageShare
    : base.mouthKind === 'wind-vane'
      ? checked.heightM * checked.lengthM * 0.45
      : Math.PI * pow(Math.max(0.003, gapeWidthM * 0.5), 2);
  const mouth: MouthOrgan = {
    kind: base.mouthKind,
    jointId: headEntry.id,
    gapeWidthM,
    biteForceN: base.mouthKind === 'jaw' || base.mouthKind === 'beak-plate' ? biteCoeff * pow(totalMassKg, 2 / 3) * ind.muscleConditionScale : 0,
    intakeAreaM2,
    diet: norm.trophic,
    cause: `${base.mouthKind} sized for ${norm.trophic} intake`,
  };

  const secondaryColor: Vec3 = kind === 'plant' && base.trophic === 'autotroph'
    ? [
        checked.leafPigmentRgb[0] * (1 - ind.foliageAutumnTintShare) + 0.68 * ind.foliageAutumnTintShare,
        checked.leafPigmentRgb[1] * (1 - 0.65 * ind.foliageAutumnTintShare) + 0.34 * ind.foliageAutumnTintShare,
        checked.leafPigmentRgb[2] * (1 - 0.8 * ind.foliageAutumnTintShare) + 0.08 * ind.foliageAutumnTintShare,
      ]
    : base.secondaryRgb;

  const coatThicknessM = base.coatWord === 'fur'
    ? Math.max(0.004, 0.014 * pow(totalMassKg, 0.14) * ind.coatDepthScale)
    : base.coatWord === 'bark'
      ? Math.max(0.003, 0.018 * heightScale)
      : Math.max(0.0008, 0.003 * pow(totalMassKg, 0.18));

  const coat: CoatSpec = {
    word: base.coatWord,
    pattern: base.patternWord,
    primaryRgb: base.primaryRgb,
    secondaryRgb: secondaryColor,
    roughness: base.coatRoughness,
    thicknessM: coatThicknessM,
    gloss: base.coatWord === 'jelly' || base.coatWord === 'scale' ? 0.72 : 0.28,
    translucency: base.coatWord === 'jelly' ? 0.78 : base.coatWord === 'leaf' ? 0.42 : 0.06,
    // source: mammalian hair density scales inversely with body size from ~4000/cm^2 in small mammals to ~300/cm^2 in megafauna
    hairDensityPerCm2: base.coatWord === 'fur' ? Math.round((1800 / pow(Math.max(0.2, totalMassKg), 0.22)) * ind.coatDepthScale) : 0,
    pigmentNm: checked.peakWavelengthNm,
    bioluminescenceWPerSr: base.bioluminescenceWPerSr > 0 || (norm.world.medium === 'water' && norm.world.lightFluxWM2 < 0.02 && draw(norm.seed, 'coat.lamp') > 0.35)
      ? Math.max(base.bioluminescenceWPerSr, 0.04)
      : 0,
    cause: `${base.coatWord} (${base.patternWord}) adapted to ${norm.world.temperatureK.toFixed(0)} K and ${norm.world.starTempK.toFixed(0)} K spectrum`,
  };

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

  const causes: string[] = [
    `base:${base.id} (${base.sourceKind})`,
    `mass:${totalMassKg.toFixed(3)} kg from ${flesh.length} flesh masses (species ${norm.massKg.toFixed(3)} kg)`,
    `media:${MEDIA.filter(m => living.ways[m].share > 0).map(m => `${m} ${(100 * living.ways[m].share).toFixed(0)} % (${living.ways[m].cause})`).join(', ') || 'none'}`,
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
    grounded: raw.rooted || living.ways.land.can && living.feeds !== 'water',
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
