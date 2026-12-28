import { expect, it } from 'vitest';
import { fieldService } from '../../../../src/search/field/service';
import { colourSamples } from '../../../../src/search/field/colours';
import { fieldOf } from '../../../../src/search/fields';
import { SearchClient, type Port } from '../../../../src/search/client';
import { workerFaults } from '../../../../src/core/workers/spawn';

const address = { seed: 1, ticks: '0' };
const field = 'universe.initial';
const view = { side: 2, halfMpc: 1 };
it('refuses a bad field request before returning a partial page', () => {
  const run = fieldService();
  expect(run({ address: { ...address, ticks: 'bad' }, field, view })).toMatchObject({ ok: false, error: { kind: 'time' } });
  expect(run({ address, field: 'absent', view })).toMatchObject({ ok: false, error: { kind: 'field' } });
  for (const [kind, options] of Object.entries({
    side: { side: 1 }, face: { face: 6 }, width: { halfMpc: -1 }, limits: { limits: [2, 1] as const },
  })) expect(run({ address, field, view: { ...view, ...options } })).toMatchObject({ ok: false, error: { kind } });
  for (const point of [{ depthBar: 0 }, { depthM: -1 }, { groundLevel: -1 }, { dir: [1, 1, 1] as [number, number, number] }, { altitudeM: NaN }]) {
    expect(run({ address, field, view: { ...view, pointer: { ...point } } })).toMatchObject({ ok: false, error: { kind: 'point' } });
  }
  expect(run({ address, field, view }).ok).toBe(true);
  expect(colourSamples(fieldOf(field), [1, 'name'])).toMatchObject({ ok: false, error: { kind: 'samples' } });
});

it('reports a stopped search and returns a refused page to its caller', async () => {
  const port: Port = { onmessage: null, postMessage() {} };
  const client = new SearchClient(port);
  const page = client.field({ address, field, view });
  port.onmessage!({ data: { id: 1, hits: [], done: true, error: 'bad point' } });
  await expect(page).resolves.toEqual({ ok: false, error: { kind: 'field', message: 'bad point' } });
  const stream = client.ask('stars').next();
  port.onmessage!({ data: { id: 2, hits: [], done: true, error: 'lost catalogue' } });
  await expect(stream).resolves.toMatchObject({ done: true });
  expect(workerFaults).toContain('Search failed. lost catalogue');
});
