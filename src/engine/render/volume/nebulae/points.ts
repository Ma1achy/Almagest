import type { Vec3 } from '../../../../core/physics/frames/coordinates';
import { HYDROGEN } from '../../../../core/physics/light/emission/lines';
import { integrateBandWatts, narrowLineShare, WATTS_PER_ERG_S } from '../../../../core/physics/light/spectrum/bands';
import { nuOfUm } from '../../../../core/physics/light/spectrum/domain';
import { embeddedStars } from '../../../../makers/cosmos/galaxy/physics/spectrum/galaxy';
import { atOnce } from '../../../../makers/cosmos/galaxy/slices';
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
  // source: the share of its light that each of those keeps, none where it is not given
  readonly left?: readonly number[];
}

export const NO_NEBULAE: NebulaPoints = { key: '', count: 0, rows: new Float32Array(0), takenW: [0, 0, 0] };

export function galaxyHydrogenShare(channels: Channels): Vec3 {
  const share: Vec3 = [0, 0, 0];
  for (const { channel, weight, band } of channels.windows) {
    for (const [um, relative] of HYDROGEN) share[channel]! += weight * relative * narrowLineShare(band, nuOfUm(um), 0);
  }
  return share;
}

export const nebulaWatts = (nebulae: readonly NebulaNear[], channels: Channels): Float32Array => atOnce(nebulaWattsSteps(nebulae, channels));

export function* nebulaWattsSteps(nebulae: readonly NebulaNear[], channels: Channels): Generator<void, Float32Array> {
  const colours = gasColours(channels), watts = new Float32Array(3 * nebulae.length);
  for (const [i, nebula] of nebulae.entries()) {
    watts.set(colours.power(nebula), 3 * i);
    yield;
  }
  return watts;
}

export function hydrogenWatts(nebulae: readonly NebulaNear[], channels: Channels): Float32Array {
  const share = galaxyHydrogenShare(channels), watts = new Float32Array(3 * nebulae.length);
  nebulae.forEach(({ hAlphaErgPerS = 0 }, i) => { for (let c = 0; c < 3; c++) watts[3 * i + c] = share[c]! * hAlphaErgPerS * WATTS_PER_ERG_S; });
  return watts;
}

// source: cloud/galaxy-real hii-nebulae.ts emitBirthRegions, the stars of a region shine as its photons do: a region's share of the light is its share of H alpha
function embeddedWatts(light1e6LsunR: number, channels: Channels): Vec3 {
  const watts: Vec3 = [0, 0, 0], stars = embeddedStars();
  for (const { channel, weight, band } of channels.windows) watts[channel]! += weight * light1e6LsunR * WATTS_PER_ERG_S * integrateBandWatts(band, stars).watts;
  return watts;
}

export function nebulaPoints(key: string, nebulae: readonly NebulaNear[], watts: Float32Array, channels: Channels, embedded1e6LsunR = 0): NebulaPoints {
  const photons = nebulae.reduce((sum, { shell, hAlphaErgPerS = 0 }) => sum + (shell ? 0 : hAlphaErgPerS), 0), stars: Vec3 = photons > 0 && embedded1e6LsunR > 0 ? embeddedWatts(embedded1e6LsunR, channels) : [0, 0, 0];
  const hydrogen = galaxyHydrogenShare(channels), rows = new Float32Array(NEBULA_POINT_FLOATS * nebulae.length);
  let erg = 0;
  nebulae.forEach(({ atPc, radiusPc, shell, hAlphaErgPerS = 0 }, i) => {
    if (!shell) erg += hAlphaErgPerS * WATTS_PER_ERG_S;
    const at = NEBULA_POINT_FLOATS * i;
    rows.set(atPc, at);
    rows[at + 3] = radiusPc;
    const share = shell || !photons ? 0 : hAlphaErgPerS / photons;
    for (let c = 0; c < 3; c++) rows[at + 4 + c] = watts[3 * i + c]! + stars[c]! * share;
  });
  return { key, base: key, count: nebulae.length, rows, takenW: [hydrogen[0]! * erg + stars[0], hydrogen[1]! * erg + stars[1], hydrogen[2]! * erg + stars[2]] };
}

/** Two lists of the same galaxy at once, each with its share of its own light. */
export function betweenPoints(key: string, from: NebulaPoints, to: NebulaPoints, share: number): NebulaPoints {
  const rows = new Float32Array(from.rows.length + to.rows.length);
  rows.set(from.rows);
  rows.set(to.rows, from.rows.length);
  for (let i = 0; i < from.count + to.count; i++) for (let c = 4; c < NEBULA_POINT_FLOATS; c++) rows[NEBULA_POINT_FLOATS * i + c]! *= i < from.count ? 1 - share : share;
  return { key, base: key, count: from.count + to.count, rows, takenW: from.takenW.map((w, c) => (1 - share) * w + share * to.takenW[c]!) as unknown as Vec3 };
}
