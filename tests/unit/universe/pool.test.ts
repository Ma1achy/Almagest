// The catalogue's workers (universe/web/pool.ts): one that dies gives its questions back and is hired again, but not for ever.
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { workerFaults } from '../../../src/core/spawn';
import { Pool, type Call, type Post } from '../../../src/universe/web/pool';

beforeEach(() => { workerFaults.splice(0); vi.spyOn(console, 'error').mockImplementation(() => {}); }); afterEach(() => { vi.restoreAllMocks(); });
/** Workers that answer when told to. */
function crew(n: number) {
  const made: { calls: Call[]; post: Post; failed: (why: string) => void; gone: boolean }[] = [];
  const pool = new Pool(n, failed => { const w = { calls: [] as Call[], failed, gone: false, post: null as never as Post }; w.post = { onmessage: null, postMessage: m => { w.calls.push(m as Call); }, terminate: () => { w.gone = true; } }; made.push(w); return w.post; });
  return { pool, made };
}
it('gives back the questions of the one that died, keeps the others\', and asks its successor', async () => {
  const { pool, made } = crew(2), lost = pool.to(0).save(), kept = pool.to(1).save();
  made[0]!.failed('out of memory');
  await expect(lost).rejects.toThrow('A worker of the catalogue failed: out of memory');
  expect(made).toHaveLength(3); expect(made[0]!.gone).toBe(true); expect(made[2]!.calls.map(c => c.method)).toEqual(['open']);
  const again = pool.to(0).save(), id = made[2]!.calls.at(-1)!.id; made[2]!.post.onmessage!({ data: { id, value: 'saved' } }); await expect(again).resolves.toBe('saved');
  made[1]!.post.onmessage!({ data: { id: made[1]!.calls.at(-1)!.id, value: 'also' } }); await expect(kept).resolves.toBe('also');
  // The dead one's late words change nothing.
  made[0]!.failed('once more'); expect(made).toHaveLength(3);
});
it('does not hire for ever, and then refuses at once', async () => {
  const { pool, made } = crew(1); for (let i = 0; i < 4; i++) made.at(-1)!.failed('no script');
  expect(made).toHaveLength(4); await expect(pool.to(0).save()).rejects.toThrow('too often');
});
it('says when the catalogue cannot be opened, and is quiet once closed', () => {
  const { pool, made } = crew(1); made[0]!.post.onmessage!({ data: { id: 0, error: 'no such kind of galaxy' } }); expect(workerFaults.join()).toContain('no such kind of galaxy');
  pool.close(); made[0]!.failed('closed'); expect(made).toHaveLength(1);
});
