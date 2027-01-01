import { hypot } from '../../../../core/math/det';
import { lotRoll } from './variation';
import type { PlotUse } from '../town';
import type { LocalPoint2, Metres } from '../units';
import { ensureCounterClockwise } from './geometry';

export type LotPlanForm = 'row' | 'terrace' | 'villa' | 'semi' | 'slab' | 'court' | 'tower' | 'shed';

export interface LotFootprintRequest {
  readonly ring: readonly LocalPoint2[];
  readonly frontEdgeIndex: number;
  readonly use: PlotUse;
  readonly planForm: LotPlanForm;
  readonly closed: boolean;
  readonly naveM?: Metres;
  readonly farm?: boolean;
  readonly plotSeed: number;
  readonly parityIndex?: number;
}

// source: cloud/settlements d2f53bc62 settlements/plan.ts block(l)
export function buildingFootprintsForLot({
  ring,
  frontEdgeIndex,
  use,
  planForm,
  closed,
  plotSeed,
  farm = false,
  naveM = 8,
  parityIndex = 0,
}: LotFootprintRequest): readonly (readonly LocalPoint2[])[] {
  const ccw = ensureCounterClockwise(ring);
  const a = ccw[frontEdgeIndex % ccw.length]!;
  const b = ccw[(frontEdgeIndex + 1) % ccw.length]!;
  const frontLenM = hypot(b[0] - a[0], b[1] - a[1]) || 1;
  const ux = (b[0] - a[0]) / frontLenM;
  const uy = (b[1] - a[1]) / frontLenM;
  const nx = -uy;
  const ny = ux;
  let depthM = 0;
  for (const point of ccw) {
    const d = (point[0] - a[0]) * nx + (point[1] - a[1]) * ny;
    if (d > depthM) depthM = d;
  }
  depthM = Math.max(4, depthM);

  const quad = (x0: Metres, x1: Metres, y0: Metres, y1: Metres): readonly LocalPoint2[] => {
    const loX = Math.max(0, Math.min(frontLenM, x0));
    const hiX = Math.min(frontLenM, x1);
    const loY = Math.max(0, Math.min(depthM, y0));
    const hiY = Math.min(depthM, y1);
    const toWorld = (x: Metres, y: Metres): LocalPoint2 => [a[0] + ux * x + nx * y, a[1] + uy * x + ny * y];
    return [toWorld(loX, loY), toWorld(hiX, loY), toWorld(hiX, hiY), toWorld(loX, hiY)];
  };

  const roll = (index: number) => lotRoll(plotSeed, index);

  if (use === 'sacred') {
    const naveW = Math.min(naveM, depthM, frontLenM / 2);
    const naveL = Math.min(depthM * 0.8, naveW * 3.6, frontLenM - naveW * 1.24);
    const y0 = (depthM - naveW) * 0.5;
    const x0 = (frontLenM - naveL) * 0.5;
    const nave = quad(x0, x0 + naveL, y0, y0 + naveW);
    const towerW = naveW * 0.72;
    const towerL = Math.min(x0, naveW * 0.62);
    if (towerL >= 2.2) {
      const tower = quad(x0 - towerL, x0, y0 + (naveW - towerW) * 0.5, y0 + (naveW + towerW) * 0.5);
      return [nave, tower];
    }
    return [nave];
  }

  return plans[planForm]({ widthM: frontLenM, depthM, quad, roll, closed, farm, parityIndex });
}

interface Frontage {
  readonly widthM: Metres;
  readonly depthM: Metres;
  readonly quad: (leftM: Metres, rightM: Metres, frontM: Metres, backM: Metres) => readonly LocalPoint2[];
  readonly farm: boolean;
  readonly roll: (index: number) => number;
  readonly closed: boolean;
  readonly parityIndex: number;
}

// source: cloud/settlements d2f53bc62 settlements/plan.ts block(l)
const plans: Record<LotPlanForm, (lot: Frontage) => readonly (readonly LocalPoint2[])[]> = {
  row({ widthM, depthM, quad, closed, farm, roll }) {
    if (closed) {
      const main = quad(0, widthM, 0, Math.min(depthM * 0.45, 9 + 5 * roll(1)));
      if (depthM <= 24 || roll(2) >= 0.7) return [main];
      return [main, quad(0, widthM * 0.45, Math.min(depthM * 0.45, 11), depthM * (0.5 + 0.3 * roll(3)))];
    }
    const houseM = Math.min(widthM * 0.8, 9 + 6 * roll(1));
    const leftM = (widthM - houseM) * roll(2);
    const frontM = 1 + 5 * roll(3);
    const main = quad(leftM, leftM + houseM, frontM, frontM + 5 + roll(4));
    if (!farm || depthM <= 30) return [main];
    const barnM = Math.min(widthM - 1, 12 + 5 * roll(5));
    const offsetM = (widthM - barnM) * roll(6);
    const barn = roll(7) < 0.5
      ? quad(offsetM, offsetM + barnM, frontM + 17, frontM + 23.5)
      : quad(0.5, 7, frontM + 13, frontM + 13 + barnM);
    return [main, barn];
  },
  terrace({ widthM, depthM, quad }) {
    const backM = Math.min(depthM * 0.6, widthM > 6 ? 12 : 8.5);
    const main = quad(0, widthM, 1.2, backM);
    return depthM > 14 ? [main, quad(0, widthM * 0.5, backM, Math.min(depthM * 0.8, 13))] : [main];
  },
  villa: ({ widthM, depthM, quad }) =>
    [quad(widthM * 0.18, widthM * 0.82, 9, Math.min(depthM * 0.62, 21))],
  semi({ widthM, depthM, quad, parityIndex }) {
    const odd = parityIndex % 2;
    return [quad(odd ? 0 : 2.4, odd ? widthM - 2.4 : widthM, 6.5, Math.min(depthM * 0.6, 14.5))];
  },
  slab({ widthM, depthM, quad }) {
    const frontM = depthM * 0.36;
    return [quad(widthM * 0.06, widthM * 0.94, frontM, frontM + Math.min(12, depthM * 0.4))];
  },
  court({ widthM, depthM, quad }) {
    if (depthM <= 28 || widthM <= 28) return [quad(1.5, widthM - 1.5, 2, Math.min(depthM - 2, 14))];
    return [
      quad(1.5, widthM - 1.5, 2, 13),
      quad(1.5, 12.5, 13, depthM - 3),
      quad(widthM - 12.5, widthM - 1.5, 13, depthM - 3),
    ];
  },
  tower({ widthM, depthM, quad, roll }) {
    const spanM = Math.min(widthM, depthM) * (0.52 + 0.16 * roll(1));
    const leftM = (widthM - spanM) / 2;
    const frontM = (depthM - spanM) / 2;
    return [quad(2, widthM - 2, 2, depthM - 2), quad(leftM, leftM + spanM, frontM, frontM + spanM)];
  },
  shed: ({ widthM, depthM, quad, roll }) =>
    [quad(widthM * 0.05, widthM * 0.95, 5, depthM * (0.6 + 0.3 * roll(2)))],
};
