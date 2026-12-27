import { byName, draw } from '../../../core/chain';
import { broken, failed, succeeded, type Result } from '../../../core/result';
import { KINDS as ALOFT_KINDS } from '../../fauna/aloft/kinds';
import { castBodies } from '../cast/bodies';
import { airOfAloft, IN_THE_SEA } from '../home-air';
import { floatMassKg } from './limits';
import { GILLS, type Habits } from '../media';
import { type Limb, type Plan as AnatomyPlan, limbs as growAnatomyLimbs } from '../../fauna/plans/anatomy';
import { DESIGNS } from '../../fauna/plans/bodies';
import type { Coat } from '../../fauna/plans/cover';
import { stuffById } from '../../stuffs/face';
import { BUSHES, SPECIES as FLORA_SPECIES } from '../../flora/growth/species';
import type { Species as TreeSpecies } from '../../flora/growth/grow';
import { treeYieldsToLean } from './vary-tree';
import { REEF_SPECIES_BASES, growCoralBranches, type ReefSpeciesBase } from '../reef-records';
import type {
  BodyBuildFault,
  BodyKind,
  BuilderKind,
  CoatWord,
  FootOrgan,
  HomeKind,
  MouthOrgan,
  PatternWord,
  SpeciesRecord,
  Vec3,
  VoiceOrgan,
  WorldLimitsInput,
} from './types';

export interface BaseSegmentSpec {
  readonly lengthM: number;
  readonly pitchDeg: number;
  readonly yawDeg: number;
  readonly radiusM: number;
  readonly acrossM?: number;
}

export interface BasePartSpec {
  readonly id: string;
  readonly role: 'trunk' | 'neck' | 'head' | 'leg' | 'arm' | 'wing' | 'fin' | 'tail' | 'horn' | 'stem' | 'bough' | 'root' | 'rib' | 'ear' | 'feeler' | 'float' | 'digit';
  readonly parentPartId: string | null;
  readonly attachShare: number;
  readonly forwardOffsetM?: number;
  readonly sideOffsetM: number;
  readonly upOffsetM: number;
  readonly mirrorPair: boolean;
  readonly pairIndex: number;
  readonly ringCount: number;
  readonly sproutAgeShare: number;
  readonly segments: readonly BaseSegmentSpec[];
  readonly limitsMinRad: Vec3;
  readonly limitsMaxRad: Vec3;
  readonly footKind?: FootOrgan['kind'];
}

export type BaseSourceKind =
  | 'plans-design'
  | 'cast-body'
  | 'flora-tree'
  | 'reef-colony'
  | 'aloft-kind'
  | 'wild-sea'
  | 'wind-life'
  | 'other-chemistry'
  | 'rock-lith'
  | 'bred-generator';

export interface BaseBodyDesign {
  readonly id: string;
  readonly sourceKind: BaseSourceKind;
  readonly kind: BodyKind;
  readonly trophic: SpeciesRecord['trophic'];
  readonly builderKind?: BuilderKind;
  readonly homeKind?: HomeKind;
  readonly home?: Partial<WorldLimitsInput>;
  readonly playerVisible: boolean;
  readonly imagined: boolean;
  readonly referenceMassKg: number;
  readonly referenceHeightM: number;
  readonly referenceLengthM: number;
  readonly canopyRadiusM: number;
  readonly densityKgM3: number;
  readonly rootPosM: Vec3;
  readonly parts: readonly BasePartSpec[];
  readonly coatWord: CoatWord;
  readonly patternWord: PatternWord;
  readonly primaryRgb: Vec3;
  readonly secondaryRgb: Vec3;
  readonly bioluminescenceWPerSr: number;
  readonly eyeCount: number;
  readonly eyeRadiusM: number;
  readonly voiceKind: VoiceOrgan['kind'];
  readonly mouthKind: MouthOrgan['kind'];
  readonly coatRoughness: number;
  readonly habits?: Habits;
  readonly evergreen?: boolean;
  readonly leansShare?: number;
  readonly anatomyPlan?: AnatomyPlan;
}

const PARKED_EXACT = new Set([
  'red-deer',
  'deer',
  'roe-deer',
  'fallow-deer',
  'stag',
  'hind',
  'fawn',
  'pigeon',
  'rock-dove',
  'bird',
  'birds',
  'earth-birds',
  'sparrow',
  'crow',
  'raven',
  'gull',
  'hawk',
  'eagle',
  'owl',
  'duck',
  'mallard',
  'swan',
  'goose',
]);

export function isParkedDesignId(designId: string): boolean {
  const clean = designId.trim().toLowerCase();
  if (PARKED_EXACT.has(clean)) return true;
  return /(^|[-_\s])(deer|red-deer|stag|hind|pigeon|bird|birds|sparrow|gull|eagle|owl)($|[-_\s])/.test(clean);
}

export const DEFAULT_LIMITS_BY_ROLE: Readonly<Record<BasePartSpec['role'], readonly [Vec3, Vec3]>> = {
  trunk: [[-0.22, -0.25, -0.18], [0.22, 0.25, 0.18]],
  neck: [[-0.58, -0.48, -0.35], [0.58, 0.48, 0.35]],
  head: [[-0.75, -0.65, -0.52], [0.68, 0.65, 0.52]],
  leg: [[-1.15, -0.35, -0.28], [1.05, 0.38, 0.28]],
  arm: [[-1.35, -0.75, -0.65], [1.35, 0.85, 0.65]],
  wing: [[-1.05, -0.55, -0.45], [1.15, 0.55, 0.45]],
  fin: [[-0.85, -0.55, -0.45], [0.85, 0.55, 0.45]],
  tail: [[-0.68, -0.72, -0.35], [0.78, 0.72, 0.35]],
  horn: [[-0.03, -0.03, -0.03], [0.03, 0.03, 0.03]],
  stem: [[-0.12, -0.12, -0.06], [0.12, 0.12, 0.06]],
  bough: [[-0.28, -0.28, -0.16], [0.28, 0.28, 0.16]],
  root: [[-0.05, -0.05, -0.04], [0.05, 0.05, 0.04]],
  rib: [[-0.08, -0.08, -0.05], [0.08, 0.08, 0.05]],
  ear: [[-0.85, -0.85, -0.95], [0.85, 0.85, 0.95]],
  feeler: [[-1.1, -1.1, -0.75], [1.1, 1.1, 0.75]],
  float: [[-0.18, -0.18, -0.12], [0.18, 0.18, 0.12]],
  digit: [[-0.6, -0.35, -0.2], [0.6, 0.35, 0.2]],
};

function mapAnatomyTaskToRole(task: string, id: string): BasePartSpec['role'] {
  const low = id.toLowerCase();
  if (task === 'bear') return 'leg';
  if (task === 'reach' || task === 'hold') return 'arm';
  if (task === 'head') return 'head';
  if (task === 'neck') return 'neck';
  if (task === 'sail') return low.includes('fin') ? 'fin' : 'wing';
  if (task === 'steer') return low.includes('tail') ? 'tail' : 'fin';
  if (task === 'feel') return low.includes('ear') ? 'ear' : 'feeler';
  if (task === 'filter') return 'rib';
  if (low.includes('horn') || low.includes('crest') || low.includes('tusk')) return 'horn';
  if (low.includes('tail')) return 'tail';
  return 'trunk';
}

type Placed = Pick<BasePartSpec, 'parentPartId' | 'attachShare' | 'forwardOffsetM' | 'sideOffsetM' | 'upOffsetM'>;
function placedOn(limb: Limb, parentPartId: string | null): Placed {
  const { parent } = limb;
  if (!parent) return { parentPartId, attachShare: 0, sideOffsetM: 0, upOffsetM: 0 };
  const J = parent.joints, long = J.slice(1).map((b, i) => Math.hypot(b[0] - J[i]![0], b[1] - J[i]![1], b[2] - J[i]![2]));
  let left = Math.min(1, Math.max(0, limb.at)) * long.reduce((sum, m) => sum + m, 0), piece = 0;
  while (piece < long.length - 1 && left > long[piece]!) left -= long[piece++]!;
  const along = Math.min(1, left / long[piece]!), a = J[piece]!, b = J[piece + 1]!, off = (axis: 0 | 1 | 2) => limb.joints[0]![axis] - a[axis] - (b[axis] - a[axis]) * along;
  return { parentPartId, attachShare: (piece + along) / long.length, forwardOffsetM: off(0), sideOffsetM: off(1), upOffsetM: off(2) };
}

const LEAST_PIECE_M = 0.004, LEAST_RADIUS_M = 0.0015, SPROUTS_LATE = 0.22, DEGREES = 180 / Math.PI;
function piecesOf({ joints, a: { w } }: Limb): BaseSegmentSpec[] {
  return joints.slice(1).map((b, i) => {
    const a = joints[i]!, x = b[0] - a[0], y = b[1] - a[1], z = b[2] - a[2], lengthM = Math.hypot(x, y, z), at = joints.length > 2 ? i / (joints.length - 2) : 0.5;
    return { lengthM: Math.max(LEAST_PIECE_M, lengthM), pitchDeg: Math.asin(Math.max(-1, Math.min(1, z / Math.max(lengthM, 1e-9)))) * DEGREES, yawDeg: Math.atan2(y, x) * DEGREES, radiusM: Math.max(LEAST_RADIUS_M, w[Math.min(w.length - 1, Math.floor(at * w.length))]!) };
  });
}

interface Grew { readonly part: BasePartSpec; readonly limb: Limb }
function partsOfPlan(plan: AnatomyPlan, grown: readonly Limb[]): BasePartSpec[] {
  const parts: BasePartSpec[] = [], by = new Map<string, readonly Grew[]>();
  let legPairs = 0;
  for (const ax of plan.axes) {
    const role = mapAnatomyTaskToRole(ax.does, ax.id), [limitsMinRad, limitsMaxRad] = DEFAULT_LIMITS_BY_ROLE[role], rows = role === 'leg' ? ax.row?.n ?? 1 : 1, mine: Grew[] = [];
    for (const on of ax.on ? by.get(ax.on) ?? [] : [undefined]) {
      const limbs = grown.filter(l => l.a === ax && l.side === 1 && l.parent === on?.limb);
      for (let r = 0; r < rows; r++) {
        const limb = limbs[r * (ax.ring ?? 1)];
        if (!limb) continue;
        const branch = on && ax.on ? on.part.id.slice(ax.on.length) : '';
        mine.push({ limb, part: {
          id: `${ax.id}${branch}${rows > 1 ? `_${r}` : ''}`, role, ...placedOn(limb, on?.part.id ?? parts[0]?.id ?? null), mirrorPair: !!ax.pair || !!on?.part.mirrorPair, pairIndex: role === 'leg' ? legPairs++ : 0, ringCount: ax.ring ?? on?.part.ringCount ?? 1,
          sproutAgeShare: role === 'horn' ? SPROUTS_LATE : 0, segments: piecesOf(limb), limitsMinRad, limitsMaxRad, ...role === 'leg' && { footKind: ax.sole !== undefined ? 'pad' : 'claw' },
        } });
      }
    }
    by.set(ax.id, mine); parts.push(...mine.map(m => m.part));
  }
  return parts;
}

export interface PlannedAnimal { readonly plan: AnatomyPlan; readonly coat?: Coat; readonly world?: string; readonly glow?: readonly number[] }
export function designOfPlan(id: string, entry: PlannedAnimal): BaseBodyDesign {
  const plan = entry.plan;
  const grownLimbs = growAnatomyLimbs(plan);

  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;
  let minZ = Infinity;
  let maxZ = -Infinity;
  let approxVolumeM3 = 0;

  for (const limb of grownLimbs) {
    for (let i = 0; i < limb.st.length; i++) {
      const st = limb.st[i]!;
      minX = Math.min(minX, st.p[0] - st.w);
      maxX = Math.max(maxX, st.p[0] + st.w);
      minY = Math.min(minY, st.p[1] - st.w);
      maxY = Math.max(maxY, st.p[1] + st.w);
      minZ = Math.min(minZ, st.p[2] - st.d);
      maxZ = Math.max(maxZ, st.p[2] + st.d);
      if (i > 0 && !limb.a.hidden && !limb.a.thread) {
        const prev = limb.st[i - 1]!;
        const ds = Math.hypot(st.p[0] - prev.p[0], st.p[1] - prev.p[1], st.p[2] - prev.p[2]);
        approxVolumeM3 += Math.PI * 0.5 * (st.w * st.d + prev.w * prev.d) * ds;
      }
    }
  }

  const heightM = Math.max(0.15, Number.isFinite(maxZ - minZ) ? maxZ - Math.min(0, minZ) : 1.2);
  const lengthM = Math.max(0.15, Number.isFinite(maxX - minX) ? maxX - minX : 1.4);
  const densityKgM3 = plan.density > 0 ? plan.density : 1020;
  const massKg = Math.max(0.2, approxVolumeM3 * densityKgM3 * 0.86);

  const rootPosM: Vec3 = plan.axes[0]?.root ? [...plan.axes[0].root] : [0, 0, heightM * 0.5], parts = partsOfPlan(plan, grownLimbs), hasLegs = parts.some(p => p.role === 'leg'), hasFins = parts.some(p => p.role === 'fin');

  const glow = entry.glow ? entry.glow.reduce((sum, v) => sum + v, 0) / 3 : 0;
  const eyeCount = (plan.eyes ?? []).reduce((sum, e) => sum + ((e.pair ?? true) ? 2 : 1), 0);
  const eyeRadiusM = plan.eyes?.[0]?.r ?? Math.max(0.004, heightM * 0.018);
  const seed = byName(0x42415345, 'species', id);
  const own = Object.values(entry.coat ?? {})[0], three = (c: readonly number[]): Vec3 => [c[0] ?? 0, c[1] ?? 0, c[2] ?? 0];
  const primaryRgb: Vec3 = own?.back ? three(own.back) : [0.34 + 0.22 * draw(seed, 'coat.r'), 0.29 + 0.18 * draw(seed, 'coat.g'), 0.22 + 0.15 * draw(seed, 'coat.b')];

  return {
    id,
    sourceKind: 'plans-design',
    kind: 'animal',
    trophic: hasFins && !hasLegs ? 'carnivore' : 'herbivore',
    playerVisible: true,
    imagined: true,
    referenceMassKg: massKg,
    referenceHeightM: heightM,
    referenceLengthM: lengthM,
    canopyRadiusM: Math.max(lengthM, maxY - minY) * 0.5,
    densityKgM3,
    rootPosM,
    parts,
    coatWord: densityKgM3 < 850 ? 'skin' : 'hide' in (plan.axes[0] ?? {}) ? 'skin' : 'scale',
    patternWord: glow > 0 ? 'spotted' : 'countershaded',
    primaryRgb,
    secondaryRgb: own?.belly ? three(own.belly) : [primaryRgb[0] * 1.25, primaryRgb[1] * 1.22, primaryRgb[2] * 1.18],
    bioluminescenceWPerSr: glow,
    eyeCount,
    eyeRadiusM,
    voiceKind: densityKgM3 < 850 ? 'air-sac' : 'larynx',
    mouthKind: 'jaw',
    coatRoughness: 0.62,
    ...entry.world === 'stillsea' && { habits: { breath: GILLS }, home: IN_THE_SEA },
    anatomyPlan: plan,
  };
}

export function adaptTreeSpeciesBase(id: string, sp: TreeSpecies, imagined = false): BaseBodyDesign {
  const heightM = Math.max(0.25, sp.H);
  const trunkRadiusM = Math.max(0.015, sp.D * 0.5);
  const crownRadiusM = Math.max(0.15, sp.R);
  // source: Chave et al. 2014 Global Change Biology 20:3177-3190 pantropical tree allometry AGB ~ 0.0673 * (rho * D^2 * H)^0.976 + foliage mass
  const woodDensityKgM3 = sp.form === 'column' ? 480 : 630;
  const trunkVolM3 = Math.PI * trunkRadiusM * trunkRadiusM * heightM * 0.42;
  const crownMassKg = Math.PI * crownRadiusM * crownRadiusM * Math.max(0.4, sp.lai) * 0.14;
  const massKg = Math.max(0.35, trunkVolM3 * woodDensityKgM3 * 1.32 + crownMassKg);

  const stemCount = Math.max(1, sp.stems ?? 1);
  const boughCount = Math.max(3, Math.min(12, sp.limbs || (sp.whorl ? sp.whorl.n * 2 : 6)));
  const parts: BasePartSpec[] = [];

  parts.push({
    id: 'stem_crown',
    role: 'stem',
    parentPartId: null,
    attachShare: 0,
    sideOffsetM: 0,
    upOffsetM: 0,
    mirrorPair: false,
    pairIndex: 0,
    ringCount: 1,
    sproutAgeShare: 0,
    segments: [
      { lengthM: heightM * Math.max(0.18, sp.base), pitchDeg: 90, yawDeg: 0, radiusM: trunkRadiusM },
      { lengthM: heightM * (1 - Math.max(0.18, sp.base)) * 0.55, pitchDeg: 89, yawDeg: 0, radiusM: trunkRadiusM * 0.68 },
      { lengthM: heightM * (1 - Math.max(0.18, sp.base)) * 0.45, pitchDeg: 90, yawDeg: 0, radiusM: Math.max(sp.tip, trunkRadiusM * 0.28) },
    ],
    limitsMinRad: DEFAULT_LIMITS_BY_ROLE.stem[0],
    limitsMaxRad: DEFAULT_LIMITS_BY_ROLE.stem[1],
    footKind: 'root-crown',
  });

  if (stemCount > 1) {
    for (let s = 1; s < Math.min(5, stemCount); s++) {
      const yawDeg = (360 * s) / Math.min(5, stemCount);
      parts.push({
        id: `stem_${s}`,
        role: 'stem',
        parentPartId: 'stem_crown',
        attachShare: 0.04,
        sideOffsetM: 0,
        upOffsetM: 0,
        mirrorPair: false,
        pairIndex: s,
        ringCount: 1,
        sproutAgeShare: 0.05 * s,
        segments: [
          { lengthM: heightM * 0.48, pitchDeg: 72, yawDeg, radiusM: trunkRadiusM * 0.72 },
          { lengthM: heightM * 0.42, pitchDeg: 80, yawDeg, radiusM: Math.max(sp.tip, trunkRadiusM * 0.32) },
        ],
        limitsMinRad: DEFAULT_LIMITS_BY_ROLE.bough[0],
        limitsMaxRad: DEFAULT_LIMITS_BY_ROLE.bough[1],
      });
    }
  }

  for (let b = 0; b < boughCount; b++) {
    const frac = boughCount > 1 ? b / (boughCount - 1) : 0.5;
    const attach = Math.min(0.95, Math.max(0.2, sp.base + (0.92 - sp.base) * frac));
    // source: phyllotactic golden angle 137.507764 deg around trunk axis
    const yawDeg = (b * 137.507764) % 360;
    const profileShare = Math.max(0.22, sp.profile(frac));
    const boughLenM = Math.max(0.12, crownRadiusM * profileShare);
    const elevationDeg = sp.form === 'palm' ? 35 - 55 * frac : 48 - 32 * (1 - frac);
    parts.push({
      id: `bough_${b}`,
      role: 'bough',
      parentPartId: 'stem_crown',
      attachShare: attach,
      sideOffsetM: 0,
      upOffsetM: 0,
      mirrorPair: false,
      pairIndex: b,
      ringCount: 1,
      sproutAgeShare: 0.06 + 0.52 * frac,
      segments: [
        { lengthM: boughLenM * 0.56, pitchDeg: elevationDeg, yawDeg, radiusM: Math.max(sp.tip * 1.8, trunkRadiusM * 0.28 * (1 - 0.5 * frac)) },
        { lengthM: boughLenM * 0.44, pitchDeg: elevationDeg - 12 * (sp.sag ?? 0.2), yawDeg: yawDeg + 8, radiusM: Math.max(sp.tip, trunkRadiusM * 0.12) },
      ],
      limitsMinRad: DEFAULT_LIMITS_BY_ROLE.bough[0],
      limitsMaxRad: DEFAULT_LIMITS_BY_ROLE.bough[1],
    });
  }

  const rootCount = Math.min(6, Math.max(3, sp.roots ?? 4));
  for (let r = 0; r < rootCount; r++) {
    const yawDeg = (360 * r) / rootCount + 19;
    parts.push({
      id: `root_${r}`,
      role: 'root',
      parentPartId: 'stem_crown',
      attachShare: 0,
      sideOffsetM: 0,
      upOffsetM: 0,
      mirrorPair: false,
      pairIndex: r,
      ringCount: 1,
      sproutAgeShare: 0,
      segments: [{ lengthM: Math.max(0.18, trunkRadiusM * 2.6), pitchDeg: -26, yawDeg, radiusM: trunkRadiusM * 0.42 }],
      limitsMinRad: DEFAULT_LIMITS_BY_ROLE.root[0],
      limitsMaxRad: DEFAULT_LIMITS_BY_ROLE.root[1],
    });
  }

  const barkTop = sp.bark.top;
  return {
    id,
    sourceKind: 'flora-tree',
    kind: 'plant',
    trophic: 'autotroph',
    playerVisible: true,
    imagined,
    referenceMassKg: massKg,
    referenceHeightM: heightM,
    referenceLengthM: crownRadiusM * 2,
    canopyRadiusM: crownRadiusM,
    densityKgM3: woodDensityKgM3,
    rootPosM: [0, 0, 0],
    parts,
    coatWord: sp.felt && sp.felt > 0.3 ? 'felt' : 'bark',
    patternWord: 'veined',
    primaryRgb: [barkTop[0], barkTop[1], barkTop[2]],
    secondaryRgb: sp.pigment.dusk ? [0.24, 0.11, 0.13] : [0.18, 0.36, 0.12],
    bioluminescenceWPerSr: 0,
    eyeCount: 0,
    eyeRadiusM: 0,
    voiceKind: 'silent',
    mouthKind: 'leaf-canopy',
    coatRoughness: 0.62,
    ...sp.evergreen !== undefined && { evergreen: sp.evergreen }, leansShare: treeYieldsToLean(sp.form),
  };
}

export function adaptReefSpeciesBase(base: ReefSpeciesBase): BaseBodyDesign {
  const widthM = 0.5 * (base.widthRangeM[0] + base.widthRangeM[1]);
  const heightM = Math.max(0.08, widthM * base.heightOverWidth);
  const seed = byName(0x52454546, 'species', base.id);
  const segs = growCoralBranches(base, seed, widthM);
  const densityKgM3 = base.group === 'stony-coral' ? 1950 : base.group === 'vent' ? 1450 : 1035;
  const volM3 = segs.reduce((sum, s) => {
    const len = Math.hypot(s.endM[0] - s.startM[0], s.endM[1] - s.startM[1], s.endM[2] - s.startM[2]);
    const r = 0.5 * (s.radiusStartM + s.radiusEndM);
    return sum + Math.PI * r * r * len;
  }, 0);
  const massKg = Math.max(0.08, volM3 * densityKgM3);

  const parts: BasePartSpec[] = segs.map((s, idx) => {
    const dx = s.endM[0] - s.startM[0];
    const dy = s.endM[1] - s.startM[1];
    const dz = s.endM[2] - s.startM[2];
    const len = Math.max(0.005, Math.hypot(dx, dy, dz));
    const pitchDeg = (Math.asin(Math.max(-1, Math.min(1, dz / len))) * 180) / Math.PI;
    const yawDeg = (Math.atan2(dy, dx) * 180) / Math.PI;
    const role: BasePartSpec['role'] = idx === 0 ? 'stem' : 'bough';
    const lim = base.limpShare > 0.05 ? DEFAULT_LIMITS_BY_ROLE.bough : DEFAULT_LIMITS_BY_ROLE.root;
    return {
      id: idx === 0 ? 'holdfast' : `branch_${idx}`,
      role,
      parentPartId: s.parentIndex < 0 ? null : s.parentIndex === 0 ? 'holdfast' : `branch_${s.parentIndex}`,
      attachShare: idx === 0 ? 0 : 1,
      sideOffsetM: 0,
      upOffsetM: 0,
      mirrorPair: false,
      pairIndex: idx,
      ringCount: 1,
      sproutAgeShare: idx === 0 ? 0 : Math.min(0.65, 0.04 * idx),
      segments: [{ lengthM: len, pitchDeg, yawDeg, radiusM: Math.max(0.0015, 0.5 * (s.radiusStartM + s.radiusEndM)) }],
      limitsMinRad: lim[0],
      limitsMaxRad: lim[1],
      ...(idx === 0 ? { footKind: 'holdfast' as FootOrgan['kind'] } : {}),
    };
  });

  const builderKind: BuilderKind | undefined = base.builder
    ? base.group === 'weed'
      ? base.form === 'sargassum' as string ? 'float' : 'mat'
      : 'coral'
    : undefined;

  return {
    id: base.id,
    sourceKind: 'reef-colony',
    kind: base.kingdom === 'plant' ? 'plant' : base.builder ? 'builder' : 'animal',
    trophic: base.trophic,
    ...(builderKind ? { builderKind } : {}),
    homeKind: 'reef',
    home: IN_THE_SEA,
    playerVisible: true,
    imagined: false,
    referenceMassKg: massKg,
    referenceHeightM: heightM,
    referenceLengthM: widthM,
    canopyRadiusM: widthM * 0.5,
    densityKgM3,
    rootPosM: [0, 0, 0],
    parts,
    coatWord: base.group === 'stony-coral' ? 'shell' : base.kingdom === 'plant' ? 'leaf' : 'jelly',
    patternWord: 'mottled',
    primaryRgb: base.primaryRgb,
    secondaryRgb: base.secondaryRgb,
    bioluminescenceWPerSr: base.id === 'reef-torch' ? 0.04 : 0,
    eyeCount: 0,
    eyeRadiusM: 0,
    voiceKind: 'silent',
    mouthKind: base.kingdom === 'plant' ? 'leaf-canopy' : base.group === 'vent' ? 'chemo-root' : 'filter-comb',
    coatRoughness: 0.62,
  };
}

// source: src/makers/fauna/aloft/kinds.ts, `base` and `way` of each
const GAS_BORNE: ReadonlySet<string> = new Set(['hollowhill', 'strainling', 'mistcomb', 'sablecap', 'glassberry', 'glimnet']), GUEST = 'reeffan';
export const WING_CHORD = 0.25;
const ALOFT_HALF_SPAN = 0.84;
function adaptAloftKindBase(name: string): BaseBodyDesign {
  const k = ALOFT_KINDS[name]!;
  const hull = k.parts.find(p => p.kind === 'hull')!;
  const rawLen = (hull && 'len' in hull ? Number(hull.len) : 12) * k.size;
  const lengthM = Math.max(0.35, rawLen);
  const maxShapeR = hull && 'shape' in hull && Array.isArray(hull.shape)
    ? Math.max(...hull.shape.map((row: number[]) => (row[1] ?? 1) * k.size))
    : lengthM * 0.25;
  const heightM = Math.max(0.25, maxShapeR * 2);
  const hasSpars = k.parts.some(p => p.kind === 'spars');
  const isFloater = GAS_BORNE.has(name), isGuest = name === GUEST, volumeM3 = (4 / 3) * Math.PI * maxShapeR * maxShapeR * (lengthM * 0.5), skinM2 = 2 * Math.PI * maxShapeR * lengthM;
  // source: src/makers/fauna/aloft/air.ts, heaviest: a flier of m kilograms has 0.18 m^(2/3) m2 of wing
  const wingM2 = 2 * WING_CHORD * (ALOFT_HALF_SPAN * lengthM) ** 2, flies = hasSpars && !isFloater && !isGuest, massKg = Math.min(flies ? (wingM2 / 0.18) ** 1.5 : Infinity, floatMassKg(skinM2 + (flies ? 2 * wingM2 : 0))), densityKgM3 = massKg / volumeM3, home = airOfAloft(name);

  const parts: BasePartSpec[] = [
    {
      id: 'gas_hull',
      role: isFloater ? 'float' : isGuest ? 'stem' : 'trunk',
      parentPartId: null,
      attachShare: 0,
      sideOffsetM: 0,
      upOffsetM: 0,
      mirrorPair: false,
      pairIndex: 0,
      ringCount: 1,
      sproutAgeShare: 0,
      segments: [
        { lengthM: lengthM * 0.5, pitchDeg: isFloater ? -90 : 0, yawDeg: 0, radiusM: maxShapeR * 0.82 },
        { lengthM: lengthM * 0.5, pitchDeg: isFloater ? -90 : -3, yawDeg: 0, radiusM: maxShapeR * 0.54 },
      ],
      limitsMinRad: DEFAULT_LIMITS_BY_ROLE.float[0],
      limitsMaxRad: DEFAULT_LIMITS_BY_ROLE.float[1],
    },
  ];

  if (hasSpars) {
    parts.push({
      id: 'sail_wing',
      role: isFloater ? 'fin' : 'wing',
      parentPartId: 'gas_hull',
      attachShare: 0.36,
      sideOffsetM: maxShapeR * 0.65,
      upOffsetM: 0,
      mirrorPair: true,
      pairIndex: 0,
      ringCount: 1,
      sproutAgeShare: 0.08,
      segments: [
        { lengthM: lengthM * 0.46, pitchDeg: 8, yawDeg: 82, radiusM: Math.max(0.01, maxShapeR * 0.09) },
        { lengthM: lengthM * 0.38, pitchDeg: -4, yawDeg: 96, radiusM: Math.max(0.005, maxShapeR * 0.04) },
      ],
      limitsMinRad: DEFAULT_LIMITS_BY_ROLE.wing[0],
      limitsMaxRad: DEFAULT_LIMITS_BY_ROLE.wing[1],
    });
  }

  parts.push({
    id: 'trailing_skirt',
    role: 'feeler',
    parentPartId: 'gas_hull',
    attachShare: 0.94,
    sideOffsetM: 0,
    upOffsetM: 0,
    mirrorPair: false,
    pairIndex: 0,
    ringCount: 4,
    sproutAgeShare: 0.12,
    segments: [
      { lengthM: lengthM * 0.62, pitchDeg: -76, yawDeg: 0, radiusM: Math.max(0.004, maxShapeR * 0.04) },
      { lengthM: lengthM * 0.48, pitchDeg: -84, yawDeg: 0, radiusM: Math.max(0.002, maxShapeR * 0.02) },
    ],
    limitsMinRad: DEFAULT_LIMITS_BY_ROLE.feeler[0],
    limitsMaxRad: DEFAULT_LIMITS_BY_ROLE.feeler[1],
  });

  const builderKind: BuilderKind | undefined = name === 'hollowhill' || name === 'sablecap' || name === 'mistcomb'
    ? 'float'
    : name === 'glimnet'
      ? 'web'
      : undefined;

  return {
    id: `aloft-${name}`,
    sourceKind: 'aloft-kind',
    kind: builderKind ? 'builder' : 'animal',
    trophic: k.way.includes('drink the light') || k.way.includes('drink the red star') || name === 'glassberry' ? 'autotroph' : k.way.includes('drops, opens and takes') ? 'carnivore' : 'filter',
    ...(builderKind ? { builderKind } : {}),
    homeKind: 'giants-air',
    ...home && { home },
    playerVisible: true,
    imagined: true,
    referenceMassKg: massKg,
    referenceHeightM: heightM,
    referenceLengthM: lengthM,
    canopyRadiusM: Math.max(maxShapeR, lengthM * 0.45),
    densityKgM3,
    rootPosM: [0, 0, heightM * 0.6],
    parts,
    coatWord: isFloater ? 'jelly' : 'skin',
    patternWord: 'banded',
    primaryRgb: k.world === 'rubicel' ? [0.16, 0.08, 0.11] : k.world === 'ambergate' ? [0.64, 0.52, 0.22] : [0.48, 0.28, 0.22],
    secondaryRgb: [0.24, 0.58, 0.62],
    bioluminescenceWPerSr: k.world === 'ember' || name === 'hollowhill' || name === 'strainling' ? 0.12 : 0,
    eyeCount: name === 'stayer' || name === 'nightjib' ? 2 : 0,
    eyeRadiusM: name === 'stayer' || name === 'nightjib' ? Math.max(0.012, heightM * 0.03) : 0,
    voiceKind: isFloater ? 'air-sac' : 'syrinx-sac',
    mouthKind: 'filter-comb',
    coatRoughness: 0.62,
  };
}

export type WindBodyLogic = 'reed-organ' | 'ripple-lattice' | 'cilia-mat' | 'whorl-crown' | 'gorge-span' | 'bellows-bladder';

// source: briefs_jobs_wind-life.md — six distinct non-green body logics shaped by wind harvest, vortex shedding, and drag relief
export function makeWindLifeBase(logic: WindBodyLogic, seed: number): BaseBodyDesign {
  const heightByLogic: Record<WindBodyLogic, number> = {
    'reed-organ': 2.2,
    'ripple-lattice': 0.85,
    'cilia-mat': 0.22,
    'whorl-crown': 1.65,
    'gorge-span': 1.4,
    'bellows-bladder': 1.15,
  };
  const widthByLogic: Record<WindBodyLogic, number> = {
    'reed-organ': 0.9,
    'ripple-lattice': 2.4,
    'cilia-mat': 1.8,
    'whorl-crown': 1.5,
    'gorge-span': 4.6,
    'bellows-bladder': 1.3,
  };
  const heightM = heightByLogic[logic] * (0.88 + 0.24 * draw(seed, 'wind.h'));
  const widthM = widthByLogic[logic] * (0.88 + 0.24 * draw(seed, 'wind.w'));
  const wood = stuffById('oak timber'), stuff = wood.ok ? wood.value : broken('no oak timber among the stuffs');
  const massKg = Math.max(0.4, heightM * widthM * (logic === 'cilia-mat' ? 6.5 : 11.2));

  const parts: BasePartSpec[] = [
    {
      id: 'anchor_holdfast',
      role: 'stem',
      parentPartId: null,
      attachShare: 0,
      sideOffsetM: 0,
      upOffsetM: 0,
      mirrorPair: false,
      pairIndex: 0,
      ringCount: 1,
      sproutAgeShare: 0,
      segments: [{ lengthM: heightM * 0.35, pitchDeg: 90, yawDeg: 0, radiusM: Math.max(0.02, widthM * 0.08) }],
      limitsMinRad: DEFAULT_LIMITS_BY_ROLE.stem[0],
      limitsMaxRad: DEFAULT_LIMITS_BY_ROLE.stem[1],
      footKind: 'holdfast',
    },
  ];

  const vaneCount = logic === 'cilia-mat' ? 8 : logic === 'gorge-span' ? 2 : 5;
  for (let i = 0; i < vaneCount; i++) {
    const yawDeg = logic === 'gorge-span' ? (i === 0 ? 0 : 180) : (360 * i) / vaneCount;
    const pitchDeg = logic === 'gorge-span' ? 8 : logic === 'cilia-mat' ? 68 : 54;
    parts.push({
      id: `vane_${i}`,
      role: 'bough',
      parentPartId: 'anchor_holdfast',
      attachShare: logic === 'cilia-mat' ? 0.3 : 0.85,
      sideOffsetM: 0,
      upOffsetM: 0,
      mirrorPair: false,
      pairIndex: i,
      ringCount: 1,
      sproutAgeShare: 0.05 * i,
      segments: [
        { lengthM: widthM * 0.34, pitchDeg, yawDeg, radiusM: Math.max(0.008, widthM * 0.035) },
        { lengthM: widthM * 0.28, pitchDeg: pitchDeg - 14, yawDeg: yawDeg + 12, radiusM: Math.max(0.004, widthM * 0.018) },
      ],
      limitsMinRad: [-0.65, -0.65, -0.4],
      limitsMaxRad: [0.65, 0.65, 0.4],
    });
  }

  const builderKind: BuilderKind | undefined = logic === 'cilia-mat' || logic === 'ripple-lattice'
    ? 'mat'
    : logic === 'gorge-span'
      ? 'web'
      : undefined;

  return {
    id: `wind-${logic}`,
    sourceKind: 'wind-life',
    kind: builderKind ? 'builder' : 'plant',
    trophic: 'windtroph',
    ...(builderKind ? { builderKind } : {}),
    homeKind: 'wind-fed',
    playerVisible: true,
    imagined: true,
    referenceMassKg: massKg,
    referenceHeightM: heightM,
    referenceLengthM: widthM,
    canopyRadiusM: widthM * 0.5,
    densityKgM3: stuff.density.value,
    rootPosM: [0, 0, 0],
    parts,
    coatWord: logic === 'bellows-bladder' ? 'skin' : 'chitin',
    patternWord: 'banded',
    // source: briefs_jobs_wind-life.md — dark rust, amber, soot, horn structural pigments (non-photosynthetic, never chlorophyll green)
    primaryRgb: [0.31, 0.17, 0.12],
    secondaryRgb: [0.48, 0.32, 0.19],
    bioluminescenceWPerSr: 0,
    eyeCount: 0,
    eyeRadiusM: 0,
    voiceKind: logic === 'reed-organ' || logic === 'bellows-bladder' ? 'reed-flute' : 'silent',
    mouthKind: 'wind-vane',
    coatRoughness: 0.62,
  };
}

// source: src/makers/alien/life-core/lith.ts — radially symmetric squat stone block with spiral limbs, zero face/eyes, never player-visible
export function makeHiddenLithBase(id: string, seed: number, radiusM = 0.42, limbCount = 5): BaseBodyDesign {
  const heightM = radiusM * 1.12;
  // source: lith.ts density 2900 kg/m^3 * packing 0.62 * pi * R^2 * H
  const massKg = 2900 * 0.62 * Math.PI * radiusM * radiusM * heightM;
  const parts: BasePartSpec[] = [
    {
      id: 'hub',
      role: 'trunk',
      parentPartId: null,
      attachShare: 0,
      sideOffsetM: 0,
      upOffsetM: 0,
      mirrorPair: false,
      pairIndex: 0,
      ringCount: 1,
      sproutAgeShare: 0,
      segments: [{ lengthM: heightM * 0.64, pitchDeg: 90, yawDeg: 0, radiusM: radiusM * 0.62 }],
      limitsMinRad: [-0.04, -0.04, -0.04],
      limitsMaxRad: [0.04, 0.04, 0.04],
    },
  ];
  for (let i = 0; i < limbCount; i++) {
    const azDeg = (360 * i) / limbCount + 14 * (draw(seed, 'lith.az', i) - 0.5);
    const sizeShare = 1 - (0.34 * i) / Math.max(1, limbCount - 1);
    parts.push({
      id: `block_${i}`,
      role: 'leg',
      parentPartId: 'hub',
      attachShare: 0.6,
      sideOffsetM: 0,
      upOffsetM: 0,
      mirrorPair: false,
      pairIndex: i,
      ringCount: 1,
      sproutAgeShare: i < 4 ? 0 : Math.min(0.85, 0.14 * (i - 3)),
      segments: [
        { lengthM: radiusM * 0.52 * sizeShare, pitchDeg: -32, yawDeg: azDeg, radiusM: radiusM * 0.24 * sizeShare },
        { lengthM: radiusM * 0.44 * sizeShare, pitchDeg: -74, yawDeg: azDeg, radiusM: radiusM * 0.2 * sizeShare },
      ],
      limitsMinRad: [-0.28, -0.18, -0.12],
      limitsMaxRad: [0.28, 0.18, 0.12],
      footKind: 'pad',
    });
  }

  return {
    id,
    sourceKind: 'rock-lith',
    kind: 'lith',
    trophic: 'chemotroph',
    homeKind: 'rock-world',
    playerVisible: false,
    imagined: true,
    referenceMassKg: massKg,
    referenceHeightM: heightM,
    referenceLengthM: radiusM * 2,
    canopyRadiusM: radiusM,
    densityKgM3: 2900 * 0.62,
    rootPosM: [0, 0, heightM * 0.36],
    parts,
    coatWord: 'stone',
    patternWord: 'plain',
    primaryRgb: [0.24, 0.23, 0.22],
    secondaryRgb: [0.29, 0.27, 0.25],
    bioluminescenceWPerSr: 0,
    eyeCount: 0,
    eyeRadiusM: 0,
    voiceKind: 'silent',
    mouthKind: 'chemo-root',
    coatRoughness: 0.62,
  };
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

export function listBaseBodyDesigns(options: { readonly includeImagined?: boolean; readonly includeInternalHidden?: boolean } = {}): readonly BaseBodyDesign[] {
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

