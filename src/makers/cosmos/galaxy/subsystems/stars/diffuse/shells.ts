import { VolumeKind } from '../../../types';
import { randF32 } from '../../../../../../core/random/rng';
import { STREAM_PHOTO_STELLAR } from '../../../../../../universe/stream/names';
import { SplatComponent } from '../../../types';
import { smoothstep01 } from '../../galaxy-field';
import { quatFromTangentAndNormal } from '../../disc/rotation';
import type { stellarPlan } from './allocation';

const SHELL_P_TAB_N = 64;
const SHELL_A_MIN = 0.25;
const SHELL_A_MAX = 5.6;
const SHELL_P_TAB = (() => {
  const tab = new Float64Array(SHELL_P_TAB_N);
  const rc2 = 0.3;
  for (let k = 0; k < SHELL_P_TAB_N; k++) {
    const a = SHELL_A_MIN + ((SHELL_A_MAX - SHELL_A_MIN) * k) / (SHELL_P_TAB_N - 1);
    let sum = 0.0;
    const N = 96;
    for (let i = 0; i < N; i++) {
      const u = (i + 0.5) / N;
      const r = a * (1.0 - (1.0 - u) * (1.0 - u));
      const dr = (a * 2.0 * (1.0 - u)) / N;
      sum += dr / Math.sqrt(Math.max(Math.log((a * a + rc2) / (r * r + rc2)), 1e-9));
    }
    tab[k] = 2.0 * sum;
  }
  return tab;
})();

function solveContinuousShellApocentre(mRung: number, shellTimeCont: number): number {
  const targetP = Math.min(Math.max(shellTimeCont, 16.0), 170.0) / Math.max(mRung, 1);
  if (targetP <= SHELL_P_TAB[0]!) return SHELL_A_MIN;
  if (targetP >= SHELL_P_TAB[SHELL_P_TAB_N - 1]!) return SHELL_A_MAX;
  let lo = 0;
  let hi = SHELL_P_TAB_N - 1;
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1;
    if (SHELL_P_TAB[mid]! <= targetP) lo = mid;
    else hi = mid;
  }
  const p0 = SHELL_P_TAB[lo]!;
  const p1 = SHELL_P_TAB[hi]!;
  const frac = (targetP - p0) / Math.max(p1 - p0, 1e-9);
  return SHELL_A_MIN + ((SHELL_A_MAX - SHELL_A_MIN) * (lo + frac)) / (SHELL_P_TAB_N - 1);
}
const ID_SHELLS = 800000;

export function emitShells(plan: ReturnType<typeof stellarPlan>) {
  const {
    writer, totalStellarLum1e6LsunR, exactBudgetMode, shellVal, fShells,
    nShellMax, p, seed
  } = plan;
  // 9A. NGC 474 Filled 3D Spherical-Cap Turning-Point Caustic Shells (Quinn 1984: smooth interior plateau + razor-sharp outer cliff!)
  if (nShellMax > 0 && fShells > 1e-6 && (exactBudgetMode || shellVal > 1e-4)) {
    const gSh = exactBudgetMode ? 1.0 : Math.pow(shellVal, 0.65);
    const nEff = gSh * nShellMax;
    const nActive = exactBudgetMode ? nShellMax : Math.min(nShellMax, Math.ceil(nEff));
    if (nActive > 0) {
      const tCont = p.shellTime ?? 68.0;
      const activeRungIds = [2, 3, 4, 5, 7, 9, 12];
      const nFixedRungs = activeRungIds.length;
      const rungRadii = new Float64Array(nFixedRungs);
      const rungEnv = new Float64Array(nFixedRungs);
      for (let k = 0; k < nFixedRungs; k++) {
        const rApo = solveContinuousShellApocentre(activeRungIds[k]!, tCont);
        rungRadii[k] = rApo;
        rungEnv[k] =
          smoothstep01(0.45, 0.85, rApo) * (1.0 - smoothstep01(3.45, 4.65, rApo));
      }

      const shellAxisRad = ((p.shellAxisDeg ?? 28) * Math.PI) / 180;
      const totShellLum = totalStellarLum1e6LsunR * fShells;

      let shWMax = 0.0;
      for (let i = 0; i < nShellMax; i++) {
        const mIdx = i % nFixedRungs;
        const uPileEst = randF32(seed, STREAM_PHOTO_STELLAR, ID_SHELLS + i, 0);
        const uRimEst = randF32(seed, STREAM_PHOTO_STELLAR, ID_SHELLS + i, 1);
        const openH = 0.64 + 0.26 * Math.min(rungRadii[mIdx]! / 3.5, 1.0);
        const thC = openH * Math.pow(uRimEst, 0.44);
        const capTap = Math.max(Math.pow(Math.cos((0.5 * Math.PI * thC) / openH), 0.55), 0.12);
        shWMax += rungEnv[mIdx]! * (1.30 - 0.58 * uPileEst) * capTap;
      }
      const denomSh = Math.max(shWMax, 1e-8);

      for (let i = 0; i < nActive; i++) {
        const id = ID_SHELLS + i;
        const mIdx = i % nFixedRungs;
        const env = rungEnv[mIdx]!;
        if (!exactBudgetMode && env <= 1e-4) continue;
        const entrance = exactBudgetMode ? 1.0 : Math.min(Math.max(nEff - i, 0.0), 1.0);
        const rApo = rungRadii[mIdx]!;
        const side = mIdx % 2 === 0 ? 1.0 : -1.0;
        const precAx = shellAxisRad + 0.28 * Math.sin(1.9 * mIdx + 0.6);
        const cAx = Math.cos(precAx);
        const sAx = Math.sin(precAx);
        const openHalf = 0.64 + 0.26 * Math.min(rApo / 3.5, 1.0);

        const uPile = randF32(seed, STREAM_PHOTO_STELLAR, id, 0);
        const drFrac = 0.26 * Math.pow(uPile, 2.15);
        const r = rApo * (1.0 - drFrac);
        const uRim = randF32(seed, STREAM_PHOTO_STELLAR, id, 1);
        const thetaCap = openHalf * Math.pow(uRim, 0.44);
        const phiCap = 2.0 * Math.PI * randF32(seed, STREAM_PHOTO_STELLAR, id, 2);

        const sinTh = Math.sin(thetaCap);
        const lx = side * Math.cos(thetaCap);
        const ly = sinTh * Math.cos(phiCap);
        const lz = sinTh * Math.sin(phiCap) * 0.84;
        const wx = cAx * lx - sAx * ly;
        const wy = sAx * lx + cAx * ly;
        const wz = lz;

        const q = quatFromTangentAndNormal(-wy, wx, 0, wx, wy, wz);
        const capTaper = Math.max(Math.pow(Math.cos((0.5 * Math.PI * thetaCap) / openHalf), 0.55), 0.12);
        const lum =
          entrance *
          ((totShellLum * Math.max(env, exactBudgetMode ? 1e-4 : 0)) / denomSh) *
          (1.30 - 0.58 * uPile) *
          capTaper;
        const szRadial = Math.max((0.016 + 0.085 * drFrac) * Math.sqrt(rApo), 0.011);

        writer.volumeCell({
          x: r * wx,
          y: r * wy,
          z: r * wz,
          sx: 0.30 * Math.sqrt(rApo),
          sy: 0.28 * Math.sqrt(rApo),
          sz: szRadial,
          qx: q[0],
          qy: q[1],
          qz: q[2],
          qw: q[3],
          lum1e6Lsun: lum,
          u0: 9.88,
          u1: -0.52,
          tauV0: 0,
          microDetail: 0,
          dustOrNeb: 0,
          clsId: 0,
          component: SplatComponent.SHELL,
          archetype: VolumeKind.STELLAR,
          seedId: id,
        });
      }
    }
  }
}
