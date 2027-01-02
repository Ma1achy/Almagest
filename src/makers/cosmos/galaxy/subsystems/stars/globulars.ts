import * as det from '../../../../../core/math/det';
import { randF32 } from '../../../../../core/random/rng';
import { STREAM_PHOTO_KNOTS } from '../../../../../universe/stream/names';
import { type GalaxyStructureContext } from '../galaxy-field';
import { boxMullerF32 } from '../disc/rotation';
import { C_GLOBULAR, type StarClusterBudgets } from './cluster-budgets';
import { kingTidalPerSigma } from './cluster-king';

export function emitGlobulars(input: {
  ctx: GalaxyStructureContext;
  budgets: StarClusterBudgets;
  p: GalaxyStructureContext['params'];
  seed: number;
  exact: boolean;
}) {
  const { ctx, budgets, p, seed, exact } = input;
  const gcStr = Math.min(Math.max(budgets.gcStrength, 0.0), 1.2);
  if (budgets.nGcMax > 0 && budgets.gcLum1e6LsunR > 1e-9 && (exact || gcStr > 1e-4)) {
    const gGc = exact ? 1.0 : det.pow(Math.min(gcStr, 1.0), 0.72);
    const nGcEff = gGc * budgets.nGcMax;
    const nGcActive = exact ? budgets.nGcMax : Math.min(budgets.nGcMax, Math.ceil(nGcEff));
    if (nGcActive > 0) {
      const qFlat = Math.min(Math.max(p.bulgeFlat, 0.22), 1.0);
      const isProlate = Boolean(p.prolate);
      const cB = det.cos(ctx.barAngleRad);
      const sB = det.sin(ctx.barAngleRad);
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
        const wGclf = det.pow10(Math.min(Math.max(0.38 * gMag, -0.85), 0.95));
        const entrance = exact ? 1.0 : Math.min(Math.max(nGcEff - i, 0.0), 1.0);
        gcWActiveSum += entrance * wGclf;

        const uR = randF32(seed, STREAM_PHOTO_KNOTS, id, 0);
        const uCos = 2 * randF32(seed, STREAM_PHOTO_KNOTS, id, 1) - 1;
        const phi = ctx.hand * 2 * Math.PI * randF32(seed, STREAM_PHOTO_KNOTS, id, 2);
        const uColor = randF32(seed, STREAM_PHOTO_KNOTS, id, 5);

        const r3 = rScale * (0.16 + 3.4 * det.pow(uR, 1.18));
        const sinTh = Math.sqrt(Math.max(1 - uCos * uCos, 0));
        const lx = r3 * sinTh * det.cos(phi);
        const ly = r3 * sinTh * det.sin(phi) * (isProlate ? qFlat : 0.92);
        const lz = r3 * uCos * (isProlate ? qFlat * 0.96 : 0.52 + 0.48 * qFlat);

        let wx = cB * lx - sB * ly;
        let wy = sB * lx + cB * ly;
        let wz = lz;

        const isRedGc = uColor < 0.62 * det.exp(-r3 / Math.max(1.8 * rScale, 0.15));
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
      const tidalScale = kingTidalPerSigma(C_GLOBULAR);
      const clusters = (ctx.clusters ??= []);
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
        const slot = clusters.length;
        const tidal = sz * tidalScale;
        clusters.push({
          slot,
          seed: 70000 + i,
          center: [wx, wy, wz],
          tidal: [tidal, tidal, tidal],
          quat: [0, 0, 0, 1],
          concentration: C_GLOBULAR,
          lum1e6LsunR: lum,
          logAgeYr: 10.06,
          logZSolar: logZ,
        });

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
            macroRootSlot: slot,
          });
        }
      }
    }
  }
}
