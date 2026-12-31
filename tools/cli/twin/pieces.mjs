// The work of the crew by pieces: what a worker does between a question, or its going on, and its next word, in processor time.
import { usedMs } from './processor.mjs';

export function pieceTimer(note) {
  if (!note) return undefined;
  const jobs = new Map(), since = new Map();
  let alone = true;
  return {
    begun({ id, source, job, data }) {
      if (id === undefined) return;
      if (job) jobs.set(id, { name: source + ' ' + job, data });
      alone = !since.size;
      since.set(id, usedMs());
    },
    ended({ id, paused, fetching }) {
      if (fetching !== undefined) return;
      const from = since.get(id), of = jobs.get(id);
      if (from === undefined || !of) return;
      since.delete(id);
      if (!paused) jobs.delete(id);
      note({ ...of, ms: usedMs() - from, last: !paused, alone: alone && !since.size });
    },
  };
}
