import { afterEach, expect, it, vi } from 'vitest';
import type { CrewCall, CrewPort, CrewStep } from '../../../../src/engine/run/jobs/crew';
import { valueOf } from '../../names/value';

afterEach(() => { vi.unstubAllGlobals(); vi.restoreAllMocks(); });

it('draws no complex of a galaxy in the worker of the frame, and has the same clusters as whoever draws them', async () => {
  const universe = { seed: 1, how: { imagined: 0, peoples: 0 } }, asked = { address: '10/24/-26/-27/0', moment: 0n };
  const slicesOf = (await import('../../../../src/engine/run/memory/slices')).slices;
  const crewClouds = await import('../../../../src/makers/cosmos/galaxy/physics/gas/clouds');
  const answer = slicesOf([(await import('../../../../src/engine/render/web/galaxy-work')).galaxyJobs, (await import('../../../../src/session/workers/catalogue-work')).catalogueWork, (await import('../../../../src/engine/render/volume/scene/jobs')).interstellarJobs]);
  (await import('../../../../src/universe/catalogue/here')).searchCatalogueHere();
  const inCrew = vi.spyOn(crewClouds, 'molecularSite');
  vi.resetModules();
  const asks: string[] = [];
  class Port implements CrewPort {
    onmessage?: CrewPort['onmessage'];
    constructor() { queueMicrotask(() => this.onmessage?.({ data: { id: 0, ready: true } } as MessageEvent)); }
    terminate() {}
    postMessage(call: CrewCall | CrewStep | { topic: string }) {
      if ('topic' in call) return;
      if ('job' in call) asks.push(call.job);
      void answer(structuredClone(call)).then(done => { if (done) this.onmessage?.({ data: structuredClone(done.reply) } as MessageEvent); });
    }
  }
  vi.stubGlobal('Worker', class {});
  const jobs = await import('../../../../src/engine/run/jobs');
  jobs.supplyWorkers(() => new Port());
  (await import('../../../../src/universe/catalogue/read')).supplyCatalogue((await import('../../../../src/session/workers/page-reader')).pageReader());
  const inFrame = vi.spyOn(await import('../../../../src/makers/cosmos/galaxy/physics/gas/clouds'), 'molecularSite');
  const { facesFor } = await import('../../../../src/session/plug/faces');
  const galaxy = (await import('../../../../src/makers/cosmos/galaxy/laws/plug')).default, stars = (await import('../../../../src/makers/cosmos/galaxy/subsystems/stars/plug')).default;
  const read = await valueOf(await facesFor([galaxy, stars], universe)(stars)('star-tree')).of(asked);
  expect(read.ok ? undefined : read.error).toBeUndefined();
  const { clusters, regions } = valueOf(read).branches!, fronts = valueOf(regions());
  jobs.stopWork();
  expect(asks).toContain('region-share');
  expect(inCrew.mock.calls.length).toBeGreaterThan(4096);
  expect(inFrame.mock.calls.length).toBe(0);
  // the crew is stopped, and with it the reader of the page: whoever draws the clusters alone searches the catalogue alone
  (await import('../../../../src/universe/catalogue/here')).searchCatalogueHere();
  const { catalogueGalaxyLaws } = await import('../../../../src/makers/cosmos/galaxy/laws/catalogue'), { families } = await import('../../../../src/makers/cosmos/galaxy/physics/nebular/families');
  const { groupsOf } = await import('../../../../src/makers/cosmos/galaxy/subsystems/stars/starfield/tree/groups');
  const { nebulaeAt } = await import('../../../../src/makers/cosmos/galaxy/laws/nebulae'), laws = valueOf(await catalogueGalaxyLaws(universe).of(asked));
  const own = valueOf(groupsOf(asked.address, families(laws, 0n)));
  expect(inFrame.mock.calls.length).toBeGreaterThan(4096);
  expect(clusters.length).toBeGreaterThan(100);
  expect(JSON.stringify(clusters)).toBe(JSON.stringify(own));
  const whole = valueOf(nebulaeAt(families(laws, 0n)[0]!.laws, 0n, ['hii-region', 'wind-bubble'])).filter(({ kind }) => kind === 'hii-region');
  expect(fronts.map(row => [row.radiusPc, row.ageMyr, row.hAlphaErgPerS])).toEqual(whole.map(row => [row.radiusPc, row.ageMyr, row.hAlphaErgPerS]));
});
