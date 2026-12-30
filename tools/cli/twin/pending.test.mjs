import { expect, it } from 'vitest';
import { workerPending } from './pending.mjs';

it('names an opening worker and each outstanding job until the final answer', () => {
  const crew = workerPending('crew.worker.ts', 2);
  crew.sent({ id: 7, source: 'web tiles', job: 'fill' });
  expect(crew.list()).toEqual(['crew.worker.ts #2: load script', 'crew.worker.ts #2: web tiles / fill (job 7)']);
  crew.started();
  crew.received({ id: 0, ready: true });
  crew.received({ id: 7, paused: true });
  expect(crew.list()).toEqual(['crew.worker.ts #2: web tiles / fill (job 7)']);
  crew.received({ id: 7, made: {} });
  expect(crew.list()).toEqual([]);

  const address = workerPending('address.worker.ts', 1);
  address.started();
  address.sent({ at: 'home', seed: 1 });
  address.received({ wake: true });
  expect(address.list()).toEqual(['address.worker.ts #1: open home']);
  address.received({ opened: {} });
  address.sent({ camera: {}, address: 'home' });
  expect(address.list()).toEqual(['address.worker.ts #1: make picture at home']);
  address.received({ reading: {} });
  expect(address.list()).toEqual([]);
});
