import { expect, it } from 'vitest';
import { Jobs } from '../../../../src/engine/run/jobs/queue';
import { interstellarJobs } from '../../../../src/engine/render/volume/scene/jobs';
import { galaxyJobs } from '../../../../src/engine/render/web/galaxy-work';
import stars from '../../../../src/makers/cosmos/galaxy/subsystems/stars/plug';
import galaxyPlug from '../../../../src/makers/cosmos/galaxy/laws/plug';
import { catalogueStar } from '../../../../src/search/distance/reading';
import { starAtAddress } from '../../../../src/search/distance/addressed';
import { facesFor } from '../../../../src/session/plug/faces';
import { catalogueWork } from '../../../../src/session/workers/catalogue-work';
import { crewNear } from '../../../../src/session/workers/stars';
import { NONE } from '../../../../src/universe/common';
import { valueOf } from '../../names/value';

// source: ranks.test.ts, a faint star, a member of a young cluster and a bright star of its own cell
it.each([['10/273/448/247/0', 1, ['14/-7/-21/-7/16384', '1/9/0/0/2147483650', '9/0/1/1/2']]] as const)('finds the stars about places of %s in a hand of the crew as its whole tree does, to the last bit', { timeout: 240000 }, async (galaxy, seed, places) => {
  const moment = 0n, universe = { seed, how: NONE }, tree = valueOf(await valueOf(await facesFor([galaxyPlug, stars], universe)(stars)('star-tree')).of({ address: galaxy, moment }));
  const sources = [catalogueWork, galaxyJobs, interstellarJobs], asked: string[] = [];
  const jobs = new Jobs({ size: 1, stop() {}, run: async (source, job, data) => {
    asked.push(job);
    const made = sources.find(({ id }) => id === source)!.jobs as Record<string, { run(data: unknown): unknown }>;
    return structuredClone(await made[job]!.run(structuredClone(data))) as object;
  } });
  const rows = places.map(place => valueOf(tree.branches!.star(galaxy + '>' + place)));
  for (const [i, place] of places.entries()) {
    const { star, unitPc } = valueOf(starAtAddress({ ...universe, address: galaxy + '>' + place, moment }));
    expect({ ...catalogueStar(galaxy, unitPc, star) }).toStrictEqual({ ...rows[i]! });
  }
  const points = [...rows.map(({ atPc }) => atPc), tree.branches!.clusters[0]!.atPc, [0, 0, 1e6] as const].map(([x, y, z]) => [x, y, z] as [number, number, number]), ask = { points, withinPc: 5, most: 32 };
  const near = valueOf(await crewNear(jobs, { ...universe, address: galaxy, moment }, ask));
  expect(near).toStrictEqual(points.map(at => structuredClone(tree.near(at, 5, 32))));
  expect(near.map(list => list.length > 0)).toEqual([true, true, true, true, false]);
  expect(asked.at(-1)).toBe('starsNear');
  jobs.stop();
});
