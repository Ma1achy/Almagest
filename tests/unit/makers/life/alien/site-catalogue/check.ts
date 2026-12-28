import { basename, dirname } from 'node:path';
import { valueOf } from '../../../../names/value';
import { checkDesign } from './design';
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
const firstView = (start: string) => VIEWS.findIndex(v => v.id === start || v.name === start);
export const starts = Object.keys(import.meta.glob('./parts/views/*/*.test.ts')).map(path => {
  const group = basename(dirname(path)), name = basename(path, '.test.ts');
  return firstView(group === 'folk' ? `${group}-${name}` : name);
});

export function heldAgainstMakers(first: AlienId, camera?: string): void {
  const start = firstView(camera ? `${first}-${camera}` : first);
  const next = VIEWS.findIndex((_, i) => i > start && starts.includes(i));
  const views = VIEWS.slice(start, next < 0 ? VIEWS.length : next);
  for (const { id, cam, name } of views) {
    it(`keeps the view of ${name} as its maker has it`, async () => {
      valueOf(await alienSoon(id));
      expect(name in kept, name).toBe(true);
      expect(differs(viewSaid(id, cam), (kept as Record<string, unknown>)[name])).toEqual([]);
    }, 600000);
    if (!cam) checkDesign(id);
  }
}
