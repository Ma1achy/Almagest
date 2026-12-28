import { draw } from '../../../../../core/random/chain';
import { broken } from '../../../../../core/result';
import { stuffById } from '../../../../../core/physics/matter/substances/face';
import { DEFAULT_LIMITS_BY_ROLE, type BaseBodyDesign, type BasePartSpec } from './design';
import type { BuilderKind } from '../types';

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
  const wood = stuffById('oak timber');
  const stuff = wood.ok ? wood.value : broken('no oak timber among the stuffs');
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

// source: src/makers/life/alien/genomes/lith.ts — radially symmetric squat stone block with spiral limbs, zero face/eyes, never player-visible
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
