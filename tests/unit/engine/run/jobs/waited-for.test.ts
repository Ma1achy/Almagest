import { expect, it } from 'vitest';
import { READY, workerCrew, type CrewCall, type CrewPort } from '../../../../../src/engine/run/jobs/crew';
import { urgency, type Reason } from '../../../../../src/engine/run/jobs/priority';
import { Jobs } from '../../../../../src/engine/run/jobs/queue';

const LONG_MS = 400, SHORT_MS = 2;
const source = { id: 'work', jobs: { long: { estimateMs: LONG_MS, run: () => ({}) }, short: { estimateMs: SHORT_MS, run: () => ({}) } } };

it.each([1, 2])('does every job that somebody waits for, whatever it is for, with %i hands', async hands => {
  let made = 0;
  const crew = workerCrew(() => {
    const port: CrewPort = { terminate() {}, postMessage(message) {
      if ('job' in message) setTimeout(() => { port.onmessage?.({ data: { id: (message as CrewCall).id, made: {} } } as MessageEvent); }, 0);
    } };
    made++;
    setTimeout(() => { port.onmessage?.({ data: READY } as MessageEvent); }, 0);
    return port;
  }, hands);
  const jobs = new Jobs(crew), waits = new Set<string>();
  const asked = (Object.keys(urgency) as Reason[]).flatMap(reason => (['long', 'short'] as const).map(job => {
    const name = `${reason} ${job}`;
    waits.add(name);
    return jobs.request(source, job, { name }, reason).then(() => waits.delete(name));
  }));
  // source: OURS, two turns for each piece of work, and as many again for the hands to begin
  for (let turn = 0; turn < 4 * asked.length && waits.size; turn++) await new Promise(done => { setTimeout(done, 0); });
  expect([...waits]).toEqual([]);
  expect(made).toBeLessThanOrEqual(hands);
  jobs.stop();
});
