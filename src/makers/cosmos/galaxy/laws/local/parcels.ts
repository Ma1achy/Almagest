import * as det from '../../../../../core/math/det';
import { putBounded } from '../../../../../core/memory/cache';
import type { GalaxyLaws } from '../face';
import { seconds, YEAR_S, type Moment } from '../../../../../universe/time/clock';
import { newMapSample } from '../../scene/deformation';
import { buildGalaxyStructureContext, type GalaxyStructureContext } from '../../subsystems/galaxy-field';
import { evalDiscWarpZ } from '../../subsystems/disc/warp';
import { atomicColumn, molecularColumn } from '../../physics/gas/profiles';
import { dustToGas, oh12 } from '../../physics/gas/light/metallicity';
import type { Kiloparsecs, Vec3Kpc } from '../types';
import { type CarriedMeetingMatter, type MeetingParcelGrid, type MeetingContext, meetingElapsedMyr, sceneAtMyr, mapPositionKpc } from '../structure/meetings';

function parcelCellKey(ix: number, iy: number, iz: number): string {
  return `${ix}/${iy}/${iz}`;
}

export function buildMeetingParcelGrid(
  context: MeetingContext,
  moment: Moment,
  cellKpc: Kiloparsecs = 0.8,
): MeetingParcelGrid {
  const elapsedMyr = meetingElapsedMyr(context.referenceMoment, moment, context.baseTimeMyr);
  const scene = sceneAtMyr(context, elapsedMyr);
  const cells = new Map<string, {
    weight: number;
    originSumX: number;
    originSumY: number;
    originSumZ: number;
    gasMassMsun: number;
    dustMassMsun: number;
    stellarMassMsun: number;
    stretchSum: number;
    relaxSum: number;
  }>();

  let totalGasMsun = 0;
  let totalDustMsun = 0;
  let totalStarsMsun = 0;
  const sample = newMapSample();
  const nR = 36;
  const nPhi = 72;

  for (let gi = 0; gi < scene.galaxies.length; gi++) {
    const placed = scene.galaxies[gi]!;
    const ctx: GalaxyStructureContext = buildGalaxyStructureContext(placed.spec.params, true);
    const profiles = ctx.gas?.tables.profiles;
    const progenitorKpc = ctx.units.kpcPerUnit;
    const rdKpc = profiles?.rd ?? (0.55 * progenitorKpc);
    const maxRKpc = Math.max(4.5 * rdKpc, profiles ? 1.3 * profiles.rHI : 12);
    const bulgeMass = (placed.spec.params.intrinsicLum1e6LsunR * 1e6) * 2.2;
    const discStellarMass = bulgeMass * (1 - Math.min(0.95, placed.spec.params.bulge));
    const dustLeft = placed.map?.dustRemaining ?? 1;

    for (let ir = 0; ir < nR; ir++) {
      const r0 = maxRKpc * det.pow((ir / nR), 1.3);
      const r1 = maxRKpc * det.pow(((ir + 1) / nR), 1.3);
      const rKpc = 0.5 * (r0 + r1);
      const drKpc = r1 - r0;
      const rScene = rKpc / progenitorKpc;
      const dPhi = (2 * Math.PI) / nPhi;
      const areaPc2 = rKpc * drKpc * dPhi * 1e6;

      const gasSigma = profiles
        ? (atomicColumn(profiles, rKpc) + molecularColumn(profiles, rKpc)) * dustLeft
        : 0;
      const localOh = profiles ? oh12(profiles, rKpc) : 8.69;
      const dustSigma = gasSigma * dustToGas(localOh);
      const starSigma = (discStellarMass / (2 * Math.PI * det.whole((rdKpc * 1000), 2))) * det.exp(-rKpc / rdKpc);
      if (gasSigma + starSigma <= 0) continue;

      const parcelGas = gasSigma * areaPc2;
      const parcelDust = dustSigma * areaPc2;
      const parcelStars = starSigma * areaPc2;

      for (let ip = 0; ip < nPhi; ip++) {
        const phi = (ip + 0.5) * dPhi;
        const px = rScene * det.cos(phi);
        const py = rScene * det.sin(phi);
        const pz = evalDiscWarpZ(ctx, rScene, phi);
        const worldGas = mapPositionKpc(placed.map, context.kpcPerSceneUnit, [px, py, pz], false, 'gas', 0, sample, 'flow');
        const stretch = sample.stretch;
        const relax = sample.relax ?? 0;

        totalGasMsun += parcelGas;
        totalDustMsun += parcelDust;
        totalStarsMsun += parcelStars;

        const u = worldGas[0] / cellKpc;
        const v = worldGas[1] / cellKpc;
        const w = worldGas[2] / cellKpc;
        const i0 = Math.floor(u - 0.5);
        const j0 = Math.floor(v - 0.5);
        const k0 = Math.floor(w - 0.5);
        const fx = u - 0.5 - i0;
        const fy = v - 0.5 - j0;
        const fz = w - 0.5 - k0;

        for (let dz = 0; dz <= 1; dz++) {
          const wz = dz ? fz : 1 - fz;
          for (let dy = 0; dy <= 1; dy++) {
            const wy = wz * (dy ? fy : 1 - fy);
            for (let dx = 0; dx <= 1; dx++) {
              const weight = wy * (dx ? fx : 1 - fx);
              if (weight <= 0) continue;
              const key = parcelCellKey(i0 + dx, j0 + dy, k0 + dz);
              let entry = cells.get(key);
              if (!entry) {
                entry = {
                  weight: 0,
                  originSumX: 0,
                  originSumY: 0,
                  originSumZ: 0,
                  gasMassMsun: 0,
                  dustMassMsun: 0,
                  stellarMassMsun: 0,
                  stretchSum: 0,
                  relaxSum: 0,
                };
                cells.set(key, entry);
              }
              const massWeight = weight * (parcelGas + parcelStars);
              entry.weight += massWeight;
              entry.originSumX += massWeight * (px * progenitorKpc);
              entry.originSumY += massWeight * (py * progenitorKpc);
              entry.originSumZ += massWeight * (pz * progenitorKpc);
              entry.gasMassMsun += weight * parcelGas;
              entry.dustMassMsun += weight * parcelDust;
              entry.stellarMassMsun += weight * parcelStars;
              entry.stretchSum += massWeight * stretch;
              entry.relaxSum += massWeight * relax;
            }
          }
        }
      }
    }
  }

  return { cellKpc, cells, totalGasMsun, totalDustMsun, totalStarsMsun };
}

export function sampleMeetingMatter(
  grid: MeetingParcelGrid,
  pointKpc: Vec3Kpc,
  starburstGain = 1,
): CarriedMeetingMatter {
  const cellAreaPc2 = det.whole((grid.cellKpc * 1000), 2);
  const ix = Math.floor(pointKpc[0] / grid.cellKpc);
  const iy = Math.floor(pointKpc[1] / grid.cellKpc);
  const iz = Math.floor(pointKpc[2] / grid.cellKpc);
  const entry = grid.cells.get(parcelCellKey(ix, iy, iz));
  if (!entry || entry.weight <= 0) {
    return {
      gasColumnMsunPc2: 0,
      molecularShare: 0,
      dustColumnMsunPc2: 0,
      stellarColumnMsunPc2: 0,
      stretch: 1,
      relaxedShare: 0,
      starburstFactor: starburstGain,
      canonicalOriginKpc: pointKpc,
    };
  }
  const gasColumn = entry.gasMassMsun / cellAreaPc2;
  // source: Bigiel et al. 2008 AJ 136 2846 atomic-to-molecular transition near 10-12 Msun/pc^2
  const molecularShare = gasColumn > 0 ? 1 / (1 + det.pow((11 / gasColumn), 2.2)) : 0;
  const invWeight = 1 / entry.weight;
  return {
    gasColumnMsunPc2: gasColumn,
    molecularShare,
    dustColumnMsunPc2: entry.dustMassMsun / cellAreaPc2,
    stellarColumnMsunPc2: entry.stellarMassMsun / cellAreaPc2,
    stretch: entry.stretchSum * invWeight,
    relaxedShare: entry.relaxSum * invWeight,
    starburstFactor: starburstGain * (1 + 1.5 * molecularShare),
    canonicalOriginKpc: [
      entry.originSumX * invWeight,
      entry.originSumY * invWeight,
      entry.originSumZ * invWeight,
    ],
  };
}

export function meetingGridAt(laws: GalaxyLaws, moment: Moment): MeetingParcelGrid | null {
  if (!laws.meeting) return null;
  const elapsedRounded = Math.round(
    (seconds(moment - laws.record.referenceMoment) / (1e6 * YEAR_S)) * 2,
  ) / 2;
  const key = String(elapsedRounded);
  let grid = laws.meetingGrids.get(key);
  if (!grid) {
    grid = buildMeetingParcelGrid(laws.meeting, moment);
    putBounded(laws.meetingGrids, key, grid, 6);
  }
  return grid;
}
