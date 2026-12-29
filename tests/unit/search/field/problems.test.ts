import { expect, it } from 'vitest';
import { fieldService } from '../../../../src/search/field/service';
import { colourSamples } from '../../../../src/search/field/colours';
import { fieldOf } from '../../../../src/search/fields';
import { SearchClient, type Port } from '../../../../src/search/client';
import { workerFaults } from '../../../../src/core/workers/spawn';
import { fieldSite, FieldSource } from '../../../../src/search/field/site';
import { planetFields } from '../../../../src/search/field/world/planet';
import { EARTH_M, type Body } from '../../../../src/universe/systems/record';
import { UniverseChanges } from '../../../../src/names/change/updates';
import { serveSearch, type FromSearch } from '../../../../src/search/service';
import { woodland } from './woodland';

const address = { seed: 1, ticks: '0' };
const field = 'universe.initial';
const view = { side: 2, halfMpc: 1 };

it('has no stellar magnetic reading on a starless world', () => {
  const host = new FieldSource(1).host({ ticks: '0' });
  const drifter = { id: 'A1', kind: 'planet' } as Body;
  const site = fieldSite({ ...host, suns: () => [], body: () => drifter }, {});
  for (const id of ['planet.heat', 'planet.field', 'planet.wind', 'planet.windDensity', 'planet.windField', 'planet.windPressure']) {
    const field = planetFields.find(field => field.id === id)!;
    expect(field.sample!(site), id).toBeNull();
  }
});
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

it('resamples a field at the same address after the saved radius changes', async () => {
  const host = woodland(), address = host.address;
  const at = { galaxy: address.galaxy!, star: host.star()!, body: address.body! };
  const changes = new UniverseChanges({ seed: address.seed }), replies: FromSearch[] = [];
  const run = serveSearch(reply => replies.push(reply));
  await run({ do: 'open', seed: address.seed });
  const read = async () => {
    await run({ do: 'field', id: 1, request: { address, field: 'planet.radius', view: { side: 2, pointer: {} } } });
    return replies.pop()?.page?.pointer?.value;
  };
  expect(await read()).toBe(host.body()!.radius);
  for (const radiusM of [3 * EARTH_M, 2 * EARTH_M]) {
    changes.set(at, 'radius', radiusM);
    const records = changes.entries().flatMap(entry => entry.record ?? []);
    await run({ do: 'changes', records, tiles: [] });
    expect(await read()).toBe(radiusM);
  }
});
