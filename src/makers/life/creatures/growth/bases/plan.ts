import { byName, draw } from '../../../../../core/random/chain';
import { type Limb, type Plan as AnatomyPlan, limbs as growAnatomyLimbs } from '../../../fauna/plans/anatomy';
import type { Coat } from '../../../fauna/plans/cover';
import { IN_THE_SEA } from '../../home-air';
import { GILLS } from '../../media';
import { DEFAULT_LIMITS_BY_ROLE, type BaseBodyDesign, type BasePartSpec, type BaseSegmentSpec } from './design';
import type { Vec3 } from '../types';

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
  const J = parent.joints;
  const long = J.slice(1).map((b, i) => Math.hypot(b[0] - J[i]![0], b[1] - J[i]![1], b[2] - J[i]![2]));
  let left = Math.min(1, Math.max(0, limb.at)) * long.reduce((sum, m) => sum + m, 0);
  let piece = 0;
  while (piece < long.length - 1 && left > long[piece]!) left -= long[piece++]!;
  const along = Math.min(1, left / long[piece]!);
  const a = J[piece]!;
  const b = J[piece + 1]!;
  const off = (axis: 0 | 1 | 2) => limb.joints[0]![axis] - a[axis] - (b[axis] - a[axis]) * along;
  return {
    parentPartId,
    attachShare: (piece + along) / long.length,
    forwardOffsetM: off(0),
    sideOffsetM: off(1),
    upOffsetM: off(2),
  };
}

const LEAST_PIECE_M = 0.004;
const LEAST_RADIUS_M = 0.0015;
const SPROUTS_LATE = 0.22;
const DEGREES = 180 / Math.PI;

function piecesOf({ joints, a: { w } }: Limb): BaseSegmentSpec[] {
  return joints.slice(1).map((b, i) => {
    const a = joints[i]!;
    const x = b[0] - a[0];
    const y = b[1] - a[1];
    const z = b[2] - a[2];
    const lengthM = Math.hypot(x, y, z);
    const at = joints.length > 2 ? i / (joints.length - 2) : 0.5;
    return {
      lengthM: Math.max(LEAST_PIECE_M, lengthM),
      pitchDeg: Math.asin(Math.max(-1, Math.min(1, z / Math.max(lengthM, 1e-9)))) * DEGREES,
      yawDeg: Math.atan2(y, x) * DEGREES,
      radiusM: Math.max(LEAST_RADIUS_M, w[Math.min(w.length - 1, Math.floor(at * w.length))]!),
    };
  });
}

interface Grew { readonly part: BasePartSpec; readonly limb: Limb }

function partsOfPlan(plan: AnatomyPlan, grown: readonly Limb[]): BasePartSpec[] {
  const parts: BasePartSpec[] = [];
  const by = new Map<string, readonly Grew[]>();
  let legPairs = 0;
  for (const ax of plan.axes) {
    const role = mapAnatomyTaskToRole(ax.does, ax.id);
    const [limitsMinRad, limitsMaxRad] = DEFAULT_LIMITS_BY_ROLE[role];
    const rows = role === 'leg' ? ax.row?.n ?? 1 : 1;
    const mine: Grew[] = [];
    for (const on of ax.on ? by.get(ax.on) ?? [] : [undefined]) {
      const limbs = grown.filter(l => l.a === ax && l.side === 1 && l.parent === on?.limb);
      for (let r = 0; r < rows; r++) {
        const limb = limbs[r * (ax.ring ?? 1)];
        if (!limb) continue;
        const branch = on && ax.on ? on.part.id.slice(ax.on.length) : '';
        mine.push({
          limb,
          part: {
            id: `${ax.id}${branch}${rows > 1 ? `_${r}` : ''}`,
            role,
            ...placedOn(limb, on?.part.id ?? parts[0]?.id ?? null),
            mirrorPair: !!ax.pair || !!on?.part.mirrorPair,
            pairIndex: role === 'leg' ? legPairs++ : 0,
            ringCount: ax.ring ?? on?.part.ringCount ?? 1,
            sproutAgeShare: role === 'horn' ? SPROUTS_LATE : 0,
            segments: piecesOf(limb),
            limitsMinRad,
            limitsMaxRad,
            ...(role === 'leg' && { footKind: ax.sole !== undefined ? 'pad' : 'claw' }),
          },
        });
      }
    }
    by.set(ax.id, mine);
    parts.push(...mine.map(m => m.part));
  }
  return parts;
}

export interface PlannedAnimal {
  readonly plan: AnatomyPlan;
  readonly coat?: Coat;
  readonly world?: string;
  readonly glow?: readonly number[];
}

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

  const rootPosM: Vec3 = plan.axes[0]?.root ? [...plan.axes[0].root] : [0, 0, heightM * 0.5];
  const parts = partsOfPlan(plan, grownLimbs);
  const hasLegs = parts.some(p => p.role === 'leg');
  const hasFins = parts.some(p => p.role === 'fin');

  const glow = entry.glow ? entry.glow.reduce((sum, v) => sum + v, 0) / 3 : 0;
  const eyeCount = (plan.eyes ?? []).reduce((sum, e) => sum + ((e.pair ?? true) ? 2 : 1), 0);
  const eyeRadiusM = plan.eyes?.[0]?.r ?? Math.max(0.004, heightM * 0.018);
  const seed = byName(0x42415345, 'species', id);
  const own = Object.values(entry.coat ?? {})[0];
  const three = (c: readonly number[]): Vec3 => [c[0] ?? 0, c[1] ?? 0, c[2] ?? 0];
  const primaryRgb: Vec3 = own?.back
    ? three(own.back)
    : [0.34 + 0.22 * draw(seed, 'coat.r'), 0.29 + 0.18 * draw(seed, 'coat.g'), 0.22 + 0.15 * draw(seed, 'coat.b')];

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
    ...(entry.world === 'stillsea' && { habits: { breath: GILLS }, home: IN_THE_SEA }),
    anatomyPlan: plan,
  };
}
