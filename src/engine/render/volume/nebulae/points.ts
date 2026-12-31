import type { Vec3 } from '../../../../core/physics/frames/coordinates';
import { HYDROGEN } from '../../../../core/physics/light/emission/lines';
import { narrowLineShare, WATTS_PER_ERG_S } from '../../../../core/physics/light/spectrum/bands';
import { nuOfUm } from '../../../../core/physics/light/spectrum/domain';
import type { NebulaNear } from '../../../../makers/cosmos/galaxy/physics/nebular/gives';
import type { Channels } from '../../picture/bands';
import { gasColours } from './colours';

export const NEBULA_POINT_FLOATS = 7;

export interface NebulaPoints {
  readonly key: string;
  readonly count: number;
  // source: x, y, z and radius in parsecs, then watts in the three bands
  readonly rows: Float32Array;
  readonly takenW: Vec3;
  // source: the name of `rows`, which stay while `dark` changes: the numbers of those that are drawn with a form
  readonly base?: string;
  readonly dark?: readonly number[];
}

export const NO_NEBULAE: NebulaPoints = { key: '', count: 0, rows: new Float32Array(0), takenW: [0, 0, 0] };

export function galaxyHydrogenShare(channels: Channels): Vec3 {
  const share: Vec3 = [0, 0, 0];
  for (const { channel, weight, band } of channels.windows) {
    for (const [um, relative] of HYDROGEN) share[channel]! += weight * relative * narrowLineShare(band, nuOfUm(um), 0);
  }
  return share;
}

export function nebulaWatts(nebulae: readonly NebulaNear[], channels: Channels): Float32Array {
  const colours = gasColours(channels), watts = new Float32Array(3 * nebulae.length);
  nebulae.forEach((nebula, i) => watts.set(colours.power(nebula), 3 * i));
  return watts;
}

export function hydrogenWatts(nebulae: readonly NebulaNear[], channels: Channels): Float32Array {
  const share = galaxyHydrogenShare(channels), watts = new Float32Array(3 * nebulae.length);
  nebulae.forEach(({ hAlphaErgPerS = 0 }, i) => { for (let c = 0; c < 3; c++) watts[3 * i + c] = share[c]! * hAlphaErgPerS * WATTS_PER_ERG_S; });
  return watts;
}

export function nebulaPoints(key: string, nebulae: readonly NebulaNear[], watts: Float32Array, channels: Channels): NebulaPoints {
  const hydrogen = galaxyHydrogenShare(channels), rows = new Float32Array(NEBULA_POINT_FLOATS * nebulae.length);
  let erg = 0;
  nebulae.forEach(({ atPc, radiusPc, shell, hAlphaErgPerS = 0 }, i) => {
    if (!shell) erg += hAlphaErgPerS * WATTS_PER_ERG_S;
    const at = NEBULA_POINT_FLOATS * i;
    rows.set(atPc, at);
    rows[at + 3] = radiusPc;
    for (let c = 0; c < 3; c++) rows[at + 4 + c] = watts[3 * i + c]!;
  });
  return { key, base: key, count: nebulae.length, rows, takenW: [hydrogen[0]! * erg, hydrogen[1]! * erg, hydrogen[2]! * erg] };
}
