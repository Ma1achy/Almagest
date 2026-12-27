import { expect, it, vi } from 'vitest';
import { Shelf, type Note, type Room } from '../../../../src/engine/memory/shelf';
import { Jobs, type Crew } from '../../../../src/engine/jobs';

const made = (n: number, kb = 1) => ({ words: new Uint32Array(256 * kb).fill(n) });
function room(limit = Infinity) {
  const all = new Map<string, { note: Note; made: object }>(), r: Room & { all: typeof all; puts: number } = { all, puts: 0,
    get: async n => all.get(n)?.made, touch: async (name, used) => { const x = all.get(name); if (x) x.note = { ...x.note, used }; }, drop: async names => { for (const n of names) all.delete(n); }, notes: async () => [...all.values()].map(x => x.note),
    put: async (note, m) => { r.puts++; if ([...all.values()].reduce((a, x) => a + x.note.bytes, note.bytes) > limit) throw new Error('full'); all.set(note.name, { note, made: m }); } };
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
  // One thing may not take the whole shelf.
  await s.through('big', async () => made(1, 3)); await s.settled(); expect(r.all.has('big')).toBe(false);
});
it('leaves nothing behind for a thing that another page has dropped', async () => {
  const r = room(), s = new Shelf(r); await s.through('a', async () => made(1)); await s.settled();
  // Read here, dropped there, before the note of its use is written.
  const read = r.get; r.get = async n => { const x = await read(n); r.all.delete(n); return x; };
  await s.through('a', async () => { throw new Error('it is there'); }); await s.settled(); expect(await r.notes()).toEqual([]);
});
it('makes room when the browser gives less, and goes on without a store that fails', async () => {
  const r = room(4 * 1024), s = new Shelf(r); for (const n of ['a', 'b', 'c', 'd', 'e']) { await s.through(n, async () => made(1)); await s.settled(); } expect(r.all.has('e')).toBe(true); expect(r.all.size).toBeLessThan(5);
  const none = new Shelf({ ...room(), get: async () => { throw new Error('refused'); } }); let n = 0; for (let i = 0; i < 3; i++) await none.through('x', async () => made(++n)); expect(n).toBe(3);
});
it('waits once for a store that never answers, not for every job', async () => {
  const get = vi.fn(() => new Promise<object>(() => {})), slow = new Shelf({ ...room(), get });
  vi.useFakeTimers();
  try {
    for (let i = 0; i < 4; i++) {
      const result = slow.through('x', async () => made(5));
      // source: Shelf waits up to PATIENCE (1,500 ms) for its first read.
      await vi.advanceTimersByTimeAsync(1500);
      expect(vi.getTimerCount()).toBe(0);
      expect(await result).toEqual(made(5));
    }
    expect(get).toHaveBeenCalledTimes(1);
  } finally { vi.useRealTimers(); }
});
it('hands back finished work that cannot be copied', async () => {
  const odd = { words: new Uint32Array(1), f: () => 0 }; expect(await new Shelf(room()).through('x', async () => odd)).toBe(odd);
});
it('is asked by jobs that say so, under the version of their maker', async () => {
  const r = room(), ran: string[] = [], crew: Crew = { size: 2, run: async (_, job) => { ran.push(job); return made(1); }, stop() {} }, source = { id: 'k', jobs: { long: { estimateMs: 1, run: () => made(1), keep: 'v1' }, short: { estimateMs: 1, run: () => made(1) } } };
  const visit = async () => { const s = new Shelf(r), j = new Jobs(crew, () => {}, s); j.ask(source, 'long', { a: 1 }, 2); j.ask(source, 'short', { a: 1 }, 1); j.begin(source); while (!j.idle(source)) { j.take(source, 1e9); await new Promise(x => setTimeout(x)); } await s.settled(); };
  await visit(); await visit(); expect(ran.sort()).toEqual(['long', 'short', 'short']); expect([...r.all.keys()]).toEqual(['v1|k|long|{"a":1}']);
});
