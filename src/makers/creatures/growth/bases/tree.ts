import type { Species as TreeSpecies } from '../../../flora/growth/grow';
import { DEFAULT_LIMITS_BY_ROLE, type BaseBodyDesign, type BasePartSpec } from './design';
import { treeYieldsToLean } from '../vary-tree';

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
    ...(sp.evergreen !== undefined && { evergreen: sp.evergreen }),
    leansShare: treeYieldsToLean(sp.form),
  };
}
