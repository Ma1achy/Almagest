import { promisify } from 'node:util';
import { execFile, execFileSync, spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { expect, it } from 'vitest';

const run = (...args: string[]) => {
  const call = spawnSync(process.execPath, ['tools/cli/almagest.mjs', ...args], { encoding:'utf8' });
  expect(call.stdout.trim().split('\n')).toHaveLength(1);
  const result = JSON.parse(call.stdout);
  expect(result.asked).toEqual(args);
  expect(call.status === 0).toBe(result.ok);
  return result;
};
it('keeps ten commands in order, isolates sessions, closes, times out and reports a dead session', async () => {
  const open = async (idle = 180) => {
    const {stdout} = await promisify(execFile)(process.execPath, ['tools/cli/almagest.mjs','open','--on','twin','--seed','1','--idle',String(idle)]);
    const result = JSON.parse(stdout);
    expect(result.ok,result.error).toBe(true);
    return result.result;
  };
  const first = await open(), second = await open();
  const a = (...args: string[]) => run(...args,'--session',first.session);
  const b = (...args: string[]) => run(...args,'--session',second.session);
  try {
    expect(a('go','star').ok).toBe(true);
    expect(a('dump','bodies').summary.count).toBeGreaterThan(0);
    expect(b('dump','bodies').ok).toBe(false);
    expect(a('time','set','40').ok).toBe(true);
    expect(a('time','step','2').ok).toBe(true);
    expect(a('read','seconds').result).toBe(42);
    expect(a('turn','4','-3').ok).toBe(true);
    expect(a('set','camera.fovYDeg','34').ok).toBe(true);
    expect(a('read','camera.fovYDeg').result).toBe(34);
    expect(a('check','camera.fovYDeg=34').ok).toBe(true);
    expect(a('check','camera.fovYDeg=35').ok).toBe(false);
    expect(a('set','camera.fovDeg','7').error).toContain('camera.fovYDeg');
    expect(a('read','constructor.prototype').ok).toBe(false);
    expect(a('close').ok).toBe(true);
    expect(a('state').ok).toBe(false);
    process.kill(second.pid,'SIGKILL');
    expect(b('state').ok).toBe(false);
    const short = await open(.1);
    await new Promise(resolve => setTimeout(resolve, 400));
    expect(run('state','--session',short.session).ok).toBe(false);
    expect(existsSync('.almagest-' + short.session + '.sock')).toBe(false);
  } finally {
    for (const s of [first,second]) if (existsSync('.almagest-' + s.session + '.sock')) run('close',s.session);
  }
});
it('reports usage errors before opening any device', () => {
  expect(run('lokk').error).toContain('look');
  expect(run('look','--size','0x30').error).toContain('--size');
  expect(run('look','--on','twin').error).toContain('soft');
  expect(run('look','--vie','depth').error).toContain('--view');
  expect(run('close','../test').ok).toBe(false);
  expect(JSON.parse(execFileSync(process.execPath,['tools/cli/almagest.mjs','help','--json'],{encoding:'utf8'})).result.verbs.length).toBeGreaterThan(20);
});
