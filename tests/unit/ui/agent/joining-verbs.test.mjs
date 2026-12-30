import { expect, it } from 'vitest';
import { mcp } from '../../../../tools/cli/mcp.mjs';
import { NONE } from '../../../../src/universe/common';
import { verbs } from '../../../../src/ui/verbs.mjs';
import { pageRequest } from '../../../../src/ui/agent/verbs.dev.mjs';
import { connections } from '../../../../src/ui/agent/subjects/joined.dev';

it('reports a registered giver with no reader and a reader with no giver', () => {
  const cards = [{ id: 'maker', name: 'Maker', gives: { unused: { open() {} } } },
    { id: 'reader', name: 'Reader', reads: ['missing'] }];
  expect(connections(cards, NONE).faces).toEqual([
    { name: 'missing', readers: ['reader'], from: [], state: 'not in yet', next: 'plugs reader' },
    { name: 'unused', giver: 'maker', readers: [], from: [], state: 'unread', next: 'plugs maker' },
  ]);
});

it('gives MCP help the joining verbs from the page registry', async () => {
  const server = mcp(), rpc = (method, params, id) => server.request(JSON.stringify({ jsonrpc: '2.0', method, params, id }));
  await rpc('initialize', { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'test', version: '1' } }, 1);
  await rpc('notifications/initialized');
  const help = await rpc('tools/call', { name: 'help', arguments: {} }, 2);
  expect(help.result.structuredContent.data.verbs.map(verb => verb.name)).toEqual(verbs.map(verb => verb.name));
  const names = ['joined', 'census', 'late', 'beside', 'join-check'];
  expect(help.result.structuredContent.data.verbs.filter(verb => names.includes(verb.name))).toEqual(verbs.filter(verb => names.includes(verb.name)));
  expect(pageRequest(['joined', '--full']).name).toBe('joined');
  expect(pageRequest(['census', 'facts', '--worlds=2']).name).toBe('census');
});
