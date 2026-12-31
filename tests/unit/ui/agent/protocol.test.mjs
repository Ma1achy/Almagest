import { expect, it } from 'vitest';
import { left, names } from '../../../../tools/cli/mcp.mjs';
import { verbs } from '../../../../src/ui/verbs.mjs';
import { mcp } from '../../../../tools/cli/mcp.mjs';
import { EventEmitter } from 'node:events';

it('offers every verb or says why not', () => {
  for (const { name, on } of verbs) expect(names.includes(name) !== (Object.hasOwn(left, name) || !on.length), name).toBe(true);
  for (const why of Object.values(left)) expect(why.length).toBeGreaterThan(5);
  expect(names).toContain('page');
});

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

it('lets every verb that a picture of a named view sends on take the rays to wait for', () => {
  for (const name of ['go', 'view']) expect(Object.keys(verbs.find(verb => verb.name === name).options), name).toContain('rays');
});
