import { assert, expect, it } from 'vitest';
import { mcp } from '../../../tools/cli/mcp.mjs';
import { findPlace } from '../../../src/app/measure/routes/places.dev';
import { keyOf } from '../../../src/universe/catalogue';
import { NONE } from '../../../src/universe/common';
import { placeKey } from '../../../src/universe/address/place-key';
import { TWELVE_BANDS } from '../../../src/core/physics/light/spectrum/bands';
import { plugs } from '../../../src/session/plug/cards';
import { facesFor } from '../../../src/session/plug/faces';
import { verbNamed } from '../../../src/session/plug/register';
import { asText } from '../../../src/ui/verbs.mjs';

it('reads the same seeded stellar sightline through three telescope records over MCP', async () => {
  const site = findPlace('ground');
  assert.isTrue(site.ok);
  const { seed, where, moment } = site.value;
  const universe = { seed, how: NONE };
  const observer = placeKey({ galaxy: keyOf(where.galaxy), star: where.star.in, body: where.body });
  const address = observer;
  const instruments = verbNamed('observe', plugs).plug;
  const light = await facesFor(plugs, universe)(instruments)('light');
  assert.isTrue(light.ok);
  const at = await light.value.of({ address, moment });
  assert.isTrue(at.ok);
  const centre = at.value.sources(TWELVE_BANDS.find(band => band.id === 'visible'));
  assert.isTrue(centre.ok, asText(centre));
  const star = centre.value.strong.find(row => row.family === 'stars-and-corona' && !row.isEcho);
  assert.isDefined(star);
  const spot = { direction: star.direction, cellM: 1 };
  const fromSurface = at.value.sources(TWELVE_BANDS.find(band => band.id === 'visible'), spot);
  assert.isTrue(fromSurface.ok, asText(fromSurface));
  const surfaceStar = fromSurface.value.strong.find(row => row.address === star.address && !row.isEcho);
  assert.isDefined(surfaceStar);
  expect(surfaceStar.airTransmittance).toBeGreaterThan(0);
  expect(surfaceStar.airTransmittance).toBeLessThan(1);

  const server = mcp({ launch: async () => ({ on: 'twin', close() {}, async run({ name, args, flags }) {
    const { plug, card } = verbNamed(name, plugs);
    const take = facesFor(plugs, universe)(plug);
    const result = await card.answer({ ...universe, address, moment, args, flags, take });
    assert.isTrue(result.ok, asText(result));
    return JSON.parse(asText(result.value));
  } }) });
  let id = 0;
  const rpc = (method, params) => server.request(JSON.stringify({
    jsonrpc: '2.0', id: method.startsWith('notifications/') ? undefined : ++id, method, params,
  }));
  const call = async (name, args) => {
    const response = await rpc('tools/call', { name, arguments: args });
    expect(response.result?.isError, JSON.stringify(response)).toBe(false);
    return response.result.structuredContent.data;
  };
  await rpc('initialize', { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'instruments', version: '1' } });
  await rpc('notifications/initialized', {});
  await call('open', { on: 'twin', seed: String(seed) });
  try {
    const request = { verb: 'observe', args: ['counts', observer, star.address, 'newton,metre,space', '1', '--observe-up', star.direction.join(','), '--observe-cell', '1'] };
    const recorded = await call('do', request);
    expect(recorded).toMatchObject({ observer, moment: String(moment), rows: [{ target: star.address }, { target: star.address }, { target: star.address }] });
    const signals = recorded.rows.map(row => row.signalE);
    expect(signals[0]).toBeGreaterThan(0);
    expect(signals[1]).toBeGreaterThan(signals[0]);
    expect(signals[2]).toBeGreaterThan(signals[1]);
    expect(recorded.rows.every(row => row.missing.includes('Field clipping'))).toBe(true);
  } finally {
    await call('close', {});
  }
}, 30_000);
