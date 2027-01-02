import { expect, it, vi } from 'vitest';
import { failed } from '../../../src/core/result';
import { read } from '../../../src/search/ask';
import catalogue from '../../../src/search/plug';
import { mpcOf, NOW, openCatalogue, placeOf } from '../../../src/universe/catalogue';
import { HOME } from '../../../src/universe/address/home';
import { NONE } from '../../../src/universe/common';
import { keyOf } from '../../../src/universe/rows';
import { rankGalaxies } from '../../../src/universe/catalogue/search';
import type { Galaxy } from '../../../src/universe/census/galaxy';
import type { FindPage } from '../../../src/search/find/verb';
import { valueOf } from '../names/value';

it('reads galaxy bounds and the Milky Way analogue from the same question parser', () => {
  expect(read('barred spiral over 4e10 suns within 100 Mpc')).toMatchObject({
    rest: '', question: { aim: { of: 'galaxy', kinds: ['barred spiral'], wish: { logStars: [Math.log10(4e10), Infinity] } },
      range: { distance: [-Infinity, 100e6] } },
  });
  expect(read('spiral galaxy')).toMatchObject({ rest: '', question: { aim: { kinds: ['spiral', 'barred spiral'] } } });
  expect(read('galaxies with four arms and without a bar between 1 and 3 solar masses per year over 5 Gyr under 30 degrees')).toMatchObject({
    rest: '', question: { aim: { wish: { arms: [4], bar: false, sfrSolarPerYear: [1, 3], ageGyr: [5, Infinity], inclinationDeg: [-Infinity, 30] } } },
  });
  expect(read('galaxy like the Milky Way')).toMatchObject({
    rest: '', question: { aim: { wish: { kinds: ['barred spiral'], arms: [4, 2], bulgeShare: [.1, .3], merging: false } } },
  });
});

it('streams the seed 1 spiral catalogue through the find verb and returns deterministic marks', { timeout: 90_000 }, async () => {
  const sky = openCatalogue({ seed: 1 });
  const home = valueOf(sky.recordNow(HOME, NOW.etaNow));
  const eye = placeOf(mpcOf(home.place).map((v, axis) => axis === 0 ? v + .1 : v) as [number, number, number]);
  const mark = vi.fn<(page: FindPage) => void>();
  const go = vi.fn(), look = vi.fn();
  const ask: import('../../../src/session/plug/contract').VerbAsk = { seed: 1, how: NONE, moment: 0n, address: keyOf(HOME), flags: { n: '2', nearby: 'true' }, findEye: eye,
    args: ['spiral', 'galaxy', 'within', '12', 'Mpc'], findProgress: mark,
    take: async face => failed({ kind: 'not-in-yet', face, asker: 'test' }),
    visit: { camera: vi.fn(), go, look, setMoment: vi.fn(), change: vi.fn() } };
  const card = catalogue.verbs[0];
  const result = valueOf(await card.answer(ask)) as FindPage;
  expect(mark.mock.calls[0]?.[0]).toMatchObject({ matches: [], covered: { examined: 0, coveredMpc: 0 } });
  expect(result.matches).toHaveLength(2);
  expect(result.matches.map(match => [match.address, match.tags])).toEqual([
    [expect.not.stringMatching(keyOf(HOME)), expect.arrayContaining(['spiral'])],
    [expect.not.stringMatching(keyOf(HOME)), expect.arrayContaining(['spiral'])],
  ]);
  expect(result.matches[0]!.numbers.find(n => n.what === 'Inclination')?.value).toBeGreaterThan(0);
  expect(mark.mock.calls.find(([page]) => page.matches.length)?.[0].marks).toHaveLength(1);
  expect(mark.mock.lastCall?.[0]).toEqual(result);
  expect(valueOf(await card.answer({ ...ask, findProgress: undefined }))).toEqual(result);
  expect(go).not.toHaveBeenCalled();
  expect(look).not.toHaveBeenCalled();
});

it('honours the catalogue budget and reports incomplete coverage', { timeout: 90_000 }, () => {
  const sky = openCatalogue({ seed: 1 });
  const phases = [...sky.searchGalaxies({ wish: { reach: 12, kinds: ['barred spiral'] }, most: 2, budget: 1 }, HOME)].flatMap(phase => phase ? [valueOf(phase)] : []);
  expect(phases.at(-1)).toMatchObject({ truncated: true, examined: 1 });
});

it('streams verified matches before certifying coverage for an arm preference', () => {
  const read = (arms: number) => () => ({ arms, stars: 5e10, halo: 1e12 } as Galaxy);
  const twoArms = { address: HOME, distanceMpc: 1, read: read(2) };
  const fourArms = { address: { ...HOME, path: [1] }, distanceMpc: 7, read: read(4) };
  const scan = vi.fn((_innerMpc: number, _outerMpc: number) => [twoArms, fourArms]);
  const pages = [...rankGalaxies({ wish: { reach: 8, arms: [4, 2] }, most: 1, budget: 4 }, scan)]
    .flatMap(part => part ? [valueOf(part)] : []);

  expect(scan.mock.calls).toEqual([[0, 8]]);
  expect(pages.map(({ matches, coveredMpc }) => [matches[0]!.galaxy.arms, coveredMpc])).toEqual([
    [2, 0], [4, 0], [4, 8],
  ]);
});

it('shows a halo before checking the stellar wish, without certifying or counting it twice', { timeout: 90000 }, () => {
  const sky = openCatalogue({ seed: 1 });
  const home = valueOf(sky.recordNow(HOME, NOW.etaNow));
  const request = { anchor: HOME, wish: { logStars: [10, 11] as [number, number], reach: 3 }, most: 100, budget: 100 };
  const pages = [...sky.searchGalaxies(request, home.place)].flatMap(part => part ? [valueOf(part)] : []);
  expect(pages[0]).toMatchObject({ matches: [], examined: 0, coveredMpc: 0, candidate: { haloMassSun: expect.any(Number) } });
  const done = pages.at(-1)!;
  expect(done.candidate).toBeUndefined();
  expect(done.matches.map(match => match.address)).toContainEqual(HOME);
  expect(new Set(done.matches.map(match => keyOf(match.address))).size).toBe(done.matches.length);
  for (const match of done.matches) expect(Math.log10(match.galaxy.stars)).toBeGreaterThanOrEqual(10);
});

it('verifies near the eye after the first halo when the eye and anchor span two tiles', { timeout: 90000 }, async () => {
  const { MILKY_WAY_WISH } = await import('../../../src/universe/census/analogue');
  const sky = openCatalogue({ seed: 1 });
  const eye = valueOf(sky.recordNow(HOME, NOW.etaNow)).place;
  const search = { wish: { ...MILKY_WAY_WISH, reach: 64 }, most: 1, budget: 40 };
  const first = (request: typeof search & { anchor?: typeof HOME }) => {
    for (const batch of sky.searchGalaxies(request, eye)) {
      if (batch && valueOf(batch).matches.length) return valueOf(batch);
    }
    return undefined;
  };
  const near = first(search);
  expect(near).toBeDefined();
  const anchored = first({ ...search, anchor: HOME, budget: near!.examined + 1 });
  expect(anchored?.matches[0]?.address).toEqual(near!.matches[0]!.address);
});

it('certifies the same nearest address without reading a record already beaten on distance', () => {
  const near = { ...HOME, path: [3] }, tie = { ...HOME, path: [1] };
  const heavier = vi.fn(() => ({ kind: 'spiral', stars: 1e11 } as Galaxy));
  const scan = vi.fn(() => [
    { address: near, distanceMpc: 1, read: () => ({ kind: 'spiral' } as Galaxy) },
    { address: HOME, distanceMpc: 1.5, read: heavier },
    { address: tie, distanceMpc: 1, read: () => ({ kind: 'spiral' } as Galaxy) },
  ]);
  const ask = { wish: { reach: 8 }, most: 1, budget: Infinity };
  const ranked = (skipFarther?: true) => valueOf([...rankGalaxies({ ...ask, skipFarther }, scan)].at(-1)!).matches[0]!.address;
  expect(ranked()).toEqual(tie);
  expect(heavier).toHaveBeenCalledOnce();
  heavier.mockClear();
  expect(ranked(true)).toEqual(tie);
  expect(heavier).not.toHaveBeenCalled();
  expect(scan.mock.calls).toHaveLength(2);
});
