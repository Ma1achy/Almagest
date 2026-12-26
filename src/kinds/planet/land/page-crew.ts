import { GROUND_MAP } from '../../../engine/fields/near';
import { jobKey, type Jobs } from '../../../engine/jobs';
import { mapNote } from '../living/relief';
import { groundPages, type PageJob } from './page-job';
import type { Page } from './pack';
import type { PageMaker } from './page-maker';

interface Waiting {
  job: PageJob;
  done: Parameters<PageMaker['ask']>[1];
  fail: Parameters<PageMaker['ask']>[2];
  owner: PageMaker;
  errorPx: number;
}

export class PageCrew {
  private waiting = new Map<string, Waiting[]>();
  constructor(private readonly jobs: Jobs) {
    jobs.onDone(() => {
      for (const { key, made } of jobs.take<Page & { ms: number }>(groundPages, Infinity)) {
        const all = this.waiting.get(key);
        this.waiting.delete(key);
        if (all) for (const entry of all) entry.done(made, made.ms);
      }
      for (const [key, all] of this.waiting) if (jobs.hopeless(key)) {
        this.waiting.delete(key);
        for (const entry of all) entry.fail('Ground page failed');
      }
    });
  }

  async memory() {
    const held: Record<string, number> = {};
    const workers = await this.jobs.each(groundPages, 'buffers');
    workers?.forEach((counts, i) => {
      for (const [key, value] of Object.entries(counts)) held['worker ' + (i + 1) + ' ' + key] = value;
    });
    return held;
  }

  maker(): PageMaker {
    const owner: PageMaker = {
      ask: (job, done, fail, errorPx = 0) => {
        const key = jobKey(groundPages, 'page', job);
        if (this.jobs.hopeless(key)) { fail('Ground page failed'); return; }
        const note = mapNote(job.land, job.radiusM);
        if (note) this.jobs.know(GROUND_MAP, note.map, note);
        const all = this.waiting.get(key) ?? [];
        all.push({ job, done, fail, owner, errorPx });
        this.waiting.set(key, all);
      },
      stop: () => {
        for (const [key, all] of this.waiting) {
          const keep = all.filter(entry => entry.owner !== owner);
          if (keep.length) this.waiting.set(key, keep);
          else this.waiting.delete(key);
        }
      },
    };
    return owner;
  }

  begin() {
    for (const all of this.waiting.values()) for (const { job, errorPx } of all) this.jobs.ask(groundPages, 'page', job, errorPx);
    this.jobs.begin(groundPages);
  }
}
