import { spawn } from '../../../core/spawn';
import { mapNote } from '../living/relief';
import type { Page } from './page';
import type { Patch } from './patch';
import type { PageJob } from './worker';

/** Makes a page away from the frame and says so when it is done. `errorPx`: how much the picture lacks without it. What is asked for in one frame is made in that order where a crew makes it (page-crew.ts). */
export interface PageMaker<P = Page> { ask(job: PageJob, done: (page: P, ms: number) => void, failed: (why: string) => void, errorPx?: number): void; stop(): void }
export function workerMaker(): PageMaker;
export function workerMaker(side: number): PageMaker<Patch>;
export function workerMaker<P extends Page | Patch>(side?: number): PageMaker<P> {
  const waits = new Map<number, { done: (page: P, ms: number) => void; failed: (why: string) => void }>();
  let last = 0, worker: Worker | undefined, told: string[] = [];
  // One that is gone gives back all it was asked for; the next asking starts another.
  const lose = (why: string) => { worker?.terminate(); worker = undefined; told = []; const all = [...waits.values()]; waits.clear(); for (const w of all) w.failed(why); };
  const start = () => {
    const w = spawn('ground', () => new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' }), lose);
    w.onmessage = ({ data }: MessageEvent<{ id: number; page: P; ms: number } | { id: number; error: string }>) => {
      const wait = waits.get(data.id); waits.delete(data.id);
      if ('error' in data) wait?.failed(data.error); else wait?.done(data.page, data.ms);
    };
    return w;
  };
  return { ask: (job, done, failed) => { waits.set(++last, { done, failed }); try {
    const w = worker ??= start(), note = mapNote(job.land, job.radiusM);
    // A living planet's map was made once, by its own worker. One of ground keeps the last two, as here.
    if (note && note.map !== told.at(-1)) { if (!told.includes(note.map)) w.postMessage(note); told = [...told.filter(x => x !== note.map), note.map].slice(-2); }
    w.postMessage({ id: last, job, side });
  } catch (e) { lose(String(e)); } }, stop: () => worker?.terminate() };
}
