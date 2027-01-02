import { expect, it } from 'vitest';
import { jobKey, shelfName } from '../../../../../src/engine/run/jobs/queue';
import { overOffered, supplyOffered } from '../../../../../src/engine/run/memory/offered';
import opening from '../../../../../src/generated/opening.gen.json';
import offered from '../../../../../src/generated/offered.gen.json';
import { catalogueJobs, type GalaxyAnswer } from '../../../../../src/session/workers/catalogue-plan';
import { askLand, landWish } from '../../../../../src/session/deep-field/land-jobs';
import { FIRST_LAWS, HOME, HOME_SYSTEM_KEY } from '../../../../../src/universe/address/home';
import { openCatalogue } from '../../../../../src/universe/catalogue/index';
import { commonIn, NONE } from '../../../../../src/universe/common';
import { TODAY } from '../../../../../src/universe/time/now';

it('finds an offered star under the name that the queue asks the disk for', async () => {
  supplyOffered(async () => offered);
  const question = { seed: 1, how: NONE, address: '10/35/-9/-16/0>9/0/1/1/69', moment: 0n };
  const name = shelfName(catalogueJobs.id, catalogueJobs.jobs.star.keep, jobKey(catalogueJobs, 'star', { question }));
  const shelf = overOffered({ take: async () => undefined, give() {}, through: async (_: string, make: () => Promise<object>) => make() } as never);
  expect(await shelf?.take(name)).toMatchObject({ ok: true, value: { star: { in: [9, 0, 1, 1, 69] } } });
});

it('gives the galaxies of an offered place as lists of numbers, so that a catalogue that holds them can be saved and opened again', async () => {
  supplyOffered(async () => offered);
  const { record } = catalogueJobs.jobs, ask = { seed: 1, causes: undefined, how: NONE, address: HOME, now: { eta: TODAY.eta } };
  const answer = await overOffered({ take: async () => undefined, give() {} } as never)!.take(shelfName(catalogueJobs.id, record.keep, jobKey(catalogueJobs, 'record', ask))) as GalaxyAnswer | undefined;
  const hosts = answer?.ok ? answer.value.hosts : undefined, sky = openCatalogue({ seed: 1 }), again = openCatalogue({ seed: 1 });
  expect(hosts?.at).toHaveLength(3 * hosts!.count);
  sky.holdHosts(hosts!);
  expect(again.load(sky.save())).toEqual({ ok: true, value: undefined });
  expect([...again.tiles.values()][0]).toMatchObject({ at: hosts!.at, name: hosts!.name, below: hosts!.below });
});

it('has the lands of the known worlds and the first galaxy in a small file, and fetches the large one only for what that lacks', async () => {
  let large = 0;
  supplyOffered(async () => opening, async () => { large++; return offered; });
  const shelf = overOffered({ take: async () => undefined, give() {} } as never)!, how = commonIn(FIRST_LAWS);
  const { plan, job, keep, data } = landWish({ seed: 1, how }, { address: HOME_SYSTEM_KEY + '>Earth', moment: 111643379892224n });
  const land = await shelf.take(shelfName(plan.id, keep, jobKey(plan, job, data))) as Awaited<ReturnType<typeof askLand>> | undefined;
  const recipe = land?.result.ok ? land.result.value.recipe : undefined;
  expect(recipe?.land.planet?.water).toBeGreaterThan(.6);
  expect(typeof recipe?.past?.now.moment).toBe('bigint');
  const ask = { seed: 1, causes: undefined, how, address: HOME, now: { eta: TODAY.eta } }, { record } = catalogueJobs.jobs;
  const galaxy = await shelf.take(shelfName(catalogueJobs.id, record.keep, jobKey(catalogueJobs, 'record', ask))) as GalaxyAnswer | undefined;
  expect(galaxy?.ok && galaxy.value.frame.parent?.radius, 'the room of the universe has no end').toBe(Infinity);
  expect(large).toBe(0);
  expect(await shelf.take('none|of these')).toBeUndefined();
  expect(large).toBe(1);
});
