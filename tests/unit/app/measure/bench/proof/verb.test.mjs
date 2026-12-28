import { expect, it } from 'vitest';
import { proof } from '../../../../../../src/app/measure/bench/proof/index.dev';
import { matchedDigest } from '../../../../../../src/app/measure/bench/proof/tour.dev';
import { deepEqual } from '../../../../../../src/app/measure/bench/proof/bits.dev';
import { compare } from '../../../../../../tools/measure/proof/check';
import { parse, verbs } from '../../../../../../src/ui/verbs.mjs';
import { answerFor } from '../../../../../../tools/cli/answer.mjs';
import { mcp } from '../../../../../../tools/cli/mcp.mjs';

function ask(...args) {
  const flat = { numbers: { error: '' }, host: { stats: { frame: 7, marks: 12 } }, answer: { reading: { chosen: { web: 9, stars: 0 } } } };
  const session = { held: true, gpu: { adapter: { info: { vendor: 'twin' } } }, flat };
  return proof({ request: { args, flags: {} }, session });
}

it('runs only the requested check, locates the evidence, and gives no pixel pass on the twin', async () => {
  expect(verbs.filter(v => v.name === 'proof')).toHaveLength(1);
  expect((await ask('list')).value.names).toContain('CONE');
  const seam = (await ask('seam')).value;
  expect(seam.rows).toHaveLength(1);
  const { from, to } = seam.rows[0].evidence;
  expect(to.i - from.i).toBe(1);
  expect(seam.lines[0]).toContain('rows[0].evidence');
  expect((await ask('catalogue')).value.rows[0].evidence).toEqual({ rays: 3, stops: 35, far: 4 });
  expect((await ask('picture')).value.summary).toMatchObject({ holds: 0, fails: 0, unavailable: 1 });
  expect((await ask('unknown')).ok).toBe(false);
});

it('keeps the missing stars as a failed proof in command and MCP results', async () => {
  const result = (await ask('page')).value, words = ['proof', 'page'];
  const engine = { run: async () => result, close() {} };
  const reply = await answerFor(parse(words), words, engine);
  expect(reply).toMatchObject({ ok: false, status: 4, summary: { fails: 1 }, data: { rows: [{ verdict: 'fails' }] } });
  expect(reply.data.rows[0].evidence.reason).toContain('"stars":0');
  const server = mcp({ launch: async () => engine });
  const send = (method, params, id) => server.request(JSON.stringify({ jsonrpc: '2.0', id, method, params }));
  const call = async (name, args) => (await send('tools/call', { name, arguments: args }, 2)).result;
  try {
    await send('initialize', { protocolVersion: '2025-06-18' }, 1);
    await send('notifications/initialized', {});
    await call('open', { on: 'twin' });
    const got = await call('do', { verb: 'proof', args: ['page'] });
    expect(got.isError).toBe(true);
    expect(got.structuredContent.data.rows).toEqual(result.rows);
  } finally { await server.close(); }
});

it('matches the offline proof digest and catches changed heights, missing keys and packed values', async () => {
  expect(() => deepEqual({ value: undefined }, { value: { undefined: true } })).toThrow();
  expect(() => deepEqual(new Uint32Array(1), new Float32Array(1))).toThrow();
  const first = { heightM: 0, block: Float32Array.of(1.5), name: undefined, mark: 2n };
  expect(await matchedDigest('home', first, structuredClone(first))).toBe(compare('home', first, first));
  await expect(matchedDigest('home', first, { ...first, heightM: -0 })).rejects.toThrow(/heightM/);
  await expect(matchedDigest('home', first, { ...first, block: Float32Array.of(1.6) })).rejects.toThrow(/block/);
  await expect(matchedDigest('home', { name: undefined }, {})).rejects.toThrow();
});

it('cancels an answered worker deadline even during the same turn of a twin proof', async () => {
  const { bareTwin } = await import('../../../../../../tools/cli/twin/page.mjs');
  const { settings } = await import('../../../../../../tools/cli/session/driver.mjs');
  const { frameAction } = await import('../../../../../../src/core/workers/frame-action');
  const host = await bareTwin({ size: '64x48' }, settings.define);
  try {
    const deadline = frameAction(), seen = [];
    requestAnimationFrame(() => {
      deadline.cancel();
      requestAnimationFrame(() => seen.push('next'));
    });
    deadline.at(0, () => seen.push('expired'));
    await host.turn();
    expect(seen).toEqual([]);
    await host.turn();
    expect(seen).toEqual(['next']);
  } finally { await host.close(); }
});
