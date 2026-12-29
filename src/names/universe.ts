// The seed of a universe, and the number that typed words stand for: one function for the page, the search and links, so that all open the same one.
import { mix } from './sounds';
export const USUAL_UNIVERSE = 1, LAST_UNIVERSE = 2 ** 31 - 1;
/** Whole numbers from 1 to 2^31 - 1: what the noise takes without folding two seeds into one. */
export const isUniverse = (n: unknown): n is number => Number.isInteger(n) && (n as number) >= 1 && (n as number) <= LAST_UNIVERSE;
/** The seed that settings name: whatever is none names the usual universe. Every reader asks here, so that none compares a raw value with a mended one. */
export const seedOf = (settings: { universeSeed?: unknown }): number => isUniverse(settings.universeSeed) ? settings.universeSeed : USUAL_UNIVERSE;
/**
 * The universe that somebody typed. A whole number stays itself, and null says that it is none we have (0, below it, too large). Anything else is words: capitals, the kind of
 * letters' spelling (NFKC) and the number of spaces do not count. Null for nothing at all. Only the number is ever kept or sent on, never the words.
 */
export function universeOf(typed: string): number | null {
  const text = typed.normalize('NFKC').trim().replace(/\s+/g, ' ').toLowerCase();
  if (!text) return null;
  if (/^[+-]?\d+$/.test(text)) { const n = Number(text); return isUniverse(n) ? n : null; }
  return 1 + mix(...Array.from(text, c => c.codePointAt(0)!)) % LAST_UNIVERSE;
}
