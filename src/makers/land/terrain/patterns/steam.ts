import type { RisingSteam } from '../site.ts';
import { noise3D, sat, smooth } from './lib.ts';
import type { Steam } from './render.ts';

const FINE = 0.02, EDGE = 0.2, ACROSS = 128;

// source: terrain/cloud.ts makeCloud for land kinds, the drawn density with its fine churn and its soft border
export function risingSteam(steam: Steam, liftM: number): RisingSteam {
  const { x: midX, y: midY, half, z0, top } = steam, churnM = (steam.fine ?? FINE) * half;
  return {
    lowM: z0 + liftM, topM: top + liftM, middle: [midX, midY], halfM: half, finestM: 2 * half / (steam.n ?? ACROSS),
    lossPerM(x, y, z, fp) {
      const inside = sat((half - Math.max(Math.abs(x - midX), Math.abs(y - midY))) / (EDGE * half)), height = z - liftM;
      if (inside <= 0 || height < z0 || height > top) return 0;
      const loss = steam.dens(x, y, height, fp) * smooth(0, 1, inside);
      if (loss <= 0) return 0;
      const churn = 0.55 * noise3D(x / churnM, y / churnM, height / churnM, 61) + 0.35 * noise3D(x / churnM * 2.3, y / churnM * 2.3, height / churnM * 2.3, 62);
      return loss * Math.max(0, 1 + churn * smooth(1, 3, churnM / fp));
    },
  };
}
