import { describe, it, expect, vi } from 'vitest';
import { type CrewCall, AHEAD_MS, workerCrew, type CrewReply, READY } from '../../../../../src/engine/run/jobs/crew';
import { Jobs, jobKey, type JobSource, PERHAPS_PX, type Slice, type Crew } from '../../../../../src/engine/run/jobs/queue';
import { later, simulateDeadlines } from './turn';
import { template } from '../../../../../src/kinds/shared/template/world';
import type { AnyKind, Cell } from '../../../../../src/engine/run/things/kind';
import { type NearGround, cellMiddle, Placer, placing } from '../../../../../src/engine/run/things/place';
import { ItemIndex } from '../../../../../src/engine/run/things/items';

describe('short jobs behind long ones', () => {
  const told = new Set<CrewCall>();
  const short = { id: 'short', jobs: { patch: { estimateMs: 2, run: () => ({}) } } }, long = { id: 'long', jobs: { cell: { estimateMs: 15000, run: () => ({}) } } };
  const each = AHEAD_MS / short.jobs.patch.estimateMs;
  const crewed = (hands: number) => {
    const sent: CrewCall[][] = [], reply: ((id: number, ms: number) => void)[] = [];
    const crew = workerCrew(() => {
      const w = { onmessage: (_: unknown) => {}, terminate() {}, postMessage(m: CrewCall) { sent[at]!.push(m); } }, at = sent.push([]) - 1;
      reply.push((id, ms) => w.onmessage({ data: { id, made: {}, ms } }));
      return w;
    }, hands);
    return { jobs: new Jobs(crew), sent, reply, of: (source: string) => sent.map(l => l.filter(c => c.source === source).length) };
  };
  it('hands out as many as fill a slow frame of the page, the most wanted first', () => {
    const { jobs, sent, of } = crewed(2);
    for (let i = 0; i < 4 * each; i++) jobs.ask(short, 'patch', i, i + 1);
    jobs.begin(short);
    expect(of('short')).toEqual([each, each]);
    expect(sent.flat().map(c => c.data)).not.toContain(2 * each - 1); expect(sent.flat().map(c => c.data)).toContain(2 * each);
    jobs.stop();
  });
  it('leaves long work one hand while short pieces wait that the picture lacks more, and half of them otherwise', () => {
    const longHands = (longPx: number) => {
      const { jobs, of } = crewed(6);
      for (let i = 0; i < 40 * each; i++) jobs.ask(short, 'patch', i, 90);
      for (let i = 0; i < 12; i++) jobs.ask(long, 'cell', i, longPx);
      jobs.begin(short, long);
      const hands = of('long').filter(Boolean).length;
      jobs.stop();
      return hands;
    };
    expect(longHands(9)).toBe(1);
    expect(longHands(9e9)).toBe(3);
  });
  it('asks a full crew for room once for each kind of job, however many wait', () => {
    let asked = 0, sent = 0;
    const jobs = new Jobs({ size: 4, stop() {}, ahead: () => { asked++; return sent < 3; }, run: () => { sent++; return new Promise(() => {}); } });
    for (let i = 0; i < 500; i++) jobs.ask(short, 'patch', i, 9);
    jobs.begin(short);
    expect(sent).toBe(3);
    expect(asked).toBe(4);
    jobs.stop();
  });
  it('goes on handing them out where each takes longer than all that may lie ahead', async () => {
    const { jobs, sent, reply, of } = crewed(1), all = each + 8;
    for (let i = 0; i < all; i++) jobs.ask(short, 'patch', i, 9);
    jobs.begin(short);
    for (let round = 0; round < all; round++) for (const c of sent[0]!.filter(c => !told.has(c))) { told.add(c); reply[0]!(c.id, 40 * AHEAD_MS); await later(); }
    expect(of('short')).toEqual([all]);
    jobs.stop();
  });
  it('gives a hand as much work behind its own as whoever holds the queue was away for', async () => {
    const sheet = { id: 'sheet', jobs: { sheet: { estimateMs: 40, run: () => ({}) } } }, sent: CrewCall[] = [];
    let answer = (_: number, __: number) => {};
    const jobs = new Jobs(workerCrew(() => {
      const w = { onmessage: (_: unknown) => {}, terminate() {}, postMessage(m: CrewCall) { sent.push(m); } };
      answer = (id, awayMs) => w.onmessage({ data: { id, made: {}, ms: 40, atMs: performance.timeOrigin + performance.now() - 40 - awayMs } });
      return w;
    }, 1));
    for (let i = 0; i < 40; i++) jobs.ask(sheet, 'sheet', i, 9);
    jobs.begin(sheet);
    expect(sent.length).toBe(1);
    answer(sent[0]!.id, 0);
    await later();
    expect(sent.length, 'one that is heard at once has one at a time').toBe(2);
    answer(sent[1]!.id, 200);
    await later();
    expect(sent.length - 2, 'five of 40 ms lie before 200 ms are over, and one more after').toBeGreaterThanOrEqual(5);
    expect(sent.length - 2).toBeLessThanOrEqual(7);
    jobs.stop();
  });
  it('hands a worker that alone keeps a place its next short pieces, and one long piece at a time', async () => {
    const made = async (estimateMs: number) => {
      const { jobs, sent, of } = crewed(8), place = { id: 'place', jobs: { sheet: { estimateMs, alone: () => 'fire place', run: () => ({}) } } };
      for (let i = 0; i < 20; i++) jobs.ask(place, 'sheet', i, 9);
      jobs.begin(place);
      await later();
      const counts = of('place').filter(n => n > 0);
      expect(sent.length).toBeGreaterThan(0);
      jobs.stop();
      return counts;
    };
    expect(await made(12), 'on one hand, as many as half a slow frame holds').toEqual([5]);
    expect(await made(1000)).toEqual([1]);
  });
  it('lets the ground at the feet go before far galaxies where there is one worker alone', async () => {
    const { jobs, sent, reply } = crewed(1);
    for (let i = 0; i < 6; i++) jobs.ask(long, 'cell', i, 1);
    jobs.begin(long);
    for (let i = 0; i < 3; i++) jobs.ask(short, 'patch', i, 30);
    jobs.begin(short);
    for (let round = 0; round < 3; round++) { for (const c of sent[0]!.filter(c => !told.has(c))) { told.add(c); reply[0]!(c.id, 2); } await later(); }
    expect(sent[0]!.map(c => c.source).slice(0, 5)).toEqual(['long', 'short', 'short', 'short', 'long']);
    jobs.stop();
  });
  it('gives a long job its turn on one worker however many wanted short ones there are', async () => {
    const tile = { id: 'tile', jobs: { made: { estimateMs: 40, run: () => ({}) } } }, { jobs, sent, reply } = crewed(1);
    for (let i = 0; i < 3; i++) jobs.ask(tile, 'made', i, 1);
    jobs.begin(tile);
    for (let i = 0; i < 1000; i++) jobs.ask(short, 'patch', i, 30);
    jobs.begin(short);
    for (let round = 0; round < 60; round++) { for (const c of sent[0]!.filter(c => !told.has(c))) { told.add(c); reply[0]!(c.id, 2); } jobs.begin(); await later(); }
    expect(sent[0]!.filter(c => c.source === 'tile')).toHaveLength(3);
    expect(sent[0]!.map(c => c.source).lastIndexOf('tile')).toBeLessThan(500);
    jobs.stop();
  });
  it('hands out fewer where they take longer than their estimate', async () => {
    const { jobs, sent, reply, of } = crewed(1);
    for (let i = 0; i < each; i++) jobs.ask(short, 'patch', i, 9);
    jobs.begin(short);
    for (const { id } of [...sent[0]!]) reply[0]!(id, 10);
    await later();
    for (let i = each; i < 4 * each; i++) jobs.ask(short, 'patch', i, 9);
    jobs.begin(short);
    expect(of('short')[0]! - each).toBe(AHEAD_MS / 10);
    jobs.stop();
  });
  it('leaves no unsliced guesses queued and runs the same work on visible demand', () => {
    const { jobs, of } = crewed(4);
    for (let i = 0; i < 8; i++) jobs.ask(long, 'cell', i, PERHAPS_PX / 2);
    jobs.begin(long);
    expect(jobs.active).toBe(0);
    jobs.ask(long, 'cell', 1, 5);
    jobs.begin(long);
    expect(of('long')).toEqual([1]);
    jobs.stop();
  });
  it('leaves one maker to the long jobs that are due, however much ground waits that is wanted more', async () => {
    const { jobs, of, sent, reply } = crewed(4);
    for (let i = 0; i < 40 * each; i++) jobs.ask(short, 'patch', i, 9);
    jobs.begin(short);
    expect(of('short').every(n => n === each)).toBe(true);
    const sliced = { id: long.id, jobs: { cell: { ...long.jobs.cell, *steps() { yield; return {}; } } } };
    for (let i = 0; i < 8; i++) jobs.ask(sliced, 'cell', i, PERHAPS_PX / 2);
    jobs.begin(sliced);
    for (let round = 0; round < 3 * each; round++) {
      sent.forEach((calls, hand) => { const next = calls.find(c => c.source === 'short' && !told.has(c)); if (next) { told.add(next); reply[hand]!(next.id, 2); } });
      await later();
    }
    expect(of('long').sort()).toEqual([0, 0, 0, 1]);
    expect(of('short').filter(n => n > 3 * each)).toHaveLength(3);
    jobs.stop();
  });
  it('keeps one worker free of long jobs, and puts no short one behind them', () => {
    const { jobs, of, reply } = crewed(4);
    jobs.ask(short, 'patch', -1, 9);
    jobs.begin(short);
    reply[0]!(1, 2);
    for (let i = 0; i < 8; i++) jobs.ask(long, 'cell', i, 9);
    jobs.begin(long);
    for (let i = 0; i < 2 * each; i++) jobs.ask(short, 'patch', i, 1);
    jobs.begin(short);
    expect(of('long').sort()).toEqual([0, 1, 1, 1]);
    expect(of('short').sort()).toEqual([0, 0, 1, each].sort());
    jobs.stop();
  });
});

describe('workers', () => {
  const crewWith = () => {
    const made: { sent: CrewCall[]; gone: boolean; onmessage?: (e: { data: CrewReply }) => void; onerror?: (e: { message: string }) => void }[] = [],
      crew = workerCrew(
        () => {
          const w = { sent: [] as CrewCall[], gone: false, postMessage(m: CrewCall) { w.sent.push(m); }, terminate() { w.gone = true; } };
          made.push(w);
          return w;
        },
        2
      );
    return { crew, made };
  };
  it('hold two jobs each, and a lost one gives its second job to another', async () => {
    const { crew, made: w } = crewWith(), out: string[] = []; expect(crew.size).toBe(4);
    for (let i = 0; i < 4; i++) crew.run('s', 'j', i, 1).then(m => out.push(`${i} ${(m as { v: number }).v}`), (e: Error) => out.push(`${i} ${e.message}`));
    expect(w.map(x => x.sent.map(m => m.data))).toEqual([[0, 2], [1, 3]]);
    w[0]!.onerror!({ message: 'broken' });
    await later();
    expect(out).toEqual([]);
    expect(w[0]!.gone).toBe(true);
    expect(w[2]!.sent.map(m => m.data)).toEqual([0, 2]);
    for (const x of [w[1]!, w[2]!]) for (const m of x.sent) x.onmessage!({ data: { id: m.id, made: { v: 10 } } });
    await later();
    expect(out.sort()).toEqual(['0 10', '1 10', '2 10', '3 10']);
    crew.stop();
    expect(w.every(x => x.gone)).toBe(true);
  });
  it('are lost three times over one job, no more, and the job then says why', async () => {
    vi.useFakeTimers(); const deadline = simulateDeadlines();
    try {
      const { crew, made: w } = crewWith(), out: string[] = [];
      crew.run('s', 'j', 0, 1).then(() => out.push('made'), (e: Error) => out.push(e.message));
      for (let i = 1; i <= 3; i++) { expect(out).toEqual([]);
      expect(w).toHaveLength(i);
      w[i - 1]!.onmessage!({ data: READY as never });
      await vi.advanceTimersByTimeAsync(20001); }
      expect(out).toEqual(['no answer after 20000 ms']); expect(w).toHaveLength(3); crew.stop();
    } finally { deadline.mockRestore(); vi.unstubAllGlobals(); vi.useRealTimers(); }
  });
  it('have two minutes to load, which count for no job, and are all started when asked', async () => {
    vi.useFakeTimers(); const deadline = simulateDeadlines();
    try {
      const { crew, made: w } = crewWith(), out: string[] = [];
      crew.open!(); expect(w).toHaveLength(2);
      crew.run('s', 'j', 0, 1).then(() => out.push('made'), (e: Error) => out.push(e.message));
      await vi.advanceTimersByTimeAsync(60000); expect(w.some(x => x.gone)).toBe(false);
      w[0]!.onmessage!({ data: READY as never }); await vi.advanceTimersByTimeAsync(19000); expect(w[0]!.gone).toBe(false);
      w[0]!.onmessage!({ data: { id: w[0]!.sent[0]!.id, made: {} } }); await vi.advanceTimersByTimeAsync(1); expect(out).toEqual(['made']);
      await vi.advanceTimersByTimeAsync(41000); expect(w.map(x => x.gone)).toEqual([false, true]); crew.stop();
    } finally { deadline.mockRestore(); vi.unstubAllGlobals(); vi.useRealTimers(); }
  });
  it('are not lost because this thread stood still', async () => {
    vi.useFakeTimers(); const deadline = simulateDeadlines();
    try {
      const { crew, made: w } = crewWith(); void crew.run('s', 'j', 0, 1).catch(() => {}); w[0]!.onmessage!({ data: READY as never });
      const now = performance.now(), clock = vi.spyOn(performance, 'now').mockReturnValue(now + 30000);
      await vi.advanceTimersByTimeAsync(20001); expect(w[0]!.gone).toBe(false); clock.mockRestore(); crew.stop();
    } finally { deadline.mockRestore(); vi.unstubAllGlobals(); vi.useRealTimers(); }
  });
  it('begin a paused job anew when the one that held its half is lost', async () => {
    const { crew, made: w } = crewWith(), out: unknown[] = []; let slice: Slice | undefined;
    crew.run('s', 'j', 7, 1, undefined, undefined, undefined, s => { slice = s; }).then(m => out.push(m), (e: Error) => out.push(e.message));
    w[0]!.onmessage!({ data: { id: w[0]!.sent[0]!.id, paused: true } as never }); w[0]!.onerror!({ message: 'broken' }); await later();
    expect(out).toEqual([]); expect(slice!.ready()).toBe(true); slice!.resume();
    expect(w[1]!.sent.map(m => m.data)).toEqual([7]);
    w[1]!.onmessage!({ data: { id: w[1]!.sent[0]!.id, made: { v: 1 } } });
    await later();
    expect(out).toEqual([{ v: 1 }]);
    crew.stop();
  });
  it.each(['transferred', 'published'])('refuses to replay a lost slice that has %s data', async state => {
    const { crew, made: w } = crewWith();
    let slice: Slice | undefined;
    const buffer = new ArrayBuffer(8), out: unknown[] = [];
    const work = crew.run('s', 'j', buffer, 1, undefined, undefined, state === 'transferred' ? [buffer] : undefined,
      paused => { slice = paused; }).then(made => out.push(made), (error: Error) => out.push(error.message));
    if (state === 'transferred') structuredClone(buffer, { transfer: [buffer] });
    w[0]!.onmessage!({ data: { id: w[0]!.sent[0]!.id, paused: true, ...(state === 'published' ? { part: { count: 1 } } : {}) } as never });
    w[0]!.onerror!({ message: 'lost sliced work' });
    await later();
    const afterLoss = [...out];
    slice!.resume();
    const workers = w.length;
    crew.stop();
    await work;
    expect(afterLoss).toEqual(['lost sliced work']);
    expect(workers).toBe(1);
  });
  it('send all work of a maker too large for more than one worker to the same one', () => {
    const { crew, made: w } = crewWith(); for (let i = 0; i < 5; i++) void crew.run('s', 'j', i, 1, i % 2 ? undefined : 'large').catch(() => {});
    const of = (n: number) => w.findIndex(x => x.sent.some(m => m.data === n));
    expect(new Set([0, 2, 4].map(of)).size).toBe(1);
    expect(of(1)).not.toBe(of(0));
    crew.stop();
  });
});

// source: near-ground queue case in fceff68fa
describe('near ground before far', () => {
  const work = { id: 'w', jobs: { cell: { estimateMs: 100, run: () => ({}) } } };
  it.each([2, 3, 4])('leaves one of %i hands free of far work that cannot be broken off, and does all of it in the end', async hands => {
    const open: { data: string; done: () => void }[] = [],
      crew: Crew = { size: hands * 2, hands, stop() {}, run: (_s, _j, data) => new Promise(done => open.push({ data: String(data), done: () => done({}) })) },
      jobs = new Jobs(crew);
    for (let i = 0; i < 9; i++) jobs.ask(work, 'cell', `far ${i}`, 1, undefined, true);
    jobs.begin(work);
    expect(open).toHaveLength(hands - 1);
    for (let i = 0; i < 9; i++) jobs.ask(work, 'cell', `new far ${i}`, 1, undefined, true);
    jobs.ask(work, 'cell', 'near', 6);
    jobs.begin(work);
    expect(open.map(x => x.data)).toContain('near');
    expect(open).toHaveLength(hands);
    let done = 0;
    while (open.length) {
      expect(open.filter(x => x.data.includes('far')).length).toBeLessThan(hands);
      open.shift()!.done(); done++;
      await later(); await later();
    }
    expect(done).toBe(hands - 1 + 9 + 1);
    jobs.stop();
  });
  it('marks as far the cells beyond 60 m of a kind that cannot rest, and no others', () => {
    const asked: { id: string; awayM: number; late: boolean }[] = [], layers = [{ cellM: 5, reachM: 30 }, { cellM: 200, reachM: 3000 }];
    const whole = { ...template, id: 'whole', place: { layers, items: () => [] } } as AnyKind,
      resting = { ...template, id: 'resting', place: { layers, items: () => [], steps: () => [] } } as AnyKind;
    const g: NearGround = { body: 'a', frame: 'a/ground', radiusM: 6e6, gravity: 9.8, seed: 1, eyeM: [0, 0, 6e6 + 2] };
    const jobs = { take: () => [], hopeless: () => false, begin() {}, retain() {}, ask: (
      source: JobSource,
      job: string,
      a: { kind: string; cell: Cell },
      _p: number,
      _sector: number | undefined,
      late = false
    ) => {
      const { dir, reachM } = cellMiddle(a.cell, g.radiusM);
      asked.push({ id: a.kind, awayM: Math.hypot(dir[0] * g.radiusM, dir[1] * g.radiusM) - reachM, late });
      return jobKey(source, job, a);
    } };
    new Placer(new ItemIndex()).update([whole, resting], [g], () => ({}), () => jobs, placing([whole, resting]));
    const of = (id: string) => asked.filter(x => x.id === id);
    expect(of('resting').some(x => x.late)).toBe(false);
    expect(of('whole').filter(x => x.awayM > 80).every(x => x.late)).toBe(true);
    expect(of('whole').filter(x => x.awayM < 40).some(x => x.late)).toBe(false);
    expect(of('whole').filter(x => x.late).length).toBeGreaterThan(100);
  });
});
