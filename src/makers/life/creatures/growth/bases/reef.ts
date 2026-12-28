import { byName } from '../../../../../core/random/chain';
import { IN_THE_SEA } from '../../home-air';
import { growCoralBranches, type ReefSpeciesBase } from '../../reef-records';
import { DEFAULT_LIMITS_BY_ROLE, type BaseBodyDesign, type BasePartSpec } from './design';
import type { BuilderKind, FootOrgan } from '../types';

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
      ? base.form === ('sargassum' as string) ? 'float' : 'mat'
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
