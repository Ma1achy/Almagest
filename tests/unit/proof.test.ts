import { describe, expect, it } from 'vitest';
import { BANDS_UM, MILLENNIUM, PROOFS, proofTable, type ProofEngine, type Readings } from '../../src/app/measure/proof';
import { Missing } from '../../src/app/measure/missing';
import { bends, blackBody, clockReading, orbitError, starlight } from '../../src/app/measure/proof-laws';
import { defaultCamera } from '../../src/core/camera';
import { bodyFrame } from '../../src/engine/body/frame';
import { twoSuns, systemFrames } from '../../src/engine/body/scene';
import { flightFrames, sceneFrame } from '../../src/universe/scene-frames';
import { placed, systemFrame } from '../../src/engine/body/system';
import { makeSystem } from '../../src/universe/systems/make';
import { UniverseClock } from '../../src/universe/clock';
import { STAND, WIDE } from '../../src/engine/solid/visitor';
import { acrossSeam } from '../../src/app/measure/proof-feet';
import { unit, len, along } from '../../src/engine/solid/vec';
import { proofRows } from '../../src/ui/rows';
import type { Digicam } from '../../src/ui/digicam';

function good(): Readings {
  return {
    frames: { path: ['universe', 'galaxy', 'system', 'body', 'body'], radiusShare: 1, maxOffsetM: 1e10, nearM: STAND, errorMm: .01 },
    detail: { levels: [6, 3, 1], held: 10, limit: 20, deepest: 2, texelPx: 1.1, targetPx: 1.2, late: 0, bricks: 20, brickLevel: 5, overflow: 0, stars: 400, starLevels: 3 },
    field: { address: '10/1/2/3/0', recordBytes: 128, changed: 0, backCos: 1,
      skies: [1, 2, 3].map(i => ({ octants: Array(8).fill(10), expected: 80, radiusMpc: 5, separationMpc: 100 * i })) },
    clock: { elapsed: MILLENNIUM, returned: 0n, bodies: 4, movedM: 5, changed: 0, orbits: 3, residual: 1e-8 },
    spectrum: { wavelengthsUm: [...BANDS_UM], ...blackBody(5772) },
    light: { source: 'A', samples: ['surface', 'volume', 'point'].map((kind, i) => ({ kind, distanceM: i + 2, flux: 1 / (i + 2) ** 2, expected: 1 / (i + 2) ** 2 })) },
    lens: bends(),
    hosts: ['surface', 'volume', 'points'].map(host => ({ host, kind: host, draws: 1, bytes: 80 })),
    feet: { stood: true, driftM: .0001, walkedM: 2, pages: 2, crossed: true, wallGapM: WIDE, pushM: .0003 },
    cost: { liveBytes: 4000, draws: 6, passes: ['march', 'display'], still: ['display'], timesMs: { march: 1.4 }, canTime: true },
  };
}
const fake = (data: Readings) => Object.fromEntries(Object.entries(data).map(([key, value]) => [key, async () => value])) as ProofEngine;
const faults: { [K in keyof Readings]: (r: Readings[K]) => void } = {
  frames: r => r.errorMm = 2,
  detail: r => r.limit = 9,
  field: r => r.skies[2]!.octants[1] = 0,
  clock: r => r.changed++,
  spectrum: r => r.sumWm2 *= 1.1,
  light: r => r.samples[1]!.flux *= 2,
  lens: r => r.gridRad *= 2,
  hosts: r => r[2]!.draws = 0,
  feet: r => r.pushM = .1,
  cost: r => r.still = r.passes,
};

describe('engine proof', () => {
  it('opens through the command from the developer menu', async () => {
    const calls: string[] = [];
    const menu = { engine: {}, runCommand: (line: string) => calls.push(line), heard() {} } as unknown as Digicam;
    proofRows(menu, [])[0]!.run!();
    expect(calls).toEqual(['proof']);
  });
  it('has one entry per reading and a plain text row each', async () => {
    expect(PROOFS.map(p => p.id)).toEqual(Object.keys(good()));
    const rows = await Promise.all(PROOFS.map(p => p.check(fake(good()))));
    expect(proofTable(rows).split('\n')).toHaveLength(11);
  });
  for (const p of PROOFS) it(p.name + ' catches a fault, a missing reading, and non-finite numbers', async () => {
    const data = good(), engine = fake(data);
    const ok = await p.check(engine);
    expect(ok.status, ok.measured).toBe('pass');
    expect(ok.measured).toMatch(/\d/);
    const plant = <K extends keyof Readings>(id: K) => faults[id](data[id]);
    plant(p.id);
    expect((await p.check(engine)).status).toBe('fail');
    const check = (read: () => unknown) => p.check({ ...engine, [p.id]: read });
    expect((await check(() => { throw new Missing('No device'); })).status).toBe('missing');
    expect((await check(() => ({}))).status).toBe('missing');
    expect((await check(() => ({ invalid: NaN }))).status).toBe('fail');
    expect((await check(() => { throw Error('broken'); })).status).toBe('fail');
  });
  it('detects a displaced orbit even if replay reproduces it', async () => {
    const system = makeSystem({ seed: 7, mass: 1, age: 4, metals: 0, stars: 1 });
    const frame = systemFrame(system, sceneFrame(1), [0, 0, 0]), clock = new UniverseClock(42n);
    const get = async () => placed(system, frame, clock.now, null);
    const result = await clockReading(clock, system, get);
    expect(result.orbits).toBeGreaterThan(0);
    expect(result.residual).toBeLessThan(1e-6);
    expect(result.movedM).toBeGreaterThan(0);
    expect(result.changed).toBe(0);
    expect(clock.now).toBe(42n);
    const scene = await get();
    scene.spheres[0]!.position[1] += 1e10;
    expect(orbitError(system, scene).residual).toBeGreaterThan(1e-6);
  });
  it('uses the packed source, not the theoretical answer, at all three distances', () => {
    const scene = twoSuns(), green: [number, number][] = [[.55, 1]];
    const f = bodyFrame(scene, defaultCamera(320, 200), flightFrames(1, systemFrames(scene)), { channels: [green, green, green], z: 0 });
    expect(starlight(f, green).samples[0]!.flux).toBeLessThan(starlight(f, green).samples[0]!.expected);
    scene.spheres = scene.spheres.filter(s => s.id !== 'moon');
    const clear = bodyFrame(scene, defaultCamera(320, 200), flightFrames(1, systemFrames(scene)), { channels: [green, green, green], z: 0 });
    const original = starlight(clear, green);
    expect(new Set(original.samples.map(s => s.distanceM)).size).toEqual(3);
    for (const sample of original.samples) expect(sample.flux / sample.expected).toBeCloseTo(1, 5);
    clear.sources[1] = 0;
    expect(starlight(clear, green).samples[0]!.flux).toBe(0);
  });
  it('puts the near wall of the engine cottage beyond the seam', () => {
    const step = acrossSeam(unit([.11, 1, -.32]), { radiusM: 6e6, height: () => 0, version: () => 0, gravity: 10 });
    const end = along(step.start, step.ahead, 2);
    expect(step.page(end).i - step.page(step.start).i).toBe(1);
    expect(len(step.start)).toBeCloseTo(6e6 + STAND);
  });
});

it('regenerates the catalogue record and measures the local rate at three distant tiles', async () => {
  const { sharedCatalogue } = await import('../../src/app/bench/load-place');
  const { findPlace } = await import('../../src/app/bench/places');
  const { ETA_NOW } = await import('../../src/universe/cosmology');
  const { mat3ToQuat } = await import('../../src/core/camera');
  const { facing } = await import('../../src/ui/travel');
  const { fieldProbe } = await import('../../src/app/measure/proof-field');
  const p = findPlace('galaxy'), record = sharedCatalogue(p.seed).recordNow(p.where.galaxy, ETA_NOW);
  const probe = fieldProbe(record, p.seed);
  const camera = defaultCamera(256, 144);
  camera.mode = 'fly';
  camera.flyQuat = mat3ToQuat(facing(probe.look, [0, 0, 1]).flat());
  const field = await probe.read(camera, async () => {});
  const result = await PROOFS.find(p => p.id === 'field')!.check(fake({ ...good(), field }));
  expect(result.status, result.measured).toEqual('pass');
});

it('walks the real collision mesh over a page seam and detects an absent wall', async () => {
  const { footsteps } = await import('../../src/app/measure/proof-feet');
  const { inFrame } = await import('../../src/engine/stand');
  const { sorted } = await import('../../src/engine/solid/bodies');
  const { laidBuilding } = await import('../../src/kinds/laid-building');
  const n = unit([.11, 1, -.32]);
  const solid = { frame: { id: 'test/A' }, ground: { id: 'test/A/ground' }, radius: 6e6, height: () => 0 };
  const at = { n, sphere: { id: 'A', gravity: 10 }, row: 0 };
  const seam = acrossSeam(n, { radiusM: solid.radius, height: solid.height, version: () => 0, gravity: 10 });
  const bodies = sorted(laidBuilding.solid!.faces(seam.house));
  const rows = [[1, 0, 0], [0, 1, 0], [0, 0, 1]].map(axis => inFrame(seam.turn, axis as [number, number, number]));
  const wall = { name: 'cottage', what: 'cottage', at: seam.offset, r: 10, rows, bodies, part: 0 };
  let there = false;
  const mock = { look() {}, async draw() {}, session: { clock: { now: 0n }, flightFrames: () => ({ solid: [solid] }),
    renderer: { inspection: { land: { under: at, table: { find: (p: { i: number }) => p.i } } },
      things: { put() { there = true; }, drop() { there = false; } }, solids: { about: () => [wall] } } } };
  const read = () => footsteps(mock as unknown as Parameters<typeof footsteps>[0]);
  const proof = PROOFS.find(p => p.id === 'feet')!;
  const result = await proof.check({ ...fake(good()), feet: read });
  expect(there).toBe(false);
  expect(result.status, result.measured).toEqual('pass');
  wall.at = along(wall.at, seam.ahead, 15);
  expect((await proof.check({ ...fake(good()), feet: read })).status).toEqual('fail');
});

it('shows missing host readings and still reports a failed law', async () => {
  const data = good(), proof = PROOFS.find(p => p.id === 'light')!;
  data.light.missing = 'No per-host reading';
  expect((await proof.check(fake(data))).status).toBe('missing');
  data.light.samples[1]!.flux = 0;
  expect((await proof.check(fake(data))).status).toBe('fail');
});
