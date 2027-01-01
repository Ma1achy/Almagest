import { workerFaults } from '../../../../../src/core/workers/spawn';
import { expect, it, vi } from 'vitest';
import { Shelf, type Note, type Room } from '../../../../../src/engine/run/memory/shelf';
import { Jobs, type Crew } from '../../../../../src/engine/run/jobs/queue';

const slow = () => { let ms = 0; return () => ms += 30; };
const made = (n: number, kb = 1) => ({ words: new Uint32Array(256 * kb).fill(n) });
function room(limit = Infinity) {
  const all = new Map<string, { note: Note; made: object }>(), r: Room & { all: typeof all; puts: number } = { all, puts: 0,
    get: async n => all.get(n)?.made, touch: async (name, used) => { const x = all.get(name); if (x) x.note = { ...x.note, used }; }, drop: async names => { for (const n of names) all.delete(n); }, notes: async () => [...all.values()].map(x => x.note),
    put: async (note, m) => { r.puts++; if ([...all.values()].reduce((a, x) => a + x.note.bytes, note.bytes) > limit) throw new DOMException('full', 'QuotaExceededError'); all.set(note.name, { note, made: m }); } };
  return r;
}
it('makes a thing once, and has it at the next visit', async () => {
  const r = room(); let n = 0; const make = async () => made(++n);
  const a = new Shelf(r), first = await a.through('x', make) as { words: Uint32Array }; first.words.fill(99); await a.settled();
  expect(((await new Shelf(r).through('x', make)) as typeof first).words[0]).toBe(1); expect(n).toBe(1);
});
it('keeps to its limit: what was wanted longest ago goes', async () => {
  const r = room(); let t = 0; const s = new Shelf(r, 8 * 1024, () => ++t);
  for (const n of ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h']) { await s.through(n, async () => made(1)); await s.settled(); }
  await s.through('a', async () => { throw new Error('it is there'); }); await s.settled(); await s.through('i', async () => made(1)); await s.settled();
  expect([...r.all.keys()].sort()).toEqual(['a', 'c', 'd', 'e', 'f', 'g', 'h', 'i']);
  await s.through('big', async () => made(1, 3)); await s.settled(); expect(r.all.has('big')).toBe(false);
});
it('gives what hangs on the view a small share, in which it pushes out only its own kind', async () => {
  const r = room(); let t = 0; const s = new Shelf(r, 128 * 1024, () => ++t), views = Array.from({ length: 40 }, (_, i) => 'view' + i);
  for (let i = 0; i < 120; i++) { s.give('land' + i, made(1)); await s.settled(); }
  for (const name of views) { s.give(name, made(1), { ofView: true }); await s.settled(); }
  expect([...r.all.keys()].filter(name => name.startsWith('land'))).toHaveLength(120);
  const left = views.filter(name => r.all.has(name));
  expect(left.length).toBeLessThanOrEqual(8);
  expect(left).toEqual(views.slice(-left.length));
  for (let i = 120; i < 140; i++) { s.give('land' + i, made(1)); await s.settled(); }
  expect(views.filter(name => r.all.has(name))).toEqual(left);
});
it('leaves nothing behind for a thing that another page has dropped', async () => {
  const r = room(), s = new Shelf(r); await s.through('a', async () => made(1)); await s.settled();
  const read = r.get; r.get = async n => { const x = await read(n); r.all.delete(n); return x; };
  await s.through('a', async () => { throw new Error('it is there'); }); await s.settled(); expect(await r.notes()).toEqual([]);
});
it('makes room when the browser gives less, and goes on without a store that fails', async () => {
  const r = room(4 * 1024), s = new Shelf(r); for (const n of ['a', 'b', 'c', 'd', 'e']) { await s.through(n, async () => made(1)); await s.settled(); } expect(r.all.has('e')).toBe(true); expect(r.all.size).toBeLessThan(5);
  expect(workerFaults.join()).toContain('Storage is full');
  const none = new Shelf({ ...room(), get: async () => { throw new Error('refused'); } }); let n = 0; for (let i = 0; i < 3; i++) await none.through('x', async () => made(++n)); expect(n).toBe(3);
  expect(workerFaults.join()).toContain('Saved work cannot be read');
});
it('waits for a delayed read and stops asking only after a real failure', async () => {
  let refuse!: (error: Error) => void;
  const get = vi.fn(() => new Promise<object>((_, no) => { refuse = no; })), slow = new Shelf({ ...room(), get });
  const make = vi.fn(async () => made(5));
  vi.useFakeTimers();
  try {
    const result = slow.through('x', make);
    await vi.advanceTimersByTimeAsync(1500);
    expect(make).not.toHaveBeenCalled();
    expect(vi.getTimerCount()).toBe(0);
    refuse(Error('closed'));
    expect(await result).toEqual(made(5));
    for (let i = 0; i < 3; i++) expect(await slow.through('x', make)).toEqual(made(5));
    expect(get).toHaveBeenCalledTimes(1);
  } finally { vi.useRealTimers(); }
});
it('preserves earlier work on a write refusal other than a full store', async () => {
  const r = room();
  await r.put({ name: 'earlier', bytes: 1024, used: 100 }, made(1));
  const put = vi.fn(async () => { throw Error('read only'); });
  const shelf = new Shelf({ ...r, put });
  shelf.give('new', made(2));
  await shelf.settled();
  expect(put).toHaveBeenCalledOnce();
  expect(r.all.has('earlier')).toBe(true);
  expect(workerFaults.join()).toContain('Finished work cannot be kept');
});
it('continues the order of use across visits without a wall clock', async () => {
  const r = room();
  await r.put({ name: 'old', bytes: 1024, used: 100 }, made(1));
  const shelf = new Shelf(r);
  shelf.give('new', made(2));
  await shelf.settled();
  expect(r.all.get('new')!.note.used).toBeGreaterThan(100);
});
it('hands back finished work that cannot be copied', async () => {
  const odd = { words: new Uint32Array(1), f: () => 0 }; expect(await new Shelf(room()).through('x', async () => odd)).toBe(odd);
  expect(workerFaults.join()).toContain('could not be copied');
});
it('is asked by jobs that say so, under the version of their maker', async () => {
  const r = room(), ran: string[] = [], crew: Crew = { size: 2, run: async (_, job) => { ran.push(job); return made(1); }, stop() {} }, source = { id: 'k', jobs: { long: { estimateMs: 90, run: () => made(1), keep: 'v1' }, short: { estimateMs: 1, run: () => made(1), keep: 'v1' } } };
  const visit = async () => { const s = new Shelf(r), j = new Jobs(crew, () => {}, s, undefined, slow()); j.ask(source, 'long', { a: 1 }, 2); j.ask(source, 'short', { a: 1 }, 1); j.begin(source); while (!j.idle(source)) { j.take(source, 1e9); await new Promise(x => setTimeout(x)); } await s.settled(); };
  await visit(); await visit(); expect(ran.sort()).toEqual(['long', 'short', 'short']); expect([...r.all.keys()]).toEqual(['|v1|k|long|{"a":1}']);
});

it('reads the saved copy when asked again while that name is being written', async () => {
  const shelf = new Shelf(room());
  const original = made(1);
  shelf.give('tile', original);
  original.words.fill(5);
  const next = await shelf.through('tile', async () => { throw Error('made the same tile twice'); });
  expect(next).toEqual(made(1));
});

it('shares a page store with separate frame queues, kept over builds until the laws of its source change', async () => {
  const { shareShelf, shelfAt } = await import('../../../../../src/engine/run/memory/port');
  const store = new Shelf(room()), run = vi.fn(async () => made(7));
  const source = { id: 'land', jobs: { globe: { estimateMs: 1000, keep: 'map' } } };
  for (const land of ['first', 'first', 'next']) {
    vi.stubGlobal('__ALMAGEST_LAWS__', { land, sea: 'another' });
    const { port1, port2 } = new MessageChannel();
    shareShelf(port1, store);
    const jobs = new Jobs({ size: 2, stop() {}, run }, undefined, shelfAt(port2), undefined, slow());
    try {
      const result = await jobs.request<ReturnType<typeof made>>(source, 'globe', { seed: 42 }, 'screen');
      const data = made(7);
      expect(result).toEqual(data);
      result.words.fill(3);
      await new Promise(done => { setTimeout(done, 20); });
      await store.settled();
    } finally {
      jobs.stop();
      port1.close();
      port2.close();
    }
  }
  expect(run).toHaveBeenCalledTimes(2);
});

it('reads the latest use from both tabs while holding the write lock', async () => {
  const storage = room();
  const a = new Shelf(storage), b = new Shelf(storage);
  const lock = vi.fn((write: () => Promise<void>) => write());
  a.exclusive = b.exclusive = lock;
  for (const [key, shelf] of [['a', a], ['b', b], ['c', a]] as const) {
    shelf.give(key, made(1));
    await shelf.settled();
  }
  expect(lock).toHaveBeenCalledTimes(3);
  expect((await storage.notes()).map(note => note.used)).toEqual([1, 2, 3]);
});

it('retains a costly old result on disk over a cheap new one of the same size', async () => {
  const storage = room();
  const shelf = new Shelf(storage, 4096);
  for (const [name, ms] of [['globe', 1000], ['a', 20], ['b', 20], ['c', 20], ['d', 1]] as const) {
    shelf.give(name, made(7), { ms });
    await shelf.settled();
  }
  expect([...storage.all.keys()]).toEqual(['globe', 'a', 'b', 'c']);
});

it('uses the same estimate for a plain record on disk and in the queue', async () => {
  const r = room(), shelf = new Shelf(r);
  const record = { seed: 1, bodies: [{ radiusM: 100 }] };
  shelf.give('place', record);
  await shelf.settled();
  expect(r.all.get('place')?.note.bytes).toBe(JSON.stringify(record).length * 2);
});

it('evicts by worth over a real room for two tabs, and answers a full disk by its name', async () => {
  const told: string[] = [], r = room(3 * 1024), shelf = new Shelf(r);
  shelf.onFault = fault => { told.push(fault.kind); };
  for (const [name, ms] of [['dear', 900], ['cheap', 1], ['middle', 50], ['next', 60]] as const) {
    shelf.give(name, made(1), { ms });
    await shelf.settled();
  }
  expect(told).toEqual(['full']);
  expect(r.all.has('dear')).toBe(true);
  expect(r.all.has('next')).toBe(true);
  expect(r.all.has('cheap')).toBe(false);
});

it('reads the store without holding a worker, and drops a read that nobody waits for any more', async () => {
  const answers = new Map<string, (made?: object) => void>(), run = vi.fn(async () => made(9));
  const store = { take: (name: string) => new Promise<object | undefined>(done => { answers.set(name, done); }), give: vi.fn() };
  const source = { id: 'web', jobs: { tile: { estimateMs: 40, keep: '1' }, free: { estimateMs: 40 } } };
  const jobs = new Jobs({ size: 2, stop() {}, run }, undefined, store, undefined, slow());
  const kept = [1, 2, 3].map(i => jobs.request(source, 'tile', i, 'screen'));
  expect(run).not.toHaveBeenCalled();
  await jobs.request(source, 'free', 0, 'going');
  const left = new AbortController(), dropped = jobs.request(source, 'tile', 4, 'going', left.signal);
  left.abort();
  await expect(dropped).rejects.toMatchObject({ name: 'AbortError' });
  answers.get('|1|web|tile|4')!(made(4));
  answers.get('|1|web|tile|1')!(made(1));
  expect(await kept[0]).toEqual(made(1));
  for (const i of [2, 3]) answers.get('|1|web|tile|' + i)!();
  await Promise.all(kept);
  expect(run).toHaveBeenCalledTimes(3);
  expect(store.give).toHaveBeenCalledTimes(2);
  expect(jobs.status().ahead).toMatchObject({ kept: 1, made: 3 });
  expect(jobs.active).toBe(0);
  jobs.stop();
});

it('keeps no refusal, on disk or in memory, so that the next question is asked again', async () => {
  const { Memory } = await import('../../../../../src/engine/run/memory/usage');
  const store = { take: async () => undefined, give: vi.fn() }, run = vi.fn(async () => ({ ok: false, error: { kind: 'unread' } }));
  const jobs = new Jobs({ size: 2, stop() {}, run }, undefined, store, new Memory(4096, 1000, () => 0));
  const source = { id: 'giants', jobs: { map: { estimateMs: 1100, keep: '1', remember: true } } };
  for (let i = 0; i < 2; i++) await jobs.request(source, 'map', 'saturn', 'screen');
  expect(run).toHaveBeenCalledTimes(2);
  expect(store.give).not.toHaveBeenCalled();
  jobs.stop();
});
