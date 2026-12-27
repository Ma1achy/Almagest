import { expect, it } from 'vitest';
import { inPixels } from '../../../src/engine/choose';
import type { Entry, Seen } from '../../../src/engine/items';
import { Jobs, jobKey } from '../../../src/engine/jobs';
import { answer } from '../../../src/engine/crew';
import type { AnyKind, Made } from '../../../src/engine/kind';
import { Chooser, Detail, Refused, cornersOf, pictureCorners, MOST_CORNERS, within } from '../../../src/engine/surface/draws';
import type { Draw } from '../../../src/engine/surface/draw';
import { remember } from '../../../src/engine/surface/decisions';
import { meshLevels } from '../../../src/engine/surface/mesh-levels';
import { Residents } from '../../../src/engine/surface/residents';
import { greyBall, template } from '../../../src/kinds/template';
import { BANDS, device, host, stage, later } from './stage';

const made = (z: number): Made => ({
  words: new Uint32Array(Float32Array.of(0, 0, z, 1, 0, z, 1, 1, z, 0, 1, z).buffer),
  index: z ? Uint32Array.of(0, 1, 2, 2, 3, 0) : Uint32Array.of(0, 1, 2, 2, 3, 0, 0, 1, 2, 2, 3, 0),
});
const k: AnyKind = { ...template, id: 'test-sheet', ...meshLevels({
  version: 'test', of: (r: { radiusM: number }) => ({ size: r.radiusM }), start: [{ corners: [3] }],
  featureM: () => .00001, scale: r => r.radiusM,
  meshes: [{ names: ['cut', 'near'], estimateMs: 1, rows: { stride: 3, keep: [] }, make: (_, l) => made(l === 1 ? .125 : 0) }],
}) };
const entry = (size: number, key = 'one') => ({
  key, kind: k, item: { data: greyBall(size), n: 0 }, reachM: size,
} as Entry);
const view = (e: Entry, distM: number) => ({ entry: e, originM: distM + e.reachM, distM } as Seen);

function picture() {
  const residents = new Residents(device().dev, 5, () => 0);
  const order: string[] = [], run = answer([k]);
  const jobs = new Jobs({ size: 1, stop() {}, async run(source, job, data) {
    order.push(job);
    const { reply, move } = run({ id: 1, source, job, data });
    if ('error' in reply) throw new Error(reply.error);
    return structuredClone(reply.made, { transfer: move });
  } });
  const chooser = () => new Chooser(residents, () => jobs, {} as never, new Refused(() => residents.pool.freeWords));
  const fill = (e: Entry, job: string) => {
    const work = k.jobs![job]!, input = work.of!(e.item.data);
    expect(residents.take(jobKey(k, job, input), work.run(input))).toBe(true);
  };
  const draw = (e: Entry, distanceM: number, px = 1) => {
    const r = residents.item(e, 0n, BANDS, '')!;
    return chooser().of(view(e, distanceM), r, d => inPixels(d, 1000, px), () => ({ x0: 0, y0: 0, x1: 1, y1: 1 }));
  };
  return { chooser, residents, jobs, order, fill, draw };
}

it('uses measured metres at the size of this instance, hysteresis and actual byte and triangle counts', () => {
  const { fill, draw } = picture(), e = entry(2);
  fill(e, 'cut'); fill(e, 'near');
  const close = draw(e, 240);
  expect(close[0]!.decision).toMatchObject({ level: 2, levels: 3, triangles: 4, bytes: 96, why: 'near', errorPx: 0 });
  remember(close);
  expect(draw(e, 260)[0]!.decision?.why).toBe('hysteresis');
  expect(draw(e, 500)[0]!.decision).toMatchObject({ level: 1, triangles: 2, bytes: 72, errorPx: .5, why: 'distance' });
});

it('shares the triangle budget and promotes the near mesh before background jobs, once per record', async () => {
  const { chooser, jobs, order, draw, fill } = picture(), a = entry(1), b = entry(1, 'two'), c = chooser();
  c.prepare(view(a, 50)); c.prepare(view(b, 50));
  jobs.begin(k);
  await new Promise<void>(resolve => jobs.onDone(() => { if (order.length === 2) resolve(); }));
  expect(order).toEqual(['near', 'cut']);
  fill(a, 'cut'); fill(a, 'near');
  const detail = new Detail(), draws = detail.of(px => [...draw(a, 60, px), ...draw(b, 75, px)], 18);
  expect(draws.map(d => d.level)).toEqual([2, 1]);
  expect(draws[1]!.decision?.why).toBe('budget');
  expect(draws.reduce((sum, d) => sum + cornersOf(d), 0)).toBe(18);
});

it('keeps the previous rows and mesh together until the edited near mesh is in the pool', () => {
  const { chooser, draw, fill } = picture(), old = entry(1), grown = entry(2);
  fill(old, 'near'); draw(old, 1);
  const before = view(grown, 1);
  chooser().prepare(before);
  expect(before.entry).toBe(old);
  fill(grown, 'near');
  const after = view(grown, 1);
  chooser().prepare(after);
  expect(after.entry).toBe(grown);
  expect(draw(grown, 1)[0]!.decision?.level).toBe(2);
});

it('aims for a triangle per pixel without discarding an object to meet the soft limit', () => {
  const aim = pictureCorners({ width: 3, height: 2 });
  expect(aim).toBe(18);
  expect(pictureCorners({ width: 4096, height: 4096 })).toBe(MOST_CORNERS);
  const { fill, draw } = picture(), a = entry(1), b = entry(1, 'two');
  fill(a, 'cut'); fill(a, 'near');
  const frame = (distM: number) => new Detail().of(px => [...draw(a, distM, px), ...draw(b, 1.25 * distM, px)], MOST_CORNERS, aim);
  expect(frame(60).map(d => d.level)).toEqual([2, 1]);
  expect(frame(1).map(d => d.level)).toEqual([2, 2]);
});

it('makes the submitted levels available through the renderer’s things and clears them with the picture', async () => {
  const s = stage(4), t = host(s);
  t.things.put(s.cell, template, [s.ball(0)]);
  t.write(); await later(); t.write(); await later(); t.write();
  expect(t.things.decisions[0]).toMatchObject({ levels: template.levels.length, level: template.levels.length - 1, why: 'near' });
  t.things.drop(s.cell);
  t.write();
  expect(t.things.decisions).toEqual([]);
});

it('never tears a clustered surface at the hard submission limit', () => {
  const seen = view(entry(1), 20);
  const crowd = Array.from({ length: 24 }, () => ({ count: 1, corners: 999999 } as Draw));
  const pieces = [0, 1, 2].map(region => ({ seen, region, count: 1, corners: 12 } as Draw));
  let lost = 0;
  expect(within([...crowd, ...pieces], () => lost++)).toEqual(crowd);
  expect(lost).toBe(3);
  expect(within([...crowd, ...pieces.slice(0, 2)], () => lost++).length).toBe(crowd.length + 2);
});
