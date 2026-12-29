/** "Now" of a universe: how old it is when one enters it (common.ts, `began`). Where that is ours these are the very constants, so nothing moves by a bit. Only the past of our own tables: they end today. */
import type { Common } from './common';
import { ageAt, ETA_NOW, etaOf, zOfEta } from './cosmology';

/** `eta`: conformal time, Mpc; `a`: size of the universe over that of today, by which a way in the catalogue's fixed (comoving) Mpc is one that can be flown. */
export interface Now { eta: number; a: number }
export const TODAY: Now = { eta: ETA_NOW, a: 1 };
const known = new Map<number, Now>();
export function nowIn(how: Common): Now {
  const gyr = how.began; if (gyr === undefined) return TODAY;
  let n = known.get(gyr);
  if (!n) {
    let lo = 0, hi = 40; for (let i = 0; i < 60; i++) { const z = (lo + hi) / 2; if (ageAt(z) > gyr) lo = z; else hi = z; }
    // In the catalogue's own steps of time (catalogue.ts `snap`).
    const eta = Math.min(ETA_NOW, Math.round(etaOf(lo) - ETA_NOW) + ETA_NOW); known.set(gyr, n = { eta, a: 1 / (1 + zOfEta(eta)) });
  }
  return n;
}
