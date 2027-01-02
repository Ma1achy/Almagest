import { expect, it } from 'vitest';
import { existsSync } from 'node:fs';
import { EventEmitter } from 'node:events';
import { inflateSync } from 'node:zlib';
import { barePage, bareGuard } from '../../../../../tools/cli/session/page-guard.mjs';
import { published } from '../../../../../tools/cli/remote.mjs';
import { bareFilm } from '../../../../../tools/cli/twin/film.mjs';
import { keepingDevice } from '../../../../../tools/cli/twin/device.mjs';
import { mcp } from '../../../../../tools/cli/mcp.mjs';
import { depthGrey } from '../../../../../src/ui/agent/frames/values.dev';
import { pngOf } from '../../../../../src/ui/picture/png.dev';
import { pictureOf } from '../../../../../src/ui/universe/making.dev';
import { turn } from '../../../../../src/ui/flight/moves.dev';
import { defaultCamera } from '../../../../../src/engine/render/camera/flight/state';

const fakePage = () => {
  const seen = [];
  return { seen, on() {}, async setViewportSize(size) { seen.push(size.width + 'x' + size.height); }, async addInitScript(s) { seen.push(s.content); },
    async evaluate() { return []; } };
};

it('probes the bare page on the chip at a quarter and a half of the size asked, with no march', async () => {
  const page = fakePage(), tools = { published: async () => ({ run() {} }), permitted() {},
    async probe(draw, costs, { state }) { for (const scale of [0.25, 0.5]) { await draw(scale); await costs(); } page.seen.push(state); } };
  await barePage({ page, chip: true, size: { width: 1512, height: 945 }, url: '', flags: {}, close() {}, state: 'guard', lock: { touch() {} }, browser: { on() {} } }, tools);
  expect(page.seen).toEqual(['1512x945', '378x237', '756x473', 'guard', '1512x945']);
  expect(bareGuard('job', 'build')).toMatchObject({ march: false, probing: true, job: 'job' });
});

it('uses the page canvas in software at the size asked, without an injected driver or probe', async () => {
  const page = fakePage();
  await barePage({ page, chip: false, size: { width: 320, height: 200 }, url: '', flags: {}, close() {} },
    { published: async () => ({}), probe: () => { throw Error('probed'); } });
  expect(page.seen).toEqual(['320x200']);
});

it('asks the bare page for its own buffers and textures, never the raw ones', async () => {
  const asked = [], page = { on() {}, async goto() {}, url: () => 'http://127.0.0.1:1/', async waitForFunction() {},
    async evaluate(_, words) {
      if (words === undefined) return false;
      asked.push(words.join(' '));
      return { at: { build: 'b', settings: { engine: 'bare' } }, value: { rows: [] } };
    } };
  const host = await published(page, 'http://127.0.0.1:1/', {}, () => {});
  const { parse } = await import('../../../../../src/ui/verbs.mjs');
  await host.run(parse(['buffer', 'read', 'Marks']));
  await host.run(parse(['texture', 'list']));
  expect(asked.slice(1)).toEqual(['buffer read Marks', 'texture list']);
});

it('shows depth over its own reach, where a fourth root left it black', () => {
  const far = 1e-3 / 1e21, near = 1e-3 / 1e16;
  const read = depthGrey([0, far, near, NaN]);
  expect([...read.grey]).toEqual([0, 64, 255, 0]);
  expect(read).toMatchObject({ nonFinite: 1, drawn: true });
  expect(read.farthestM).toBeCloseTo(1e21, -18);
});

it('packs a picture, and writes only the part of a view that is asked', async () => {
  const png = await pngOf(new Uint8Array(400 * 300 * 4), 400, 300);
  expect(png.length).toBeLessThan(4000);
  const at = 8 + 25;
  const length = new DataView(png.buffer).getUint32(at);
  expect(inflateSync(png.subarray(at + 8, at + 8 + length)).length).toBe((400 * 4 + 1) * 300);
  const { device } = keepingDevice(), buffer = device.createBuffer({ size: 8 }), memory = new Uint32Array([1, 2, 3, 4, 5, 6]);
  device.queue.writeBuffer(buffer, 0, memory.subarray(1, 3));
  expect([...new Uint32Array(buffer.data)]).toEqual([2, 3]);
});

it('lays the six faces of a globe beside each other', () => {
  const side = 4, values = Float32Array.from({ length: 6 * side * side }, (_, i) => Math.floor(i / (side * side)));
  const picture = pictureOf({ name: 'globe', causes: {}, output: {}, draws: {}, ms: 0, bytes: 0, picture: { kind: 'faces', side, values } });
  expect([picture.width, picture.height]).toEqual([384, 256]);
  const grey = (x, y) => picture.data[(y * picture.width + x) * 4];
  const faces = [[64, 64], [192, 64], [320, 64], [64, 192], [192, 192], [320, 192]].map(([x, y]) => grey(x, y));
  expect(faces).toEqual([20, 67, 114, 161, 208, 255]);
});

it('answers no turn with ok when the eye did not turn', async () => {
  const flat = { waiting: false, numbers: { late: 0 }, answer: { reading: { late: [] } } };
  const session = { camera: defaultCamera(), flat, gpu: { faults: {} }, markDirty() {}, wantsFrame: () => false };
  const still = { halt() {}, look() {} }, turns = { halt() {}, look(dx) { session.camera.azDeg += dx; } }, waits = { async turn() {} };
  await expect(turn(session, still, waits, 10, 0)).rejects.toThrow('Nothing changed');
  await expect(turn(session, turns, waits, 0, 0)).rejects.toThrow('Nothing to turn by');
  const answer = await turn(session, turns, waits, 10, 0);
  expect(answer.after.azimuthDeg - answer.before.azimuthDeg).toBe(10);
});

it('films the bare engine with its own verbs and pictures', async () => {
  const { writeFileSync, unlinkSync } = await import('node:fs');
  writeFileSync('.film-test.json', JSON.stringify(['turn 5 0', ['lens 2', 'time step 1']]));
  const ran = [];
  try {
    const out = await bareFilm(async ask => { ran.push([ask.name, ...ask.args].join(' ')); }, {}, ['.film-test.json']);
    expect(ran).toEqual(['turn 5 0', 'look', 'lens 2', 'time step 1', 'look']);
    expect(out).toMatchObject({ engine: 'bare', frames: ['film-0001.png', 'film-0002.png'] });
  } finally { unlinkSync('.film-test.json'); }
});

async function served(engine, spawnJob) {
  const server = mcp({ launch: async () => engine, spawnJob });
  const send = async (method, params, id) => server.request(JSON.stringify({ jsonrpc: '2.0', id, method, params }));
  await send('initialize', { protocolVersion: '2025-06-18' }, 1);
  await server.request(JSON.stringify({ jsonrpc: '2.0', method: 'notifications/initialized' }));
  return async (name, args) => (await send('tools/call', { name, arguments: args }, 2)).result.structuredContent;
}

it('films a bare visit with the bare engine, never the old one', async () => {
  const children = [];
  const spawnJob = words => {
    const child = Object.assign(new EventEmitter(), { stdout: new EventEmitter(), stderr: new EventEmitter(), words });
    child.kill = () => child.emit('close', null);
    children.push(child);
    return child;
  };
  const tool = await served({ on: 'twin', close() {} }, spawnJob);
  expect((await tool('do', { verb: 'film', args: ['["turn 1 0"]'] })).error).toMatch(/Open a visit first/);
  expect(children).toEqual([]);
  await tool('open', {});
  expect((await tool('do', { verb: 'film', args: ['["turn 1 0"]'] })).data).toMatchObject({ engine: 'bare' });
  expect(children[0].words).not.toContain('--bare');
  await tool('close', {});
});

it('takes back the files it handed out when the visit closes', async () => {
  const png = Buffer.from(await pngOf(new Uint8Array(4).fill(7), 1, 1)).toString('base64');
  const tool = await served({ on: 'soft', close() {}, run: async () => ({ png, width: 1, height: 1 }) });
  await tool('open', {});
  const { data } = await tool('look', {});
  expect(existsSync(data.out)).toBe(true);
  await tool('close', {});
  expect(existsSync(data.out)).toBe(false);
});
