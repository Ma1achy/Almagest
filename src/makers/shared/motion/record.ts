import { foldedLimb, type FoldedLimb } from './folding';
import { failed, succeeded, type Result } from '../../../core/result';
import { PI, dsin, vAdd, vLen, vSub, vUnit, type Vec3 } from './det';

export interface MaterialRecord {
  substance: string;
  densityKgM3: number;
  modulusPa: number;
  dampingRatio: number;
}

export interface JointLimitsRad {
  min: Vec3;
  max: Vec3;
  spinAxis?: Vec3;
}

export interface FootSpec {
  soleRadiusM: number;
  printLengthM: number;
  grip: number;
  pad?: boolean;
}

export interface JointRecord {
  id: string;
  parent: string | null;
  restOffsetM: Vec3;
  restDir?: Vec3;
  lengthM: number;
  radiusM: number;
  massKg?: number;
  limitsRad: JointLimitsRad;
  foot?: FootSpec;
}

export interface LegChainRecord {
  id: string;
  role: 'leg';
  joints: readonly string[];
  side: -1 | 0 | 1;
  pair: number;
  poleDir: Vec3;
  canGallop?: boolean;
  lander?: boolean;
}

export interface ArmChainRecord {
  id: string;
  role: 'arm';
  joints: readonly string[];
  poleDir: Vec3;
  targetKey?: string;
  gripperJoint?: string;
}

export interface LookChainRecord {
  id: string;
  role: 'look';
  joints: readonly string[];
  targetKey?: string;
  meanSaccadeS?: number;
  rangeRad?: number;
}

export interface WingChainRecord {
  id: string;
  role: 'wing';
  joints: readonly string[];
  side: -1 | 1;
  spanM: number;
  areaM2: number;
  glideShare?: number;
}

export interface SwimChainRecord {
  id: string;
  role: 'swim' | 'fin';
  joints: readonly string[];
  side: -1 | 0 | 1;
  amplitudeShare: number;
  eelShare: number;
}

export interface WheelChainRecord {
  id: string;
  role: 'wheel';
  axleJoint: string;
  steerJoint?: string;
  suspensionJoint?: string;
  radiusM: number;
  side: -1 | 0 | 1;
  travelM: number;
}

export interface SwingChainRecord {
  id: string;
  role: 'swing';
  kind: 'tail' | 'ear' | 'tentacle' | 'bough' | 'rope';
  joints: readonly string[];
  naturalHz?: number;
  dampingRatio?: number;
  dragPerS?: number;
  windAreaM2?: number;
  buoyancyShare?: number;
  targetKey?: string;
}

export type ChainRecord =
  | LegChainRecord
  | ArmChainRecord
  | LookChainRecord
  | WingChainRecord
  | SwimChainRecord
  | WheelChainRecord
  | SwingChainRecord;

export interface BodyRecord {
  id: string;
  material: MaterialRecord;
  grounded?: boolean;
  trunkHalfLengthM: number;
  trunkHalfWidthM: number;
  bellyClearanceM: number;
  spineFlexRad?: number;
  spineSideBendRad?: number;
  joints: readonly JointRecord[];
  chains: readonly ChainRecord[];
  ranges?: Readonly<Record<string, readonly [number, number]>>;
}

export interface EnvironmentSpec {
  readonly gravityMps2: number;
  readonly airDensityKgM3?: number;
  readonly fluidDensityKgM3?: number;
  readonly groundHeightM?: (xM: number, yM: number) => number;
  readonly windSpeedMps?: number;
  readonly windYawRad?: number;
  readonly windRoughness?: number;
  readonly canopyHeightM?: number;
  readonly seed?: number;
}

export interface CompiledJoint {
  index: number;
  parentIndex: number;
  record: JointRecord;
  massKg: number;
  restWorldM: [number, number, number];
  restDirWorld: [number, number, number];
  orderDepth: number;
}

export interface CompiledLeg {
  chain: LegChainRecord;
  jointIndices: readonly number[];
  linkLengthsM: readonly number[];
  totalReachM: number;
  limb?: FoldedLimb;
  minReachM: number;
  restHipM: Vec3;
  restFootM: Vec3;
  weightShare: number;
  soleRadiusM: number;
  printLengthM: number;
}

export interface CompiledBody {
  record: BodyRecord;
  trunkHalfLengthM: number;
  trunkHalfWidthM: number;
  joints: readonly CompiledJoint[];
  indexById: ReadonlyMap<string, number>;
  legs: readonly CompiledLeg[];
  legPairCount: number;
  canGallop: boolean;
  totalMassKg: number;
  comRestM: [number, number, number];
  hipHeightM: number;
  legFreeStrideM: number;
  heightM: number;
  reachM: number;
  secondaryExcursionM: number;
  limbExcursionM: number;
}

export type BodyFault =
  | { kind: 'no-joints'; body: string }
  | { kind: 'duplicate-joint'; body: string; joint: string }
  | { kind: 'crossed-limits'; body: string; joint: string; axis: number }
  | { kind: 'missing-parent'; body: string; joint: string; parent: string }
  | { kind: 'ring-of-joints'; body: string; joint: string }
  | { kind: 'second-root'; body: string; joint: string }
  | { kind: 'missing-joint'; body: string; chain: string; joint: string }
  | { kind: 'short-leg'; body: string; chain: string };

const jointsOf = (chain: ChainRecord): readonly string[] =>
  chain.role === 'wheel' ? [chain.axleJoint, ...[chain.steerJoint, chain.suspensionJoint].filter(id => id !== undefined)] : chain.joints;

function parentsFirst(record: BodyRecord): Result<JointRecord[], BodyFault> {
  const body = record.id;
  if (!record.joints.length) return failed({ kind: 'no-joints', body });
  const byId = new Map<string, JointRecord>();
  for (const j of record.joints) {
    if (byId.has(j.id)) return failed({ kind: 'duplicate-joint', body, joint: j.id });
    const axis = j.limitsRad.min.findIndex((min, a) => min > j.limitsRad.max[a]!);
    if (axis >= 0) return failed({ kind: 'crossed-limits', body, joint: j.id, axis });
    byId.set(j.id, j);
  }
  const ordered: JointRecord[] = [], placed = new Set<string>();
  for (const start of record.joints) {
    const line: JointRecord[] = [];
    for (let j = start; !placed.has(j.id);) {
      if (line.includes(j)) return failed({ kind: 'ring-of-joints', body, joint: j.id });
      line.push(j);
      if (j.parent === null) break;
      const parent = byId.get(j.parent);
      if (!parent) return failed({ kind: 'missing-parent', body, joint: j.id, parent: j.parent });
      j = parent;
    }
    for (const j of line.reverse()) {
      if (j.parent === null && ordered.length) return failed({ kind: 'second-root', body, joint: j.id });
      placed.add(j.id);
      ordered.push(j);
    }
  }
  for (const chain of record.chains) {
    const missing = jointsOf(chain).find(id => !byId.has(id));
    if (missing !== undefined) return failed({ kind: 'missing-joint', body, chain: chain.id, joint: missing });
    if (chain.role === 'leg' && chain.joints.length < 2) return failed({ kind: 'short-leg', body, chain: chain.id });
  }
  return succeeded(ordered);
}

const compiled = new WeakMap<BodyRecord, Result<CompiledBody, BodyFault>>();

export function compileBody(record: BodyRecord): Result<CompiledBody, BodyFault> {
  let had = compiled.get(record);
  if (!had) {
    const ordered = parentsFirst(record);
    compiled.set(record, had = ordered.ok ? succeeded(assembled(record, ordered.value)) : ordered);
  }
  return had;
}

function farthestSwungM(
  record: BodyRecord,
  joints: readonly CompiledJoint[],
  indexById: ReadonlyMap<string, number>,
  roles: readonly ChainRecord['role'][] = ['leg', 'arm', 'look', 'wing', 'swim', 'fin', 'wheel', 'swing'],
): number {
  const freeRad = new Float64Array(joints.length);
  for (const chain of record.chains) if (roles.includes(chain.role)) {
    for (const id of jointsOf(chain)) {
      const { min, max, spinAxis } = joints[indexById.get(id)!]!.record.limitsRad;
      const most = min.map((lo, axis) => spinAxis && Math.abs(spinAxis[axis]!) > 0.5 ? 0 : Math.max(-lo, max[axis]!));
      freeRad[indexById.get(id)!] = vLen([most[0]!, most[1]!, most[2]!]);
    }
  }
  const beyondM = joints.map(j => j.record.lengthM);
  for (let i = joints.length - 1; i > 0; i--) {
    const { parentIndex, record: { restOffsetM } } = joints[i]!;
    beyondM[parentIndex] = Math.max(beyondM[parentIndex]!, vLen(restOffsetM) + beyondM[i]!);
  }
  const swungM = new Float64Array(joints.length);
  joints.forEach(({ parentIndex }, i) => {
    swungM[i] = (parentIndex < 0 ? 0 : swungM[parentIndex]!) + 2 * beyondM[i]! * dsin(0.5 * Math.min(PI, freeRad[i]!));
  });
  return Math.max(...swungM);
}

function assembled(record: BodyRecord, ordered: readonly JointRecord[]): CompiledBody {
  const indexById = new Map<string, number>();
  ordered.forEach((j, idx) => indexById.set(j.id, idx));

  const firstChildOffset = new Map<string, Vec3>();
  for (const j of ordered) {
    if (j.parent !== null && !firstChildOffset.has(j.parent) && vLen(j.restOffsetM) > 1e-6) {
      firstChildOffset.set(j.parent, j.restOffsetM);
    }
  }

  const compiledJoints: CompiledJoint[] = [];
  let totalMassKg = 0;
  let comX = 0, comY = 0, comZ = 0;
  let minZ = Infinity, maxZ = -Infinity, maxRadiusM = 0;

  for (let i = 0; i < ordered.length; i++) {
    const j = ordered[i]!;
    const parentIndex = j.parent === null ? -1 : indexById.get(j.parent)!;
    const parent = parentIndex >= 0 ? compiledJoints[parentIndex]! : null;
    const restWorldM: [number, number, number] = parent
      ? vAdd(parent.restWorldM, j.restOffsetM)
      : [j.restOffsetM[0], j.restOffsetM[1], j.restOffsetM[2]];
    const dirHint = j.restDir ?? firstChildOffset.get(j.id) ?? [0, 0, -1];
    const restDirWorld = vUnit(dirHint, [0, 0, -1]);
    const volumeM3 = PI * Math.max(j.radiusM, 1e-4) * Math.max(j.radiusM, 1e-4) * Math.max(j.lengthM, 1e-4);
    const massKg = j.massKg ?? Math.max(1e-4, volumeM3 * record.material.densityKgM3);
    const orderDepth = parent ? parent.orderDepth + 1 : 0;

    totalMassKg += massKg;
    const segMid = vAdd(restWorldM, restDirWorld, 0.5 * j.lengthM);
    comX += massKg * segMid[0];
    comY += massKg * segMid[1];
    comZ += massKg * segMid[2];
    minZ = Math.min(minZ, restWorldM[2], restWorldM[2] + restDirWorld[2] * j.lengthM);
    maxZ = Math.max(maxZ, restWorldM[2] + j.radiusM, restWorldM[2] + restDirWorld[2] * j.lengthM + j.radiusM);
    maxRadiusM = Math.max(maxRadiusM, vLen(restWorldM) + j.lengthM + j.radiusM);

    compiledJoints.push({ index: i, parentIndex, record: j, massKg, restWorldM, restDirWorld, orderDepth });
  }

  const comRestM: [number, number, number] = totalMassKg > 0
    ? [comX / totalMassKg, comY / totalMassKg, comZ / totalMassKg]
    : [0, 0, 0];

  const legChains = record.chains.filter((c): c is LegChainRecord => c.role === 'leg');
  const rawLegs = legChains.map(chain => {
    const jointIndices = chain.joints.map(id => indexById.get(id)!);
    const linkLengthsM: number[] = [];
    for (let k = 0; k < jointIndices.length - 1; k++) {
      const a = compiledJoints[jointIndices[k]!]!.restWorldM;
      const b = compiledJoints[jointIndices[k + 1]!]!.restWorldM;
      linkLengthsM.push(Math.max(1e-4, vLen(vSub(b, a))));
    }
    const limb = foldedLimb(jointIndices.slice(1).map(i => compiledJoints[i]!.record.restOffsetM), jointIndices.map(i => compiledJoints[i]!.record.limitsRad));
    const totalReachM = limb ? limb.mostM + vLen(limb.soleM) : linkLengthsM.reduce((s, l) => s + l, 0);
    const longestLink = Math.max(...linkLengthsM);
    const minReachM = Math.max(0.05 * totalReachM, 2 * longestLink - totalReachM);
    const hipJoint = compiledJoints[jointIndices[0]!]!;
    const footJoint = compiledJoints[jointIndices[jointIndices.length - 1]!]!;
    const footSpec = footJoint.record.foot;
    return {
      chain,
      jointIndices,
      linkLengthsM,
      totalReachM,
      ...limb && { limb },
      minReachM,
      restHipM: hipJoint.restWorldM,
      restFootM: footJoint.restWorldM,
      soleRadiusM: footSpec?.soleRadiusM ?? footJoint.record.radiusM,
      printLengthM: footSpec?.printLengthM ?? Math.max(0.04, 2.5 * footJoint.record.radiusM),
    };
  });

  const legCount = rawLegs.length;
  const meanFootX = legCount ? rawLegs.reduce((s, l) => s + l.restFootM[0], 0) / legCount : 0;
  const varFootX = Math.max(1e-6, rawLegs.reduce((s, l) => s + (l.restFootM[0] - meanFootX) * (l.restFootM[0] - meanFootX), 0));
  const unnormShares = rawLegs.map(l => Math.max(0.03, 1 / Math.max(1, legCount) + ((comRestM[0] - meanFootX) * (l.restFootM[0] - meanFootX)) / varFootX));
  const shareSum = unnormShares.reduce((s, w) => s + w, 0) || 1;
  const legs: CompiledLeg[] = rawLegs.map((l, idx) => ({ ...l, weightShare: unnormShares[idx]! / shareSum }));

  const legPairCount = legs.length ? Math.max(...legs.map(l => l.chain.pair)) + 1 : 0;
  const canGallop = legs.some(l => !!l.chain.canGallop) && legPairCount === 2;
  const hipHeightM = legs.length
    ? legs.reduce((s, l) => s + Math.max(1e-3, l.restHipM[2] - l.restFootM[2] + l.soleRadiusM), 0) / legs.length
    : Math.max(0.1, maxZ - Math.min(0, minZ));
  const heightM = Math.max(0.05, maxZ - minZ);

  const secondaryExcursionM = farthestSwungM(record, compiledJoints, indexById, ['swing', 'look', 'arm']);
  const limbExcursionM = farthestSwungM(record, compiledJoints, indexById);

  // source: Bainbridge 1958, J. Exp. Biol. 35:109: a fish goes 0.6 to 0.7 of its length for each beat of the tail.
  const legFreeStrideM = record.chains.some(c => c.role === 'swim') ? 1.3 * record.trunkHalfLengthM : hipHeightM;

  return {
    record,
    trunkHalfLengthM: record.trunkHalfLengthM,
    trunkHalfWidthM: record.trunkHalfWidthM,
    joints: compiledJoints,
    indexById,
    legs,
    legPairCount,
    canGallop,
    totalMassKg,
    comRestM,
    hipHeightM,
    legFreeStrideM,
    heightM,
    reachM: Math.max(maxRadiusM + limbExcursionM, 0.25),
    secondaryExcursionM,
    limbExcursionM,
  };
}
