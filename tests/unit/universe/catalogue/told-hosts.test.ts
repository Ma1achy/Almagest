import { expect, it } from 'vitest';
import { HOME } from '../../../../src/universe/address/home';
import { openCatalogue } from '../../../../src/universe/catalogue/index';
import { TODAY } from '../../../../src/universe/time/now';
import { catalogueJobs, type GalaxyAnswer, type HostsNote } from '../../../../src/session/workers/catalogue-plan';
import { catalogueWork } from '../../../../src/session/workers/catalogue-work';
import { valueOf } from '../../names/value';

it('reads a galaxy from hosts that another hand has made, without a web field of its own', () => {
  const ask = { seed: 1, address: HOME, now: { eta: TODAY.eta } };
  const answer = catalogueWork.jobs.record.run(ask), made = structuredClone(answer) as GalaxyAnswer;
  const note = catalogueJobs.jobs.record.tells(ask, made)!, told = openCatalogue({ seed: 1 });
  expect(note.topic).toBe('galaxy hosts');
  told.holdHosts((note.value as HostsNote).tile);
  expect(valueOf(told.recordNow(HOME, TODAY.eta))).toEqual(valueOf(made).record);
  expect(told.web.made).toBe(0);
});
