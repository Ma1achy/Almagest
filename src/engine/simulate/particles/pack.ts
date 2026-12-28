import type { ParticleMarkShape, ParticleSourceRecord } from '../../../makers/shared/particles/types';
import type { ParticleWindow, SplitTicks } from '../../../makers/shared/particles/window';

import type { ParticleGroup } from './levels';

export const SOURCE_CFG_FLOATS = 46;
export const SOURCE_HEADER_WORDS = 8;
export const SOURCE_TIMING_WORDS = 9;

const ONE_BY_ONE: ParticleGroup = { stride: 1, gathered: 0 };

const SHAPE_CODES: Readonly<Record<ParticleMarkShape, number>> = {
  disc: 0,
  square: 1,
  diamond: 2,
  cross: 3,
  pin: 4,
};

interface MutableNumberList {
  [index: number]: number;
}

export function packSourceConfigInto(
  source: ParticleSourceRecord,
  cfgTarget: MutableNumberList,
  cfgOffset: number,
  wordsTarget: MutableNumberList,
  wordsOffset: number,
  group: ParticleGroup = ONE_BY_ONE,
  pxPerM = 0,
): void {
  const { emission, body, forces, optical, termination } = source.parts;
  let flags = 0;
  if (emission.spawnShape === 'disc') flags |= 1;
  if (body.quadraticDrag) flags |= 2;
  if (termination.endsAtGround) flags |= 4;
  if (termination.endsAtWater) flags |= 8;
  if (termination.underwater) flags |= 16;
  if (body.flatPlate) flags |= 32;
  if (optical.periodicFlash) flags |= 64;
  if (optical.thermalCooling) flags |= 128;

  wordsTarget[wordsOffset + 0] = source.seed >>> 0;
  wordsTarget[wordsOffset + 1] = flags >>> 0;
  wordsTarget[wordsOffset + 2] = forces.gridSteps >>> 0;
  wordsTarget[wordsOffset + 3] = group.stride;
  wordsTarget[wordsOffset + 4] = optical.colourRgba >>> 0;
  wordsTarget[wordsOffset + 5] = SHAPE_CODES[optical.markShape] >>> 0;
  wordsTarget[wordsOffset + 6] = (source.frameIndex ?? 0) >>> 0;
  wordsTarget[wordsOffset + 7] = source.surface.waterLevelM !== null ? 1 : 0;

  cfgTarget[cfgOffset + 0] = Math.fround(source.originM[0]);
  cfgTarget[cfgOffset + 1] = Math.fround(source.originM[1]);
  cfgTarget[cfgOffset + 2] = Math.fround(source.originM[2]);
  cfgTarget[cfgOffset + 3] = Math.fround(emission.halfExtentM[0]);
  cfgTarget[cfgOffset + 4] = Math.fround(emission.halfExtentM[1]);
  cfgTarget[cfgOffset + 5] = Math.fround(emission.halfExtentM[2]);
  cfgTarget[cfgOffset + 6] = Math.fround(emission.initialVelocityMps[0]);
  cfgTarget[cfgOffset + 7] = Math.fround(emission.initialVelocityMps[1]);
  cfgTarget[cfgOffset + 8] = Math.fround(emission.initialVelocityMps[2]);
  cfgTarget[cfgOffset + 9] = Math.fround(emission.velocitySpreadMps);
  cfgTarget[cfgOffset + 10] = Math.fround(emission.maxLifeS);
  cfgTarget[cfgOffset + 11] = Math.fround(emission.lifeJitter);

  cfgTarget[cfgOffset + 12] = Math.fround(body.diameterRangeM[0]);
  cfgTarget[cfgOffset + 13] = Math.fround(body.diameterRangeM[1]);
  cfgTarget[cfgOffset + 14] = Math.fround(body.particleDensityKgM3);
  cfgTarget[cfgOffset + 15] = Math.fround(source.fluidDensityKgM3);
  cfgTarget[cfgOffset + 16] = Math.fround(body.terminalSpeedMps);
  cfgTarget[cfgOffset + 17] = Math.fround(body.flutterAmplitudeM);
  cfgTarget[cfgOffset + 18] = Math.fround(body.flutterHz);
  cfgTarget[cfgOffset + 19] = Math.fround(source.activeRateShare);

  cfgTarget[cfgOffset + 20] = Math.fround(source.gravityMps2[0]);
  cfgTarget[cfgOffset + 21] = Math.fround(source.gravityMps2[1]);
  cfgTarget[cfgOffset + 22] = Math.fround(source.gravityMps2[2]);
  cfgTarget[cfgOffset + 23] = Math.fround(forces.lightAccelerationMps2[0]);
  cfgTarget[cfgOffset + 24] = Math.fround(forces.lightAccelerationMps2[1]);
  cfgTarget[cfgOffset + 25] = Math.fround(forces.lightAccelerationMps2[2]);
  cfgTarget[cfgOffset + 26] = Math.fround(forces.thermalLiftMps);
  cfgTarget[cfgOffset + 27] = Math.fround(forces.thermalLiftScaleM);
  cfgTarget[cfgOffset + 28] = Math.fround(forces.orbitRadPerS);

  cfgTarget[cfgOffset + 29] = Math.fround(source.wind.referenceWindMps[0]);
  cfgTarget[cfgOffset + 30] = Math.fround(source.wind.referenceWindMps[1]);
  cfgTarget[cfgOffset + 31] = Math.fround(source.wind.referenceWindMps[2]);
  cfgTarget[cfgOffset + 32] = Math.fround(source.wind.gustAmplitudeMps);
  cfgTarget[cfgOffset + 33] = Math.fround(source.wind.roughnessLengthM);
  cfgTarget[cfgOffset + 34] = Math.fround(forces.vortexCoreRadiusM);
  cfgTarget[cfgOffset + 35] = Math.fround(forces.vortexSpinMps);

  cfgTarget[cfgOffset + 36] = Math.fround(source.surface.groundHeightAtOriginM);
  cfgTarget[cfgOffset + 37] = Math.fround(source.surface.groundSlopeX);
  cfgTarget[cfgOffset + 38] = Math.fround(source.surface.groundSlopeY);
  cfgTarget[cfgOffset + 39] = Math.fround(source.surface.waterLevelM ?? -1e9);
  cfgTarget[cfgOffset + 40] = Math.fround(optical.initialTemperatureK);
  cfgTarget[cfgOffset + 41] = Math.fround(optical.flashPeriodS);
  cfgTarget[cfgOffset + 42] = Math.fround(optical.emissivePowerW);
  cfgTarget[cfgOffset + 43] = Math.fround(optical.wayShutterS);
  cfgTarget[cfgOffset + 44] = Math.fround(group.gathered);
  cfgTarget[cfgOffset + 45] = Math.fround(pxPerM);
}

export function packTimingWordsInto(
  input: {
    readonly slotStepSplit: SplitTicks;
    readonly nowMinusBase: SplitTicks;
    readonly gridStepExp: number;
    readonly baseGridRemainder: SplitTicks;
    readonly baseWindRemainder: SplitTicks;
  },
  target: MutableNumberList,
  offset: number,
): void {
  target[offset + 0] = input.slotStepSplit.wholeSeconds >>> 0;
  target[offset + 1] = input.slotStepSplit.subTicks >>> 0;
  target[offset + 2] = (input.nowMinusBase.wholeSeconds | 0) >>> 0;
  target[offset + 3] = input.nowMinusBase.subTicks >>> 0;
  target[offset + 4] = input.gridStepExp >>> 0;
  target[offset + 5] = input.baseGridRemainder.wholeSeconds >>> 0;
  target[offset + 6] = input.baseGridRemainder.subTicks >>> 0;
  target[offset + 7] = input.baseWindRemainder.wholeSeconds >>> 0;
  target[offset + 8] = input.baseWindRemainder.subTicks >>> 0;
}

export function packWindowTimingInto(win: ParticleWindow, target: MutableNumberList, offset: number): void {
  packTimingWordsInto(
    {
      slotStepSplit: win.slotStepSplit,
      nowMinusBase: win.nowMinusFirstSlot,
      gridStepExp: win.gridStepExp,
      baseGridRemainder: win.firstSlotGridRemainder,
      baseWindRemainder: win.firstSlotWindRemainder,
    },
    target,
    offset,
  );
}
