import { VolumeKind } from '../../types';
import { randF32 } from '../../../../../core/random/rng';
import { STREAM_PHOTO_KNOTS } from '../../../../../universe/stream/names';
import { SplatComponent } from '../../types';
import { type GalaxyStructureContext } from '../galaxy-field';
import { boxMullerF32 } from '../disc/rotation';
import type { SplatBufferWriter } from '../writer';
import { C_GLOBULAR, type StarClusterBudgets } from './cluster-budgets';

export function emitGlobulars(input: {
  writer: SplatBufferWriter;
  ctx: GalaxyStructureContext;
  budgets: StarClusterBudgets;
  p: GalaxyStructureContext['params'];
  seed: number;
  exact: boolean;
}) {
  const { writer, ctx, budgets, p, seed, exact } = input;
  const gcStr = Math.min(Math.max(budgets.gcStrength, 0.0), 1.2);
  if (budgets.nGcMax > 0 && budgets.gcLum1e6LsunR > 1e-9 && (exact || gcStr > 1e-4)) {
    const gGc = exact ? 1.0 : Math.pow(Math.min(gcStr, 1.0), 0.72);
    const nGcEff = gGc * budgets.nGcMax;
    const nGcActive = exact ? budgets.nGcMax : Math.min(budgets.nGcMax, Math.ceil(nGcEff));
    if (nGcActive > 0) {
      const qFlat = Math.min(Math.max(p.bulgeFlat, 0.22), 1.0);
      const isProlate = Boolean(p.prolate);
      const cB = Math.cos(ctx.barAngleRad);
      const sB = Math.sin(ctx.barAngleRad);
      const rScale =
        Math.max(p.bulgeSize * (1.0 + 0.38 * ctx.wEllip), 0.08) * (1.0 + 0.35 * Math.min(gcStr, 1.0));

      let gcWActiveSum = 0.0;
      const gcRecs = new Float32Array(nGcActive * 6);

      for (let i = 0; i < nGcActive; i++) {
        const id = 30000 + i;
        const gMag = boxMullerF32(
          randF32(seed, STREAM_PHOTO_KNOTS, id, 3),
          randF32(seed, STREAM_PHOTO_KNOTS, id, 4),
        );
        const wGclf = Math.pow(10.0, Math.min(Math.max(0.38 * gMag, -0.85), 0.95));
        const entrance = exact ? 1.0 : Math.min(Math.max(nGcEff - i, 0.0), 1.0);
        gcWActiveSum += entrance * wGclf;

        const uR = randF32(seed, STREAM_PHOTO_KNOTS, id, 0);
        const uCos = 2 * randF32(seed, STREAM_PHOTO_KNOTS, id, 1) - 1;
        const phi = 2 * Math.PI * randF32(seed, STREAM_PHOTO_KNOTS, id, 2);
        const uColor = randF32(seed, STREAM_PHOTO_KNOTS, id, 5);

        const r3 = rScale * (0.16 + 3.4 * Math.pow(uR, 1.18));
        const sinTh = Math.sqrt(Math.max(1 - uCos * uCos, 0));
        const lx = r3 * sinTh * Math.cos(phi);
        const ly = r3 * sinTh * Math.sin(phi) * (isProlate ? qFlat : 0.92);
        const lz = r3 * uCos * (isProlate ? qFlat * 0.96 : 0.52 + 0.48 * qFlat);

        let wx = cB * lx - sB * ly;
        let wy = sB * lx + cB * ly;
        let wz = lz;

        const isRedGc = uColor < 0.62 * Math.exp(-r3 / Math.max(1.8 * rScale, 0.15));
        const sz = 0.0018 + 0.0022 * Math.min(Math.sqrt(wGclf) * 0.4, 1.0);
        const o = i * 6;
        gcRecs[o + 0] = wx;
        gcRecs[o + 1] = wy;
        gcRecs[o + 2] = wz;
        gcRecs[o + 3] = sz;
        gcRecs[o + 4] = isRedGc ? -0.32 : -1.35;
        gcRecs[o + 5] = wGclf;
      }

      const denomGc = Math.max(gcWActiveSum, 1e-12);
      for (let i = 0; i < nGcActive; i++) {
        const o = i * 6;
        const entrance = exact ? 1.0 : Math.min(Math.max(nGcEff - i, 0.0), 1.0);
        const lum = entrance * ((budgets.gcLum1e6LsunR * (gcRecs[o + 5] ?? 1)) / denomGc);
        if (lum <= 1e-9) continue;

        const wx = gcRecs[o + 0] ?? 0;
        const wy = gcRecs[o + 1] ?? 0;
        const wz = gcRecs[o + 2] ?? 0;
        const sz = gcRecs[o + 3] ?? 0.0025;
        const logZ = gcRecs[o + 4] ?? -1.2;

        if (ctx.anchors.length < 1600 && entrance > 0.35) {
          ctx.anchors.push({
            x: wx,
            y: wy,
            z: wz,
            radius: sz * 4.2,
            lum1e6Lsun: lum,
            logAge: 10.06,
            logZ,
            kind: 0,
          });
        }

        writer.volumeCell({
          x: wx,
          y: wy,
          z: wz,
          sx: sz,
          sy: sz,
          sz,
          qx: 0,
          qy: 0,
          qz: 0,
          qw: 1,
          lum1e6Lsun: lum,
          u0: 10.06,
          u1: logZ,
          tauV0: 0,
          microDetail: C_GLOBULAR,
          dustOrNeb: 0,
          clsId: 0,
          component: SplatComponent.HALO,
          archetype: VolumeKind.CLUSTER,
          seedId: 70000 + i,
        });
      }
    }
  }
}
