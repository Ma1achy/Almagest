import { cos, sin } from '../../../../core/math/det';
import type { LocalPoint2, Metres } from '../units';

// source: cloud/settlements d2f53bc62 land.ts Region.open, fetch in metres along sixteen bearings.
export function exposure(xM: Metres, yM: Metres, extentM: Metres, sea: (eastM: number, northM: number) => boolean): number {
  let total = 0;
  for (let k = 0; k < 16; k++) {
    const angle = k * Math.PI / 8;
    let reachM = 60;
    for (; reachM < 8000; reachM *= 1.12) {
      const eastM = xM + reachM * cos(angle), northM = yM + reachM * sin(angle);
      if (Math.abs(eastM) > extentM || Math.abs(northM) > extentM) {
        reachM = 8000;
        break;
      }
      if (reachM > 250 && !sea(eastM, northM)) break;
    }
    total += Math.min(8000, reachM) / 16000;
  }
  return total;
}

// source: cloud/settlements d2f53bc62 coast.ts Coast.arm, surveyed centre line in metres.
export function arm(at: (alongM: number, outM: number) => LocalPoint2, open: (eastM: number, northM: number) => number): [number, number][] {
  const side = open(...at(250, 180)) > open(...at(-250, 180)) ? 1 : -1;
  return Array.from({ length: 11 }, (_, k) => {
    const angle = k / 10 * 1.85;
    return [...at(side * 62 * 1.15 * cos(angle), 62 * 1.05 * sin(angle) - 6)];
  });
}
