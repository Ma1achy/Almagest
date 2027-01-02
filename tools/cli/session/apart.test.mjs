import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { expect, it } from 'vitest';
import { parse } from '../../../src/ui/verbs.mjs';
import { startVisit } from './apart.mjs';

const alive = pid => { try { process.kill(pid, 0); return true; } catch { return false; } };

it('keeps a twin in a process of its own that ends with the visit, and tells its faults as they are', async () => {
  const visit = await startVisit(parse(['shader', 'list', '--on', 'twin']));
  expect(visit.on).toBe('twin');
  expect(visit.pid).not.toBe(process.pid);
  expect(JSON.stringify(await visit.run(parse(['shader', 'list'])))).toMatch(/wgsl|entry|name/);
  await expect(visit.run(parse(['shader', 'text', 'no-such-kernel']))).rejects.toMatchObject({ status: 2 });
  await visit.close();
  expect(alive(visit.pid)).toBe(false);
  await expect(visit.run(parse(['shader', 'list']))).rejects.toMatchObject({ status: 3 });
}, 120_000);

it('says that a visit has ended when its process is gone', async () => {
  const visit = await startVisit(parse(['shader', 'list', '--on', 'twin']));
  process.kill(visit.pid, 'SIGKILL');
  await expect(visit.run(parse(['shader', 'list']))).rejects.toMatchObject({ status: 3, code: 'VISIT_ENDED', message: expect.stringMatching(`process ${visit.pid} ended by itself with SIGKILL`) });
  await visit.close();
}, 120_000);

it('ends a visit whose caller is killed', async () => {
  const caller = spawn(process.execPath, ['--input-type=module', '-e', `
    import { parse } from './src/ui/verbs.mjs';
    import { startVisit } from './tools/cli/session/apart.mjs';
    console.log((await startVisit(parse(['shader', 'list', '--on', 'twin']))).pid);
    setInterval(() => {}, 1000);`], { stdio: ['ignore', 'pipe', 'inherit'] });
  const [said] = await once(caller.stdout, 'data'), pid = Number(said);
  expect(alive(pid)).toBe(true);
  caller.kill('SIGKILL');
  await expect.poll(() => alive(pid), { timeout: 10_000 }).toBe(false);
}, 120_000);
