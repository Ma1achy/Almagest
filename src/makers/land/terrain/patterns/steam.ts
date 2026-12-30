import type { RisingSteam } from '../site.ts';
import { noise3D, sat, smooth } from './lib.ts';
import type { Steam } from './render.ts';

const FINE = 0.02, EDGE = 0.2, ACROSS = 128, SQUARES = 32, FLOORS = 8;

// source: terrain/cloud.ts makeCloud for land kinds, the drawn density with its fine churn and its soft border
export function risingSteam(steam: Steam, liftM: number): RisingSteam {
  const { x: midX, y: midY, half, z0, top } = steam, churnM = (steam.fine ?? FINE) * half;
  // without its fine noise the drawn density is positive wherever steam may stand, so one reading a square finds its whole room
  const across = 2 * half / SQUARES, tall = (top - z0) / FLOORS;
  let room: Uint8Array | undefined;
  function filled() {
    const found = new Uint8Array(SQUARES * SQUARES * FLOORS);
    for (let k = 0, o = 0; k < FLOORS; k++) for (let j = 0; j < SQUARES; j++) for (let i = 0; i < SQUARES; i++, o++)
      found[o] = Number(steam.dens(midX - half + (i + 0.5) * across, midY - half + (j + 0.5) * across, z0 + (k + 0.5) * tall, Infinity) > 0);
    return found;
  }
  return {
    holds(x, y, z, reachM) {
      room ??= filled();
      const ends = (at: number, low: number, wide: number, count: number) =>
        [Math.max(0, Math.floor((at - reachM - low) / wide) - 1), Math.min(count - 1, Math.floor((at + reachM - low) / wide) + 1)] as const;
      const [i0, i1] = ends(x, midX - half, across, SQUARES), [j0, j1] = ends(y, midY - half, across, SQUARES), [k0, k1] = ends(z - liftM, z0, tall, FLOORS);
      for (let k = k0; k <= k1; k++) for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) if (room[(k * SQUARES + j) * SQUARES + i]) return true;
      return false;
    },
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
