import { isDynamicalMergerEnabled } from '../../makers/galaxy/sim/merger-sim';
import {
  type GalaxyStructureContext,
} from '../../makers/galaxy/subsystems/galaxy-field';
import type { ObsState, ProceduralGalaxyParams } from '../../makers/galaxy/types';

import { MAX_VOL_LIGHTS as MAX_VOLUMETRIC_LIGHTS } from '../../generated/abi';
export const VOLUMETRIC_UNIFORM_FLOATS = 256; // 1024 bytes (header 40 floats + 192 reserved floats + winding + disc sigma + 2 pad + ISM 4 + shear 16)
const ISM_OFFSET = 236;

export class VolumetricLightingCompiler {
  private readonly uniformBuf = new Float32Array(new ArrayBuffer(VOLUMETRIC_UNIFORM_FLOATS * 4));
  compile(
    params: ProceduralGalaxyParams,
    ctx: GalaxyStructureContext,
    obs: ObsState,
  ): Float32Array<ArrayBuffer> {
    const u = this.uniformBuf;
    u.fill(0);

    if (obs.presentMode === 0 || params.subjectMode === 'star' || params.subjectMode === 'artefact') {
      return u;
    }

    const volScat = Math.min(Math.max(obs.volumetricScattering ?? 1.0, 0.0), 2.5);
    const msBoost = Math.min(Math.max(obs.multiScatterBoost ?? 1.0, 0.2), 1.6);
    const dustStr = obs.enableDust ? Math.max(params.dust, 0.0) : 0.0;

    // Include the extended HI disc. Four additional e-folds past
    // the 1 Msun/pc² isophote put even the wings below 0.02 Msun/pc².
    const dynMerger = isDynamicalMergerEnabled(params);
    const gas = ctx.gas?.tables;
    const e0Xy = dynMerger ? 5.6 : gas ?
      Math.max(4.6, (gas.profiles.rHI + 4 * gas.profiles.hOut) / gas.kpcPerUnit) : 4.6;
    const agnStr = Math.min(Math.max(params.agnStrength ?? 0, 0), 1.0);
    const jetStr = Math.min(Math.max(params.jetStrength ?? 0, 0), 1.0);
    const tiltRad = (((jetStr > 0.05 ? (params.jetTiltDeg ?? 22) : 0) * Math.PI) / 180);
    const coneAxX = Math.sin(tiltRad) * 0.7071;
    const coneAxY = Math.sin(tiltRad) * 0.7071;
    const coneAxZ = Math.cos(tiltRad);
    const coneHalfRad = ((Math.min(Math.max(params.agnConeDeg ?? 32, 10), 75) * Math.PI) / 180);

    u[0] = volScat;
    u[2] = msBoost;
    u[3] = dustStr;

    u[11] = 16; // 4 × 4 spatial moments, filled by illuminate

    u[15] = 1.0 / e0Xy;

    u[24] = coneAxX;
    u[25] = coneAxY;
    u[26] = coneAxZ;
    u[27] = Math.cos(coneHalfRad);

    u[35] = dynMerger ? 6.0 : 5.0; // Volumetric bounding ellipsoid XY semi-axis

    u[39] = agnStr;
    u[40 + MAX_VOLUMETRIC_LIGHTS * 8] = ctx.winding;
    // Differential rotation backtrace over one eddy turnover (gas-field.ts shearTable).
    const shear = ctx.gas?.tables.shear;
    if (shear) {
      u[ISM_OFFSET + 3] = shear.maxR / ctx.gas!.tables.kpcPerUnit;
      u.set(shear.turn, ISM_OFFSET + 4);
    }

    return u;
  }
}
