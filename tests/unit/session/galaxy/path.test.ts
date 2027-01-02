import { it, expect, vi } from 'vitest';
import { nextTurn } from '../../../../src/core/workers/turn';
import { starAtAddress, starOfCellAt, skyAt } from '../../../../src/search/distance/addressed';
import { CatalogueField, type PointCache } from '../../../../src/search/distance/members';
import { FAINT_RANK } from '../../../../src/makers/cosmos/galaxy/subsystems/stars/starfield/tree/individuals';
import { totalOf } from '../../../../src/makers/cosmos/galaxy/subsystems/stars/starfield/tree/blocks';
import * as structure from '../../../../src/makers/cosmos/galaxy/subsystems/galaxy-field';
import * as summaries from '../../../../src/search/distance/bright';
import { FarStars } from '../../../../src/search/distance/far';
import { recall } from '../../../../src/universe/census/formation';
import { drawnSeed, galaxySeed } from '../../../../src/universe/address';
import { openGalaxyLaws } from '../../../../src/makers/cosmos/galaxy/laws/face';
import { recordFromCensusGalaxy } from '../../../../src/makers/cosmos/galaxy/laws/records';
import { NONE, oldestStar } from '../../../../src/universe/common';
import { addressOf } from '../../../../src/session/galaxy/address';
import { galaxyDraw } from '../../../../src/session/galaxy/draw';
import { TODAY, lawsAt } from '../../../../src/universe/time/now';
import { valueOf } from '../../names/value';
import { galaxyJobs, type GalaxyAsk, type GalaxyMade } from '../../../../src/engine/render/web/galaxy-work';
import { Jobs } from '../../../../src/engine/run/jobs/queue';
import { makeWorkMemory } from '../../../../src/engine/run/jobs';
import { catalogueStar } from '../../../../src/search/distance/reading';
import { placeKey } from '../../../../src/universe/address/place-key';
import * as population from '../../../../src/makers/cosmos/galaxy/presets/procedural';

it('shares one landing between the picture and addressed stars and agrees with the full census', { timeout: 240000 }, async () => {
  const galaxy = '10/35/-9/-16/0', home = addressOf(galaxy), seed = 1;
  const sky = skyAt(seed, NONE);
  const run = vi.fn(async (_source: string, job: string, data: unknown) =>
    structuredClone(galaxyJobs.jobs[job as keyof typeof galaxyJobs.jobs].run(data as GalaxyAsk)));
  const jobs = new Jobs({ size: 1, run, stop() {} }, undefined, undefined, makeWorkMemory());
  const build = vi.spyOn(structure, 'buildGalaxyStructureContext');
  const made = vi.spyOn(population, 'galaxyPopulationSteps');
  try {
    const draw = valueOf(await galaxyDraw(sky, jobs, { address: galaxy, etaMpc: TODAY.eta }));
    const ask = { address: galaxy, params: draw.ctx.params, epoch: sky.key + '@' + draw.record.eta };
    const picture = await jobs.request<GalaxyMade>(galaxyJobs, 'made', ask, 'screen');
    expect(picture.bright).toBe(draw.bright);
    expect(run.mock.calls.map(call => call[1])).toEqual(['first', 'made']);
    const branches = vi.spyOn(CatalogueField.prototype, 'branches');
    const candidates = vi.spyOn(CatalogueField.prototype, 'candidates');
    await nextTurn();
    const start = performance.now();
    const cache: PointCache = {};
    const askStar = (address: string) => starAtAddress({ address, how: NONE, seed, moment: 0n }, draw, cache);
    expect(valueOf(askStar(galaxy + '>9/0/1/1/69')).star.in).toEqual([9, 0, 1, 1, 69]);
    console.log('First point after the draw, ms', performance.now() - start);
    expect(made).toHaveBeenCalledTimes(1);
    expect(build.mock.calls.filter(([, gas]) => gas !== false)).toHaveLength(1);
    expect(cache.root).toBeDefined();
    expect(branches).not.toHaveBeenCalled();
    expect(candidates.mock.calls.some(([level]) => level === 0)).toBe(false);
    const ofCell = (star: string) => starOfCellAt({ address: `${galaxy}>9/0/1/1/${star}`, how: NONE, seed, moment: 0n }, draw.record);
    for (const rank of [2, 3, 4, 69]) {
      expect(valueOf(ofCell(String(rank)))).toStrictEqual({ ...valueOf(askStar(`${galaxy}>9/0/1/1/${rank}`)), unproven: true });
    }
    expect(ofCell('4000')).toMatchObject({ ok: false, error: { kind: 'nothing-there' } });
    expect(made).toHaveBeenCalledTimes(1);
    branches.mockRestore();
    candidates.mockRestore();
    await nextTurn();
    const field = valueOf(new FarStars(sky, seed, NONE, TODAY, 0n).open(home));
    const census = valueOf(field.branches());
    const base = valueOf(census.block(0, 0, 0, 0));
    const resolved = totalOf([base, ...census.clusters]);
    expect(cache.root!.rest).toStrictEqual({
      count: census.count - resolved.count, massSun: census.massSun - resolved.massSun,
      lightLsunR: census.lightLsunR - resolved.lightLsunR,
    });
    await nextTurn();
    const summary = vi.spyOn(summaries, 'brightSummary');
    const restored = structuredClone(cache);
    const formation = recall(draw.record.galaxy);
    const record = recordFromCensusGalaxy(draw.record.galaxy, drawnSeed(seed, home), galaxy, 0n, { formation });
    const next = new CatalogueField(draw.ctx.params, galaxySeed(seed, home), oldestStar(lawsAt(NONE, TODAY)), {
      seed, galaxy, moment: 0n, laws: structure => openGalaxyLaws(record, { formation, structure }),
    }, draw);
    const resumed = performance.now();
    const again = valueOf(next.lookup([9, 0, 1, 1, 69], restored));
    console.log('First point with saved budget, ms', performance.now() - resumed);
    expect(again).toStrictEqual(valueOf(askStar(galaxy + '>9/0/1/1/69')).star);
    expect(summary).not.toHaveBeenCalled();
    const opened = vi.spyOn(next, 'branches');
    let cell = census.cells[0]!;
    while (cell.children().length) cell = cell.children().reduce((a, b) => a.count > b.count ? a : b);
    const faint = cell.stars().filter(row => row.place[4] >= FAINT_RANK);
    expect(faint.length).toBeGreaterThan(0);
    const groups = [census.clusters[0]!, census.clusters.at(-1)!];
    const samples = groups.flatMap(group => [valueOf(group.member(0)), valueOf(group.member(group.count - 1))]);
    for (const row of [...faint, ...samples]) {
      const found = valueOf(next.lookup(row.place, restored));
      expect(catalogueStar(galaxy, next.unitPc, found)).toStrictEqual(row);
    }
    expect(opened).not.toHaveBeenCalled();
    console.log({ faint: faint.length, clusterMembers: samples.length });
    await nextTurn();
    let checked = 0, absent = 0;
    for (let level = 8; level <= 12; level++) for (let x = -2; x <= 2; x++) for (let y = -1; y <= 1; y++) {
      const block = valueOf(census.block(level, x, y, 0));
      const kept = new Set(block.stars.map(row => row.address));
      for (const candidate of field.candidates(level, x, y, 0)) {
        const address = placeKey({ galaxy, star: candidate.in });
        const reply = askStar(address);
        if (!kept.has(address)) {
          expect(reply).toMatchObject({ ok: false, error: { kind: 'nothing-there', address } });
          absent++;
          continue;
        }
        const { star, unitPc } = valueOf(reply);
        expect(star).toStrictEqual(candidate);
        expect(catalogueStar(galaxy, unitPc, star)).toStrictEqual(valueOf(census.star(address)));
        checked++;
      }
    }
    console.log({ checked, absent });
    expect(checked).toBeGreaterThan(2000);
    expect(absent).toBeGreaterThan(0);
  } finally { vi.restoreAllMocks(); jobs.stop(); }
});
