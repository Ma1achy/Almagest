import type { PlotUse } from '../town';
import type { Metres } from '../units';
import type { LotPlanForm } from './footprints';

interface Quarter {
  readonly form: LotPlanForm;
  readonly frontWidthM: Metres;
  readonly depthM: Metres;
  readonly streetWidthM: Metres;
  readonly alleyWidthM: Metres;
  readonly blockLengthM: Metres;
  readonly storeys: number;
  readonly closed: boolean;
  readonly rows: number;
  readonly limit: number;
  readonly usePick: (roll: number) => PlotUse;
}

// source: Almagest town/plots.ts industrial row budgets and land-use shares
const homes = (roll: number) => roll < 0.14 ? 'home-shop' : 'home';

// source: cloud/settlements d2f53bc62 settlements/towns.ts ERAS, Almagest town/plots.ts row budgets and uses
export const quarters: Readonly<Record<'terrace' | 'villa' | 'shed' | 'court' | 'tower', Quarter>> = {
  terrace: {
    form: 'terrace', frontWidthM: 5.2, depthM: 21, streetWidthM: 11, alleyWidthM: 2.4, blockLengthM: 130,
    storeys: 2, closed: true, rows: 4, limit: 68, usePick: homes,
  },
  villa: {
    form: 'villa', frontWidthM: 16, depthM: 42, streetWidthM: 13, alleyWidthM: 0, blockLengthM: 190,
    storeys: 3, closed: false, rows: 2, limit: 22, usePick: homes,
  },
  shed: {
    form: 'shed', frontWidthM: 60, depthM: 70, streetWidthM: 14, alleyWidthM: 0, blockLengthM: 260,
    storeys: 2, closed: false, rows: 2, limit: 14, usePick: roll => roll < 0.72 ? 'work-factory' : 'work-smith',
  },
  court: {
    form: 'court', frontWidthM: 46, depthM: 44, streetWidthM: 18, alleyWidthM: 0, blockLengthM: 110,
    storeys: 8, closed: true, rows: 2, limit: 22, usePick: () => 'home-block',
  },
  tower: {
    form: 'tower', frontWidthM: 48, depthM: 44, streetWidthM: 22, alleyWidthM: 0, blockLengthM: 110,
    storeys: 32, closed: false, rows: 2, limit: 22, usePick: roll => roll < 0.65 ? 'work-office' : 'home-block',
  },
};
