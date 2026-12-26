// Long runs beside the server: each in a process of its own, so that the server goes on answering. A handle at once, then progress, result and stop.
import { spawn } from 'node:child_process';
import { randomBytes } from 'node:crypto';

export function jobs(start = words => spawn('nice', ['-n', '10', process.execPath, 'tools/almagest.mjs', ...words], { stdio: ['ignore', 'pipe', 'pipe'] })) {
  const all = new Map();
  return {
    begin(words, after) {
      const id = randomBytes(8).toString('hex'), job = { id, state: 'running', began: performance.now(), progress: [], out: '', result: null };
      const child = job.child = start(words);
      child.stdout.on('data', d => { job.out += d; });
      child.stderr.on('data', d => { job.progress = [...job.progress, ...String(d).split('\n').filter(Boolean)].slice(-20); });
      const end = code => {
        job.seconds = (performance.now() - job.began) / 1000;
        if (job.state === 'running') {
          try { job.result = JSON.parse(job.out.trim().split('\n').at(-1)); } catch { job.result = null; }
          job.state = code === 0 && job.result?.ok ? 'done' : 'failed';
        }
        after?.(job);
      };
      child.on('error', e => { job.progress.push(e.message); end(1); });
      child.on('close', end);
      all.set(id, job);
      return job;
    },
    read(id, stop) {
      const job = all.get(id);
      if (!job) return null;
      if (stop && job.state === 'running') { job.state = 'stopped'; job.child.kill('SIGTERM'); }
      return { job: job.id, state: job.state, seconds: job.seconds ?? (performance.now() - job.began) / 1000, progress: job.progress, result: job.result };
    },
    close() { for (const job of all.values()) if (job.state === 'running') { job.state = 'stopped'; job.child.kill('SIGTERM'); } },
  };
}
