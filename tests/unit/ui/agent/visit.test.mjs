import { afterAll, beforeAll, expect, it } from 'vitest';
import { unlinkSync, writeFileSync } from 'node:fs';
import { left, names } from '../../../../tools/look/mcp.mjs';
import { onBare, verbs } from '../../../../src/ui/verbs.mjs';
import { client } from './mcp-client.mjs';
import { mcp } from '../../../../tools/look/mcp.mjs';
import { EventEmitter } from 'node:events';

// Its moon C2-a has ground and air, which some of the examples ask about. The star in the first picture has no such world.
const STAR_WITH_AIR = 'UnS 4P6B EHH4-XB5G-9';
let agent;
beforeAll(async () => { agent = await client(); }, 60_000);
afterAll(async () => { await agent?.close(); });
const run = async words => {
  const [verb, ...args] = words.split(' ');
  const travels = ['go', 'goto', 'walk', 'orbit'].includes(verb);
  const bounded = travels || ['view', 'turn', 'lens', 'time'].includes(verb) && args.length ? ['--within', travels ? '60' : '5'] : [];
  const answer = await agent.tool('do', { verb, args: [...args, ...bounded] });
  expect(answer.ok || bounded.length && /Still late/.test(answer.error), words + ': ' + answer.error).toBeTruthy();
  return answer.data;
};
const opens = async () => { const answer = await agent.tool('open', { on: 'twin' }); expect(answer.ok, answer.error).toBe(true); };

it('offers every verb or says why not', () => {
  for (const { name, on } of verbs) expect(names.includes(name) !== (Object.hasOwn(left, name) || !on.length), name).toBe(true);
  for (const why of Object.values(left)) expect(why.length).toBeGreaterThan(5);
  expect(names).toContain('page');
});

it('runs the example of every bare verb on the bare twin', async () => {
  await opens();
  const own = new Set(['help', 'open', 'close', 'mcp', 'compare', 'diff', 'stats', 'sheet', 'read', 'look', 'film', 'see', 'hand', 'faults', 'stamp', 'copy']);
  const last = ['near', 'walk', 'goto'], examples = Object.entries(onBare).filter(([name]) => !own.has(name) && verbs.find(v => v.name === name).on.includes('twin')).sort(([a], [b]) => last.indexOf(a) - last.indexOf(b));
  for (const [name, [example, needs = '']] of examples) {
    if (needs.includes('(stop)')) await run('stop');
    await run(example);
    if (needs.includes('(stop)')) await run('run');
    if (name === 'go') for (const words of ['go galaxy', `go ${STAR_WITH_AIR}`]) await run(words);
  }
  const help = await agent.tool('help', { verb: 'go' });
  expect(JSON.stringify(help.data)).toContain('"bareExample":"go star"');
  const proof = await agent.tool('do', { verb: 'proof', args: ['seam'] });
  expect(proof.ok, proof.error).toBe(true);
  expect(proof.data.rows).toMatchObject([{ name: 'seam', verdict: 'holds', evidence: { distanceM: 2 } }]);
  expect((await agent.tool('do', { verb: 'proof', args: ['unknown'] })).error).toMatch(/proof list/i);
  expect((await agent.tool('close')).ok).toBe(true);
}, 420_000);

it('settles at a star and at the galaxy while the far web goes on coming', async () => {
  await opens();
  for (const place of ['star', 'galaxy']) {
    const went = await agent.tool('do', { verb: 'go', args: [place, '--within', '150'] });
    expect(went.ok, went.error).toBe(true);
    const { data } = await agent.tool('do', { verb: 'state', args: [] });
    expect(data.late).toBe(0);
    expect(data.coming).toBeGreaterThan(1000);
    expect((await agent.tool('do', { verb: 'frame', args: [] })).data).toMatchObject({ late: 0, coming: data.coming });
  }
  expect((await agent.tool('close')).ok).toBe(true);
}, 420_000);

it('hands out a handle for a film at once, tells its progress and stops it, answering meanwhile', async () => {
  const children = [];
  const server = mcp({ launch: async () => ({ close() {}, on: 'soft' }), spawnJob(words) {
    const child = Object.assign(new EventEmitter(), { stdout: new EventEmitter(), stderr: new EventEmitter(), words, killed: '' });
    child.kill = signal => { child.killed = signal; child.emit('close', null); };
    children.push(child);
    return child;
  } });
  const send = async (method, params, id) => server.request(JSON.stringify({ jsonrpc: '2.0', id, method, params }));
  await send('initialize', { protocolVersion: '2025-06-18' }, 1);
  await server.request(JSON.stringify({ jsonrpc: '2.0', method: 'notifications/initialized' }));
  const tool = async (name, args) => (await send('tools/call', { name, arguments: args }, 2)).result.structuredContent;
  await tool('open', {});
  const film = await tool('do', { verb: 'film', args: ['["turn 5 0", "turn 5 0"]', '--strip'] });
  expect(film.ok, film.error).toBe(true);
  expect(children[0].words.slice(0, 1)).toEqual(['film']);
  children[0].stderr.emit('data', 'Drawing 1\n');
  expect((await tool('job', { id: film.data.job })).data).toMatchObject({ state: 'running', progress: ['Drawing 1'] });
  expect((await tool('help', {})).ok).toBe(true);
  expect((await tool('job', { id: film.data.job, stop: true })).data.state).toBe('stopped');
  expect(children[0].killed).toBe('SIGTERM');
  for (const bad of ['["shader run a --with x.json"]', '["go here --session abc"]', 'film.json'])
    expect((await tool('do', { verb: 'film', args: [bad] })).ok, bad).toBe(false);
  expect((await tool('do', { verb: 'film', args: ['["turn 1 0"]', '--page', 'live'] })).ok).toBe(false);
  await server.close();
});
