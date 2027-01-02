import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { client } from '../../tests/unit/ui/agent/mcp-client.mjs';
import { worldChain } from './chain.mjs';
import { parse } from './words.mjs';

const system = '10/263/248/270/0>0/0/0/0/24222';
const systems = ['minds', 'settlements', 'infrastructure', 'cloud-column', 'laid', 'journey', 'inward', 'observe', 'minerals', 'why'];

it('takes the chain address without changing the ordinary doctor command', () => {
  const address = system + '>C5';
  expect(parse(['doctor', '--chain', address]).flags.chain).toBe(address);
  expect(parse(['--on', 'twin', 'doctor', '--chain=' + address]).flags.chain).toBe(address);
  expect(parse(['doctor', address]).args).toEqual([address]);
  expect(() => parse(['doctor', '--chain'])).toThrow('Give a body address');
  expect(() => parse(['doctor', '--chain', address, address])).toThrow('Give one body address');
});

it('shows partial columns and continues after an instrument fault without passing the check', async () => {
  const address = system + '>C5';
  const report = await worldChain(async ask => {
    if (ask.name === 'minds') return { populations: [] };
    if (ask.name === 'settlements') return { data: {} };
    if (ask.name === 'cloud-column') return { cloud: { says: 'Cloud volume is not in yet' } };
    if (ask.name === 'facts') return { nearby: [
      { tags: ['star'], address: system + '>C' }, { tags: ['planet'], address: system + '>C6' },
    ] };
    if (ask.name === 'observe') throw Error('Invalid light position');
    return {};
  }, address);
  expect(report.failed).toBe(true);
  expect(report.lines.find(line => line.startsWith('cloud-column'))).toContain('Cloud volume is not in yet');
  expect(report.checks).toEqual(expect.arrayContaining([
    expect.objectContaining({ system: 'observe', ok: false, fault: true, reason: 'Invalid light position' }),
    expect.objectContaining({ system: 'why', ok: true }),
  ]));
});

describe('the registered commands on three generated moons in the bare engine', () => {
  let mcp;
  beforeAll(async () => { mcp = await client(); });
  afterAll(async () => { await mcp?.close(); });

  it('opens', async () => {
    expect((await mcp.tool('open', { on: 'twin', seed: '11', change: 'peoples=1' })).ok).toBe(true);
  }, 120_000);

  it.each(['C6-a', 'C7-a', 'C7-b'])('walks %s', async body => {
    const address = system + '>' + body;
    const reply = await mcp.tool('do', { verb: 'doctor', args: ['--chain', address] });
    expect(reply.ok, reply.error).toBe(true);
    expect(reply.data.address).toBe(address);
    expect(reply.data.checks.map(row => row.system)).toEqual(systems);
    for (const row of reply.data.checks) {
      expect(Number.isFinite(row.elapsedMs) && row.elapsedMs >= 0, row.system).toBe(true);
      expect(row.fault, row.reason).toBeUndefined();
      if (!row.ok) expect(row.reason.trim()).not.toBe('');
    }
    expect(reply.data.checks).toEqual(expect.arrayContaining([
      expect.objectContaining({ system: 'why', ok: true }),
      expect.objectContaining({ system: 'minerals', ok: true }),
      expect.objectContaining({ system: 'laid', ok: true }),
    ]));
  }, 120_000);

  it('tells why a dwarf is a small world', async () => {
    const dwarf = await mcp.tool('do', { verb: 'why', args: [system + '>Cd1'] });
    expect(dwarf.ok, dwarf.error).toBe(true);
    expect(dwarf.data.steps[0]).toMatchObject({ stage: 'dwarf', value: 'small world' });
    expect((await mcp.tool('close')).ok).toBe(true);
  }, 120_000);
});
