import { expect, it } from 'vitest';
import { DEBUG } from '../../../../src/engine/run/config/debug-overlay';
import { pageVerb } from '../../../../src/ui/page/verbs.dev';
import { selectedView } from '../../../../src/engine/render/views/view-choice.dev';
import { mcp } from '../../../../tools/cli/mcp.mjs';

it('accepts multiple named overlays and their flags through MCP and clears them', async () => {
  const session = { debug: { ...DEBUG }, obs: {}, markDirty() {} };
  const server = mcp({ launch: async () => ({
    on: 'twin', close() {},
    async run(ask) {
      const reply = await pageVerb(ask.name, { ask, session, request: {}, host: { withinS: () => 1 }, settle: async () => ({}) });
      if (!reply.ok) throw Error(reply.error.say);
      return reply.value;
    },
  }) });
  let id = 0;
  const send = (method, params) => server.request(JSON.stringify({ jsonrpc: '2.0', id: id++, method, params }));
  const call = async (name, args) => (await send('tools/call', { name, arguments: args })).result.structuredContent;
  await send('initialize', { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'test', version: '1' } });
  await server.request(JSON.stringify({ jsonrpc: '2.0', method: 'notifications/initialized' }));
  try {
    expect((await call('open', { on: 'twin' })).ok).toBe(true);
    expect(selectedView(session)).toBe('none');
    expect((await call('do', { verb: 'overlays' })).data.overlays).toEqual(expect.arrayContaining([
      expect.objectContaining({ name: 'surface-marks/sound-sources', strength: 0 }),
      expect.objectContaining({ name: 'surface-marks/contacts', strength: 0 }),
    ]));
    session.debug.system = 'light-picture/exact';
    expect((await call('do', { verb: 'overlay', args: ['star-marks', '--strength', '.5'] })).ok).toBe(true);
    expect((await call('do', { verb: 'overlay', args: ['letters', '--strength', '.25', '--through'] })).ok).toBe(true);
    expect(selectedView(session)).toBe('light-picture/exact');
    expect((await call('do', { verb: 'overlays' })).data.overlays.filter(({ strength }) => strength > 0)).toEqual(expect.arrayContaining([
      expect.objectContaining({ name: 'star-marks', strength: .5, through: false }),
      expect.objectContaining({ name: 'letters', strength: .25, through: true }),
    ]));
    expect((await call('do', { verb: 'overlay', args: ['none'] })).data.overlays.every(({ strength }) => strength === 0)).toBe(true);
  } finally { await server.close(); }
});
