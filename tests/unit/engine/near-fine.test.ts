// The pool of rows and meshes when it is full (surface/residents.ts, draws.ts): what is near is always fine, what is smallest in the picture gives way, and nothing is ever undrawn while it waits.
import { expect, it } from 'vitest';
import type { AnyKind, Made } from '../../../src/engine/kind';
import type { Seen } from '../../../src/engine/items';
import { Chooser, Refused, sizeOf } from '../../../src/engine/surface/draws';
import { Residents } from '../../../src/engine/surface/residents';
import { greyBall, template } from '../../../src/kinds/template/index';
import { inPixels, wanted } from '../../../src/engine/choose';
import { BANDS, device } from './stage';

const WORDS = 60_000, N = 60, GAP = 6, FOCAL = 1000;
/** A row of posts along the way, each with a mesh of its own at three levels: the finer the larger. Only some nine of the finest have room at a time. */
const post = { ...template, id: 'post', levels: [{ error: () => ({ lengthM: .3, light: 0 }), corners: 24, bytes: () => 0 }, ...[1, 2, 3].map(l => ({ error: () => ({ lengthM: [.3, .05, .02, .008][l]!, light: 0 }), needs: { job: `m${l}` }, bytes: () => 0 }))],
  jobs: Object.fromEntries([1, 2, 3].map(l => [`m${l}`, { estimateMs: 1, run: (): Made => ({ index: Uint32Array.of(0, 1, 2), words: new Uint32Array(WORDS * l / 3) }) }])) } as unknown as AnyKind;
const entries = Array.from({ length: N }, (_, n) => ({ kind: post, cell: { frame: 'g', level: 0, at: [0, 0, 0] as const }, item: { n, place: { frame: 'g', offset: [0, 0, 0], turn: [0, 0, 0, 1] }, data: { ...greyBall(1), n } }, key: `post ${n}`, reachM: 1, came: -Infinity }));
function walk(steps: number, frames: number) {
  const R = new Residents(device().dev, 64, () => 0), noRoom = new Refused(() => R.pool.freeWords); R.pool.allow(2 ** 18 + 2 ** 18); const most = R.pool.mostWords; let asked: ReadonlyMap<string, number> = new Map(), queue = new Map<string, { job: string; data: unknown; px: number }>(); const seen: { at: number; near: number[]; want: number[]; short: number; drawn: number; blinks: number; made: number }[] = []; let before = new Map<number, number>(), madeAll = 0;
  for (let i = 0; i < steps * frames; i++) {
    const eye = -40 + (N * GAP + 10) * Math.floor(i / frames) / steps, all = entries.map((entry): Seen => { const d = Math.abs(entry.item.n * GAP - eye); return { entry, at: [0, 0, -d], distM: Math.max(0, d - 1), originM: d } as unknown as Seen; }).sort((a, b) => a.distM - b.distM);
    R.next(); const want = (s: Seen) => wanted(post.levels, null, inPixels(Math.max(s.distM, .02), FOCAL, 1));
    // Six pieces of work a picture come back, the most wrong first.
    for (const [name, q] of [...queue].sort((a, b) => b[1].px - a[1].px).slice(0, 6)) { queue.delete(name); madeAll++; const made = (post.jobs![q.job] as any).run(q.data) as Made, size = asked.get(name) ?? 0; if (!R.take(name, made, size)) noRoom.add(name, size, made.words.length + made.index.length); }
    const jobs = { hopeless: () => false, ask: (k: AnyKind, job: string, data: unknown, px: number) => { queue.set(name(k, job, data), { job, data, px }); } }, chooser = new Chooser(R, () => jobs as never, { ready: () => true } as never, noRoom), name = (k: AnyKind, job: string, data: unknown) => (chooser as any).nameOf(k, job, data) as string; queue = new Map();
    const served = all.map(s => [s, R.item(s.entry, 0n, BANDS, '', sizeOf(s))] as const), levels = new Map<number, number>(); let drawn = 0;
    for (const [s, r] of served) { expect(r, 'rows').not.toBeNull(); const d = chooser.of(s, r!, x => inPixels(x, FOCAL, 1), () => ({} as never)); if (d.length) drawn++; levels.set(s.entry.item.n, d[0]!.level); }
    asked = chooser.asked; expect(R.pool.usedWords).toBeLessThanOrEqual(most);
    // One that stands no farther off than before and was fine is not coarse again among the nearest.
    const blinks = all.slice(0, 4).filter(s => (before.get(s.entry.item.n) ?? 0) > levels.get(s.entry.item.n)!).length; before = levels; seen.push({ at: eye, near: all.slice(0, 4).map(s => levels.get(s.entry.item.n)!), want: all.slice(0, 4).map(want), short: all.filter(s => levels.get(s.entry.item.n)! < want(s)).length, drawn, blinks, made: madeAll });
  }
  return { seen, frames };
}
it('walks from far to near through a place that overflows: the nearest are always fine, all are drawn, none blinks', () => {
  const { seen, frames } = walk(50, 12), ends = seen.filter((_, i) => i % frames === frames - 1);
  for (const s of ends) expect(s.near, `at ${s.at.toFixed(0)} m`).toEqual(s.want);
  // It does overflow: far ones stay coarser than they would be.
  expect(ends.filter(s => s.short > 3).length).toBeGreaterThan(20);
  expect(seen.every(s => s.drawn === N)).toBe(true); expect(seen.reduce((a, s) => a + s.blinks, 0)).toBe(0);
});
it('comes to rest: a full pool does not ask for the same work again and again', () => { const { seen } = walk(1, 200); expect(seen.at(-1)!.made).toBe(seen[120]!.made); });
