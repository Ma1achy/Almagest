import { expect, it, vi } from 'vitest';
import { withPlaces } from '../../../../../../src/kinds/land/planet/land/page/with-places';
import { makersFor, makersOfPlaces, placeHere } from '../../../../../../src/makers/land/planet-sites/made/designed';

const place = { maker: 'mars', at: [0, 0, 0], heading: 0 } as never;

it('loads the makers of designed places only for land that has one, and before its job runs', async () => {
  expect(makersFor({})).toBeUndefined();
  expect(makersOfPlaces).toThrow('Load the makers');
  const run = vi.fn(({ land }: { land: object }) => 'place' in land ? { reachM: makersOfPlaces().reachOf('mars') } : {}), job = withPlaces({ estimateMs: 1, run });
  expect(job.run({ land: {} })).toEqual({});
  const coming = job.run({ land: { place } });
  expect(run).toHaveBeenCalledOnce();
  expect((await (coming as unknown as Promise<{ reachM: number }>)).reachM).toBeGreaterThan(0);
  expect(makersFor({ place })).toBeUndefined();
});

it('says that a place is not here yet, and wakes whoever asked once its makers are', async () => {
  vi.resetModules();
  const fresh = await import('../../../../../../src/makers/land/planet-sites/made/designed'), here = vi.fn();
  expect(fresh.placeHere('mars', here)).toBe(false);
  await vi.waitFor(() => { expect(here).toHaveBeenCalled(); }, 60_000);
  expect(placeHere('mars')).toBeTypeOf('boolean');
});
