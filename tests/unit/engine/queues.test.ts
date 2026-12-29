// Choice, list, jobs, builds and placing (src/engine): the same picture whatever came first.
import { describe, expect, it, vi } from 'vitest';
import { childFrame, universeFrame } from '../../../src/core/frames';
import { Builds } from '../../../src/engine/builds';
import { choose, inPixels, inView, pick, wanted } from '../../../src/engine/choose';
import { ItemIndex, type Entry, type Seen } from '../../../src/engine/items';
import { Jobs, jobKey, PERHAPS_PX, madeBytes, type Crew, type Slice } from '../../../src/engine/jobs';
import { AHEAD_MS, READY, answer, workerCrew, type CrewCall, type CrewReply } from '../../../src/engine/crew';
import { cellKey, kind, type AnyKind, type Cell, type Item, type Made } from '../../../src/engine/kind';
import { groundOfCell } from '../../../src/engine/fields/near';
import { groundHeight, world } from '../../../src/kinds/planet/land/relief';
import { Placer, placing, cellMiddle, cellsRound, inCell, type NearGround } from '../../../src/engine/place';
import { greyBall, template } from '../../../src/kinds/template/index';

let state = 5;
const random = () => (state = (state * 48271) % 2147483647) / 2147483647;
const shuffled = <T>(a: readonly T[]) => [...a].map(x => [random(), x] as const).sort((x, y) => x[0] - y[0]).map(x => x[1]);
const cell = (i: number): Cell => ({ frame: 'g', level: 3, at: [0, i, 0] }), ball = (n: number, r = 1): Item<any> => ({ n, place: { frame: 'g', offset: [0, 0, 0], turn: [0, 0, 0, 1] }, data: greyBall(r) });
const view = { width: 1000, height: 800 }, at = (entry: Entry, p: [number, number, number]): Seen => ({ entry, at: p, axes: [[1, 0, 0], [0, 1, 0], [0, 0, 1]], own: [[1, 0, 0], [0, 1, 0], [0, 0, 1]], offset: [0, 0, 0], originM: Math.hypot(...p), distM: Math.max(0, Math.hypot(...p) - entry.reachM) });

describe('the list', () => {
  it('has the same order from any order of arrival', () => {
    const cells = Array.from({ length: 30 }, (_, i) => cell(i)), names = () => { const x = new ItemIndex(); for (const c of shuffled(cells)) x.put(c, template, shuffled([ball(0), ball(1), ball(2)])); return [...x.all()].map(e => e.key); };
    const a = names(); expect(a).toHaveLength(90); expect(names()).toEqual(a); expect(names()).toEqual(a);
  });
  it('refuses two things of one number, and one without a size', () => {
    expect(() => new ItemIndex().put(cell(0), template, [ball(1), ball(1)])).toThrow('numbered 1'); expect(() => new ItemIndex().put(cell(0), template, [ball(1, NaN)])).toThrow('no radius');
  });
  it('drops one kind of a cell or all', () => { const x = new ItemIndex(), other = { ...template, id: 'other' } as AnyKind; x.put(cell(0), template, [ball(0)]); x.put(cell(0), other, [ball(0)]); x.drop(cell(0), other); expect(x.size).toBe(1); x.drop(cell(0)); expect(x.size).toBe(0); });
});

describe('the choice', () => {
  it('is the coarsest level under a pixel, and never one that is not there', () => {
    const d = greyBall(1), want = (m: number) => wanted(template.levels, d, inPixels(m, 1000, 1));
    expect([want(1), want(12), want(200)]).toEqual([2, 1, 0]);
    expect(choose(template, d, inPixels(1, 1000, 1), () => false)).toEqual({ want: 2, draw: 0 }); expect(choose(template, d, inPixels(1, 1000, 1), l => l < 2)).toEqual({ want: 2, draw: 1 }); expect(choose(template, d, inPixels(0, 1000, 1), () => true).draw).toBe(2);
  });
  it('gives the same picture from any order, with the smallest in it left out over the cap', () => {
    const x = new ItemIndex(); x.put(cell(0), template, Array.from({ length: 300 }, (_, i) => ball(i, .5 + random())));
    const all = [...x.all()].map(e => at(e, [(random() - .5) * 200, (random() - .5) * 200, -random() * 300])), a = pick(all, view, 900, 50), b = pick(shuffled(all), view, 900, 50);
    expect(b.items.map(s => s.entry.key)).toEqual(a.items.map(s => s.entry.key)); expect(a.items).toHaveLength(50); expect(a.over).toBeGreaterThan(0); expect(a.over).toBe(pick(all, view, 900, 1e9).items.length - 50);
  });
  it('keeps the tree in front and the wood behind a meadow with more blades than there is room for', () => {
    const x = new ItemIndex(), wood = 5; x.put(cell(0), template, [ball(0, 6), ...Array.from({ length: wood }, (_, i) => ball(1 + i, 9)), ...Array.from({ length: 200 }, (_, i) => ball(10 + i, .05))]);
    const all = [...x.all()].map(e => at(e, e.item.n === 0 ? [2, 0, -14] : e.item.n <= wood ? [20 * (e.item.n - 3), 0, -140] : [random() - .5, -1, -2 - 6 * random()])), { items, over } = pick(all, view, 900, 60), seen = pick(all, view, 900, 1e9).items;
    expect(items).toHaveLength(60); expect(over).toBe(seen.length - 60); expect(over).toBeGreaterThan(100); for (let n = 0; n <= wood; n++) expect(items.some(s => s.entry.item.n === n), `${n}`).toBe(true);
    // What is left out looks no larger than anything that stays, and the nearest are still drawn first.
    const size = (s: (typeof all)[number]) => s.entry.reachM / s.originM, stays = new Set(items); expect(Math.max(...seen.filter(s => !stays.has(s)).map(size))).toBeLessThanOrEqual(Math.min(...items.map(size))); expect(items.every((s, i) => !i || items[i - 1]!.distM <= s.distM)).toBe(true);
  });
  it('leaves out only what cannot be in the picture', () => {
    const x = new ItemIndex(); x.put(cell(0), template, [ball(0, 2)]); const e = [...x.all()][0]!;
    for (let i = 0; i < 3000; i++) {
      const p: [number, number, number] = [(random() - .5) * 40, (random() - .5) * 40, (random() - .8) * 30], s = at(e, p); let any = false;
      for (let k = 0; k < 60 && !any; k++) { const z = 2 * random() - 1, a = 6.283 * random(), r = Math.sqrt(1 - z * z) * e.reachM, q = [p[0] + r * Math.cos(a), p[1] + r * Math.sin(a), p[2] + z * e.reachM]; any = q[2]! < 0 && Math.abs(q[0]! / q[2]!) * 900 < 500 && Math.abs(q[1]! / q[2]!) * 900 < 400; }
      if (any) expect(inView(s, view, 900)).toBe(true);
    }
    expect(inView(at(e, [0, 0, 50]), view, 900)).toBe(false);
  });
});

const later = () => new Promise(r => setTimeout(r, 1));
const made = (n: number): Made => ({ index: new Uint32Array(3), words: new Uint32Array(n) });
describe('the queue of jobs', () => {
  const crewOf = (size: number) => { const open: { key: string; yes: (m: Made) => void; no: (e: Error) => void }[] = [], crew: Crew = { size, stop: () => {}, run: (k, j, d) => new Promise((yes, no) => open.push({ key: `${k}|${j}|${JSON.stringify(d)}`, yes, no })) }; return { crew, open }; };
  it('begins the largest error first, forgets what is no longer wanted, and makes a thing once', async () => {
    const { crew, open } = crewOf(1), jobs = new Jobs(crew); jobs.ask(template, 'fine', 1, 5); jobs.ask(template, 'fine', 2, 9); jobs.ask(template, 'fine', 2, 1); jobs.begin(template);
    expect(open.map(o => o.key)).toEqual([jobKey(template, 'fine', 2)]); expect(jobs.idle(template)).toBe(false);
    // The next frame wants only what is under way: the other wish is gone before a worker is free.
    jobs.ask(template, 'fine', 2, 9); jobs.begin(template); open[0]!.yes(made(4)); await Promise.resolve(); await Promise.resolve(); jobs.ask(template, 'fine', 2, 9); jobs.begin(template); expect(open).toHaveLength(1); expect(jobs.take(template, 1).map(t => t.key)).toEqual([jobKey(template, 'fine', 2)]); expect(jobs.idle(template)).toBe(true);
  });
  it('hands over by name and by bytes, whoever was first', async () => {
    for (const size of [1, 4]) {
      const { crew, open } = crewOf(size), jobs = new Jobs(crew), got: string[] = [];
      for (let round = 0; round < 8; round++) { [1, 2, 3, 4].forEach(d => { if (!got.includes(jobKey(template, 'fine', d))) jobs.ask(template, 'fine', d, d); }); jobs.begin(template); for (const o of shuffled(open.splice(0))) o.yes(made(10)); await new Promise(r => setTimeout(r)); got.push(...jobs.take(template, size === 1 ? 1e9 : 60).map(t => t.key)); }
      expect([...got].sort()).toEqual([1, 2, 3, 4].map(d => jobKey(template, 'fine', d)));
    }
  });
  it('does not ask twice for what failed', async () => {
    const { crew, open } = crewOf(2), said: string[] = [], jobs = new Jobs(crew, t => said.push(t)), key = jobs.ask(template, 'fine', 1, 1); jobs.begin(template); open[0]!.no(new Error('x')); await new Promise(r => setTimeout(r));
    expect(jobs.hopeless(key)).toBe(true); expect(said[0]).toContain("'fine' for 'template'"); jobs.ask(template, 'fine', 1, 1); jobs.begin(template); expect(open).toHaveLength(1);
  });
  it('is answered on the other side, with a reason when it cannot be', () => {
    const run = answer([template]), r = run({ id: 7, source: 'template', job: 'fine', data: greyBall(1) }); expect(r.reply.id).toBe(7); expect('made' in r.reply && (r.reply.made as Made).index.length).toBe(15360); expect(r.move).toHaveLength(2);
    expect(run({ id: 8, source: 'none', job: 'fine', data: 0 }).reply).toHaveProperty('error');
  });
});

describe('one queue for several askers', () => {
  const ground = { id: 'ground', jobs: { page: { estimateMs: 5, run: () => ({}) } } }, page = (n: number) => ({ height: new Float32Array(n), share: new Uint8Array(4), steepest: 3 });
  it('hands each its own, counts and moves any typed arrays, and puts what is seen before what will be', async () => {
    const begun: string[] = [], yes: ((m: object) => void)[] = [], jobs = new Jobs({ size: 1, stop() {}, run: (s, j, d) => { begun.push(`${s} ${j} ${d}`); return new Promise(r => yes.push(r)); } });
    jobs.ask(ground, 'page', 1, .3); jobs.ask(ground, 'page', 2, .6); jobs.ask(template, 'fine', 3, 4); jobs.begin(ground, template); expect(begun).toEqual(['template fine 3']);
    // The next begins when one ends, not at the next frame.
    yes[0]!(made(2)); await later(); expect(begun).toEqual(['template fine 3', 'ground page 2']); yes[1]!(page(10)); await later(); expect(begun).toHaveLength(3);
    expect(jobs.take(ground, 1e9).map(d => madeBytes(d.made))).toEqual([44]); expect(jobs.take(ground, 1e9)).toEqual([]); expect(jobs.take(template, 1e9)).toHaveLength(1);
    expect(answer([{ id: 'ground', jobs: { page: { estimateMs: 1, run: page } } }])({ id: 1, source: 'ground', job: 'page', data: 3 }).move).toHaveLength(2);
  });
  it('keeps a quarter of the places for whoever else is waiting', () => {
    const begun: string[] = [], jobs = new Jobs({ size: 8, stop() {}, run: s => { begun.push(s); return new Promise(() => {}); } }); for (let i = 0; i < 20; i++) jobs.ask(ground, 'page', i, 100); jobs.ask(template, 'fine', 1, .1); jobs.ask(template, 'fine', 2, .1); jobs.begin(ground, template);
    expect(begun).toHaveLength(8); expect(begun.filter(x => x === 'template')).toHaveLength(2);
    const alone: string[] = [], one = new Jobs({ size: 8, stop() {}, run: s => { alone.push(s); return new Promise(() => {}); } }); for (let i = 0; i < 20; i++) one.ask(ground, 'page', i, 1); one.begin(ground); expect(alone).toHaveLength(8);
  });
  it('leaves the wishes of one alone when another asks anew', async () => {
    const begun: string[] = [], yes: ((m: object) => void)[] = [], jobs = new Jobs({ size: 1, stop() {}, run: (s, j, d) => { begun.push(`${s} ${j} ${d}`); return new Promise(r => yes.push(r)); } });
    jobs.ask(ground, 'page', 1, 9); jobs.ask(ground, 'page', 2, 1); jobs.begin(ground); jobs.ask(template, 'fine', 3, .5); jobs.begin(template); yes[0]!({}); await later(); yes[1]!({}); await later(); expect(begun).toEqual(['ground page 1', 'ground page 2', 'template fine 3']); expect(jobs.idle(template)).toBe(false); yes[2]!({}); await later(); jobs.take(template, 1); expect(jobs.idle(template)).toBe(true);
  });
});

it('work that failed is asked for again after a while, and is there once it comes off', async () => {
  vi.useFakeTimers();
  try {
    let broken = true, runs = 0;
    const source = { id: 's', jobs: { j: { estimateMs: 1, run: () => ({}) } } };
    const jobs = new Jobs({ size: 2, stop() {}, run: async () => { runs++; if (broken) throw Error('lost'); return { v: 1 }; } } as unknown as Crew, () => {});
    const ask = async () => { const key = jobs.ask(source, 'j', 1, 9); jobs.begin(source); await vi.advanceTimersByTimeAsync(1); return key; };
    const key = await ask(); expect(jobs.hopeless(key)).toBe(true); await ask(); expect(runs).toBe(1);
    await vi.advanceTimersByTimeAsync(1000); expect(jobs.hopeless(key)).toBe(false); await ask(); expect(runs).toBe(2); await vi.advanceTimersByTimeAsync(2000); await ask(); expect(runs).toBe(3); expect(jobs.faults).toHaveLength(1);
    broken = false; await vi.advanceTimersByTimeAsync(4000); await ask(); expect(runs).toBe(4); expect(jobs.faults).toEqual([]); jobs.stop();
  } finally { vi.useRealTimers(); }
});

describe('short jobs behind long ones', () => {
  const told = new Set<CrewCall>();
  const short = { id: 'short', jobs: { patch: { estimateMs: 2, run: () => ({}) } } }, long = { id: 'long', jobs: { cell: { estimateMs: 15000, run: () => ({}) } } };
  const each = AHEAD_MS / short.jobs.patch.estimateMs;
  const crewed = (hands: number) => {
    const sent: CrewCall[][] = [], reply: ((id: number, ms: number) => void)[] = [];
    const crew = workerCrew(() => {
      const w = { onmessage: (_: unknown) => {}, terminate() {}, postMessage(m: CrewCall) { sent[at]!.push(m); } }, at = sent.push([]) - 1;
      reply.push((id, ms) => w.onmessage({ data: { id, made: {}, ms } }));
      return w as unknown as Worker;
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
  it('goes on handing them out where each takes longer than all that may lie ahead', async () => {
    const { jobs, sent, reply, of } = crewed(1), all = each + 8;
    for (let i = 0; i < all; i++) jobs.ask(short, 'patch', i, 9);
    jobs.begin(short);
    for (let round = 0; round < all; round++) for (const c of sent[0]!.filter(c => !told.has(c))) { told.add(c); reply[0]!(c.id, 40 * AHEAD_MS); await later(); }
    expect(of('short')).toEqual([all]);
    jobs.stop();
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
  it('leaves makers empty for the long jobs that are due, however much ground waits', async () => {
    const { jobs, of, sent, reply } = crewed(4);
    for (let i = 0; i < 40 * each; i++) jobs.ask(short, 'patch', i, 9);
    jobs.begin(short);
    expect(of('short').every(n => n === each)).toBe(true);
    for (let i = 0; i < 8; i++) jobs.ask(long, 'cell', i, PERHAPS_PX / 2);
    jobs.begin(long);
    // The hands work off what lies with them; two are not filled again.
    for (let round = 0; round < 3 * each; round++) { sent.forEach((calls, hand) => { const next = calls.find(c => c.source === 'short' && !told.has(c)); if (next) { told.add(next); reply[hand]!(next.id, 2); } }); await later(); }
    expect(of('long').sort()).toEqual([0, 0, 1, 1]);
    expect(of('short').filter(n => n > 3 * each)).toHaveLength(2);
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
  const crewWith = () => { const made: { sent: CrewCall[]; gone: boolean; onmessage?: (e: { data: CrewReply }) => void; onerror?: (e: { message: string }) => void }[] = [], crew = workerCrew(() => { const w = { sent: [] as CrewCall[], gone: false, postMessage(m: CrewCall) { w.sent.push(m); }, terminate() { w.gone = true; } }; made.push(w as never); return w as unknown as Worker; }, 2); return { crew, made }; };
  it('hold two jobs each, and a lost one gives its second job to another', async () => {
    const { crew, made: w } = crewWith(), out: string[] = []; expect(crew.size).toBe(4);
    for (let i = 0; i < 4; i++) crew.run('s', 'j', i, 1).then(m => out.push(`${i} ${(m as { v: number }).v}`), (e: Error) => out.push(`${i} ${e.message}`));
    expect(w.map(x => x.sent.map(m => m.data))).toEqual([[0, 2], [1, 3]]); w[0]!.onerror!({ message: 'broken' }); await later(); expect(out).toEqual([]); expect(w[0]!.gone).toBe(true); expect(w[2]!.sent.map(m => m.data)).toEqual([0, 2]);
    for (const x of [w[1]!, w[2]!]) for (const m of x.sent) x.onmessage!({ data: { id: m.id, made: { v: 10 } } }); await later(); expect(out.sort()).toEqual(['0 10', '1 10', '2 10', '3 10']); crew.stop(); expect(w.every(x => x.gone)).toBe(true);
  });
  it('are lost three times over one job, no more, and the job then says why', async () => {
    vi.useFakeTimers();
    try {
      const { crew, made: w } = crewWith(), out: string[] = [];
      crew.run('s', 'j', 0, 1).then(() => out.push('made'), (e: Error) => out.push(e.message));
      for (let i = 1; i <= 3; i++) { expect(out).toEqual([]); expect(w).toHaveLength(i); w[i - 1]!.onmessage!({ data: READY as never }); await vi.advanceTimersByTimeAsync(20001); }
      expect(out).toEqual(['no answer after 20000 ms']); expect(w).toHaveLength(3); crew.stop();
    } finally { vi.useRealTimers(); }
  });
  it('have two minutes to load, which count for no job, and are all started when asked', async () => {
    vi.useFakeTimers();
    try {
      const { crew, made: w } = crewWith(), out: string[] = [];
      crew.open!(); expect(w).toHaveLength(2);
      crew.run('s', 'j', 0, 1).then(() => out.push('made'), (e: Error) => out.push(e.message));
      await vi.advanceTimersByTimeAsync(60000); expect(w.some(x => x.gone)).toBe(false);
      w[0]!.onmessage!({ data: READY as never }); await vi.advanceTimersByTimeAsync(19000); expect(w[0]!.gone).toBe(false);
      w[0]!.onmessage!({ data: { id: w[0]!.sent[0]!.id, made: {} } }); await vi.advanceTimersByTimeAsync(1); expect(out).toEqual(['made']);
      await vi.advanceTimersByTimeAsync(41000); expect(w.map(x => x.gone)).toEqual([false, true]); crew.stop();
    } finally { vi.useRealTimers(); }
  });
  it('are not lost because this thread stood still', async () => {
    vi.useFakeTimers();
    try {
      const { crew, made: w } = crewWith(); void crew.run('s', 'j', 0, 1).catch(() => {}); w[0]!.onmessage!({ data: READY as never });
      const now = performance.now(), clock = vi.spyOn(performance, 'now').mockReturnValue(now + 30000);
      await vi.advanceTimersByTimeAsync(20001); expect(w[0]!.gone).toBe(false); clock.mockRestore(); crew.stop();
    } finally { vi.useRealTimers(); }
  });
  it('begin a paused job anew when the one that held its half is lost', async () => {
    const { crew, made: w } = crewWith(), out: unknown[] = []; let slice: Slice | undefined;
    crew.run('s', 'j', 7, 1, undefined, undefined, undefined, s => { slice = s; }).then(m => out.push(m), (e: Error) => out.push(e.message));
    w[0]!.onmessage!({ data: { id: w[0]!.sent[0]!.id, paused: true } as never }); w[0]!.onerror!({ message: 'broken' }); await later();
    expect(out).toEqual([]); expect(slice!.ready()).toBe(true); slice!.resume();
    expect(w[1]!.sent.map(m => m.data)).toEqual([7]); w[1]!.onmessage!({ data: { id: w[1]!.sent[0]!.id, made: { v: 1 } } }); await later(); expect(out).toEqual([{ v: 1 }]); crew.stop();
  });
  it('send all work of a maker too large for more than one worker to the same one', () => {
    const { crew, made: w } = crewWith(); for (let i = 0; i < 5; i++) void crew.run('s', 'j', i, 1, i % 2 ? undefined : 'large').catch(() => {});
    const of = (n: number) => w.findIndex(x => x.sent.some(m => m.data === n)); expect(new Set([0, 2, 4].map(of)).size).toBe(1); expect(of(1)).not.toBe(of(0)); crew.stop();
  });
});

/** A far cell of an old place can take a minute and has no place to rest: near ground never waits behind all of them. After exp/near-first (fceff68fa). */
describe('near ground before far', () => {
  const work = { id: 'w', jobs: { cell: { estimateMs: 100, run: () => ({}) } } };
  it.each([2, 3, 4])('leaves one of %i hands free of far work that cannot be broken off, and does all of it in the end', async hands => {
    const open: { data: string; done: () => void }[] = [], crew: Crew = { size: hands * 2, hands, stop() {}, run: (_s, _j, data) => new Promise(done => open.push({ data: String(data), done: () => done({}) })) }, jobs = new Jobs(crew);
    for (let i = 0; i < 9; i++) jobs.ask(work, 'cell', `far ${i}`, 1, undefined, true);
    jobs.begin(work);
    expect(open).toHaveLength(hands - 1);
    // The eye goes to a new place: what is under way goes on, and the near ground there is begun at once.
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
    const whole = { ...template, id: 'whole', place: { layers, items: () => [] } } as AnyKind, resting = { ...template, id: 'resting', place: { layers, items: () => [], steps: () => [] } } as AnyKind;
    const g: NearGround = { body: 'a', frame: 'a/ground', radiusM: 6e6, gravity: 9.8, seed: 1, eyeM: [0, 0, 6e6 + 2] };
    const jobs = { take: () => [], hopeless: () => false, begin() {}, retain() {}, ask: (_s: unknown, _j: string, a: { kind: string; cell: Cell }, _p: number, _sector: number | undefined, late: boolean) => {
      const { dir, reachM } = cellMiddle(a.cell, g.radiusM);
      asked.push({ id: a.kind, awayM: Math.hypot(dir[0] * g.radiusM, dir[1] * g.radiusM) - reachM, late });
    } };
    new Placer(new ItemIndex()).update([whole, resting], [g], () => ({}), () => jobs as unknown as Jobs, placing([whole, resting]));
    const of = (id: string) => asked.filter(x => x.id === id);
    expect(of('resting').some(x => x.late)).toBe(false);
    expect(of('whole').filter(x => x.awayM > 80).every(x => x.late)).toBe(true);
    expect(of('whole').filter(x => x.awayM < 40).some(x => x.late)).toBe(false);
    expect(of('whole').filter(x => x.late).length).toBeGreaterThan(100);
  });
});

describe('the queue of builds', () => {
  it('spends its time on the largest error, one at least, and refuses a long one', () => {
    const ran: number[] = [], said: string[] = [], k = kind({ ...template, builds: { b: { estimateMs: (r: any) => r.ms, encode: (_: GPUCommandEncoder, r: any) => { ran.push(r.ms); } } } } as any) as AnyKind, b = new Builds(t => said.push(t));
    const ask = () => [10, 20, 30].map((ms, i) => b.ask(k, 'b', { ms }, i)); let keys = ask(); b.ask(k, 'b', { ms: 500 }, 99);
    b.run(null!, 5); expect(ran).toEqual([30]); expect(said[0]).toContain('500 ms'); expect(keys.map(x => b.ready(x))).toEqual([false, false, true]); keys = ask(); b.run(null!, 100); expect(ran).toEqual([30, 20, 10]); b.forget(); expect(b.ready(keys[0]!)).toBe(false);
  });
});

describe('placing', () => {
  const R = 6e6, ground = (dir: [number, number, number], h = 2): NearGround => { const l = Math.hypot(...dir); return { body: 'a', frame: 'a/ground', radiusM: R, gravity: 9.8, seed: 1, eyeM: dir.map(x => x / l * (R + h)) as [number, number, number] }; };
  it('finds every cell near the eye, over edges and corners of the cube too', () => {
    for (const dir of [[0, 0, 1], [1, 1, 0.00001], [1, 1, 1], [.3, -.8, .5]] as [number, number, number][]) {
      const g = ground(dir), cells = cellsRound(g, 200, 1500), names = new Set(cells.map(cellKey)), level = cells[0]!.level, n = 2 ** level; expect(names.size).toBe(cells.length); /* At a corner a cell has a fifth of the area of one in the middle: some 1200 fit. */ expect(cells.length).toBeLessThan(1500);
      for (let i = 0; i < 400; i++) {
        const p = g.eyeM.map(x => x + (random() - .5) * 1700) as [number, number, number], m = p.map(Math.abs), a = m.indexOf(Math.max(...m)), face = 2 * a + Number(p[a]! < 0), u = p[(a + 1) % 3]! / m[a]!, v = p[(a + 2) % 3]! / m[a]!;
        expect(names.has(cellKey({ frame: g.frame, level, at: [face, Math.floor((u + 1) / 2 * n), Math.floor((v + 1) / 2 * n)] }))).toBe(true);
      }
    }
    expect(cellsRound(ground([0, 0, 1], 5000), 200, 1500)).toEqual([]);
  });
  it('counts the eye\'s height from the ground under it, however high that lies', () => {
    const low = ground([0, 0, 1], 1.6), high = { ...ground([0, 0, 1], 226.6), highM: 225 }; expect(cellsRound(low, 4, 9).length).toBeGreaterThan(4); expect(cellsRound(high, 4, 9).map(cellKey)).toEqual(cellsRound(low, 4, 9).map(cellKey)); expect(cellsRound({ ...high, highM: 0 }, 4, 9)).toEqual([]);
  });
  it('keeps what is placed in a cell inside it', () => { const c = cellsRound(ground([1, 1, 1]), 200, 500)[0]!, m = cellMiddle(c, R); for (let i = 0; i < 50; i++) expect(Math.hypot(...inCell(c, random(), random()).map((x, k) => (x - m.dir[k]!) * R))).toBeLessThanOrEqual(m.reachM * 1.000001); });
  const placer = (kinds: AnyKind[], reverse = false) => {
    const work = answer([placing(kinds)]), x = new ItemIndex(), p = new Placer(x), wait: (() => void)[] = [], jobs = new Jobs({ size: 3, stop() {}, run: (source, job, data) => new Promise((yes, no) => { wait.push(() => { const { reply } = work({ id: 1, source, job, data: structuredClone(data) }); if ('made' in reply) yes(reply.made); else no(new Error(reply.error)); }); }) }, () => { said++; });
    let said = 0;
    return { x, said: () => said, go: async (g: NearGround, frames: number) => { for (let i = 0; i < frames; i++) { p.update(kinds, [g], () => ({}), () => jobs, placing(kinds)); if (p.idle) return true; for (const f of reverse ? wait.splice(0).reverse() : wait.splice(0)) f(); await later(); } return p.idle; }, held: () => JSON.stringify([...x.all()].map(e => [e.key, e.item])) };
  };
  it('holds the same things by whichever way the eye came', async () => {
    const k = kind({ ...template, place: { layers: [{ cellM: 200, reachM: 500 }, { cellM: 200, reachM: 900 }], *items(ctx: any, c: Cell) { const n = Math.floor(ctx.chance(0, 0) * 4); for (let i = 0; i < n; i++) { const dir = inCell(c, ctx.chance(i, 1), ctx.chance(i, 2)), h = ctx.fields.at('land.height', { body: 'a', dir, radiusM: R }); yield { n: i, place: { frame: c.frame, offset: dir.map(x => x * (R + h)) as any, turn: [0, 0, 0, 1] as const }, data: greyBall(.1 + ctx.chance(i, 3) + c.layer!) }; } } } } as any) as AnyKind;
    const end = { ...ground([.3, -.8, .5]), land: { seed: 4, gravity: 3.71, oldestGyr: 3.85 } }, near = (s: number) => ({ ...end, eyeM: end.eyeM.map((x, i) => x + (i === 0 ? s : 0)) as [number, number, number] });
    const a = placer([k]); expect(await a.go(end, 500)).toBe(true); expect(a.x.size).toBeGreaterThan(40); expect([...a.x.all()].some(e => e.cell.layer === 1)).toBe(true);
    expect([...a.x.all()].every(e => e.groundSeed === end.seed)).toBe(true);
    const b = placer([k], true); await b.go(near(-900), 3); await b.go(near(-100), 500); await b.go(end, 500); expect(b.held()).toBe(a.held());
  });
  it('goes on when a kind fails, and leaves its cells open', async () => { const k = kind({ ...template, place: { layers: [{ cellM: 200, reachM: 300 }], items: () => { throw new Error('no'); } } } as any) as AnyKind, a = placer([k]); expect(await a.go(ground([0, 0, 1]), 100)).toBe(false); expect(a.said()).toBeGreaterThan(0); expect(a.x.size).toBe(0); });
  it('reads the ground of a cell from a sheet as it is place by place', () => {
    const land = { seed: 4, gravity: 3.71, oldestGyr: 3.85 }, R = 3.3895e6, c = cellsRound({ ...ground([.3, -.8, .5]), radiusM: R, eyeM: [.303 * R, -.808 * R, .505 * R] }, 200, 5e4)[0]!, one = groundHeight(world(land, R), c.level), sheet = groundOfCell(land, R, c);
    for (let i = 0; i < 30; i++) { const d = inCell(c, random(), random()); expect(sheet.height(d)).toBeCloseTo(one([...d]), 6); expect(sheet.broken(d)).toBeGreaterThanOrEqual(0); }
  });
});

it('a frame of cells is no place for a thing', () => { const u = universeFrame(); expect(childFrame(u, { id: 's', kind: 'system', unitPc: 1 }).cellSize).toBe(0); expect(u.cellSize).toBeGreaterThan(0); });
