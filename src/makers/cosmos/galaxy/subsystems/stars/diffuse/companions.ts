import { VolumeKind } from '../../../types';
import { randF32 } from '../../../../../../core/random/rng';
import { STREAM_PHOTO_STELLAR, STREAM_PHOTO_VARIATION } from '../../../../../../universe/stream/names';
import { SplatComponent } from '../../../types';
import { smoothstep01 } from '../../galaxy-field';
import { boxMullerF32, quatFromTangentAndNormal } from '../../disc/rotation';
import { sampleSpheroid } from './spheroid';
import type { stellarPlan } from './allocation';

const ID_DWARFS = 950000;
const ID_STATIC_MERGER = 1000000;

export function emitDwarfs(plan: ReturnType<typeof stellarPlan>) {
  const {
    writer, totalStellarLum1e6LsunR, exactBudgetMode, compVal, fDwarfComps,
    nDwarfPerSat, seed
  } = plan;
  if (nDwarfPerSat > 0 && fDwarfComps > 1e-6 && (exactBudgetMode || compVal > 1e-4)) {
    const satEnvs = [
      smoothstep01(0.0, 0.25, compVal),
      smoothstep01(0.22, 0.55, compVal),
      smoothstep01(0.50, 0.85, compVal),
    ];
    const baseSatLum = (totalStellarLum1e6LsunR * 0.085) / 3.0;
    for (let s = 0; s < 3; s++) {
      const env = exactBudgetMode ? 1.0 : satEnvs[s]!;
      if (env <= 1e-4) continue;
      const rSat = 3.2 + 1.8 * randF32(seed, STREAM_PHOTO_VARIATION, 950 + s, 0);
      const aSat = 2.0 * Math.PI * randF32(seed, STREAM_PHOTO_VARIATION, 950 + s, 1);
      const zSat = (randF32(seed, STREAM_PHOTO_VARIATION, 950 + s, 2) - 0.5) * 1.6;
      const reSat = 0.16 + 0.12 * randF32(seed, STREAM_PHOTO_VARIATION, 950 + s, 3);
      sampleSpheroid({
        writer,
        seed: (seed + 31337 * (s + 1)) >>> 0,
        idBase: ID_DWARFS + s * 10000,
        nSplats: nDwarfPerSat,
        totalLum: exactBudgetMode ? (totalStellarLum1e6LsunR * fDwarfComps) / 3.0 : baseSatLum * env,
        cx: rSat * Math.cos(aSat),
        cy: rSat * Math.sin(aSat),
        cz: zSat,
        rEff: reSat,
        sersicN: 1.5 + 1.2 * (s % 2),
        qFlat: 0.72,
        prolate: false,
        coreBreak: 0,
        baseAngleRad: aSat + 0.5,
        twistDeg: 0,
        component: SplatComponent.BULGE,
      });
    }
  }
}

export function emitMerger(plan: ReturnType<typeof stellarPlan>) {
  const {
    writer, ctx, totalStellarLum1e6LsunR, exactBudgetMode, sepVal,
    fStaticMerger, nCompMax, p, seed
  } = plan;
  if (nCompMax > 0 && fStaticMerger > 1e-6 && (exactBudgetMode || sepVal > 1e-4)) {
    const gComp = exactBudgetMode ? 1.0 : smoothstep01(0.0, 0.45, sepVal);
    const nEff = gComp * nCompMax;
    const nActive = exactBudgetMode ? nCompMax : Math.min(nCompMax, Math.ceil(nEff));
    if (nActive > 0) {
      const lumTotComp = totalStellarLum1e6LsunR * fStaticMerger;
      const sep = Math.max(sepVal, 0.35);
      const mAng = ((p.mergerAngleDeg ?? 38) * Math.PI) / 180;
      const cx = sep * Math.cos(mAng);
      const cy = sep * Math.sin(mAng);
      const cz = sep * 0.16 * Math.sin(mAng * 1.5);
      const compScale = Math.sqrt(Math.min(Math.max(p.mergerMassRatio ?? 0.55, 0.15), 1.0)) * 0.78;
      const tiltC = 0.58;
      const cT = Math.cos(tiltC);
      const sT = Math.sin(tiltC);

      const nCompBulge = Math.max(8, Math.min(nActive, Math.round(nCompMax * 0.22)));
      sampleSpheroid({
        writer,
        seed: (seed + 4039) >>> 0,
        idBase: ID_STATIC_MERGER,
        nSplats: nCompBulge,
        totalLum: lumTotComp * 0.26,
        cx,
        cy,
        cz,
        rEff: 0.28 * compScale,
        sersicN: 2.6,
        qFlat: 0.78,
        prolate: false,
        coreBreak: 0,
        baseAngleRad: mAng,
        twistDeg: 0,
        component: SplatComponent.BULGE,
      });

      const nRemMax = Math.max(1, nCompMax - nCompBulge);
      const nRemAct = Math.max(0, nActive - nCompBulge);
      const lumEach = (lumTotComp * 0.74) / nRemMax;
      for (let i = 0; i < nRemAct; i++) {
        const id = ID_STATIC_MERGER + 10000 + i;
        const entrance = exactBudgetMode ? 1.0 : Math.min(Math.max(nEff - (nCompBulge + i), 0.0), 1.0);
        const uMode = randF32(seed, STREAM_PHOTO_STELLAR, id, 0);
        if (uMode < 0.18) {
          const s = randF32(seed, STREAM_PHOTO_STELLAR, id, 1);
          const gLat = boxMullerF32(
            randF32(seed, STREAM_PHOTO_STELLAR, id, 2),
            randF32(seed, STREAM_PHOTO_STELLAR, id, 3),
          );
          const bow = 0.24 * sep * Math.sin(Math.PI * s);
          const px = -Math.sin(mAng);
          const py = Math.cos(mAng);
          const q = quatFromTangentAndNormal(
            cx + px * bow * Math.cos(Math.PI * s),
            cy + py * bow * Math.cos(Math.PI * s),
            cz,
          );
          writer.volumeCell({
            x: s * cx + px * (bow + gLat * 0.12),
            y: s * cy + py * (bow + gLat * 0.12),
            z: s * cz + gLat * 0.055,
            sx: 0.18,
            sy: 0.080,
            sz: 0.050,
            qx: q[0],
            qy: q[1],
            qz: q[2],
            qw: q[3],
            lum1e6Lsun: entrance * lumEach * 0.95,
            u0: 8.35,
            u1: -0.15,
            tauV0: 0,
            microDetail: 0,
            dustOrNeb: 0,
            clsId: 1,
            component: SplatComponent.TIDAL,
            archetype: VolumeKind.STELLAR,
            seedId: id,
          });
        } else if (uMode < 0.48) {
          const isTail1 = i % 2 === 0;
          const s = randF32(seed, STREAM_PHOTO_STELLAR, id, 1);
          const gLat = boxMullerF32(
            randF32(seed, STREAM_PHOTO_STELLAR, id, 2),
            randF32(seed, STREAM_PHOTO_STELLAR, id, 3),
          );
          const baseX = isTail1 ? 0 : cx;
          const baseY = isTail1 ? 0 : cy;
          const baseZ = isTail1 ? 0 : cz;
          const launch = isTail1 ? mAng + Math.PI * 0.85 : mAng - 0.22;
          const sweep = launch + (isTail1 ? 1.55 : -1.45) * Math.pow(s, 0.85);
          const rad = (0.65 + 3.85 * Math.pow(s, 1.08)) * (isTail1 ? 1.0 : 0.92);
          const q = quatFromTangentAndNormal(
            -Math.sin(sweep),
            Math.cos(sweep),
            (isTail1 ? 0.22 : -0.26) * (1 - 0.5 * s),
          );

          writer.volumeCell({
            x: baseX + rad * Math.cos(sweep) + gLat * 0.11 * (0.4 + s),
            y: baseY + rad * Math.sin(sweep) + gLat * 0.11 * (0.4 + s),
            z: baseZ + (isTail1 ? 0.55 : -0.62) * s * (1.2 - 0.5 * s) + gLat * 0.055,
            sx: 0.19 + 0.13 * s,
            sy: 0.082 + 0.050 * s,
            sz: 0.055,
            qx: q[0],
            qy: q[1],
            qz: q[2],
            qw: q[3],
            lum1e6Lsun: entrance * lumEach * (1.15 - 0.55 * s),
            u0: 8.65 + 0.90 * s,
            u1: -0.25,
            tauV0: 0,
            microDetail: 0,
            dustOrNeb: 0,
            clsId: 1,
            component: SplatComponent.TIDAL,
            archetype: VolumeKind.STELLAR,
            seedId: id,
          });
        } else {
          const u1 = Math.max(randF32(seed, STREAM_PHOTO_STELLAR, id, 1), 1e-5);
          const u2 = Math.max(randF32(seed, STREAM_PHOTO_STELLAR, id, 2), 1e-5);
          const r = Math.min(-(Math.log(u1) + Math.log(u2)) * 0.48 * compScale, 2.4 * compScale);
          const phi = 2 * Math.PI * randF32(seed, STREAM_PHOTO_STELLAR, id, 3);
          const gZ = boxMullerF32(
            randF32(seed, STREAM_PHOTO_STELLAR, id, 4),
            randF32(seed, STREAM_PHOTO_STELLAR, id, 5),
          );
          const m = Math.max(0, p.mArms2 ?? p.arms);
          const mode = Math.floor(m);
          const blend = smoothstep01(mode, mode + 1, m);
          const angle = phi - ctx.winding * Math.log(r / compScale + .18) / ctx.tanPitch;
          const armW = .5 + .5 * p.armStrength * ((mode ? (1 - blend) * Math.cos(mode * angle) : 0)
            + blend * Math.cos((mode + 1) * angle));
          const lx = r * Math.cos(phi);
          const ly = r * Math.sin(phi);
          const lz = gZ * 0.045 * compScale;
          const q = quatFromTangentAndNormal(
            -Math.sin(phi),
            cT * Math.cos(phi),
            sT * Math.cos(phi),
            0,
            -sT,
            cT,
          );

          writer.volumeCell({
            x: cx + lx,
            y: cy + cT * ly - sT * lz,
            z: cz + sT * ly + cT * lz,
            sx: 0.12 * compScale,
            sy: 0.072 * compScale,
            sz: 0.034 * compScale,
            qx: q[0],
            qy: q[1],
            qz: q[2],
            qw: q[3],
            lum1e6Lsun: entrance * lumEach * (0.65 + 0.7 * armW),
            u0: 8.55 - 0.9 * armW,
            u1: -0.08,
            tauV0: 0,
            microDetail: 0,
            dustOrNeb: 0,
            clsId: armW > 0.6 ? 1 : 0,
            component: SplatComponent.DISC,
            archetype: VolumeKind.STELLAR,
            seedId: id,
          });
        }
      }
    }
  }
}
