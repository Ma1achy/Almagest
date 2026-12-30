import { acos } from '../../../../../../core/math/det';
import type { Vector3 } from '../../../../../../core/math/vec';
import { LIQUID, YEAR } from '../../../history/world';
import { STONES } from '../../../history/stone';
import { decay, rind } from '../../../history/laws';
import type { WaterReading } from '../../../../waters/face';
import type { PlaceMatterRecord } from '../../../../minerals/place';
import type { ClimateSample } from '../../../../climate/sample';

interface Flow {
  readonly liquid: 'water' | 'brine';
  readonly runoffMYr: number;
  readonly crustAgeGyr: number;
  readonly waterTableM: number;
  readonly warmthK: number;
  readonly tangentSpeedMS: number;
}

export type Cause = (Flow & (
  | { readonly kind: 'groundwater dissolution'; readonly carbonateShare: number }
  | { readonly kind: 'melting ice'; readonly iceShare: number }
)) | { readonly kind: 'drained lava'; readonly crustAgeGyr: number; readonly thicknessM: number };

export interface Stream {
  readonly levelM: number;
  readonly depthM: number;
  readonly widthM: number;
  readonly dischargeM3S: number;
  readonly velocityMS: Vector3;
}

export function conduit(water: WaterReading, rock: PlaceMatterRecord, air: ClimateSample, tangentSpeedMS: number, limitM: number) {
  const { liquid, warmthK, waterTableM } = water, runoffMYr = air.annualRunoffMYr;
  if (liquid !== 'water' && liquid !== 'brine') return;
  if (!(runoffMYr > 0 && tangentSpeedMS > 0)) return;
  const { crustAgeGyr } = rock.formation;
  const flow: Flow = { liquid, runoffMYr, crustAgeGyr, waterTableM, warmthK, tangentSpeedMS };
  const iceShare = Math.max(air.glacierIce, rock.minerals.waterIce ?? 0);
  if (iceShare > 0 && warmthK > LIQUID[liquid].freeze) {
    // source: sensible heat of runoff balances fusion of ice, water cp 4184 J/(kg K), ice fusion 333.5 kJ/kg (CRC).
    const meltM = runoffMYr * crustAgeGyr * 1e9 * LIQUID[liquid].rho * 4184 * (warmthK - LIQUID[liquid].freeze)
      / (STONES.glacier.rho * 333500);
    const cause: Cause = { ...flow, kind: 'melting ice', iceShare };
    return { cause, boreM: Math.min(limitM, meltM * iceShare), lining: 'glacier', form: 'ice cave' } as const;
  }
  const carbonateShare = (rock.minerals.calcite ?? 0) + (rock.minerals.dolomite ?? 0);
  if (!(carbonateShare > 0)) return;
  const rate = decay(warmthK, runoffMYr, LIQUID[liquid]);
  const boreM = Math.min(limitM, rind(rate, crustAgeGyr * 1e9, carbonateShare * STONES.limestone.soluble));
  const cause: Cause = { ...flow, kind: 'groundwater dissolution', carbonateShare };
  return { cause, boreM, lining: 'limestone', form: 'cave' } as const;
}

export function streamIn(flow: Flow, velocityMS: Vector3, radiusM: number, aquiferM: number, catchmentM: number): Stream | undefined {
  if (!(aquiferM > 0 && radiusM > 0)) return;
  // source: local recharge over one drainage cell, Q = speed times wetted circular segment area, free surface below the crown.
  const areaM2 = (depthM: number) => {
    const h = radiusM - depthM;
    return radiusM ** 2 * acos(h / radiusM) - h * Math.sqrt(depthM * (2 * radiusM - depthM));
  };
  const rechargeM3S = flow.runoffMYr * catchmentM ** 2 / YEAR;
  let lowM = 0, highM = Math.min(radiusM, aquiferM);
  while (highM - lowM > Number.EPSILON * radiusM) {
    const midM = (lowM + highM) / 2;
    if (areaM2(midM) * flow.tangentSpeedMS < rechargeM3S) lowM = midM;
    else highM = midM;
  }
  const widthM = 2 * Math.sqrt(highM * (2 * radiusM - highM));
  return { levelM: flow.waterTableM, depthM: highM, widthM, dischargeM3S: areaM2(highM) * flow.tangentSpeedMS, velocityMS };
}
