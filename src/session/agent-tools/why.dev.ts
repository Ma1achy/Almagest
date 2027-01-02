import { succeeded } from '../../core/result';
import type { Waiting } from '../inquiry/aside';
import type { VerbAsk } from '../plug/contract';
import { inquired, liveIn, type Answer } from './answer';

const SHOWN = 15;
type Job = Waiting['jobs'][number];
const round = (v: number) => v >= 100 ? Math.round(v) : Math.round(v * 100) / 100;

const told = ({ source, job, state, waitedMs, askedPx, askedBy, about }: Job) => ({
  job: `${source}/${job}`, state, waitedS: round(waitedMs / 1000), changesPx: round(askedPx), askedBy: askedBy.join() || 'the picture', about,
});

function grouped(jobs: readonly Job[]) {
  const groups = new Map<string, Job[]>();
  for (const job of jobs) {
    const name = `${job.source}/${job.job} ${job.state}`;
    groups.get(name)?.push(job) ?? groups.set(name, [job]);
  }
  return [...groups.values()].map(same => {
    const most = same.reduce((a, b) => b.askedPx > a.askedPx ? b : a);
    return { ...told(most), count: same.length, waitedS: round(Math.max(...same.map(j => j.waitedMs)) / 1000) };
  }).sort((a, b) => b.changesPx - a.changesPx);
}

// source: OURS, a job that has waited so long for a hand, while jobs that change less run, is not waiting for its turn
const STARVED_MS = 5000;

function starved(jobs: readonly Job[]) {
  const atWork = jobs.filter(j => j.state === 'at a worker');
  return jobs.find(j => !j.short && j.state === 'waiting for a hand' && j.waitedMs > STARVED_MS && atWork.length && atWork.every(a => a.short && a.askedPx < j.askedPx));
}

export async function whyLate(ask: VerbAsk): Answer {
  const live = liveIn(ask);
  if (!live.ok) return live;
  const asked = await inquired<Waiting>(live.value, { of: 'late' });
  if (!asked.ok) return asked;
  const { late, jobs, failing, overBudget, leftOut, globesWaiting, queue, faults } = asked.value;
  const refusal = live.value.refusal?.(), inPage = live.value.failure().split('\n').filter(Boolean);
  const all = ask.flags.all !== undefined;
  const states: Record<string, number> = {};
  for (const { state } of jobs) states[state] = (states[state] ?? 0) + 1;
  const sorted = [...jobs].sort((a, b) => b.askedPx - a.askedPx || b.waitedMs - a.waitedMs), passed = starved(sorted);
  const count = late.reduce((sum, row) => sum + row.count, 0);
  const queued = !count && !jobs.length && !failing.length ? 'Nothing is late in this picture and no job is under way' :
    `${count} late in the picture (${late.map(l => `${l.count} ${l.what}`).join(', ') || 'none'}); ${jobs.length} jobs (${Object.entries(states).map(([k, n]) => `${n} ${k}`).join(', ') || 'none'}); ${failing.length} keep failing`;
  const summary = refusal ? `The device refuses the frames (${refusal.frames} so far), so the picture stands still. ${queued}` : queued;
  return succeeded({
    summary, ...refusal && { refused: refusal.why }, standing: asked.value.standing,
    ...passed && { starved: `${passed.source}/${passed.job} has waited ${round(passed.waitedMs / 1000)} s for a whole worker and would change ${round(passed.askedPx)} px, while short jobs that change less keep every worker's queue full (Jobs.startShort, src/engine/run/jobs/queue.ts)` },
    jobs: all ? sorted.map(told) : grouped(sorted).slice(0, SHOWN),
    ...!all && jobs.length > 1 && { each: 'why-late --all' },
    ...failing.length && { failing: failing.slice(0, all ? failing.length : SHOWN) },
    ...leftOut && { leftOut: `${leftOut} things in the picture are left out: there are more than it can hold, and they do not come` },
    ...overBudget && { overBudget: `${overBudget} cells wanted but over the frame's budget: they stay coarse however long one waits` },
    ...globesWaiting && { globes: 'a globe map is not there yet' },
    ...count && !jobs.length && { note: 'No job in the frame worker\'s queue stands for this; some things load by another way, so this does not say why' },
    ...faults.length + inPage.length && { faults: [...new Set([...inPage, ...faults])].slice(0, 4) },
    queue,
  });
}
