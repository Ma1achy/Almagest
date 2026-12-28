import { KINDS as ALOFT_KINDS } from '../../../fauna/aloft/kinds';
import { airOfAloft } from '../../home-air';
import { DEFAULT_LIMITS_BY_ROLE, WING_CHORD, type BaseBodyDesign, type BasePartSpec } from './design';
import { floatMassKg } from '../mass';
import type { BuilderKind } from '../types';

// source: src/makers/life/fauna/aloft/kinds.ts, `base` and `way` of each
const GAS_BORNE: ReadonlySet<string> = new Set(['hollowhill', 'strainling', 'mistcomb', 'sablecap', 'glassberry', 'glimnet']);
const GUEST = 'reeffan';
const ALOFT_HALF_SPAN = 0.84;

export function adaptAloftKindBase(name: string): BaseBodyDesign {
  const k = ALOFT_KINDS[name]!;
  const hull = k.parts.find(p => p.kind === 'hull')!;
  const rawLen = (hull && 'len' in hull ? Number(hull.len) : 12) * k.size;
  const lengthM = Math.max(0.35, rawLen);
  const maxShapeR = hull && 'shape' in hull && Array.isArray(hull.shape)
    ? Math.max(...hull.shape.map((row: number[]) => (row[1] ?? 1) * k.size))
    : lengthM * 0.25;
  const heightM = Math.max(0.25, maxShapeR * 2);
  const hasSpars = k.parts.some(p => p.kind === 'spars');
  const isFloater = GAS_BORNE.has(name);
  const isGuest = name === GUEST;
  const volumeM3 = (4 / 3) * Math.PI * maxShapeR * maxShapeR * (lengthM * 0.5);
  const skinM2 = 2 * Math.PI * maxShapeR * lengthM;
  // source: src/makers/life/fauna/aloft/air.ts, heaviest: a flier of m kilograms has 0.18 m^(2/3) m2 of wing
  const wingM2 = 2 * WING_CHORD * (ALOFT_HALF_SPAN * lengthM) ** 2;
  const flies = hasSpars && !isFloater && !isGuest;
  const massKg = Math.min(flies ? (wingM2 / 0.18) ** 1.5 : Infinity, floatMassKg(skinM2 + (flies ? 2 * wingM2 : 0)));
  const densityKgM3 = massKg / volumeM3;
  const home = airOfAloft(name);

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
    trophic: k.way.includes('drink the light') || k.way.includes('drink the red star') || name === 'glassberry'
      ? 'autotroph'
      : k.way.includes('drops, opens and takes')
        ? 'carnivore'
        : 'filter',
    ...(builderKind ? { builderKind } : {}),
    homeKind: 'giants-air',
    ...(home && { home }),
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
