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

it('restores the host frame functions and discards frames queued by a closed twin', async () => {
  const keys = ['requestAnimationFrame', 'cancelAnimationFrame'];
  const descriptors = () => keys.map(name => Object.getOwnPropertyDescriptor(globalThis, name));
  const before = descriptors(), visit = await bareTwin({ size: '64x48', seed: '1' }, settings.define);
  let ran = false;
  requestAnimationFrame(() => { ran = true; });
  await visit.close();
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
