import { template } from '../../../../../src/kinds/shared/template/world';
import { expect, it, vi } from 'vitest';
import { CELLS, direction, faceOf, nodeAt } from '../../../../../src/core/math/geometry/cube';
import { FlatScene } from '../../../../../src/engine/render/debug-picture/scene';
import { ItemIndex } from '../../../../../src/engine/run/things/items';
import { Jobs, PERHAPS_PX, type JobSource } from '../../../../../src/engine/run/jobs/queue';
import type { AnyKind } from '../../../../../src/engine/run/things/kind';
import { inCell, placing, Placer, type NearGround } from '../../../../../src/engine/run/things/place';
import { drawnHeight, holdPage } from '../../../../../src/makers/land/planet-sites/land/ground/held';
import type { GroundView } from '../../../../../src/kinds/land/planet/land/ground/ask';
import type { PageMaker } from '../../../../../src/kinds/land/planet/land/page/maker';
import { samplePatch, type Patch } from '../../../../../src/kinds/land/planet/land/ground/patch';
import { makePage } from '../../../../../src/kinds/land/planet/land/page/index';
import { world } from '../../../../../src/makers/land/planet-sites/land/ground/relief';
import { clumps, within, type SitePoint } from '../../../../../src/makers/life/flora/sites/causes/points';
import { FlatGround, SIDE } from '../../../../../src/session/things/ground';

const later = () => new Promise(r => setImmediate(r));

it('makes the ground of a view to come once nothing is lacking here, and shows it whole on arriving', () => {
  const R = 6.4e6, asked: { relief: boolean; errorPx: number; reason?: string; tell(): void }[] = [];
  const dropped = vi.fn();
  const maker: PageMaker<Patch> = { stop() {}, ask: (job, done, _failed, _reason, errorPx) => {
    asked.push({ relief: !!job.relief,
      errorPx: errorPx!(), reason: _reason,
      tell: () => done(
        { heightM: new Float64Array((SIDE + 1) ** 2), lowM: 0, highM: 0, shares: new Float32Array(), waters: new Float32Array(), names: [], warmthK: undefined, rainMYear: undefined },
        0
      ) });
    return dropped;
  } };
  const view = (upKm: number): GroundView => ({ eye: [0, 0, R / 1e3 + upKm], axes: [[1, 0, 0], [0, -1, 0], [0, 0, 1]], focalPx: 800, widthPx: 1512, heightPx: 945 });
  const ground = new FlatGround({ seed: 1, gravity: 9.8, oldestGyr: 4 }, R, () => {}, maker), out = new FlatScene(), ahead = [view(20)];
  const drawn = (at: GroundView, soon: GroundView[]) => {
    const names: string[] = [];
    ground.draw(out, 0, at, { add: (_f, _p, level, page) => { names.push(`${level}`); void page; } });
    ground.end(soon);
    return names;
  };
  const settle = (at: GroundView, soon: GroundView[]) => {
    let names: string[] = [], quiet = 0;
    // source: session/things/ground.ts, an eye that rests asks for finer ground once all that it asked for before has come
    for (let i = 0; i < 400; i++) { names = drawn(at, soon); quiet = asked.length ? 0 : quiet + 1; if (quiet === 3) return names; for (const { tell } of asked.splice(0)) tell(); }
    throw Error('Never whole');
  };
  const alone = settle(view(2000), []);
  expect(drawn(view(2000), [view(2000), view(20)])).toEqual(alone);
  expect(asked.length).toBeGreaterThan(0);
  const waiting = asked.splice(0).length;
  drawn(view(2000), [view(2000)]);
  expect(dropped).toHaveBeenCalledTimes(waiting);
  expect(drawn(view(2000), ahead)).toEqual(alone);
  expect(asked.length).toBeGreaterThan(0);
  expect(asked.every(a => a.errorPx < 1)).toBe(true);
  expect(asked.every(a => a.reason === 'perhaps')).toBe(true);
  expect(settle(view(2000), ahead)).toEqual(alone);
  drawn(view(20), ahead);
  expect(ground.late).toBe(ground.sheets);
  expect(ground.count).toBeGreaterThan(20);
  expect(asked.every(({ relief }) => relief)).toBe(true);
  ground.close();
});

it('makes what stands where the eye will be, and keeps it back until it is there', async () => {
  const R = 6e6,
    ground = (x: number): NearGround => { const l = Math.hypot(x, R);
    return { body: 'a', frame: 'a/ground', radiusM: R, gravity: 9.8, seed: 1, eyeM: [x / l * (R + 2), 0, R / l * (R + 2)] }; };
  const kind: AnyKind = {
    ...template,
    id: 'post',
    place: {
      layers: [{ cellM: 100, reachM: 150 }],
      *items(_: unknown, c: Parameters<typeof inCell>[0]) {
        yield { n: 0, place: { frame: c.frame, offset: inCell(c, .5, .5).map(x => x * R) as [number, number, number], turn: [0, 0, 0, 1] }, data: {} };
      } },
    reachM: () => 1 };
  const source = placing([kind]), index = new ItemIndex(), placer = new Placer(index), jobs = new Jobs({ size: 2, stop() {}, run: async (_s, _j, data) => source.jobs!.cell!.run(data) as object });
  const soon = [ground(5000)], update = (at: NearGround, ahead?: NearGround[]) => { placer.update([kind], [at], () => ({}), () => jobs, source, 1, ahead); };
  for (let i = 0; i < 100; i++) { update(ground(0), soon); await later(); }
  expect(placer.missing).toBe(0);
  const here = index.size, made = jobs.count.made;
  expect(here).toBeGreaterThan(4);
  expect(made).toBeGreaterThan(here + 4);
  update(ground(5000), soon);
  expect(placer.missing).toBe(0);
  expect(jobs.count.made).toBe(made);
  expect(index.size).toBe(made - here);
  jobs.stop();
});

it.each([false, true])('gives guesses all makers but one while nothing is asked for, half beside a picture that is, and requires slices for long guesses (sliced %s)', sliced => {
  const source = { id: 'wood', jobs: { cell: { estimateMs: 5000, run: () => ({}), ...sliced && { *steps() { yield; return {}; } } } } } as JobSource, run = vi.fn(() => new Promise<object>(() => {}));
  const jobs = new Jobs({ size: 6, stop() {}, run });
  for (let i = 0; i < 20; i++) jobs.ask(source, 'cell', i, PERHAPS_PX / 2);
  jobs.begin(source);
  expect(run).toHaveBeenCalledTimes(sliced ? 5 : 0);
  jobs.stop();
  run.mockClear();
  const beside = new Jobs({ size: 6, stop() {}, run });
  void beside.request(source, 'cell', 'seen', 'screen').catch(() => {});
  for (let i = 0; i < 20; i++) beside.ask(source, 'cell', i, PERHAPS_PX / 2);
  beside.begin(source);
  expect(run).toHaveBeenCalledTimes(sliced ? 4 : 1);
  beside.stop();
});

it('stands on the ground that a patch draws, and a patch does not take the place of a whole page', () => {
  const land = { seed: 33, gravity: 3.7, oldestGyr: 4 }, R = 3.4e6, w = world(land, R), d = direction(2, .31, -.22), f = faceOf(d), level = 9, n = 2 ** level;
  const name = { face: f.face, level, i: Math.floor((f.u + 1) / 2 * n), j: Math.floor((f.v + 1) / 2 * n) };
  const patch = samplePatch(w, { land, radiusM: R, ...name }, SIDE), at = drawnHeight(land, R);
  holdPage(land, R, name, patch);
  for (const [x, y] of [[0, 0], [2, 1], [3, 3]] as const) {
    const p = direction(name.face, nodeAt(level, name.i * CELLS + x * CELLS / SIDE + 1e-4), nodeAt(level, name.j * CELLS + y * CELLS / SIDE + 1e-4));
    expect(at(p)!.high).toBeCloseTo(patch.heightM[y * (SIDE + 1) + x]!, 1);
  }
  const page = makePage(w, name.face, level, name.i, name.j);
  holdPage(land, R, name, page);
  const whole = at(d);
  holdPage(land, R, name, patch);
  expect(at(d)).toEqual(whole);
});

it('throws the same young into the ground that is wanted as if all of them were asked for', () => {
  const box = [40, -30, 90, 25] as const, all = [-100, -100, 160, 160] as const;
  for (const [kids, wideM] of [[4.5, 5], [7, 12]] as const) {
    const inBox = (p: SitePoint) => p.x >= box[0] && p.y >= box[1] && p.x < box[2] && p.y < box[3];
    const whole = [...clumps(7, 3, .05, kids, wideM, ...all)].filter(inBox);
    expect(whole.length).toBeGreaterThan(50);
    expect([...clumps(7, 3, .05, kids, wideM, ...all, within(box))]).toEqual(whole);
  }
});

it('has coarse ground all round a resting eye, so that a sudden turn finds no hole', () => {
  const R = 6.4e6, told: (() => void)[] = [], reasons = new Set<string | undefined>();
  const flat = { heightM: new Float64Array((SIDE + 1) ** 2), lowM: 0, highM: 0, shares: new Float32Array(), waters: new Float32Array(), names: [], warmthK: undefined, rainMYear: undefined };
  const maker: PageMaker<Patch> = { stop() {}, ask: (_job, done, _failed, reason) => { reasons.add(reason); told.push(() => done(flat, 0)); return () => {}; } };
  const looking = (turn: number): GroundView => { const c = Math.cos(turn), s = Math.sin(turn), tilt = 0.3, C = Math.cos(tilt), D = Math.sin(tilt);
    return { eye: [0, 0, R / 1e3 + 0.1], axes: [[c, s, 0], [s * D, -c * D, -C], [s * C, -c * C, D]], focalPx: 800, widthPx: 1000, heightPx: 600 }; };
  const open = (round: boolean) => {
    const ground = new FlatGround({ seed: 1, gravity: 9.8, oldestGyr: 4 }, R, () => {}, maker), out = new FlatScene();
    const levels = (at: GroundView) => { const all: number[] = []; ground.draw(out, 0, at, { add: (_f, _p, level) => { all.push(level); } }); ground.end([], round); return all; };
    for (let i = 0; i < 400; i++) { levels(looking(0)); if (!told.length) break; for (const tell of told.splice(0)) tell(); }
    const whole = Math.max(...levels(looking(0)));
    const turned = Math.max(...levels(looking(Math.PI)));
    told.length = 0;
    ground.close();
    return { whole, turned };
  };
  const without = open(false);
  expect(reasons).toEqual(new Set(['screen']));
  const kept = open(true);
  expect(reasons).toContain('perhaps');
  expect(kept.whole).toBe(without.whole);
  expect(kept.whole - kept.turned).toBeLessThanOrEqual(4);
  expect(without.whole - without.turned).toBeGreaterThan(kept.whole - kept.turned);
});
