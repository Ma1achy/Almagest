import { expect, it } from 'vitest';
import kept from '../../../../../../src/makers/life/alien/site-catalogue/views.json';
import { ALIENS, alienSoon, type AlienId } from '../../../../../../src/makers/life/alien/site-catalogue/index';
import { isSea } from '../../../../../../src/makers/life/alien-seas/places';
import { camsOf, viewSaid } from '../../../../../../tools/build/alien/cams';

export const VIEWS = ALIENS.filter(id => !isSea(id)).flatMap(id => camsOf(id).map(cam => ({ name: `${id}-${cam}`, id: id as AlienId, cam })));
export function differs(a: unknown, b: unknown, at = 'view'): string[] {
  if (typeof a === 'number' && typeof b === 'number') return Math.abs(a - b) <= 1e-9 * Math.max(1, Math.abs(a)) ? [] : [`${at}: ${a} and ${b}`];
  if (!a || !b || typeof a !== 'object' || typeof b !== 'object') return a === b ? [] : [`${at}: ${JSON.stringify(a)} and ${JSON.stringify(b)}`];
  return [...new Set([...Object.keys(a), ...Object.keys(b)])].flatMap(k => differs((a as Record<string, unknown>)[k], (b as Record<string, unknown>)[k], `${at}.${k}`));
}
export function heldAgainstMakers(part: number): void {
  it.each(VIEWS.filter((_, n) => n % 4 === part).map(v => [v.name, v] as const))('keeps the view of %s as its maker has it', async (name, { id, cam }) => {
    await alienSoon(id); expect(name in kept, name).toBe(true); expect(differs(viewSaid(id, cam), (kept as Record<string, unknown>)[name])).toEqual([]);
    await new Promise(r => setTimeout(r, 20));
  }, 600000);
}
