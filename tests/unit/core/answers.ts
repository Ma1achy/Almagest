import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { galaxyKey, starKey, type StarAt } from '../../../src/names/place/where';
import type { Finder } from '../../../src/search/find/match';
import { groupOf, tagOf, tagsOf, thingsIn, type Thing } from '../../../src/search/catalogue/tags';
import { ALL, finder, look, on, run } from './catalogue';

export function answersFor(queries: string[][]): void {
  describe('the search', () => {
    const made = new Map<string, ReturnType<Finder['system']>>();
    let restore: (() => void) | undefined;
    beforeAll(() => {
      const generate = finder.system.bind(finder);
      const spy = vi.spyOn(finder, 'system').mockImplementation((star, galaxy = look.galaxy) => {
        const key = galaxyKey(galaxy) + '>' + starKey(star);
        let system = made.get(key);
        if (!system) made.set(key, system = generate(star, galaxy));
        return system;
      });
      restore = () => spy.mockRestore();
    });
    afterAll(() => {
      restore?.();
      made.clear();
    });
    const idOf = (star: StarAt, x: Thing) => {
      const system = galaxyKey(look.galaxy) + '/' + starKey(star) + '/';
      if (x.of === 'system') return system;
      if (x.of === 'craft') return system + x.body.id + '/' + x.craft.kind + '/' + x.craft.seed;
      return 'body' in x ? system + x.body.id : '';
    };
    const sample = () => finder.atHand().flatMap(star => thingsIn(finder.system(star), ALL).map(thing => ({
      id: idOf(star, thing), tags: new Set(tagsOf(thing).map(tag => tag.id)),
    })));
    let population: ReturnType<typeof sample>;
    it.each(queries)('for %s %s %s %s finds what asking each thing by itself finds, nearest first', (...ids) => {
      const q = on(...ids.filter(Boolean));
      population ??= sample();
      const want = population.filter(({ tags }) => {
        const groups = new Map<string, boolean>();
        for (const { id, not } of q.tags) {
          const tag = tagOf(id);
          if (!tag) continue;
          if (not) {
            if (tags.has(id)) return false;
          } else {
            const group = groupOf(tag);
            groups.set(group, !!groups.get(group) || tags.has(id));
          }
        }
        return [...groups.values()].every(Boolean);
      }).map(x => x.id);
      const { found, reach } = run(q);
      expect(found.filter(x => !x.sight && x.of !== 'galaxy').map(x => x.id)).toEqual(want);
      expect(reach!.done).toBe(true);
      expect(run(q).found).toEqual(found);
      const distances = found.filter(x => x.of !== 'galaxy' && !x.sight).map(x => x.distance!);
      expect(distances).toEqual([...distances].sort((a, b) => a - b));
    });
  });
}
