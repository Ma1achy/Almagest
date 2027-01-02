// A clock of the twin's own. Every thread of the page is a lane; one piece of work runs at a time, and lasts on its lane as long as it took of the processor,
// so that a page with many workers shows the times it has on a Mac with a core for each of them, however busy this one is.

// Paging on a crowded machine is the system's time and no work of the page's.
const usedMs = () => process.cpuUsage().user / 1000;
const beat = () => new Promise(done => { setImmediate(done); });
// source: OURS, promises of one answer that wait for another settle within these turns
const QUIET_BEATS = 3;
const IDLE_MS = 5;

export function laneClock() {
  const due = [], done = [], free = new Map();
  let order = 0, atMs = 0, running, reading = 0;
  const now = () => running ? running.startMs + usedMs() - running.usedMs : atMs;

  function add(lane, run, { afterMs = 0, over, what } = {}) {
    const event = { lane, run, over, what, atMs: now() + afterMs, order: order++ };
    due.push(event);
    return event;
  }
  const startOf = event => Math.max(event.atMs, free.get(event.lane) ?? 0);

  async function step() {
    while (reading) await new Promise(done => { setTimeout(done, 1); });
    if (!due.length) { atMs += IDLE_MS; return false; }
    let first = due[0];
    for (const event of due) {
      const earlier = startOf(event) - startOf(first);
      if (earlier < 0 || earlier === 0 && event.order < first.order) first = event;
    }
    due.splice(due.indexOf(first), 1);
    const beganMs = startOf(first);
    let restMs = 0;
    const sinceMs = performance.now();
    running = { startMs: beganMs, usedMs: usedMs(), lane: first.lane };
    first.run();
    for (let still = 0; still < QUIET_BEATS || reading || first.over && !first.over();) {
      await beat();
      still = reading ? 0 : still + 1;
      if (still < QUIET_BEATS || !first.over || first.over()) continue;
      const own = due.filter(event => event.lane === first.lane).sort((a, b) => a.atMs - b.atMs || a.order - b.order)[0];
      if (!own) { await new Promise(done => { setTimeout(done, 1); }); continue; }
      due.splice(due.indexOf(own), 1);
      const idleMs = Math.max(0, own.atMs - now());
      running.startMs += idleMs;
      restMs += idleMs;
      own.run();
      still = 0;
    }
    atMs = Math.max(atMs, beganMs);
    done.push({ lane: first.lane, what: first.what, startMs: beganMs, ms: now() - beganMs - restMs, restMs, waitedMs: beganMs - first.atMs, wallMs: [sinceMs, performance.now()] });
    free.set(first.lane, now());
    running = undefined;
    return true;
  }

  return {
    now, add, step,
    get lane() { return running?.lane; },
    drop(event) { const at = due.indexOf(event); if (at >= 0) due.splice(at, 1); },
    /** The disk and the bundler take no time of the page's: the clock stands while they work. */
    async outside(work) {
      const since = usedMs();
      reading++;
      try { return await work(); }
      finally { reading--; if (running) running.usedMs += usedMs() - since; }
    },
    /** Every piece of work that ran: its thread, its name, when it began, how long it worked and rested, how long it had waited for its thread, and between which times of this Mac it ran. */
    done,
  };
}
