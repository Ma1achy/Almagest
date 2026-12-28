import { SplatArchetype, SplatComponent } from '../types';
import { type GalaxyStructureContext } from './galaxy-field';
import { SplatBufferWriter } from './writer';
import { HII_STRIDE } from './strides';

export function writeRegions(input: {
  writer: SplatBufferWriter;
  ctx: GalaxyStructureContext;
  totalNebLum1e6LsunR: number;
  exactBudgetMode: boolean;
  p: GalaxyStructureContext['params'];
  nEff: number;
  nActive: number;
  scratch: Float32Array;
  wMaxSum: number;
}) {
  const { writer, ctx, totalNebLum1e6LsunR, exactBudgetMode, p, nEff, nActive, scratch, wMaxSum } = input;
  const denom = Math.max(wMaxSum, 1e-12);
  for (let i = 0; i < nActive; i++) {
    const o = i * HII_STRIDE;
    const entrance = exactBudgetMode ? 1.0 : Math.min(Math.max(nEff - i, 0.0), 1.0);
    const weight = scratch[o + 4] ?? 0;
    const lum = entrance * ((totalNebLum1e6LsunR * weight) / denom);
    if (lum <= 1e-9) continue;

    const rx = scratch[o + 0] ?? 0;
    const ry = scratch[o + 1] ?? 0;
    const rz = scratch[o + 2] ?? 0;
    const rSize = scratch[o + 3] ?? 0.025;
    const rAge = scratch[o + 5] ?? 6.25;
    const rLogZ = scratch[o + 6] ?? 0.0;
    const aspectE = scratch[o + 13] ?? 1.65;

    if (ctx.anchors.length < 1600 && rSize >= 0.014 && entrance > 0.35) {
      ctx.anchors.push({
        x: rx,
        y: ry,
        z: rz,
        radius: rSize * 1.55,
        lum1e6Lsun: lum,
        logAge: rAge,
        logZ: rLogZ,
        kind: 2,
      });
    }

    writer.emit({
      x: rx,
      y: ry,
      z: rz,
      sx: rSize * aspectE,
      sy: rSize / Math.sqrt(aspectE),
      sz: Math.min(rSize * 0.72, 0.023),
      qx: scratch[o + 8] ?? 0,
      qy: scratch[o + 9] ?? 0,
      qz: scratch[o + 10] ?? 0,
      qw: scratch[o + 11] ?? 1,
      lum1e6Lsun: lum,
      u0: rAge,
      u1: rLogZ,
      tauV0: 0,
      microDetail: p.tidalProgenitor ? 2.85 : 1.32,
      dustOrNeb: 0.96,
      clsId: 2,
      component: SplatComponent.CLUMP,
      archetype: SplatArchetype.HII_NEBULA,
      isDustExtinction: false,
      seedId: 50000 + (scratch[o + 12] ?? i),
    });
  }
}
