/**
 * Stage S0 v5 Real-Time 3D Volumetric Dust/Gas Radiative Scattering & Crepuscular God-Ray Compiler.
 *
 * Precomputes:
 *  1. Draine (2003, ApJ 598, 1017, Figs. 4-5) wavelength-dependent single-scattering dust albedo
 *     `omega(lambda)` (including the 0.2175 um carbonaceous UV bump and mid-IR thermal decay) and
 *     Henyey-Greenstein forward-scattering asymmetry `g(lambda)` for the 3 active survey passbands.
 *  2. Wavelength-aware multi-phase H II ionization stratification tints (`[O III] 5007 A` inner
 *     wind-blown EUV cavity vs `Ha / [N II] / [S II]` & 3.3/7.7 um PAH outer ionization front).
 *  3. Dual-Cascade 96x96x64 3D Extinction Volume bounds (Cascade 0: macro galaxy; Cascade 1:
 *     zoom-adaptive camera-local parsec-scale Bok globules & elephant-trunk pillars).
 *  4. Light is reduced on the GPU after resolving the emissivity grid.
 */

import {
  cameraFocalPx,
  cameraFrame,
  cameraRotationMatrix,
  type CameraState,
} from '../rosse-core/camera';
import { evaluateMergerCores, isDynamicalMergerEnabled } from './sim/merger-sim';
import {
  resolveBandWavelengthsUm,
} from './spectra';
import {
  type GalaxyStructureContext,
} from './subsystems/galaxy-field';
import type { ObsState, ProceduralGalaxyParams } from './types';
import { columnSigma, discSigma, fieldStretch, regimeWeight } from './physics/gas/turbulence';
import { params as gasPriors } from './physics/data/params';

import { MAX_VOL_LIGHTS as MAX_VOLUMETRIC_LIGHTS } from './generated/abi';
export { MAX_VOLUMETRIC_LIGHTS };
export const VOLUMETRIC_UNIFORM_FLOATS = 256; // 1024 bytes (header 40 floats + 24*8=192 floats + winding + disc sigma + 2 pad + ISM 4 + shear 16)
const ISM_OFFSET = 236;

const V_BAND_REF_RAW = (() => {
  const x0 = (0.55 - 0.2175) / 0.042;
  const dip0 = 1.0 - 0.34 / (1.0 + x0 * x0);
  return dip0 / ((1.0 + Math.pow(0.55 / 1.95, 2.35)) * (1.0 + Math.pow(0.135 / 0.55, 1.40)));
})();

/** Draine (2003, ApJ 598, 1017, Fig. 4) Milky Way R_V = 3.1 single-scattering dust albedo omega(lambda). */
export function draine2003DustAlbedo(lambdaUm: number, userOmegaV = 0.65): number {
  const lam = Math.max(lambdaUm, 0.09);
  // 2175 A carbonaceous graphite/PAH UV absorption feature lowers scattering albedo near 0.2175 um
  const xUv = (lam - 0.2175) / 0.042;
  const uvDip = 1.0 - 0.34 / (1.0 + xUv * xUv);
  const rawShape =
    uvDip /
    ((1.0 + Math.pow(lam / 1.95, 2.35)) * (1.0 + Math.pow(0.135 / lam, 1.40)));
  const omega = Math.min(Math.max(userOmegaV, 0.0), 0.94) * (rawShape / V_BAND_REF_RAW);
  return Math.min(Math.max(omega, 0.0), 0.94);
}

/** Draine (2003, ApJ 598, 1017, Fig. 5) forward-scattering asymmetry g(lambda) = <cos theta>. */
export function draine2003AsymmetryG(lambdaUm: number, userGV = 0.65): number {
  const lam = Math.max(lambdaUm, 0.09);
  const refFactor = 1.0 + Math.pow(0.55 / 1.45, 1.85);
  const gVal = userGV * (refFactor / (1.0 + Math.pow(lam / 1.45, 1.85)));
  return Math.min(Math.max(gVal, -0.55), 0.92);
}

export class VolumetricLightingCompiler {
  private readonly uniformBuf = new Float32Array(new ArrayBuffer(VOLUMETRIC_UNIFORM_FLOATS * 4));
  compile(
    params: ProceduralGalaxyParams,
    ctx: GalaxyStructureContext,
    camera: CameraState,
    obs: ObsState,
    _lut: Float32Array,
  ): Float32Array<ArrayBuffer> {
    const u = this.uniformBuf;
    u.fill(0);

    if (obs.presentMode === 0 || params.subjectMode === 'star' || params.subjectMode === 'artefact') {
      return u;
    }

    const volScat = Math.min(Math.max(obs.volumetricScattering ?? 1.0, 0.0), 2.5);
    const godRays = Math.min(Math.max(obs.godRayStrength ?? 0.85, 0.0), 2.5);
    const userOmegaV = Math.min(Math.max(obs.dustAlbedo ?? 0.65, 0.0), 0.94);
    const userGV = Math.min(Math.max(obs.hgAnisotropyG ?? 0.65, -0.5), 0.90);
    const msBoost = Math.min(Math.max(obs.multiScatterBoost ?? 1.0, 0.2), 1.6);
    const dustStr = obs.enableDust ? Math.max(params.dust, 0.0) : 0.0;

    // 1. Draine (2003) 3-band albedo & HG asymmetry at rest-frame wavelengths
    const effBandLams = resolveBandWavelengthsUm(obs);
    const inv1pZ = 1.0 / Math.max(1.0 + obs.redshiftZ, 1.0);
    const lamR = Math.max(effBandLams[0] * inv1pZ, 0.09);
    const lamG = Math.max(effBandLams[1] * inv1pZ, 0.09);
    const lamB = Math.max(effBandLams[2] * inv1pZ, 0.09);

    const omR = draine2003DustAlbedo(lamR, userOmegaV);
    const omG = draine2003DustAlbedo(lamG, userOmegaV);
    const omB = draine2003DustAlbedo(lamB, userOmegaV);

    const gR = draine2003AsymmetryG(lamR, userGV);
    const gG = draine2003AsymmetryG(lamG, userGV);
    const gB = draine2003AsymmetryG(lamB, userGV);
    const gMean = (omR * gR + omG * gG + omB * gB) / Math.max(omR + omG + omB, 1e-4);

    // 2. Multi-phase H II ionization zone tints (inner [O III] 0.501 um vs outer Ha/[N II]/[S II] 0.658 um & 3.3/7.7 um PAH)
    const lams = [lamR, lamG, lamB] as const;
    const oiiiTint: [number, number, number] = [1, 1, 1];
    const ifTint: [number, number, number] = [1, 1, 1];
    for (let c = 0; c < 3; c++) {
      const l = lams[c]!;
      const oiiiPeak = Math.exp(-Math.pow((l - 0.498) / 0.11, 2));
      const uvPeak = Math.exp(-Math.pow((l - 0.19) / 0.09, 2));
      const haNiiPeak = Math.exp(-Math.pow((l - 0.662) / 0.13, 2));
      const pahPeak = Math.exp(-Math.pow((Math.log10(l) - Math.log10(5.5)) / 0.38, 2));
      oiiiTint[c] = 0.84 + 0.52 * Math.max(oiiiPeak, uvPeak * 0.75) - 0.16 * haNiiPeak;
      ifTint[c] = 0.86 + 0.48 * Math.max(haNiiPeak, pahPeak * 0.85) - 0.14 * oiiiPeak;
    }

    // 3. Dual-Cascade 96x96x64 3D Extinction Volume centres & inverse half-extents
    const dynMerger = isDynamicalMergerEnabled(params) ? evaluateMergerCores(params) : null;
    let c0x = 0;
    let c0y = 0;
    let c0z = 0;
    if (dynMerger) {
      const m1 = dynMerger.gals[0].mass;
      const m2 = dynMerger.gals[1].mass;
      const invM = 1.0 / Math.max(m1 + m2, 1e-5);
      c0x = (m1 * dynMerger.core0[0] + m2 * dynMerger.core1[0]) * invM;
      c0y = (m1 * dynMerger.core0[1] + m2 * dynMerger.core1[1]) * invM;
      c0z = (m1 * dynMerger.core0[2] + m2 * dynMerger.core1[2]) * invM;
    }
    // Include the extended HI disc. Four additional e-folds past
    // the 1 Msun/pc² isophote put even the wings below 0.02 Msun/pc².
    const gas = ctx.gas?.tables;
    const e0Xy = dynMerger ? 5.6 : gas ?
      Math.max(4.6, (gas.profiles.rHI + 4 * gas.profiles.hOut) / gas.kpcPerUnit) : 4.6;
    const e0Z = dynMerger ? 2.4 : 1.65;


    const rCam = cameraRotationMatrix(camera);
    const {origin:refOrig,shift,axial} = cameraFrame(camera);
    const fwdX = -(rCam[6] ?? 0);
    const fwdY = -(rCam[7] ?? 0);
    const fwdZ = -(rCam[8] ?? 1);
    const focalPx = cameraFocalPx(camera);
    const basePx256 = camera.baseScale256 * (Math.min(camera.width, camera.height) / 256);
    const effZoom = Math.max(.25,focalPx / (Math.max(.85,axial)*basePx256));
    const rLoc = Math.min(Math.max(3.2 / effZoom, 0.016), 1.85);
    const e1Xy = rLoc;
    const e1Z = Math.max(0.58 * rLoc, 0.012);
    const c1x = refOrig[0] + Math.max(.85*rLoc-shift,0)*fwdX;
    const c1y = refOrig[1] + Math.max(.85*rLoc-shift,0)*fwdY;
    const c1z = refOrig[2] + Math.max(.85*rLoc-shift,0)*fwdZ;

    // 4. AGN / Nuclear Starburst Bicone axis & opening angle
    const agnStr = Math.min(Math.max(params.agnStrength ?? 0, 0), 1.0);
    const jetStr = Math.min(Math.max(params.jetStrength ?? 0, 0), 1.0);
    const tiltRad = (((jetStr > 0.05 ? (params.jetTiltDeg ?? 22) : 0) * Math.PI) / 180);
    const coneAxX = Math.sin(tiltRad) * 0.7071;
    const coneAxY = Math.sin(tiltRad) * 0.7071;
    const coneAxZ = Math.cos(tiltRad);
    const coneHalfRad = ((Math.min(Math.max(params.agnConeDeg ?? 32, 10), 75) * Math.PI) / 180);

    // Write 40-float header (10 x vec4<f32>)
    u[0] = volScat;
    u[1] = godRays;
    u[2] = msBoost;
    u[3] = dustStr;

    u[4] = omR;
    u[5] = omG;
    u[6] = omB;
    u[7] = gMean;

    u[8] = gR;
    u[9] = gG;
    u[10] = gB;
    u[11] = 16; // 4 × 4 spatial moments, filled by illuminate

    u[12] = c0x;
    u[13] = c0y;
    u[14] = c0z;
    u[15] = 1.0 / e0Xy;

    u[16] = c1x;
    u[17] = c1y;
    u[18] = c1z;
    u[19] = 1.0 / e1Xy;

    u[20] = 1.0 / e0Z;
    u[21] = 1.0 / e1Z;
    u[22] = e1Xy;
    u[23] = (2.0 * e1Xy) / 96.0; // Cascade-1 voxel size in h_R

    u[24] = coneAxX;
    u[25] = coneAxY;
    u[26] = coneAxZ;
    u[27] = Math.cos(coneHalfRad);

    u[28] = oiiiTint[0];
    u[29] = oiiiTint[1];
    u[30] = oiiiTint[2];
    u[31] = 0.85; // H II stratification strength

    u[32] = ifTint[0];
    u[33] = ifTint[1];
    u[34] = ifTint[2];
    u[35] = dynMerger ? 6.0 : 5.0; // Volumetric bounding ellipsoid XY semi-axis

    u[36] = c0x;
    u[37] = c0y;
    u[38] = c0z;
    u[39] = agnStr;
    u[40 + MAX_VOLUMETRIC_LIGHTS * 8] = ctx.winding;
    // ISM regime (DESIGN.md R1, R5) from the live parameters, so an edit
    // shows in the next frame. The column sigma of the packets follows b at
    // the catalogue settle; until then scale it by the ratio at Ms 10.
    const alfven = params.alfvenMach ?? gasPriors.alfvenMach;
    const settled = ctx.params.drivingB ?? gasPriors.drivingB;
    u[40 + MAX_VOLUMETRIC_LIGHTS * 8 + 1] = discSigma(params.drivingB ?? gasPriors.drivingB);
    u[ISM_OFFSET] = regimeWeight(alfven);
    u[ISM_OFFSET + 1] = columnSigma(10, params.drivingB ?? gasPriors.drivingB) / columnSigma(10, settled);
    u[ISM_OFFSET + 2] = fieldStretch(alfven);
    // Differential rotation backtrace over one eddy turnover (gas-field.ts shearTable).
    const shear = ctx.gas?.tables.shear;
    if (shear) {
      u[ISM_OFFSET + 3] = shear.maxR / ctx.gas!.tables.kpcPerUnit;
      u.set(shear.turn, ISM_OFFSET + 4);
    }

    return u;
  }
}
