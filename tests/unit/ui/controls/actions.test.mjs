import { expect, it } from 'vitest';
import { differences, findThing } from '../../../../tools/cli/session/hand.mjs';
import { journey, turnedDeg } from '../../../../tools/cli/session/journey.mjs';
import { standingFaults } from '../../../../tools/cli/session/see.mjs';
import { signature } from '../../../../tools/cli/session/faults.mjs';
import { mcp, tools } from '../../../../tools/cli/mcp.mjs';
import { parse } from '../../../../src/ui/verbs.mjs';

const thing = (ref, name, more = {}) => ({ ref, role: 'button', name, at: [0, 0, 40, 20], presses: true, reach: true, point: [20, 10], within: [], ...more });

it('takes a name in full before a part of one, a control before writing, and refuses two', () => {
  const seen = { things: [thing('@0', 'Map'), thing('@1', 'Map of the sky'), thing('@2', 'Close map', { presses: undefined })] };
  expect(findThing(seen, 'map').ref).toBe('@0');
  expect(findThing(seen, 'sky').ref).toBe('@1');
  expect(findThing(seen, '@2').name).toBe('Close map');
  expect(() => findThing(seen, 'ma')).toThrow(/names 2 things/);
  expect(() => findThing(seen, 'Find')).toThrow(/Nothing on the page/);
  expect(findThing({ things: [], words: [{ text: 'ISO 400', at: [5, 6] }] }, 'iso').point).toEqual([5, 6]);
});

it('tells what came, what went and what changed', () => {
  const before = { things: [thing('@0', 'View', { value: 'Bare' }), thing('@1', 'Land')], words: [{ text: 'Find' }] };
  const after = { things: [thing('@0', 'View', { value: 'Volume cells' }), thing('@2', 'Close')], words: [] };
  expect(differences(before, after)).toEqual({ appeared: ['button Close'], gone: ['button Land', 'writing Find'], changed: [{ thing: 'button View', was: 'Bare', is: 'Volume cells' }] });
});

it('measures the way gone and names what was passed, not what was only left or reached', () => {
  const at = (x, a, b, c) => ({ frame: 'f', unitPc: 1, offset: [x, 0, 0], near: [{ name: 'left', distanceM: a }, { name: 'passed', distanceM: b }, { name: 'reached', distanceM: c }] });
  const way = journey([at(0, 1, 9, 9), null, at(1, 5, 2, 5), at(2, 9, 9, 1)]);
  expect(way.movedM).toBeCloseTo(2 * 648000 / Math.PI * 149597870700, -3);
  expect(way.passed).toEqual([{ name: 'passed', closestM: 2 }]);
  expect(journey([{ frame: 'a', offset: [0] }, { frame: 'b', offset: [0] }]).movedM).toBeNull();
  expect(turnedDeg({ rows: [1, 0, 0, 0, 1, 0, 0, 0, 1] }, { rows: [0, -1, 0, 1, 0, 0, 0, 0, 1] })).toBe(90);
});

it('finds controls without a name, out of reach and lying over each other', () => {
  const faults = standingFaults({ things: [thing('@0', ''), thing('@1', 'Under', { reach: false, why: 'covered', at: [100, 0, 40, 20] }),
    thing('@2', 'Over', { at: [110, 0, 40, 20] }), thing('@3', 'Scene', { role: 'surface', at: [0, 0, 800, 600] })] });
  expect(faults.map(f => [f.fault, f.name])).toEqual([['no name', ''], ['cannot be reached', 'Under'], ['lies over another', 'Under']]);
});

it('does not take running numbers or the focus for an answer to a press', () => {
  const seen = (value, state) => ({ things: [thing('@0', 'Fill', { state }), { ref: '@1', role: 'status', name: 'n', value }], words: [] });
  expect(signature(seen('1', ['focused']), null, 'u')).toBe(signature(seen('2'), null, 'u'));
  expect(signature(seen('1', ['pressed']), null, 'u')).not.toBe(signature(seen('1'), null, 'u'));
});

it('gives an agent the page verbs through the MCP, and a picture with what is seen', async () => {
  expect(tools.find(t => t.name === 'do').inputSchema.properties.verb.enum).toEqual(expect.arrayContaining(['see', 'hand', 'faults']));
  expect(parse(['hand', 'press', 'Fill']).args).toEqual(['press', 'Fill']);
  expect(() => parse(['see', '--on', 'twin'])).toThrow(/soft/);
  const { writeFileSync } = await import('node:fs');
  const server = mcp({ launch: async () => ({ on: 'soft', close() {}, async run(ask) { writeFileSync(ask.flags.out, 'png'); return { width: 2, height: 1, things: [thing('@0', 'Fill')], out: ask.flags.out }; } }) });
  const rpc = async (id, method, params) => server.request(JSON.stringify({ jsonrpc: '2.0', id, method, params }));
  await rpc(1, 'initialize', { protocolVersion: '2025-06-18' });
  await server.request(JSON.stringify({ jsonrpc: '2.0', method: 'notifications/initialized' }));
  await rpc(2, 'tools/call', { name: 'open', arguments: { page: 'bare' } });
  const { result } = await rpc(3, 'tools/call', { name: 'do', arguments: { verb: 'see' } });
  expect(result.content[1]).toMatchObject({ type: 'image', data: Buffer.from('png').toString('base64') });
  expect(result.structuredContent.data.things[0].name).toBe('Fill');
  const { unlinkSync } = await import('node:fs');
  unlinkSync(result.structuredContent.pictures[0].file);
});

it('finds writing that lies over a control or leaves the window', () => {
  const panel = { ref: '@9', role: 'status', name: 'numbers', at: [-16, 0, 400, 800], reach: false, within: [] };
  const faults = standingFaults({ width: 390, height: 844, things: [panel, thing('@0', 'Fill', { at: [200, 700, 40, 20] })] });
  expect(faults.map(f => [f.fault, f.name])).toEqual([['cut off by the window', 'numbers'], ['lies over another', 'numbers']]);
});

it('finds a block of the page over writing that is drawn on the canvas', () => {
  const faults = standingFaults({ things: [{ ref: '@9', role: 'status', name: 'note', at: [10, 10, 400, 40] }], words: [{ text: 'Almagest', at: [100, 40] }, { text: 'About', at: [100, 400] }] });
  expect(faults).toMatchObject([{ fault: 'lies over writing', name: 'note', other: 'Almagest' }]);
});
