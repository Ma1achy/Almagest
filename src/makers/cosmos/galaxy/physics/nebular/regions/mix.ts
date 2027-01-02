import { lineMix } from '../../../scene/regions/hii-clusters';
import { params } from '../../data/params';
import type { NebulaNear } from '../gives';

export interface MixAsk { readonly key: number; readonly q: number; readonly ageMyr: number; readonly massMsun: number; readonly logZ: number }
export type Mix = NonNullable<NebulaNear['mix']>;

export function mixAsk({ seed, ionisingPhotonsPerS, ageMyr, massMsun, oxygenOh12, shell }: NebulaNear): MixAsk | undefined {
  if (!ionisingPhotonsPerS || shell) return;
  return { key: seed, q: ionisingPhotonsPerS, ageMyr: ageMyr ?? 1, massMsun: massMsun ?? 1000, logZ: (oxygenOh12 ?? params.solarOH) - params.solarOH };
}
export function mixOf(ask: MixAsk): Mix {
  const { o3, n2, s2 } = lineMix({ ...ask, centre: [0, 0, 0], others: [] });
  return { o3, n2, s2 };
}
