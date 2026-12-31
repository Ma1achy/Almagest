// source: V8 pointer compression, one cage of 4 GiB for the page and all its workers; the page dies when it is full, seen at 4.2 GB
export const CAGE_MB = 2 ** 32 / 1e6;
const MOST = 0.75, CLIMB = 1.25;

export const tableOf = ({ view, atS, takenMB, usedMB, buffersMB, widest, threads }) =>
  `${atS} s, ${view}: ${Math.round(takenMB)} MB taken, ${Math.round(usedMB)} in use, the widest of ${threads} threads ${Math.round(widest)}, ${Math.round(buffersMB)} MB of buffers beside them`;

/** Whether a flight over several places stayed under three quarters of the cage, and did not hold more after each of them. */
export function judge(rows, { ended = false } = {}) {
  const most = rows.reduce((a, b) => b.takenMB > a.takenMB ? b : a);
  const views = [...new Set(rows.map(({ view }) => view))].slice(1), left = views.map(view => rows.findLast(row => row.view === view).usedMB);
  if (ended) return { pass: false, says: `The page died at ${most.view} with ${Math.round(most.takenMB)} of ${Math.round(CAGE_MB)} MB taken` };
  if (most.takenMB > MOST * CAGE_MB) return { pass: false, says: `${Math.round(most.takenMB)} MB taken at ${most.view}, more than three quarters of the ${Math.round(CAGE_MB)} MB that the page and its workers share` };
  const climbs = left.length > 2 && left.every((held, i) => !i || held > left[i - 1]) && left.at(-1) > CLIMB * left[0];
  if (climbs) return { pass: false, says: `Each place leaves more behind: ${left.map(Math.round).join(', ')} MB` };
  return { pass: true, says: `At most ${Math.round(most.takenMB)} MB taken, at ${most.view}; left at the places ${left.map(Math.round).join(', ')} MB` };
}
