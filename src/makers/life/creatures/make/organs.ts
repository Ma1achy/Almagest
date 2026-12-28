import { diatomicHeatRatio, gasSoundMS } from '../../../../core/physics/matter/gas-scale';
import { draw } from '../../../../core/random/chain';
import { pow } from '../../../../core/math/det';
import { eyes as anatomyEyes, limbs as growAnatomyLimbs } from '../../fauna/plans/anatomy';
import type { BaseBodyDesign } from '../growth/bases';
import type { EvaluatedIndividual } from '../growth/individual';
import type { CheckedPlanMetrics } from '../growth/limits';
import type { BodyKind, CoatSpec, MouthOrgan, SenseOrgan, Vec3, VoiceOrgan } from '../growth/types';
import { norm3, sub3, type RawJointEntry } from './graph';
import type { NormalizedSpecies } from './normalize';

export function buildOrgans(params: {
  readonly base: BaseBodyDesign;
  readonly norm: NormalizedSpecies;
  readonly kind: BodyKind;
  readonly preserveExact: boolean;
  readonly checked: CheckedPlanMetrics;
  readonly ind: EvaluatedIndividual;
  readonly totalMassKg: number;
  readonly heightScale: number;
  readonly headEntry: RawJointEntry;
  readonly neckJointId: string;
}): { senses: SenseOrgan[]; voice: VoiceOrgan; mouth: MouthOrgan; coat: CoatSpec } {
  const { base, norm, kind, preserveExact, checked, ind, totalMassKg, heightScale, headEntry, neckJointId } = params;

  const senses: SenseOrgan[] = [];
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
  const { pressurePa, airDensityKgM3, heatRatio, medium } = norm.world;
  const soundSpeedMS = medium === 'water' ? 1480
    : airDensityKgM3 > 0 ? gasSoundMS(heatRatio ?? diatomicHeatRatio, pressurePa / airDensityKgM3) : 0;
  const tractLengthM = kind === 'animal' ? Math.max(0.015, 0.14 * pow(totalMassKg, 1 / 3)) : Math.max(0.08, checked.heightM * 0.35);
  const vocalActive = soundSpeedMS > 0 && base.voiceKind !== 'silent' && (kind === 'animal' || base.voiceKind === 'reed-flute');
  const fundamentalHz = vocalActive
    ? Math.max(14, Math.min(9000, (soundSpeedMS / (4 * tractLengthM)) * 0.52 * ind.voicePitchScale))
    : 0;
  const breathCapacityM3 = kind === 'animal' ? (0.055 * totalMassKg) / 1000 * (1 + checked.gillShare) : 0;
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
    bioluminescenceWPerSr: base.bioluminescenceWPerSr > 0
      || (norm.world.medium === 'water' && norm.world.lightFluxWM2 < 0.02 && draw(norm.seed, 'coat.lamp') > 0.35)
      ? Math.max(base.bioluminescenceWPerSr, 0.04)
      : 0,
    cause: `${base.coatWord} (${base.patternWord}) adapted to ${norm.world.temperatureK.toFixed(0)} K and ${norm.world.starTempK.toFixed(0)} K spectrum`,
  };

  return { senses, voice, mouth, coat };
}
