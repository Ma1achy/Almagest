import { mix } from './mix';
export const USUAL_UNIVERSE = 1, LAST_UNIVERSE = 2 ** 31 - 1;
export const isUniverse = (n: unknown): n is number => Number.isInteger(n) && (n as number) >= 1 && (n as number) <= LAST_UNIVERSE;
export const seedOf = (settings: { universeSeed?: unknown }): number => isUniverse(settings.universeSeed) ? settings.universeSeed : USUAL_UNIVERSE;
export function universeOf(typed: string): number | null {
  const text = typed.normalize('NFKC').trim().replace(/\s+/g, ' ').toLowerCase();
  if (!text) return null;
  if (/^[+-]?\d+$/.test(text)) { const n = Number(text); return isUniverse(n) ? n : null; }
  return 1 + mix(...Array.from(text, c => c.codePointAt(0)!)) % LAST_UNIVERSE;
}
