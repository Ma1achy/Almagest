import { expect, it, vi } from 'vitest';
import { universeFrame } from '../../../../../src/core/physics/frames/coordinates';
import { FlatBodies } from '../../../../../src/session/bodies';
import { SIDE } from '../../../../../src/session/things/ground';
import type { GroundBody } from '../../../../../src/engine/render/level/system';
import type { Eye } from '../../../../../src/engine/render/level/world';
import { FlatScene } from '../../../../../src/engine/render/debug-picture/scene';
import type { PageMaker } from '../../../../../src/kinds/land/planet/land/page/maker';
import type { Patch } from '../../../../../src/kinds/land/planet/land/ground/patch';

it('leaves a seeded ground, returns to the same vertices and makes no patch again', () => {
  const own = universeFrame();
  const body = { address: 'land', sphere: { radiusM: 6.4e6, land: { seed: 1, gravity: 9.8, oldestGyr: 4 } },
    own, view: { eye: [0, 0, 8400], axes: [[1, 0, 0], [0, -1, 0], [0, 0, 1]], focalPx: 400, widthPx: 800, heightPx: 600 } } as GroundBody;
  const ask = vi.fn<PageMaker<Patch>['ask']>((_job, done) => done({
    heightM: new Float64Array((SIDE + 1) ** 2), lowM: 0, highM: 0,
    shares: new Float32Array(), waters: new Float32Array(), names: [], warmthK: undefined, rainMYear: undefined,
  }, 1));
  const bodies = new FlatBodies(() => {}, () => ({ ask, stop() {} }));
  const level = bodies.level(), eye = {} as Eye;
  function draw() {
    bodies.begin();
    const scene = new FlatScene();
    const cells = [...level.here(body, eye)];
    for (const cell of cells) level.flat(cell, eye, scene, 5, 2);
    bodies.end();
    return cells.map(cell => cell.ground.page(cell.patch)?.pointsM);
  }
  let first = draw();
  for (let i = 0; i < 60 && bodies.late; i++) first = draw();
  expect(bodies.late).toBe(0);
  expect(first.length).toBeGreaterThan(6);
  ask.mockClear();
  bodies.begin();
  bodies.end();
  const second = draw();
  expect(ask).not.toHaveBeenCalled();
  expect(second).toEqual(first);
});

it('grows an arriving patch from the parent triangle and settles without changing the final mesh', async () => {
  const { FlatGround, patchMesh } = await import('../../../../../src/session/things/ground');
  const { nodeFields } = await import('../../../../../src/engine/render/matter/surface/soil');
  const { FADE } = await import('../../../../../src/kinds/land/planet/land/page/table');
  const radiusM = 6.4e6;
  const page = (level: number): Patch => ({
    heightM: new Float64Array((SIDE + 1) ** 2).fill(level * 100), lowM: level * 100, highM: level * 100,
    names: ['rock', 'sand'], shares: Float32Array.from({ length: (SIDE + 1) ** 2 * 2 }, (_, i) => Number(i % 2 === level % 2)),
    waters: new Float32Array((SIDE + 1) ** 2).fill(level), warmthK: undefined, rainMYear: undefined,
  });
  const maker: PageMaker<Patch> = { stop() {}, ask(job, done) { done(page(job.level), 0); } };
  const ground = new FlatGround({ seed: 1, gravity: 9.8, oldestGyr: 4 }, radiusM, () => {}, maker);
  const view = { eye: [0, 0, 8400], axes: [[1, 0, 0], [0, -1, 0], [0, 0, 1]], focalPx: 400, widthPx: 800, heightPx: 600 } as const;
  const eye = { ...view, eye: [...view.eye], axes: view.axes.map(row => [...row]) } as GroundBody['view'] & {};
  const out = new FlatScene();
  for (let i = 0; i < 2; i++) for (const p of ground.select(eye, 0)) ground.flat(out, 0, p, 2, eye);
  const child = ground.select(eye, 0).find(p => p.name.level === 1 && p.slot >= 0)!;
  const start = ground.page(child)!.pointsM;
  expect(Math.hypot(...start[0]!)).toBeCloseTo(radiusM);
  expect(Math.hypot(...start[1]!)).toBeLessThan(radiusM);
  expect(ground.page(child)!.shares[0]).toBe(1);
  expect(nodeFields(ground.page(child)!.rows!, 0)[3]).toBe(0);
  ground.select(eye, FADE / 2);
  expect(ground.page(child)!.shares[0]).toBeCloseTo(.5);
  expect(nodeFields(ground.page(child)!.rows!, 0)[3]).toBeCloseTo(.5);
  expect(Math.hypot(...ground.page(child)!.pointsM[0]!)).toBeCloseTo(radiusM + 50);
  const growingBytes = ground.bytes;
  ground.select({ ...eye, eye: [0, 0, 1e9] }, FADE + .005);
  expect(ground.bytes).toBeLessThan(growingBytes);
  ground.select(eye, FADE + .01);
  expect(ground.bytes).toBeLessThan(growingBytes);
  expect(ground.page(child)!.shares).toEqual(page(1).shares);
  expect(nodeFields(ground.page(child)!.rows!, 0)[3]).toBe(1);
  expect(ground.page(child)!.pointsM).toEqual(patchMesh(radiusM, child.name, page(1)));
  ground.close();
});

it('accounts for active ground once and releases it to the ledger when it leaves', () => {
  const bodies = new FlatBodies(() => {}, () => ({ ask() {}, stop() {} }));
  const body = { own: universeFrame(), address: 'land', sphere: { radiusM: 6400000, land: { seed: 8, gravity: 9, oldestGyr: 4 } },
    view: { eye: [0, 0, 8400], axes: [[1, 0, 0], [0, -1, 0], [0, 0, 1]], widthPx: 800, heightPx: 600, focalPx: 400 } } as GroundBody;
  const level = bodies.level();
  bodies.begin();
  level.here(body, {} as Eye);
  bodies.end();
  const first = bodies.ledger.usage();
  expect(first.pinnedBytes).toBeGreaterThan(0);
  expect(first.pinnedBytes).toBe(first.bytes);
  bodies.begin();
  bodies.end();
  expect(bodies.ledger.usage()).toMatchObject({ bytes: first.bytes, pinnedBytes: 0 });
  bodies.ledger.background();
  expect(bodies.ledger.bytes).toBe(0);
});

it('asks for the six roots of each nearby world once and withdraws them on leaving', async () => {
  const { positionAt, childFrame } = await import('../../../../../src/core/physics/frames/coordinates');
  const frame = childFrame(universeFrame(), { kind: 'system', id: 'near', radius: 1000, unitPc: 1 });
  const spheres = [1, 2].map(seed => ({ id: String(seed), position: [0, 0, 0] as [number, number, number], temperatureK: 290, radiusM: 100, land: { seed, gravity: 9, oldestGyr: 4 } }));
  const systems = [{ scene: { frame, spheres, time: 0n, detailed: spheres.length }, frames: { scene: frame, known: [] } }];
  const ask = vi.fn<PageMaker<Patch>['ask']>(), stop = vi.fn();
  const ground = new FlatBodies(() => {}, () => ({ ask, stop }));
  function look(offset: number) {
    ground.begin();
    ground.end(systems, positionAt(frame, [0, 0, offset]));
  }
  look(2000);
  expect(ask).not.toHaveBeenCalled();
  look(500);
  look(400);
  expect(ask).toHaveBeenCalledTimes(12);
  expect(ask.mock.calls.every(([job, , , why]) => job.level === 0 && why === 'nearby')).toBe(true);
  expect(stop).not.toHaveBeenCalled();
  look(2000);
  expect(stop).toHaveBeenCalledTimes(2);
});

it('makes only the searched world coarse when the system is distant but open', async () => {
  const { positionAt, childFrame } = await import('../../../../../src/core/physics/frames/coordinates');
  const frame = childFrame(universeFrame(), { kind: 'system', id: '10/273/448/247/0>8/12/3/0/17', radius: 1000, unitPc: 1 });
  const spheres = [1, 2].map(seed => ({ id: String(seed), position: [0, 0, 0] as [number, number, number],
    temperatureK: 290, radiusM: 100, land: { seed, gravity: 9, oldestGyr: 4 } }));
  const systems = [{ scene: { frame, spheres, time: 0n, detailed: spheres.length }, frames: { scene: frame, known: [] } }];
  const ask = vi.fn<PageMaker<Patch>['ask']>(), stop = vi.fn();
  const ground = new FlatBodies(() => {}, () => ({ ask, stop }));
  const eye = positionAt(frame, [0, 0, 2000]);
  ground.begin();
  ground.end(systems, eye, undefined, frame.id + '>2>unknown');
  expect(ground.faults).toHaveLength(1);
  expect(ask).not.toHaveBeenCalled();
  ground.begin();
  ground.end(systems, eye, undefined, frame.id + '>2');
  expect(ground.faults).toEqual([]);
  expect(ask).toHaveBeenCalledTimes(6);
  expect(ask.mock.calls.every(([job, , , why]) => job.land.seed === 2 && why === 'search')).toBe(true);
  ground.begin();
  ground.end(systems, eye);
  expect(stop).toHaveBeenCalledOnce();
});
