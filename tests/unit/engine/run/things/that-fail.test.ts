import { template } from '../../../../../src/kinds/shared/template/world';
import { simulateDeadlines } from '../jobs/turn';
import { simulateFrames } from '../../render/gpu/frames';
import { afterEach, expect, it, vi } from 'vitest';
import { workerCrew, type CrewMessage, type CrewCall } from '../../../../../src/engine/run/jobs/crew';
import { FlatScene } from '../../../../../src/engine/render/debug-picture/scene';
import { ItemIndex } from '../../../../../src/engine/run/things/items';
import { Jobs, type Crew } from '../../../../../src/engine/run/jobs/queue';
import type { AnyKind, Cell } from '../../../../../src/engine/run/things/kind';
import { inCell, Placer, placing, type NearGround, type PlaceAsk } from '../../../../../src/engine/run/things/place';
import { growing } from '../../../../../src/engine/run/things/skeleton';
import { tree } from '../../../../../src/kinds/life/tree';
import type { FormKey } from '../../../../../src/engine/simulate/life/tree/form';
import { Skeletons, type Plant } from '../../../../../src/session/skeletons';

const R = 6e6;
const ground: NearGround = { body: 'a', frame: 'a/ground', radiusM: R, gravity: 9.8, seed: 1, eyeM: [0, 0, R + 2] };
const post: AnyKind = { ...template, id: 'post', reachM: () => 1, place: { layers: [{ cellM: 100, reachM: 150 }],
  *items(_: unknown, c: Cell) { yield { n: 0, place: { frame: c.frame, offset: inCell(c, .5, .5).map(x => x * R) as [number, number, number], turn: [0, 0, 0, 1] }, data: {} }; } } };
const fakeTime = () => { vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'performance'] }); simulateFrames(); simulateDeadlines(); };
afterEach(() => { vi.restoreAllMocks(); vi.unstubAllGlobals(); vi.useRealTimers(); });

it('keeps a cell that failed open and late, asks for it again, and tells of it when it goes on failing', async () => {
  fakeTime();
  const source = placing([post]);
  let bad = '', failures = 0;
  const calls: string[] = [];
  const crew: Crew = { size: 4, hands: 2, stop() {}, run: async (_s, job, data) => {
    const at = (data as PlaceAsk).cell.at.join();
    calls.push(at);
    bad ||= at;
    if (at === bad && failures < 3) { failures++; throw new Error('lost'); }
    return source.jobs![job]!.run(data) as object;
  } };
  const jobs = new Jobs(crew, () => {}), index = new ItemIndex(), placer = new Placer(index);
  const update = () => placer.update([post], [ground], () => ({}), () => jobs, source);
  let woken = 0;
  jobs.onDone(() => { woken++; update(); });
  update();
  await vi.advanceTimersByTimeAsync(10);
  const cells = new Set(calls).size;
  expect(cells).toBeGreaterThan(4);
  expect(index.size).toBe(cells - 1);
  expect(placer.missing).toBe(1);
  expect(jobs.faults).toEqual([]);
  const before = woken;
  await vi.advanceTimersByTimeAsync(1100);
  expect(woken).toBeGreaterThan(before);
  expect(calls.filter(c => c === bad)).toHaveLength(2);
  await vi.advanceTimersByTimeAsync(2100);
  expect(calls.filter(c => c === bad)).toHaveLength(3);
  expect(jobs.faults).toHaveLength(1);
  expect(jobs.faults[0]).toContain('lost');
  expect(placer.missing).toBe(1);
  await vi.advanceTimersByTimeAsync(4100);
  expect(index.size).toBe(cells);
  expect(placer.missing).toBe(0);
  expect(jobs.faults).toEqual([]);
  jobs.stop();
});

it('says what a cell takes apart from when its worker is taken for hung', async () => {
  fakeTime();
  const source = placing([post]), plan = source.jobs!.cell!;
  expect(plan.estimateMs).toBeLessThanOrEqual(1000);
  let ended = 0;
  const crew = workerCrew(() => {
    const worker = { onmessage: null as ((e: { data: CrewMessage }) => void) | null, postMessage(call: CrewCall) { void call; }, terminate() { ended++; } };
    queueMicrotask(() => worker.onmessage?.({ data: { id: 0, ready: true } }));
    return worker;
  }, 1);
  const jobs = new Jobs(crew, () => {});
  jobs.ask(source, 'cell', { kind: 'post' }, 6);
  jobs.begin(source);
  await vi.advanceTimersByTimeAsync(299_000);
  expect(ended).toBe(0);
  await vi.advanceTimersByTimeAsync(3000);
  expect(ended).toBeGreaterThan(0);
  jobs.stop();
});

it('takes detail from plants one at a time where there are too many lines', async () => {
  const kinds = [tree], source = growing(kinds), jobs = new Jobs({ size: 1, stop() {}, run: async (_s, job, data) => source.jobs![job]!.run(data) as object });
  const skeletons = new Skeletons(kinds, jobs), from: FormKey = { species: 'oak', stand: 2, g: 10 };
  const plant = (pxPerM: number): Plant => ({
    kind: tree,
    from,
    size: 1,
    turn: [0, 0, 0, 1],
    at: [0, 0, 0],
    heightM: 10,
    pxPerM,
    frame: 0,
    offset: [0, 0, 0],
    axes: [[1, 0, 0], [0, 1, 0], [0, 0, 1]],
    metres: 1 });
  const draw = (plants: Plant[]) => { skeletons.draw(new FlatScene(), plants); return skeletons.lines; };
  const many = (grown: number) => Array.from({ length: 300 }, (_, i) => plant(grown * 400 / (1 + i / 10)));
  draw(many(1));
  await new Promise(done => setImmediate(done));
  await new Promise(done => setImmediate(done));
  const alone = Array.from({ length: 200 }, (_, i) => draw([plant(1.05 ** i)])), mostAtOnce = Math.max(...alone.slice(1).map((n, i) => n - alone[i]!), alone[0]!);
  for (const grown of [1, 1.02, 1.04, 1.06, 1.08]) {
    const lines = draw(many(grown));
    expect(lines).toBeLessThanOrEqual(24_000);
    expect(lines).toBeGreaterThan(24_000 - mostAtOnce);
  }
  jobs.stop();
});
