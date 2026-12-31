import { paintIn } from '../../../../core/physics/matter/substances/paint';
import type { Bands } from '../../../../core/physics/light/emission/bands';

// source: ESTIMATE, wavelengths in um, falling, between which the reflectances of soils and rocks run nearly straight in what an eye sees
export const LAW_UM = [.64, .55, .45] as const;
const SEEN_UM = [.38, .75] as const;

export const sharesAt = (um: number) => paintIn(um, LAW_UM);

export const seesLaws = ({ channels, z }: Bands) => channels.length === 3 && channels.every(channel =>
  channel.some(([, weight]) => weight > 0) && channel.every(([um, weight]) => !weight || um / (1 + z) > SEEN_UM[0] && um / (1 + z) < SEEN_UM[1]));

export const lawShares = ({ channels, z }: Bands, sharesOf: (um: number) => readonly number[] = sharesAt) => channels.map(channel => {
  const all = channel.reduce((sum, [, weight]) => sum + weight, 0), shares = [0, 0, 0];
  for (const [um, weight] of channel) sharesOf(um / (1 + z)).forEach((share, k) => { shares[k]! += share * weight / all; });
  return shares;
});
