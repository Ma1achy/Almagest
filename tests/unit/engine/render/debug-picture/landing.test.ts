import { expect, it, vi } from 'vitest';
import { Passing } from '../../../../../src/engine/run/level/passing';
import { universeFrame } from '../../../../../src/core/physics/frames/coordinates';
import { STORE, texelM } from '../../../../../src/core/math/geometry/cube';
import { FlatBodies } from '../../../../../src/session/bodies';
import { SIDE } from '../../../../../src/session/things/ground';
import type { GroundBody } from '../../../../../src/engine/render/level/system';
import type { Eye } from '../../../../../src/engine/render/level/world';
import { FlatScene } from '../../../../../src/engine/render/debug-picture/scene';
import { pageRelief } from '../../../../../src/engine/render/ground/relief';
import type { PageMaker } from '../../../../../src/kinds/land/planet/land/page/maker';
import { FADE } from '../../../../../src/kinds/land/planet/land/page/table';
import type { Patch } from '../../../../../src/kinds/land/planet/land/ground/patch';

it('leaves a seeded ground, returns to the same vertices and makes no patch again', () => {
  const own = universeFrame();
  const body = { address: 'land', sphere: { radiusM: 6.4e6, land: { seed: 1, gravity: 9.8, oldestGyr: 4 } },
    own, view: { eye: [0, 0, 8400], axes: [[1, 0, 0], [0, -1, 0], [0, 0, 1]], focalPx: 400, widthPx: 800, heightPx: 600 } } as GroundBody;
  const height = new Float32Array(2 * STORE ** 2);
  const ask = vi.fn<PageMaker<Patch>['ask']>((job, done) => done({
    heightM: new Float64Array((SIDE + 1) ** 2), lowM: 0, highM: 0,
    shares: new Float32Array(), waters: new Float32Array(), names: [], warmthK: undefined, rainMYear: undefined,
    ...job.relief && { relief: pageRelief({ height }, SIDE, texelM(job.radiusM, job.level)) },
  }, 1));
  const bodies = new FlatBodies(() => {}, () => ({ ask, stop() {} }));
  const level = bodies.level(), eye = {} as Eye;
  let nowS = 0;
  function draw() {
    bodies.begin([], new Passing(nowS += FADE));
    const scene = new FlatScene();
    const cells = [...level.here(body, eye)];
    for (const cell of cells) level.flat(cell, eye, scene, 5, 2);
    bodies.end();
    return new Map(cells.map(cell => [cell.address, cell.ground.page(cell.patch)?.pointsM]));
  }
  const settled = () => {
    let drawn = draw();
    for (let i = 0, quiet = 0; i < 600 && quiet < 4; i++) { quiet = bodies.late || bodies.sheets || bodies.refining || bodies.passing || bodies.roomWaits.pages ? 0 : quiet + 1; drawn = draw(); }
    return drawn;
  };
  const first = settled();
  expect(bodies.late).toBe(0);
  expect(bodies.sheets).toBe(0);
  expect(bodies.refining).toBe(false);
  expect(bodies.passing).toBe(false);
  expect(ask.mock.calls.some(([job]) => job.relief)).toBe(true);
  expect(first.size).toBeGreaterThan(6);
  ask.mockClear();
  bodies.begin();
  bodies.end();
  const second = settled();
  expect(ask).not.toHaveBeenCalled();
  expect(second).toEqual(first);
});

it('grows a patch without texels out of its parent by its size in the picture, whatever the hour, and gives its room back on leaving', async () => {
  const { FlatGround, patchMesh } = await import('../../../../../src/session/things/ground');
  const { nodeFields } = await import('../../../../../src/engine/render/matter/surface/soil');
  const radiusM = 6.4e6;
  const page = (level: number): Patch => ({
    heightM: new Float64Array((SIDE + 1) ** 2).fill(level * 100), lowM: level * 100, highM: level * 100,
    names: ['rock', 'sand'], shares: Float32Array.from({ length: (SIDE + 1) ** 2 * 2 }, (_, i) => Number(i % 2 === level % 2)),
    waters: new Float32Array((SIDE + 1) ** 2).fill(level), warmthK: undefined, rainMYear: undefined,
  });
  const maker: PageMaker<Patch> = { stop() {}, ask(job, done) { done(page(job.level), 0); } };
  const ground = new FlatGround({ seed: 1, gravity: 9.8, oldestGyr: 4, planet: { giant: {} } } as never, radiusM, () => {}, maker);
  const from = (upKm: number) => ({ eye: [0, 0, 6400 + upKm], axes: [[1, 0, 0], [0, -1, 0], [0, 0, 1]], focalPx: 100, widthPx: 800, heightPx: 600 }) as GroundBody['view'] & {};
  const look = (upKm: number) => {
    const view = from(upKm);
    for (let i = 0; i < 4; i++) for (const p of ground.select(view, true)) ground.flat(new FlatScene(), 0, p, view);
    return ground.select(view, true).find(p => p.name.level === 1 && p.name.face === 4 && !p.name.i && !p.name.j && p.slot >= 0);
  };
  const parts: number[] = [];
  let first: ReturnType<typeof look>, whole = 0, partly = 0;
  for (let upKm = 60_000; upKm > 3000; upKm *= .98) {
    const child = look(upKm);
    if (!child) continue;
    first ??= child;
    const { shares, rows, pointsM } = ground.page(child)!, share = shares[1]!;
    expect(nodeFields(rows!, 0)[3]).toBeCloseTo(share, 2);
    expect(Math.hypot(...pointsM[0]!)).toBeCloseTo(radiusM + 100 * share, 0);
    parts.push(share);
    if (share > 0 && share < 1) partly = upKm;
    if (share === 1) whole ||= upKm;
  }
  expect(parts[0]).toBe(0);
  expect(parts.at(-1)).toBe(1);
  parts.forEach((share, i) => { if (i) { expect(share).toBeGreaterThanOrEqual(parts[i - 1]!); expect(share - parts[i - 1]!).toBeLessThan(.13); } });
  expect(ground.swapShare).toBeLessThan(1);
  const child = look(whole)!;
  expect(ground.page(child)!.pointsM).toEqual(patchMesh(radiusM, child.name, page(1)));
  look(partly);
  const { bytes } = ground;
  look(1e6);
  expect(ground.bytes).toBeLessThan(bytes);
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

it('starts a globe ahead in its system and at once from three pixels, and leaves the ball standing until all six roots are there', async () => {
  const { positionAt, childFrame } = await import('../../../../../src/core/physics/frames/coordinates');
  const { Jobs } = await import('../../../../../src/engine/run/jobs/queue');
  const { WORLDS } = await import('../../../../../src/makers/land/planet-sites/living/record');
  const planet = { ...WORLDS.wet, seed: 90210 }, radiusM = 6.4e6;
  const frame = childFrame(universeFrame(), { kind: 'system', id: 'near', radius: 1e13, unitPc: 1 });
  const land = { seed: planet.seed, gravity: planet.gravity, oldestGyr: 3, planet };
  const spheres = [{ id: 'a', position: [0, 0, 0] as [number, number, number], temperatureK: 290, radiusM, land }];
  const systems = [{ scene: { frame, spheres, time: 0n, detailed: 1 }, frames: { scene: frame, known: [] } }];
  const jobs = new Jobs({ size: 4, stop() {}, run: () => new Promise(() => {}) });
  const asked: string[] = [], request = vi.spyOn(jobs, 'request').mockImplementation((_plan, job, _data, reason) => {
    asked.push(job + ' ' + reason);
    return job === 'charter' || job === 'climate' ? Promise.resolve({} as never) : new Promise<never>(() => {});
  });
  const ground = new FlatBodies(() => {}, () => ({ ask: vi.fn(), stop() {} }), () => jobs);
  const look = async (distanceM: number, nowS = 0) => {
    ground.begin([], new Passing(nowS));
    ground.end(systems, positionAt(frame, [0, 0, distanceM]), undefined, undefined, 500);
    await vi.dynamicImportSettled();
  };
  await look(500 * radiusM);
  await look(400 * radiusM);
  const globes = () => asked.filter(job => job.startsWith('globe'));
  expect(asked[0]).toBe('charter nearby');
  expect(globes()).toEqual(['globe nearby']);
  await look(150 * radiusM);
  expect(globes()).toEqual(['globe nearby', 'globe screen']);
  request.mockRestore();
  jobs.stop();

  const replies: (() => void)[] = [], out = new FlatScene();
  const bare = new FlatBodies(() => {}, () => ({ stop() {}, ask: (_job, done) => { replies.push(() => done({
    heightM: new Float64Array((SIDE + 1) ** 2), lowM: 0, highM: 0, shares: new Float32Array(), waters: new Float32Array(), names: [], warmthK: undefined, rainMYear: undefined }, 1)); } }));
  const body = { own: universeFrame(), address: 'land', distanceM: 1e7, sphere: { radiusM, land: { seed: 8, gravity: 9, oldestGyr: 4 } },
    view: { eye: [0, 0, 8400], axes: [[1, 0, 0], [0, -1, 0], [0, 0, 1]], widthPx: 800, heightPx: 600, focalPx: 400 } } as unknown as GroundBody;
  const level = bare.level(), cells = () => { bare.begin(); const all = [...level.here(body, {} as Eye)]; for (const cell of all) level.flat(cell, {} as Eye, out, 5, 2); bare.end(); return all.length; };
  expect(cells()).toBe(0);
  expect(replies).toHaveLength(6);
  for (const reply of replies.splice(0, 5)) reply();
  expect(cells()).toBe(0);
  expect(bare.waiting).toBe(1);
  replies.splice(0, 1)[0]!();
  let shown = 0;
  for (let k = 0; k < 100 && !shown; k++) { shown = cells(); await vi.dynamicImportSettled(); }
  expect(shown).toBeGreaterThanOrEqual(6);
  expect(bare.unmade).toBe(0);
});

it('asks for a globe sooner once the eye comes on so fast that the world is seen before it can be made', async () => {
  const { positionAt, childFrame } = await import('../../../../../src/core/physics/frames/coordinates');
  const { Jobs } = await import('../../../../../src/engine/run/jobs/queue');
  const { WORLDS } = await import('../../../../../src/makers/land/planet-sites/living/record');
  const planet = { ...WORLDS.wet, seed: 90211 }, radiusM = 6.4e6;
  const frame = childFrame(universeFrame(), { kind: 'system', id: 'near', radius: 1e13, unitPc: 1 });
  const land = { seed: planet.seed, gravity: planet.gravity, oldestGyr: 3, planet };
  const spheres = [{ id: 'a', position: [0, 0, 0] as [number, number, number], temperatureK: 290, radiusM, land }];
  const systems = [{ scene: { frame, spheres, time: 0n, detailed: 1 }, frames: { scene: frame, known: [] } }];
  const jobs = new Jobs({ size: 4, stop() {}, run: () => new Promise(() => {}) });
  const asked: string[] = [], request = vi.spyOn(jobs, 'request').mockImplementation((_plan, job, _data, reason) => {
    asked.push(job + ' ' + reason);
    return new Promise<never>(() => {});
  });
  const ground = new FlatBodies(() => {}, () => ({ ask: vi.fn(), stop() {} }), () => jobs);
  const look = async (distanceM: number, nowS = 0) => {
    ground.begin([], new Passing(nowS));
    ground.end(systems, positionAt(frame, [0, 0, distanceM]), undefined, undefined, 500);
    await vi.dynamicImportSettled();
  };
  await look(500 * radiusM, 1);
  await look(400 * radiusM, 61);
  expect(asked).toEqual(['charter nearby']);
  await look(200 * radiusM, 62);
  await look(180 * radiusM, 62.1);
  expect(asked).toEqual(['charter nearby', 'charter going']);
  request.mockRestore();
});

it('asks the dated ground face for resolved district pages of the ordinary globe', async () => {
  const own = universeFrame();
  const land = { seed: 1, gravity: 9.8, oldestGyr: 4 };
  const place = { galaxy: '10/263/248/270/0', star: [0, 0, 0, 0, 24222] as const, body: 'C3' };
  const body = { address: 'land', sphere: { radiusM: 400, land }, place,
    own, system: own, view: { eye: [0, 0, 5000], axes: [[1, 0, 0], [0, -1, 0], [0, 0, 1]], focalPx: 400, widthPx: 800, heightPx: 600 } } as GroundBody;
  const resolved = { ...land, reliefSites: [] };
  const seen: { address: string; moment: bigint }[] = [];
  const take = (async () => ({ ok: true, value: { of: async (asked: typeof seen[number]) => {
    seen.push(asked);
    return { ok: true, value: { radiusM: 400, land, pageLand: () => resolved } };
  } } })) as import('../../../../../src/universe/address/faces').Take;
  let delivered!: () => void;
  const started = new Promise<void>(resolve => { delivered = resolve; });
  const ask = vi.fn<PageMaker<Patch>['ask']>(() => delivered());
  const bodies = new FlatBodies(() => {}, () => ({ ask, stop() {} }));
  const level = bodies.level(undefined, undefined, { take, moment: 92n });
  bodies.begin();
  level.here(body, {} as Eye);
  await started;
  expect(seen[0]?.address).toContain('10/263/248/270/0>0/0/0/0/24222>C3>ground ');
  expect(seen[0]?.moment).toBe(92n);
  expect(ask.mock.calls[0]![0].land).toBe(resolved);
  bodies.end();
});
