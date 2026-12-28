import { SplatArchetype, SplatComponent } from '../../types';
import type { SplatBufferWriter } from '../writer';
import { DUST_STRIDE } from '../strides';

export function writeDust(
  writer: SplatBufferWriter, scratch: Float32Array, absorbedBolLum1e6Lsun: number,
  nActive: number, nEff: number, exactBudgetMode: boolean, useColumn: boolean,
  discMass: number, discBudget: number, discIR: number, otherIR: number,
) {
  const correction = discMass > 0 ? discBudget / discMass : 1;
  const denom = Math.max(otherIR + correction * discIR, 1e-12);
  for (let i = 0; i < nActive; i++) {
    const o = i * DUST_STRIDE;
    const entrance = exactBudgetMode ? 1.0 : Math.min(Math.max(nEff - i, 0.0), 1.0);
    const weight = scratch[o + 16] === 2 ? 1 : entrance * (scratch[o + 16] ? correction : 1);
    const irWeight = scratch[o + 11] ?? 0;
    const irBolLum = weight * ((absorbedBolLum1e6Lsun * irWeight) / denom);
    const tauEff = weight * (scratch[o + 10] ?? 0);
    writer.emit({
      x: scratch[o + 0] ?? 0,
      y: scratch[o + 1] ?? 0,
      z: scratch[o + 2] ?? 0,
      sx: scratch[o + 3] ?? 0.08,
      sy: scratch[o + 4] ?? 0.03,
      sz: scratch[o + 5] ?? 0.015,
      qx: scratch[o + 6] ?? 0,
      qy: scratch[o + 7] ?? 0,
      qz: scratch[o + 8] ?? 0,
      qw: scratch[o + 9] ?? 1,
      lum1e6Lsun: useColumn ? irBolLum : Math.max(irBolLum, 1e-7),
      u0: scratch[o + 12] ?? 0.03,
      u1: scratch[o + 13] ?? 0.2,
      tauV0: tauEff,
      microDetail: scratch[o + 15] ?? 1.28,
      dustOrNeb: scratch[o + 14] ?? 0.08,
      clsId: 0,
      component: SplatComponent.DUST_EMISSION,
      archetype: SplatArchetype.FRACTAL_DUST,
      isDustEmission: true,
      isDustExtinction: true,
      seedId: 100000 + i,
    });
  }
}
