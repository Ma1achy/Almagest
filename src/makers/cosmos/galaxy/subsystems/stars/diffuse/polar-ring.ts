import { VolumeKind } from '../../../types';
import { randF32 } from '../../../../../../core/random/rng';
import { STREAM_PHOTO_STELLAR } from '../../../../../../universe/stream/names';
import { SplatComponent } from '../../../types';
import { boxMullerF32, quatFromTangentAndNormal } from '../../disc/rotation';
import type { stellarPlan } from './allocation';

const ID_POLAR_RING = 600000;

export function emitPolarRing(plan: ReturnType<typeof stellarPlan>) {
  const {
    writer, totalStellarLum1e6LsunR, exactBudgetMode, polarVal, fPolar,
    nPolarMax, p, seed
  } = plan;
  if (nPolarMax > 0 && fPolar > 1e-6 && (exactBudgetMode || polarVal > 1e-4)) {
    const gPol = exactBudgetMode ? 1.0 : Math.pow(polarVal, 0.65);
    const nEff = gPol * nPolarMax;
    const nActive = exactBudgetMode ? nPolarMax : Math.min(nPolarMax, Math.ceil(nEff));
    const tilt = ((p.polarTiltDeg ?? 84) * Math.PI) / 180;
    const ct = Math.cos(tilt);
    const st = Math.sin(tilt);

    let polWMax = 0.0;
    for (let i = 0; i < nPolarMax; i++) {
      const id = ID_POLAR_RING + i;
      const phi = 2 * Math.PI * randF32(seed, STREAM_PHOTO_STELLAR, id, 0);
      const r = 1.45 + 0.92 * randF32(seed, STREAM_PHOTO_STELLAR, id, 1);
      polWMax += 1.0 + 0.62 * Math.cos(2.0 * (phi - 3.2 * Math.log(r / 1.5)));
    }
    const totPolLum = totalStellarLum1e6LsunR * fPolar;

    for (let i = 0; i < nActive; i++) {
      const id = ID_POLAR_RING + i;
      const entrance = exactBudgetMode ? 1.0 : Math.min(Math.max(nEff - i, 0.0), 1.0);
      const phi = 2 * Math.PI * randF32(seed, STREAM_PHOTO_STELLAR, id, 0);
      const r = 1.45 + 0.92 * randF32(seed, STREAM_PHOTO_STELLAR, id, 1);
      const gZ = boxMullerF32(
        randF32(seed, STREAM_PHOTO_STELLAR, id, 2),
        randF32(seed, STREAM_PHOTO_STELLAR, id, 3),
      );
      const wave = 1.0 + 0.62 * Math.cos(2.0 * (phi - 3.2 * Math.log(r / 1.5)));
      const warpPol = 0.06 * (r - 1.5) * Math.sin(phi);
      const lx = r * Math.cos(phi);
      const ly = r * Math.sin(phi);
      const lz = warpPol + gZ * 0.05;
      const x = lx;
      const y = ct * ly - st * lz;
      const z = st * ly + ct * lz;
      const q = quatFromTangentAndNormal(-Math.sin(phi), ct * Math.cos(phi), st * Math.cos(phi), 0, -st, ct);

      writer.volumeCell({
        x,
        y,
        z,
        sx: 0.16,
        sy: 0.075,
        sz: 0.038,
        qx: q[0],
        qy: q[1],
        qz: q[2],
        qw: q[3],
        lum1e6Lsun: entrance * ((totPolLum * wave) / Math.max(polWMax, 1e-8)),
        u0: 7.35 + 0.85 * randF32(seed, STREAM_PHOTO_STELLAR, id, 4) - 0.32 * (wave - 1.0),
        u1: -0.35,
        tauV0: 0,
        microDetail: 0,
        dustOrNeb: 0.0,
        clsId: 1,
        component: SplatComponent.RING,
        archetype: VolumeKind.STELLAR,
        seedId: id,
      });
    }
  }
}
