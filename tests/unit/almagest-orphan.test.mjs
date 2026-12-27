import { expect, it } from 'vitest';
import { spawn, spawnSync } from 'node:child_process';

const line = (id, method, params) => JSON.stringify({ jsonrpc: '2.0', ...id && { id }, method, params }) + '\n';
const opening = line(1, 'initialize', { protocolVersion: '2025-06-18' }) + line(0, 'notifications/initialized') +
  line(2, 'tools/call', { name: 'open', arguments: { bare: true, on: 'twin' } });
const alive = pid => { try { process.kill(pid, 0); return true; } catch { return false; } };
const childrenOf = pid => spawnSync('pgrep', ['-P', String(pid)], { encoding: 'utf8' }).stdout.split('\n').filter(Boolean).map(Number);
async function goneWithin(pids, ms) {
  const end = performance.now() + ms;
  while (pids.some(alive) && performance.now() < end) await new Promise(r => setTimeout(r, 200));
  return pids.filter(alive);
}
const wait = ms => new Promise(r => setTimeout(r, ms));
function caller(words, input) {
  const parent = spawn(process.execPath, ['-e', `
    const child = require('node:child_process').spawn(process.execPath, ${JSON.stringify(words)}, { stdio: ['pipe', 'ignore', 'ignore'] });
    child.stdin.write(${JSON.stringify(input)});
    console.log(child.pid);
    setInterval(() => {}, 1000);
  `], { stdio: ['ignore', 'pipe', 'inherit'] });
  return new Promise(done => parent.stdout.once('data', d => done({ parent, pid: Number(String(d)) })));
}
async function ends({ parent, pid }) {
  await wait(2500);
  const all = [pid, ...childrenOf(pid)];
  expect(alive(pid)).toBe(true);
  parent.kill('SIGKILL');
  const left = await goneWithin(all, 8000);
  for (const p of left) process.kill(p, 'SIGKILL');
  expect(left).toEqual([]);
}

it('ends with its children when the caller is killed during a long call', async () => {
  await ends(await caller(['tools/almagest.mjs', 'mcp'], opening));
}, 60_000);

it('ends when its input ends or its output breaks', async () => {
  for (const how of ['stdin', 'stdout']) {
    const child = spawn(process.execPath, ['tools/almagest.mjs', 'mcp'], { stdio: ['pipe', 'pipe', 'ignore'] });
    child.stdin.write(opening);
    await wait(2500);
    if (how === 'stdin') child.stdin.end();
    else {
      child.stdout.destroy();
      child.stdin.write(line(3, 'ping'));
    }
    const left = await goneWithin([child.pid, ...childrenOf(child.pid)], 8000);
    child.kill('SIGKILL');
    expect(left, how).toEqual([]);
  }
}, 60_000);

it('ends a long run that never yields once its caller is gone', async () => {
  const run = `import('./tools/look/owner.mjs').then(o => { o.endWithCaller(() => {}); setTimeout(() => { for (;;); }, 500); })`;
  await ends(await caller(['-e', run], ''));
}, 60_000);
