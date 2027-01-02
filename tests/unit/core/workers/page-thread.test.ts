import { beforeEach, expect, it, vi } from 'vitest';

beforeEach(() => { vi.resetModules(); vi.spyOn(console, 'error').mockImplementation(() => {}); });
const open = async () => ({ ...await import('../../../../src/core/workers/page-thread'), ...await import('../../../../src/core/tape/dear'), ...await import('../../../../src/core/workers/spawn') });

it('fails loudly when the page itself makes a world that is on no list, however quick it was', async () => {
  const { thisIsThePage, dearly, dearSteps, onThePage, workerFaults } = await open();
  thisIsThePage();
  expect(dearly('young nebulae', '10/247', () => 7)).toBe(7);
  dearSteps('young nebulae', '10/248', (function* () { return 8; })()).next();
  expect(workerFaults).toEqual([expect.stringMatching(/^The page itself made the young nebulae for 10\/247\. It belongs in a worker/)]);
  expect(onThePage()).toMatchObject([{ what: 'young nebulae', times: 2 }]);
});
it('counts what is on the list of today without a fault, and says nothing on any other thread', async () => {
  const page = await open();
  page.dearly('young nebulae', 'a', () => 1);
  expect([page.onThePage(), page.workerFaults]).toEqual([[], []]);
  page.thisIsThePage();
  page.dearly('ages of a system', 'A1', () => 1);
  expect(page.workerFaults).toEqual([]);
  expect(page.onThePage()).toMatchObject([{ what: 'ages of a system', key: 'A1', times: 1 }]);
});
