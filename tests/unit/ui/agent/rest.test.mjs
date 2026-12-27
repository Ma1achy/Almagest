import { expect, it } from 'vitest';
import { execFileSync, spawn } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { onlySession, restingBrowser } from '../../../../tools/look/rest.mjs';
import { parse } from '../../../../src/ui/verbs.mjs';

const wait = ms => new Promise(done => setTimeout(done, ms));
const stateOf = pid => { try { return execFileSync('ps', ['-o', 'stat=', '-p', String(pid)], { encoding: 'utf8' }).trim(); } catch { return ''; } };
const busy = () => spawn(process.execPath, ['-e', 'for (;;);', 'headless_shell'], { stdio: 'ignore' });
async function until(true_, ms = 8000) { const end = performance.now() + ms; while (!true_() && performance.now() < end) await wait(100); return true_(); }

it('stops a browser that nobody asks, and wakes it for the next question', async () => {
  const browser = busy(), rest = restingBrowser({ afterMs: 300 });
  try {
    expect(await until(() => stateOf(browser.pid).startsWith('T'))).toBe(true);
    expect(rest.resting).toBe(true);
    await rest.during(async () => { expect(await until(() => stateOf(browser.pid).startsWith('R'))).toBe(true); await wait(600); expect(rest.resting).toBe(false); });
    expect(await until(() => rest.resting)).toBe(true);
    rest.end();
    expect(await until(() => stateOf(browser.pid).startsWith('R'))).toBe(true);
  } finally { rest.end(); browser.kill('SIGKILL'); }
}, 60_000);

it('leaves no stopped browser behind when its owner is killed', async () => {
  const owner = spawn(process.execPath, ['--input-type=module', '-e', `
    import { spawn } from 'node:child_process';
    const { restingBrowser } = await import(${JSON.stringify(resolve('tools/look/rest.mjs'))});
    const browser = spawn(process.execPath, ['-e', 'for (;;);', 'headless_shell'], { stdio: 'ignore' });
    restingBrowser({ afterMs: 200 });
    console.log(browser.pid);
    setInterval(() => {}, 1000);`], { stdio: ['ignore', 'pipe', 'inherit'] });
  const pid = await new Promise(done => owner.stdout.once('data', text => done(Number(String(text)))));
  expect(await until(() => stateOf(pid).startsWith('T'))).toBe(true);
  owner.kill('SIGKILL');
  expect(await until(() => ['', 'Z'].includes(stateOf(pid).slice(0, 1)), 12_000)).toBe(true);
}, 60_000);

it('allows one session at a time, and takes over from a dead one', () => {
  const folder = mkdtempSync(join(tmpdir(), 'rest-'));
  const leave = onlySession('browser', folder);
  expect(() => onlySession('browser', folder)).toThrow(/open already/);
  leave();
  onlySession('browser', folder)();
  rmSync(folder, { recursive: true });
});

it('refuses to lie idle for longer than ten minutes', () => {
  expect(() => parse(['open', '--on', 'soft', '--idle', '3600'])).toThrow(/600 seconds/);
  expect(parse(['open', '--on', 'soft', '--idle', '600']).flags.idle).toBe('600');
});
