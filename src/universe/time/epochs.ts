import { defaultCosmology, firstLightRedshift } from '../../core/physics/cosmology';
import type { Cosmology } from '../interface';
import { FURTHEST_GYR } from './limit';

const cosmos = defaultCosmology();
const todayMpc = cosmos.etaNowMpc;
export const ETA_LAW_END = todayMpc + Math.floor(cosmos.etaMpc(cosmos.redshiftAtAgeGyr(FURTHEST_GYR)) - todayMpc);
export const snap = (etaMpc: number) => Math.min(ETA_LAW_END, Math.round(etaMpc - todayMpc) + todayMpc);
export const growthAtScaleFactor = (scaleFactor: number, law: Pick<typeof cosmos, 'growth'> = cosmos) =>
  law.growth(1 / scaleFactor - 1);

export const COSMOLOGY: Cosmology = {
  eta: scale => cosmos.etaMpc(1 / scale - 1),
  a: etaMpc => 1 / (1 + cosmos.redshiftAtEtaMpc(etaMpc)),
  age: scale => cosmos.ageGyr(1 / scale - 1),
  growth: scale => growthAtScaleFactor(scale),
  etaNow: todayMpc, chiMax: cosmos.comovingMpc(firstLightRedshift),
};
