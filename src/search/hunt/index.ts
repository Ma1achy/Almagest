import { attempt, succeeded, type Result } from '../../core/result';
import { spawn } from '../../core/workers/spawn';
import { unusable, type Answer } from '../../session/agent-tools/answer';
import type { VerbAsk, VerbFault } from '../../session/plug/contract';
import { huntRequest, type Progress } from './request';
import type { FromSearch, ToSearch } from '../service';

type State = 'running' | 'stopped' | 'done';
type Report = Result<unknown, VerbFault>;
let last: Report | undefined;
let stop: (() => void) | undefined;

function report(progress: Progress, state: State) {
  const { checked, found, matches, seedsDone, seeds, rankedBy } = progress;
  const lines = [state + '  ' + checked + ' checked  ' + found + ' matched  ' + seedsDone + '/' + seeds + ' seeds  ' + rankedBy];
  for (const { seed, address, facts } of matches) {
    lines.push(seed + '  ' + address + '  ' + Object.entries(facts).map(([key, v]) =>
      key + ' ' + (typeof v === 'number' ? Number(v.toPrecision(5)) : v)).join('  '));
  }
  return succeeded({ ...progress, state, lines, summary: { state, checked, found, seedsDone, seeds } });
}

export async function hunt(ask: VerbAsk): Answer {
  const words = ask.args.join(' ').trim().toLowerCase();
  if (words === 'stop' || words === 'progress') {
    if (words === 'stop') stop?.();
    return last ?? unusable('Start a hunt in this visit first');
  }
  if (stop) return unusable('A hunt is running. Use hunt progress or hunt stop');
  const request = huntRequest(ask);
  if (!request.ok) return request;
  let progress: Progress = { checked: 0, found: 0, matches: [], seedsDone: 0, seeds: request.value.last - request.value.first + 1, rankedBy: '' };
  return new Promise<Report>(resolve => {
    const finish = (reply: Report) => {
      worker.terminate();
      last = reply;
      stop = undefined;
      resolve(reply);
    };
    const made = attempt(() => spawn('Hunt', () => new Worker(new URL('../find/match.worker.ts', import.meta.url), { type: 'module' }),
      why => finish(unusable('Search failed. ' + why))), why => ({ kind: 'start', say: String(why) } as const));
    if (!made.ok) return resolve(last = unusable('Could not start the search. ' + made.error.say));
    const worker = made.value;
    const send = (message: ToSearch) => {
      const sent = attempt(() => worker.postMessage(message), why => ({ kind: 'send', say: String(why) } as const));
      if (!sent.ok) finish(unusable('Could not send the search. ' + sent.error.say));
    };
    stop = () => finish(report(progress, 'stopped'));
    worker.onmessage = ({ data }: MessageEvent<FromSearch>) => {
      if (!data.hunt) return finish(unusable(data.error ?? 'The search worker returned no progress'));
      progress = data.hunt;
      if (data.done) return finish(report(progress, 'done'));
      last = report(progress, 'running');
      send({ do: 'hunt', id: 1 });
    };
    last = report(progress, 'running');
    send({ do: 'hunt', id: 1, request: request.value });
    if (ask.flags.background) resolve(last);
  });
}
