import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { expect, it } from 'vitest';
import { fetchWithFiles } from './files.mjs';
import { bareTwin } from './page.mjs';
import { settings } from '../session/driver.mjs';

it('prints one copy of the lines returned by proof', async () => {
  const { stdout, stderr } = await promisify(execFile)(process.execPath, ['tools/cli/almagest.mjs', 'proof', 'seam', '--on', 'twin']);
  const { data } = JSON.parse(stdout);
  expect(data.lines.length).toBeGreaterThan(0);
  for (const line of data.lines) expect(stderr.split('\n').filter(found => found === line)).toEqual([line]);
}, 60_000);

it('hands the page the files a server would', async () => {
  const reach = fetchWithFiles(() => { throw Error('beyond'); });
  const here = await reach(new URL('./files.mjs', import.meta.url));
  expect([here.ok, (await here.text()).startsWith('import')]).toEqual([true, true]);
  expect((await reach(new URL('./none.wasm', import.meta.url))).status).toBe(404);
  await expect(reach('https://example.org/')).rejects.toThrow('beyond');
});

it('answers a nearby star query and restores the host frame functions on close', async () => {
  const keys = ['requestAnimationFrame', 'cancelAnimationFrame'];
  const descriptors = () => keys.map(name => Object.getOwnPropertyDescriptor(globalThis, name));
  const before = descriptors(), visit = await bareTwin({ size: '64x48', seed: '1', view: 'bare' }, settings.define);
  let ran = false;
  try {
    const worker = new Worker(new URL('../../../src/makers/cosmos/galaxy/subsystems/near/groups.worker.ts', import.meta.url));
    const answer = new Promise((resolve, reject) => {
      worker.onmessage = ({ data }) => resolve(data);
      worker.onerror = ({ message }) => reject(Error(message));
    });
    const rows = new Float32Array();
    worker.postMessage({ rows, stars: rows, light: [1, 1], seed: 1, kpcPerUnit: 1, reach: 1, real: false });
    worker.postMessage({ view: { eye: [0, 0, 0], ahead: [0, 0, 1], half: Math.PI, limit: 6 } });
    await expect(answer).resolves.toMatchObject({ count: 0, limit: 6 });
    requestAnimationFrame(() => { ran = true; });
  } finally { await visit.close(); }
  await visit.turn();
  expect(descriptors()).toEqual(before);
  expect(ran).toBe(false);
}, 60_000);

it('returns a useful twin refusal without embedding the compiled page in its stack', async () => {
  const { stdout } = await promisify(execFile)(process.execPath, ['--input-type=module', '-e', `
    import { parse } from './src/ui/verbs.mjs';
    import { settings } from './tools/cli/session/driver.mjs';
    import { bareTwin } from './tools/cli/twin/page.mjs';
    const visit = await bareTwin({ size: '64x48', seed: '1' }, settings.define);
    try {
      await visit.run(parse(['set', 'camera.invalid', '1']));
      console.log(JSON.stringify({ passed: true }));
    } catch (error) {
      const stack = error.stack;
      console.log(JSON.stringify({ message: error.message, status: error.status,
        namedPage: stack.includes('almagest-twin:0/page'), includesBundle: stack.includes('data:text/javascript;base64,') }));
    } finally {
      await visit.close();
    }
  `]);
  expect(JSON.parse(stdout)).toMatchObject({ message: expect.stringContaining('Unknown setting'), status: 2, namedPage: true, includesBundle: false });
}, 60_000);

it('stays awake for a question that waits only for a timer of the page', async () => {
  const { stdout } = await promisify(execFile)(process.execPath, ['--input-type=module', '-e', `
    import { parse } from './src/ui/verbs.mjs';
    import { settings } from './tools/cli/session/driver.mjs';
    import { bareTwin } from './tools/cli/twin/page.mjs';
    const visit = await bareTwin({ size: '64x48', seed: '1' }, settings.define);
    for (let k = 0; k < 40; k++) await visit.turn();
    window.almagest.ask = () => new Promise(done => { window.setTimeout(() => done({ ok: true, data: 'answered' }), 300); });
    await visit.run(parse(['where'])).catch(() => {});
    console.log('settled');
    await visit.close();
  `]);
  expect(stdout).toContain('settled');
}, 60_000);
