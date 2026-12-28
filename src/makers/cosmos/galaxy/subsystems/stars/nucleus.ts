import { randF32 } from '../../../../../core/random/rng';
import { STREAM_PHOTO_KNOTS } from '../../../../../universe/stream/names';
import { SplatArchetype, SplatComponent } from '../../types';
import { type GalaxyStructureContext } from '../galaxy-field';
import { quatFromTangentAndNormal } from '../disc/rotation';
import type { SplatBufferWriter } from '../writer';
import { type StarClusterBudgets } from './star-clusters';

export function emitNucleus(input: {
  writer: SplatBufferWriter;
  budgets: StarClusterBudgets;
  p: GalaxyStructureContext['params'];
  seed: number;
  exact: boolean;
}) {
  const { writer, budgets, p, seed, exact } = input;
  const agnStr = Math.min(Math.max(budgets.agnStrength, 0.0), 1.0);
  if (budgets.nAgnMax > 0 && budgets.agnLum1e6LsunR > 1e-9 && (exact || agnStr > 1e-4)) {
    const agnCenter = [0, 0, 0];
    const nConeMax = Math.max(0, budgets.nAgnMax - 1);
    const gAgn = exact ? 1.0 : Math.pow(agnStr, 0.65);
    const nConeEff = gAgn * nConeMax;
    const nConeActive = exact ? nConeMax : Math.min(nConeMax, Math.ceil(nConeEff));

    writer.emit({
      x: agnCenter[0]!,
      y: agnCenter[1]!,
      z: agnCenter[2]!,
      sx: 0.008,
      sy: 0.008,
      sz: 0.008,
      qx: 0,
      qy: 0,
      qz: 0,
      qw: 1,
      lum1e6Lsun: budgets.agnLum1e6LsunR * 0.56,
      u0: 6.3,
      u1: 0.15,
      tauV0: 0,
      microDetail: 0,
      dustOrNeb: 0,
      clsId: 2,
      component: SplatComponent.BULGE,
      archetype: SplatArchetype.POINT_STAR,
      seedId: 99000,
    });

    if (nConeActive > 0 && nConeMax > 0) {
      const halfConeRad = (Math.min(Math.max(p.agnConeDeg ?? 32, 12), 68) * Math.PI) / 180;
      let wActiveCone = 0.0;
      for (let k = 0; k < nConeActive; k++) {
        const entrance = exact ? 1.0 : Math.min(Math.max(nConeEff - k, 0.0), 1.0);
        const h =
          (0.08 + 1.35 * Math.pow(randF32(seed, STREAM_PHOTO_KNOTS, 20000 + k, 0), 0.85)) *
          (0.35 + 0.65 * Math.pow(agnStr, 0.5));
        wActiveCone += entrance * Math.exp(-0.55 * h);
      }
      const coneTotLum = budgets.agnLum1e6LsunR * 0.44;
      for (let k = 0; k < nConeActive; k++) {
        const id = 20000 + k;
        const entrance = exact ? 1.0 : Math.min(Math.max(nConeEff - k, 0.0), 1.0);
        const signZ = k % 2 === 0 ? 1 : -1;
        const h =
          (0.08 + 1.35 * Math.pow(randF32(seed, STREAM_PHOTO_KNOTS, id, 0), 0.85)) *
          (0.35 + 0.65 * Math.pow(agnStr, 0.5));
        const rCone =
          h * Math.tan(halfConeRad) * Math.sqrt(randF32(seed, STREAM_PHOTO_KNOTS, id, 1));
        const phi = 2 * Math.PI * randF32(seed, STREAM_PHOTO_KNOTS, id, 2);
        const lx = rCone * Math.cos(phi);
        const ly = rCone * Math.sin(phi);
        const lz = signZ * h;
        const q = quatFromTangentAndNormal(lx, ly, lz, 1, 0, 0);
        const lumK =
          entrance * ((coneTotLum * Math.exp(-0.55 * h)) / Math.max(wActiveCone, 1e-8));
        if (lumK <= 1e-9) continue;

        writer.emit({
          x: agnCenter[0]! + lx,
          y: agnCenter[1]! + ly,
          z: agnCenter[2]! + lz,
          sx: 0.12 + 0.07 * h,
          sy: 0.048 + 0.036 * h,
          sz: 0.048 + 0.036 * h,
          qx: q[0],
          qy: q[1],
          qz: q[2],
          qw: q[3],
          lum1e6Lsun: lumK,
          u0: 6.38,
          u1: 0.1,
          tauV0: 0,
          microDetail: 1.15,
          dustOrNeb: 0.88,
          clsId: 2,
          component: SplatComponent.HALO,
          archetype: SplatArchetype.AGN_OUTFLOW,
          seedId: 99100 + k,
        });
      }
    }
  }
}
