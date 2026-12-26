import type { JobSource } from '../../../engine/jobs';
import { ownerBytes } from '../../../engine/owner-bytes';
import { heldGlobes } from '../living/relief';
import { makePage } from './page';
import { samplePatch } from './patch';
import { world, type Land, type World } from './relief';

export interface PageJob { land: Land; radiusM: number; face: number; level: number; i: number; j: number }

const worlds = new Map<string, World>();
function worldOf(job: PageJob) {
  const key = JSON.stringify([job.land, job.radiusM]);
  const ground = worlds.get(key) ?? world(job.land, job.radiusM);
  worlds.delete(key);
  worlds.set(key, ground);
  // source: land/worker.ts, recent worlds held for a planet and its moons
  if (worlds.size > 4) worlds.delete(worlds.keys().next().value!);
  return ground;
}
function timed<T extends object>(make: () => T) {
  const start = performance.now(), made = make();
  return { ...made, ms: performance.now() - start };
}
export const makeGroundPage = (job: PageJob) => {
  const ground = worldOf(job);
  return timed(() => makePage(ground, job.face, job.level, job.i, job.j));
};
export const makeGroundPatch = (job: PageJob, side: number) => {
  const ground = worldOf(job);
  return timed(() => samplePatch(ground, job, side));
};

export const groundPages: JobSource = {
  id: 'ground pages',
  // source: engine/crew.ts uses its default deadline until a maker has a time estimate
  jobs: {
    page: { estimateMs: 0, run: makeGroundPage },
    buffers: { estimateMs: 0, run: () => ownerBytes({ maps: heldGlobes(), worlds }) },
  },
};
