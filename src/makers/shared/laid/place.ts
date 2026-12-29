import { byName, draw } from '../../../core/random/chain';
import { placeKey } from '../../../universe/address/place-key';

export interface ByChance { readonly id: string; readonly rate: number }

export const laidDraw = (seed: number, ...parts: readonly (string | number)[]): number =>
  draw(byName(seed, 'place', parts.join('\u0001')), 'laid.record');

export function byChance<R extends ByChance>(seed: number, address: string, records: readonly R[], fits: (record: R) => boolean, much = 1): R | null {
  if (!(much > 0)) return null;
  let best: R | null = null, least = Infinity;
  for (const record of records) {
    if (!(record.rate > 0) || !fits(record)) continue;
    const x = laidDraw(seed, 'chance', record.id, address) / record.rate;
    if (x < least || (x === least && best && record.id < best.id)) { best = record; least = x; }
  }
  return least < much ? best : null;
}

export function oneHome<T>(seed: number, id: string, ask: (k: number, r: (what: string) => number) => T | null, tries = 4096): T | null {
  for (let k = 0; k < tries; k++) {
    const home = ask(k, what => laidDraw(seed, 'home', id, k, what));
    if (home !== null) return home;
  }
  return null;
}

export const homeStar = (galaxy: string, universe: number, id: string): string =>
  placeKey({ galaxy, star: [0, 3, 0, 0, Math.floor(laidDraw(universe, 'home', id, 0, 'star') * 4294967296)] });
