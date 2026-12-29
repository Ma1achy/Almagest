/** The kept cameras and suns of the alien places (src/alien/views.json) are those their makers give, so that none goes stale. A place takes seconds to minutes, so they are shared out over four files. */
import { expect, it } from 'vitest';
import kept from '../../src/alien/views.json';
import { ALIENS, OF_HOLM, alienScene, alienSoon, isWild, type AlienId } from '../../src/alien/places';
import { PLACES } from '../../src/alien/old/wild-worlds/places.ts';

export const VIEWS = ALIENS.flatMap(id => (isWild(id) ? Object.keys(PLACES[id]!.cams) : OF_HOLM[id] ?? ['']).map(cam => ({ name: `${id}-${cam}`, id: id as AlienId, cam })));
/** As the tool writes them (tools/alien/views.ts). */
const written = (view: object) => JSON.parse(JSON.stringify(view).replaceAll(/"[^"]*\/(plates\/[^"]*)"/g, '"$1"')) as unknown;
/** What differs, with its place in the view: numbers by more than a billionth part, for the last digit of a sine is another on another machine; all else at all. */
export function differs(a: unknown, b: unknown, at = 'view'): string[] {
  if (typeof a === 'number' && typeof b === 'number') return Math.abs(a - b) <= 1e-9 * Math.max(1, Math.abs(a)) ? [] : [`${at}: ${a} and ${b}`];
  if (!a || !b || typeof a !== 'object' || typeof b !== 'object') return a === b ? [] : [`${at}: ${JSON.stringify(a)} and ${JSON.stringify(b)}`];
  return [...new Set([...Object.keys(a), ...Object.keys(b)])].flatMap(k => differs((a as Record<string, unknown>)[k], (b as Record<string, unknown>)[k], `${at}.${k}`));
}
export function heldAgainstMakers(part: number): void {
  it.each(VIEWS.filter((_, n) => n % 4 === part).map(v => [v.name, v] as const))('keeps the view of %s as its maker has it', async (name, { id, cam }) => {
    await alienSoon(id); expect(name in kept, name).toBe(true); expect(differs(written(alienScene({ id, ...cam && { cam } }).view), (kept as Record<string, unknown>)[name])).toEqual([]);
    // The runner wants to hear from a long test.
    await new Promise(r => setTimeout(r, 20));
  }, 600000);
}
