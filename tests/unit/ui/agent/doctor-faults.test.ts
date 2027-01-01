import { expect, it } from 'vitest';
import { CORE_CHECKS } from '../../../../src/ui/agent/doctor.dev';
import { plugs } from '../../../../src/session/plug/cards';
import { commonIn } from '../../../../src/universe/common';
import { failed } from '../../../../src/core/result';

const camera = () => ({ width: 320, height: 240, mode: 'fly', azDeg: 0, inclDeg: 0, zoom: 1, orbitDistance: 1, flyPos: [0, 0, 0], flyQuat: [0, 0, 0, 1], fovYDeg: 50 });
const sound = () => ({
  gpu: { phase: 'ready', faults: {} as { refusal?: { frames: number; why: string } } }, camera: camera(), clock: { now: 0n, seconds: 0 }, debug: {}, held: false, changed: false, uncapped: false,
  flat: { waiting: false, startup: { firstLightMs: 1 }, numbers: { framesPerSecond: 60, worstMs: 5, late: 0, error: '' }, host: { stats: { frame: 1 }, bytes: 1 },
    answer: { reading: { late: [], faults: [], over: 0, chosen: {}, eye: { address: 'a' } } } },
});
const lineOf = (of: string, session: ReturnType<typeof sound>) => CORE_CHECKS.map(check => check(session as never)).find(line => line.of === of)!;

const planted: readonly [of: string, plant: (s: ReturnType<typeof sound>) => void][] = [
  ['graphics', s => { s.gpu.phase = 'lost'; }],
  ['graphics', s => { s.gpu.faults.refusal = { frames: 7, why: 'Binding size 143 MB is larger than 128 MB' }; }],
  ['frames', s => { s.flat.numbers.worstMs = 500; }],
  ['what is wanted', s => { (s.flat.answer.reading.late as string[]).push('a tile'); }],
  ['errors', s => { s.flat.numbers.error = 'planted'; }],
  ['levels', s => { s.flat.answer.reading.over = 3; }],
  ['things', s => { (s.flat.answer.reading as { leftOut?: number }).leftOut = 4; }],
  ['the eye', s => { s.camera.fovYDeg = NaN; }],
  ['the clock', s => { (s.clock as { now: unknown }).now = 'never'; }],
  ['the system', s => { (s as Record<string, unknown>).travel = { stars: { system: { bodies: [{ id: 'A1', radius: NaN }] } } }; }],
  ['memory', s => { s.flat.host.bytes = NaN; }],
];

it('has a planted fault for every core check, and each one bites', () => {
  expect([...new Set(planted.map(([of]) => of))]).toEqual(CORE_CHECKS.map(check => check(sound() as never).of));
  for (const [of, plant] of planted) {
    expect(lineOf(of, sound()).state, of).toBe('healthy');
    const session = sound();
    plant(session);
    expect(lineOf(of, session).state, `${of} did not see its planted fault`).not.toBe('healthy');
  }
});

// The systems whose own check stays healthy when nothing it reads loads: each still needs a planted fault. The list only shrinks.
const UNPROVED: readonly string[] = [
  'atlas-worlds', 'black-holes', 'doors', 'field-guide', 'giant-fall', 'gpu-crowds', 'gpu-memory', 'interiors', 'interstellar', 'jets',
  'laid-records', 'long-lens', 'sight', 'small-and-dark', 'star-life', 'star-tree', 'vehicles', 'work-queue', 'world-sound',
];

it.each([['motion-render', 'light'], ['reef', 'waters'], ['primordial', 'ages'], ['strange-worlds', 'interior']])('reports what %s could not load before a visit', async (id, face) => {
  const plug = plugs.find(plug => plug.id === id)!;
  const how = commonIn({}), ask = { seed: 1, how, moment: 0n, address: null };
  const take = async (asked: string) => failed({ kind: 'not-loaded', face: asked, why: 'planted' });
  expect(await plug.doctor!(ask, take)).toMatchObject({ state: 'fails', says: expect.stringContaining(`${face} did not load: planted`) });
});

it('has every system check say so when nothing it reads loads', { timeout: 120_000 }, async () => {
  const how = commonIn({ imagined: 1, peoples: 1 }), take = async (face: string) => ({ ok: false as const, error: { kind: 'not-loaded' as const, face, why: 'planted' } });
  const blind: string[] = [];
  for (const plug of plugs.filter(p => p.doctor)) {
    const told = await plug.doctor!({ seed: 1, how, moment: 0n, address: null }, take as never);
    if (!told || told.state === 'healthy') blind.push(plug.id);
  }
  expect(blind.sort()).toEqual([...UNPROVED].sort());
});


it('checks the live frame without opening faces and reports each deep check as it runs', async () => {
  const { doctor } = await import('../../../../src/ui/agent/doctor.dev');
  const events: string[] = [];
  const session = {
    ...sound(), obs: {}, markDirty() {},
    faces: async () => {
      events.push('faces');
      return { cards: [{ ...plugs[0], doctor: () => { events.push('check'); } }], take: () => undefined };
    },
  };
  const nothing = { late: [], coarse: [], caps: [], stages: [], inside: [], refusals: [], refusalsDropped: 0, ground: [], over: 0, leftOut: 0, chosen: {} };
  Object.assign(session.flat, { askAside: async () => ({ ok: true, value: nothing }) });
  Object.assign(session.flat.host, { picture: { states: () => ({}) }, scanLight() {} });
  const waits = { turn: async () => undefined };
  await doctor(session as never, undefined, true, waits);
  expect(events).toEqual([]);
  const full = await doctor(session as never, undefined, false, { ...waits, doctorProgress: step => { events.push(step.ms === undefined ? 'start' : 'done'); } });
  expect(events).toEqual(['faces', 'start', 'check', 'done']);
  expect(full.timings).toEqual([{ id: plugs[0]!.id, ms: expect.any(Number) }]);
});

it('reports the ground levels that actually reached the frame', async () => {
  const { lod } = await import('../../../../src/ui/agent/more.dev');
  const session = sound();
  Object.assign(session.flat.answer, { groundLevels: { 2: 4, 9: 1 } });
  expect(lod(session as never, undefined).groundLevels).toEqual({ 2: 4, 9: 1 });
});
