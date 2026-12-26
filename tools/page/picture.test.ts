import { it, expect, vi } from 'vitest';
import { createHash } from 'node:crypto';
import { page } from '../../tests/unit/held';
import { shaders } from '../../src/engine/gpu/pipelines';
import { start } from '../../src/app/start';
import { startTimes } from '../../src/core/start';
import { Universe } from '../../src/session/universe';
import { skyMeans } from './means';
import * as slices from '../../src/makers/galaxy/slices';
import { keepWork } from '../../src/engine/work';
import { profile, scripts } from './threads';

const clock = () => performance.now();
const turn = () => new Promise(r => setTimeout(r, 8));
it('times the first picture and Create with real makers and a bookkeeping device', async () => {
  const code = await scripts();
  const table = await skyMeans();
  const run = slices.inSlices;
  let longest = 0;
  vi.spyOn(slices, 'inSlices').mockImplementation((steps, ms) => {
    const next = steps.next.bind(steps);
    steps.next = () => {
      const t = clock(), answer = next();
      longest = Math.max(longest, clock() - t);
      return answer;
    };
    return run(steps, ms);
  });
  const rows = [];
  for (const phone of [false, true]) {
    const cache = new Map<string, object>();
    for (const repeat of [false, true]) {
      const host = profile(code, phone ? 4 : 8, phone ? 'Android' : 'Books', cache);
      vi.stubGlobal('__ALMAGEST_SKY_MEANS__', table);
      keepWork(host.shelf);
      longest = 0;
      const begin = clock(), elapsed = () => Math.round(clock() - begin);
      let end = () => {};
      const before = shaders.made;
      const p = await page(phone ? 390 : 1440, phone ? 844 : 900, undefined, { ...host, start() { end = start({ search: '', hash: '' }); } });
      const s = p.session;
      end();
      try {
        const times: Record<string, number> = { built: elapsed(), pipelines: shaders.made - before };
        const step = async () => {
          if (host.faults.length) throw host.faults[0];
          const tel = s.frame(clock());
          await turn();
          return tel;
        };
        while (elapsed() < 120000) {
          const tel = await step();
          if (tel && !tel.held) times.first ??= elapsed();
          if (tel?.coarse) times.coarse ??= elapsed();
          if (tel?.stands) times.whole ??= elapsed();
          if (s.boot.settledMs !== null && s.atRest(clock()) && times.whole) { times.rest = elapsed(); break; }
        }
        times.shaders = shaders.made - before;
        times.longestStep = Math.round(10 * longest) / 10;
        console.log('opening', { phone, repeat, times, cache: cache.size });
        if (!repeat && !phone) console.table(Object.fromEntries(Object.entries(startTimes()).map(([k, v]) => [k, Math.round(v - begin)])));
        const data = p.renderer.splatBuffers!;
        const hash = (a: Float32Array) => createHash('sha256').update(a).digest('hex');
        expect(hash(data.splats)).toBe('b4460bc2ff0d7e835ed69d781be2d016e4759ec1fbf67f6aea03d9a815a3bd45');
        expect(hash(data.structureCtx.young!)).toBe('12a8b21d2a42773b1d5306e392b4a693f7c7fb9659d3ee042d5f038dabe7c5e7');
        expect(p.renderer.gpu.faults.log).toEqual([]);
        expect(times.whole).toBeGreaterThan(0);
        expect(times.rest).toBeGreaterThanOrEqual(times.whole!);
        expect(data).toHaveProperty('gasLayers.0.midplane');
        expect([...cache.keys()].some(k => k.startsWith('bench|galaxy|'))).toBe(true);
        const u = new Universe(s, () => new host.Worker(new URL('../../src/universe/worker.ts', import.meta.url)) as never, Math.min(4, host.cores - 2), 7);
        const preview = elapsed();
        await u.remember('bench', host.shelf);
        await u.prepareStart('spiral');
        times.preview = elapsed() - preview;
        const create = elapsed();
        await u.open(undefined, 'spiral');
        times.open = elapsed() - create;
        expect(s.params.seed).toBe(7786994236528942);
        const look = elapsed();
        u.tick(0);
        while (elapsed() - look < 180000 && !u.trouble && (!times.created || times.withMean === undefined || !u.last.count)) {
          const tel = await step();
          if (tel && !tel.held) times.created ??= elapsed() - create;
          if (times.withMean === undefined) {
            u.tick(0);
            if (u['survey'].unfound.light(s.obs.bandWavelengthsUm).key) times.withMean = elapsed() - look;
          }
        }
        times.list = Math.round(u.last.seconds * 1000);
        expect(times.withMean).toBeDefined();
        expect(u.trouble).toBe('');
        expect(u.last.count).toBeGreaterThan(0);
        expect(times.created).toBeGreaterThan(0);
        await host.shelf.settled();
        u.close();
        rows.push({ phone, repeat, ...times });
        console.table(rows);
      } finally {
        p.renderer.gpu.close();
        keepWork(undefined);
        await host.close();
        vi.unstubAllGlobals();
      }
    }
  }
  vi.restoreAllMocks();
}, 1200000);
