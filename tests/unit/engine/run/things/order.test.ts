import { expect, it } from 'vitest';
import { workerCrew, type CrewMessage, type CrewCall, type CrewReply } from '../../../../../src/engine/run/jobs/crew';
import { Jobs } from '../../../../../src/engine/run/jobs/queue';
import { ItemIndex } from '../../../../../src/engine/run/things/items';
import { Placer, placing, type NearGround, type PlaceAsk } from '../../../../../src/engine/run/things/place';
import { template } from '../../../../../src/kinds/shared/template';
import type { AnyKind } from '../../../../../src/engine/run/things/kind';

const ground: NearGround = { body: 'w', frame: 'f', radiusM: 10000, gravity: 10, seed: 1, eyeM: [10001, 0, 0] };
function field(id: string, cellM: number, fromM: number, applies = true) {
  return { ...template, id, place: { layers: [{ cellM, reachM: 250, fromM, applies: () => applies }], items: () => [] } };
}

it('starts nearby cells across kinds by projected size and discards stale requests and replies', async () => {
  const kinds = [field('small', 50, 100), field('large', 100, 100), field('near', 20, 10), field('absent', 200, 0, false)];
  const calls: CrewCall[] = [];
  const crew = workerCrew(() => {
    const worker = {
      onmessage: null as ((e: { data: CrewMessage }) => void) | null,
      postMessage(call: CrewCall) { calls.push(call); },
      terminate() {},
    };
    finish.push(() => worker.onmessage!({ data: { id: calls.at(-1)!.id, made: { items: [] } } }));
    return worker;
  }, 1);
  const finish: (() => void)[] = [];
  const source = placing(kinds), jobs = new Jobs(crew), p = new Placer(new ItemIndex());
  const update = (grounds: NearGround[]) => p.update(kinds, grounds, () => ({}), () => jobs, source);
  try {
    update([ground]);
    expect(calls.map(c => (c.data as PlaceAsk).kind)).toEqual(['near']);
    update([]);
    finish[0]!();
    await Promise.resolve();
    expect(calls).toHaveLength(1);
    expect(jobs.idle(source)).toBe(true);
    expect(jobs.take(source, Infinity)).toHaveLength(0);
    update([ground]);
    expect(calls).toHaveLength(2);
  } finally { jobs.stop(); }
});

it('a fast worker can drain cells while the other is still on the first one', async () => {
  const ports: { calls: CrewCall[]; onmessage?: (e: { data: CrewReply }) => void }[] = [];
  const crew = workerCrew(() => {
    const port = { calls: [] as CrewCall[], postMessage(c: CrewCall) { this.calls.push(c); }, terminate() {} };
    ports.push(port);
    return port;
  }, 2);
  const jobs = new Jobs(crew), source = placing([]);
  try {
    for (let i = 0; i < 5; i++) jobs.ask(source, 'cell', { kind: 'a', i }, 5 - i, 0);
    jobs.begin(source);
    expect(ports.map(p => p.calls.length)).toEqual([1, 1]);
    const fast = ports[1]!;
    for (let i = 0; i < 4; i++) {
      expect(fast.calls[i]!.data).toEqual({ kind: 'a', i: i + 1 });
      fast.onmessage!({ data: { id: fast.calls[i]!.id, made: {} } });
      await Promise.resolve();
    }
    expect(jobs.take(source, Infinity)).toHaveLength(4);
    expect(ports[0]!.calls).toHaveLength(1);
  } finally { jobs.stop(); }
});

it('compares size and distance across kinds and skips inactive layers', async () => {
  const kinds = [field('small', 500, 100), field('large', 1000, 100), field('near', 200, 10), field('absent', 200, 0, false)];
  const started: string[] = [];
  const jobs = new Jobs({
    size: 1,
    run: async (_, __, data) => { started.push((data as PlaceAsk).kind); return { items: [] }; },
    stop() {},
  });
  const world: NearGround = { ...ground, radiusM: 25, eyeM: [26, 0, 0] };
  const source = placing(kinds), p = new Placer(new ItemIndex());
  const update = () => p.update(kinds, [world], () => ({}), () => jobs, source);
  update();
  for (let i = 0; i < kinds.length; i++) await Promise.resolve();
  update();
  expect(started).toEqual(['near', 'large', 'small']);
  expect(p.idle).toBe(true);
  jobs.stop();
});

it('keeps simultaneous worlds in one placement budget with their own recipes', async () => {
  const kind = field('trunks', 500, 0), asks: PlaceAsk[] = [];
  const jobs = new Jobs({ size: 2, stop() {}, run: async (_s, _j, data) => {
    asks.push(data as PlaceAsk);
    return { items: [] };
  } });
  const source = placing([kind]), p = new Placer(new ItemIndex());
  const a = { ...ground, body: 'a', frame: 'a/ground', radiusM: 25, eyeM: [26, 0, 0] as NearGround['eyeM'] };
  const b = { ...a, body: 'b', frame: 'b/ground' };
  try {
    const settings = (_kind: AnyKind, world?: NearGround) => ({ sorts: world?.body === 'a' ? 'oak' : 'river' });
    const update = () => p.update([kind], [a, b], settings, () => jobs, source);
    update();
    await Promise.resolve();
    update();
    expect(asks.map(ask => [ask.ground.body, ask.settings.sorts])).toEqual([['a', 'oak'], ['b', 'river']]);
    expect(p.filled(kind, 0, a.frame)).toHaveLength(1);
    expect(p.filled(kind, 0, b.frame)).toHaveLength(1);
  } finally { jobs.stop(); }
});
