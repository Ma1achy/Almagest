import { expect, it, vi } from 'vitest';

const { elapsed, calls, timed } = vi.hoisted(() => {
  const elapsed = { disc: 0, feed: 0, retain: 0, layers: 0 };
  const calls = { ...elapsed, nested: 0 };
  let active = false;
  function timed<A extends unknown[], T>(key: keyof typeof elapsed, make: (...args: A) => T) {
    return (...args: A) => {
      const was = active;
      if (was) calls.nested++;
      calls[key]++;
      active = true;
      const start = performance.now();
      let result;
      try { result = make(...args); } finally { active = was; }
      elapsed[key] += performance.now() - start;
      return result;
    };
  }
  return { elapsed, calls, timed };
});

vi.mock(import('../../../../../src/universe/systems/orbits/birth-disc'), async load => {
  const m = await load();
  return { ...m, birthDisc: timed('disc', m.birthDisc) };
});
vi.mock(import('../../../../../src/universe/systems/orbits/seeds'), async load => {
  const m = await load();
  return { ...m, feedSeeds: timed('feed', m.feedSeeds) };
});
vi.mock(import('../../../../../src/universe/systems/discs/ingredients'), async load => {
  const m = await load();
  return { ...m, retain: timed('retain', m.retain) };
});
vi.mock(import('../../../../../src/universe/systems/air/layers'), async load => {
  const m = await load();
  return { ...m, differentiate: timed('layers', m.differentiate) };
});

it.runIf(process.env.ELEMENT_TIMING === '1')('measures the element chain inside catalogue system generation', async () => {
  const { catalogueSample } = await import('../../../search/field/catalogue');
  const { specOf } = await import('../../../../../src/search/find');
  const { makeSystem } = await import('../../../../../src/universe/systems/make');
  const specs = catalogueSample().stars.slice(0, 200).map(specOf);
  const batches = [], repeats = 3, builds = specs.length * repeats;
  for (let round = 0; round < 15; round++) {
    calls.disc = calls.feed = calls.retain = calls.layers = calls.nested = 0;
    elapsed.disc = elapsed.feed = elapsed.retain = elapsed.layers = 0;
    const start = performance.now();
    for (let j = 0; j < repeats; j++) for (const spec of specs) makeSystem(spec);
    // source: calls per seeded 200-star catalogue sample, before removing the time limits.
    expect(calls).toEqual({ disc: 236 * repeats, feed: 236 * repeats, retain: 966 * repeats, layers: 971 * repeats, nested: 0 });
    const systemMs = (performance.now() - start) / builds;
    const chainMs = Object.values(elapsed).reduce((sum, ms) => sum + ms, 0) / builds;
    if (round >= 4) batches.push({ systemMs, chainMs, share: chainMs / systemMs });
  }
  for (const key of ['systemMs', 'chainMs', 'share'] as const) {
    const sorted = batches.map(row => row[key]).sort((a, b) => a - b);
    console.log(key, sorted[Math.floor(sorted.length / 2)]);
  }
}, 120000);
