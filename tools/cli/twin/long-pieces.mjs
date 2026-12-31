// node tools/cli/twin/long-pieces.mjs VIEW [SECONDS] : flies to a view and says, by job, the most processor time that a worker of the crew gave to one piece of work without a rest
import { parse } from '../../../src/ui/verbs.mjs';
import { settings } from '../session/driver.mjs';
import { bareTwin } from './page.mjs';

const [view, seconds = 300] = process.argv.slice(2), jobs = new Map();
function note({ name, ms, last, alone, data }) {
  const job = jobs.get(name) ?? { name, jobs: 0, pieces: 0, ms: 0, longestMs: 0 };
  job.jobs += Number(last);
  job.pieces++;
  job.ms += ms;
  // A piece that waited while another worker had the thread is counted with that worker's work: only what ran alone is judged.
  if (alone && ms > job.longestMs) Object.assign(job, { longestMs: ms, asked: JSON.stringify(data, (_, part) => typeof part === 'bigint' ? String(part) : part)?.slice(0, 160) });
  jobs.set(name, job);
}
const twin = await bareTwin({ size: '320x200', seed: '1', pieces: note }, settings.define);
for (let i = 0; i < 20; i++) await twin.turn();
let answer;
void twin.run(parse(['go', view, '--arrive'])).then(got => { answer = { late: got?.late }; }, error => { answer = { error: String(error).slice(0, 300) }; });
const until = performance.now() + 1000 * seconds;
while (performance.now() < until) await twin.turn();
const rows = [...jobs.values()].sort((a, b) => b.longestMs - a.longestMs).map(job => ({ ...job, ms: Math.round(job.ms), longestMs: Math.round(job.longestMs) }));
process.stdout.write(JSON.stringify({ view, answer, faults: twin.faults, jobs: rows }), () => process.exit(0));
