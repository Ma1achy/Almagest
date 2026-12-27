import { execFileSync, spawn } from 'node:child_process';
import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { usage } from '../../src/ui/verbs.mjs';

export const REST_AFTER_MS = 20_000;

function browsersUnder(root) {
  const rows = execFileSync('ps', ['-axo', 'pid=,ppid=,command='], { encoding: 'utf8', maxBuffer: 1 << 26 }).split('\n')
    .map(row => /^\s*(\d+)\s+(\d+)\s+(.*)$/.exec(row)).filter(Boolean).map(([, pid, parent, command]) => ({ pid: Number(pid), parent: Number(parent), command }));
  const found = [], open = [root];
  while (open.length) {
    const parent = open.pop();
    for (const row of rows) if (row.parent === parent) { open.push(row.pid); if (/headless_shell|chrom/i.test(row.command)) found.push(row.pid); }
  }
  return found;
}
function signalAll(pids, signal) {
  for (const pid of pids) try { process.kill(pid, signal); } catch (e) { if (e.code !== 'ESRCH') throw e; }
}
// A paused browser cannot notice that its owner died, so somebody else has to.
function endWithOwner(pids) {
  spawn('/bin/sh', ['-c', `while kill -0 ${process.pid} 2>/dev/null; do sleep 3; done; kill -KILL ${pids.join(' ')} 2>/dev/null`], { detached: true, stdio: 'ignore' }).unref();
}

export function restingBrowser({ afterMs = REST_AFTER_MS, root = process.pid } = {}) {
  let timer, paused = [], asked = 0;
  const guarded = new Set();
  const wake = () => { signalAll(paused, 'SIGCONT'); paused = []; };
  const pause = () => {
    if (asked) return;
    paused = browsersUnder(root);
    const fresh = paused.filter(pid => !guarded.has(pid));
    if (fresh.length) { endWithOwner(fresh); for (const pid of fresh) guarded.add(pid); }
    signalAll(paused, 'SIGSTOP');
  };
  const settle = () => { clearTimeout(timer); timer = setTimeout(pause, afterMs); timer.unref(); };
  settle();
  return {
    get resting() { return paused.length > 0; },
    async during(work) {
      asked++;
      clearTimeout(timer);
      wake();
      try { return await work(); }
      finally { if (!--asked) settle(); }
    },
    end() { asked++; clearTimeout(timer); wake(); },
  };
}

const alive = pid => { try { process.kill(pid, 0); return true; } catch (e) { return e.code === 'EPERM'; } };
export function onlySession(kind, folder = tmpdir()) {
  const place = join(folder, 'almagest-' + kind), holder = join(place, 'pid');
  for (;;) {
    try { mkdirSync(place); break; }
    catch (e) {
      if (e.code !== 'EEXIST') throw e;
      let pid = 0;
      try { pid = Number(readFileSync(holder, 'utf8')); } catch (gone) { if (gone.code !== 'ENOENT') throw gone; }
      if (pid && alive(pid)) usage(`A ${kind} session is open already (process ${pid}). Close it first: only one at a time on a machine`);
      rmSync(place, { recursive: true, force: true });
    }
  }
  writeFileSync(holder, String(process.pid));
  const leave = () => { try { if (Number(readFileSync(holder, 'utf8')) === process.pid) rmSync(place, { recursive: true, force: true }); } catch (e) { if (e.code !== 'ENOENT') throw e; } };
  process.once('exit', leave);
  return leave;
}
