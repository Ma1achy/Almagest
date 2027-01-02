import { assert, expect, it } from 'vitest';
import { mcp } from '../../../../../tools/cli/mcp.mjs';
import { NONE, specIn } from '../../../../../src/universe/common';
import { stateAt } from '../../../../../src/universe/ages/face';
import { openCatalogue } from '../../../../../src/universe/catalogue';
import { catalogueAddress } from '../../../../../src/universe/catalogue/address';
import { placeKey, placeParts } from '../../../../../src/universe/address/place-key';
import { FarStars } from '../../../../../src/search/distance/far';
import { specOf } from '../../../../../src/search/find/match';
import { facesFor } from '../../../../../src/session/plug/faces';
import { verbNamed } from '../../../../../src/session/plug/register';
import { asText } from '../../../../../src/ui/verbs.mjs';

it('asks the MCP for three readings and their causes at one catalogue system', async () => {
  const galaxy = '10/263/248/270/0';
  const halo = catalogueAddress(galaxy);
  assert.isTrue(halo.ok);
  const universe = { seed: 11, how: NONE };
  const stars = new FarStars(openCatalogue({ seed: universe.seed }), universe.seed);
  const address = placeKey({ galaxy, star: [0, 0, 0, 0, 24222] });
  const ages = { id: 'ages', name: 'Ages', ticket: 'ages', gives: { ages: { open: async () => ({
    of: async asked => {
      const parts = placeParts(asked.address);
      assert.isTrue(parts.ok);
      expect(parts.value.galaxy).toBe(galaxy);
      const star = stars.star(halo.value, parts.value.star);
      assert.isNotNull(star);
      return stateAt({ spec: specIn(specOf(star), universe.how) }, asked.moment);
    },
  }) } } };
  const server = mcp({ launch: async ({ flags }) => {
    expect(Number(flags.seed)).toBe(universe.seed);
    return { on: 'twin', close() {}, async run({ name, args, flags }) {
      const { plug, card } = verbNamed(name);
      const take = facesFor([plug, ages], universe)(plug);
      const answer = await card.answer({ ...universe, take, moment: 0n, address: null, args, flags });
      assert.isTrue(answer.ok, asText(answer));
      return JSON.parse(asText(answer.value));
    } };
  } });
  let id = 0;
  const rpc = (method, params = {}) => server.request(JSON.stringify({ jsonrpc: '2.0', id: method.startsWith('notifications/') ? undefined : ++id, method, params }));
  const call = async (name, args) => {
    const reply = await rpc('tools/call', { name, arguments: args });
    expect(reply.result?.isError, JSON.stringify(reply)).toBe(false);
    return reply.result.structuredContent.data;
  };
  await rpc('initialize', { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'light', version: '1' } });
  await rpc('notifications/initialized');
  await call('open', { on: 'twin', seed: String(universe.seed) });
  try {
    const lamps = await call('do', { verb: 'spectrum', args: ['doctor', address, '--band', 'visible',
      '--direction', '1,0,0', '--height', '80000', '--cell', '10', '--pixel', '0.001'] });
    expect(lamps).toMatchObject({ address, state: 'healthy', bands: [{ bandId: 'visible' }] });
    for (const band of ['mid-ir', 'visible', 'soft-xray']) {
      let data = await call('do', { verb: 'spectrum', args: ['why', address, '--band', band] });
      if (data.artifact) {
        const pieces = [];
        for (let offset = 0; offset !== null;) {
          const part = await call('read', { file: data.artifact.file, offset });
          pieces.push(Buffer.from(part.base64, 'base64'));
          offset = part.next;
        }
        const bytes = Buffer.concat(pieces);
        expect(bytes.length).toBe(data.artifact.bytes);
        data = JSON.parse(bytes.toString());
      }
      expect(data).toMatchObject({ address, momentTicks: '0', bands: [{ bandId: band }] });
      const [row] = data.bands;
      const strongest = row.parts.reduce((a, b) => a.watts >= b.watts ? a : b);
      expect(strongest.name).toContain(band === 'soft-xray' ? 'Corona and chromosphere' : 'Photosphere');
      expect(row.totalWatts).toBeGreaterThan(0);
      expect(row.parts.every(p => p.mechanism && p.source)).toBe(true);
      expect(row.parts.reduce((s, p) => s + p.watts, 0) / row.totalWatts).toBeCloseTo(1, 12);
    }
  } finally {
    await call('close', {});
  }
}, 30000);
