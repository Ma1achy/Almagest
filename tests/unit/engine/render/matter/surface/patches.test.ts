import { expect, it, vi } from 'vitest';
import { failed, succeeded } from '../../../../../../src/core/result';
import { universeFrame } from '../../../../../../src/core/physics/frames/coordinates';
import { visibleBands } from '../../../../../../src/core/physics/matter/substances/paint';
import { FlatScene } from '../../../../../../src/engine/render/debug-picture/scene';
import type { FlatFrame } from '../../../../../../src/engine/render/frame/hosts';
import type { SurfaceFaces } from '../../../../../../src/engine/render/matter/surface/answers';
import { SurfacePatches } from '../../../../../../src/engine/render/matter/surface/patches';
import { ROCK_AT, SOIL_NODES, SOIL_WORDS, DEPOSIT_WORDS, HEADER } from '../../../../../../src/engine/render/matter/surface/soil';
import { proofLandformHistories, rockFaceFromHistory } from '../../../../../../src/makers/land/terrain/rock-look/records';
import { isUnderWay, Passing } from '../../../../../../src/engine/run/level/passing';
import { placeKey } from '../../../../../../src/universe/address/place-key';
import { SECOND } from '../../../../../../src/universe/time/clock';

const address = placeKey({ galaxy: '10/1/2/3/0', star: [4, 5, 6, 0, 1], body: 'A1' });
const turn = () => new Promise(done => setTimeout(done, 0));

function ground() {
  const rock = rockFaceFromHistory(42, address, proofLandformHistories()[1]!.history), asked = { picture: 0, rocks: 0, deposits: 0 }, state = { lost: false, slow: 0 };
  let move: (keys: readonly string[]) => void = () => {};
  const picture = { moved(hear: typeof move) { move = hear; return () => {}; }, async of() {
    asked.picture++;
    for (let i = 0; i < state.slow; i++) await turn();
    return state.lost ? failed({ kind: 'not-loaded', face: 'picture', why: 'lost hand' }) : succeeded({ palette: (names: readonly string[]) => succeeded({ rows: names.map(() => undefined) }), rockAt: async () => { asked.rocks++; return rock; } });
  } };
  const substances = { of: async () => succeeded({ atDeposits: async () => succeeded({ deposits: () => { asked.deposits++; const none = failed({ kind: 'part-not-in-yet', what: 'minerals' }); return { minerals: none, waters: none, transport: none, climate: succeeded({ windMS: [0, 0, 0], snowCover: 0, annualRunoffMYr: 0, soilWetness: 0.5, kelvin: 280, sunlightWm2: 0 }) }; } }) }) };
  const light = { of: async () => succeeded({ daylight: () => succeeded({ radiusM: 6e6 }), incident: () => succeeded({}) }) };
  const take = async (name: string) => succeeded(name === 'substances' ? substances : name === 'light' ? light : picture);
  const patches = new SurfacePatches({ picture, light, substances, take } as unknown as SurfaceFaces, () => {}), tell = vi.fn(), passing = new Passing();
  const frame = (moment: bigint, here = true) => {
    const scene = new FlatScene(), start = scene.soil.next();
    scene.space(universeFrame());
    scene.soil.floats[start + HEADER + 11] = 10;
    const batch = { address, names: ['soil'], ranges: [], firstPage: 0, pages: 1, vertices: 96, frame: 0 };
    patches.collect({ scene, passing: passing.frame(performance.now() / 1000), reading: { selectionId: 1, eye: { time: moment, focalPx: 800 }, choices: [], made: [], soil: { batches: here ? [batch] : [] } }, surface: { hits: true } } as unknown as FlatFrame, visibleBands, tell);
    return { laid: patches.soil.length, rock: scene.soil.floats.slice(start + ROCK_AT, start + ROCK_AT + 8).some(Boolean), kelvin: scene.soil.floats[start + SOIL_WORDS - SOIL_NODES * DEPOSIT_WORDS + 5] };
  };
  return { patches, passing, frame, asked, state, tell, move: () => { move([address]); } };
}
const whole = { laid: 1, rock: true, kelvin: 280 };

it('draws the ground without the rocks that are still on their way, and calls only ground without an answer missing', async () => {
  const { frame, patches, passing } = ground();
  expect(frame(0n).laid).toBe(0);
  expect([patches.waiting, patches.unopened]).toEqual([true, true]);
  const bare = await vi.waitFor(() => { const shown = frame(0n); expect(shown.laid).toBe(1); return shown; }, { interval: 1 });
  expect(bare.rock).toBe(false);
  expect([patches.waiting, patches.unopened]).toEqual([true, false]);
  await vi.waitFor(() => { expect(frame(0n)).toEqual(whole); });
  expect([patches.waiting, patches.unopened, isUnderWay(passing)], 'the rock still passes in').toEqual([true, false, true]);
  await vi.waitFor(() => { expect(frame(0n)).toEqual(whole); expect([patches.waiting, patches.unopened, isUnderWay(passing)]).toEqual([false, false, false]); });
});

it('lacks nothing of the ground in any frame while the clock runs, and reads it again once a second at most', async () => {
  const { frame, asked, state } = ground();
  await vi.waitFor(() => { expect(frame(0n)).toEqual(whole); });
  state.slow = 3;
  const before = { ...asked };
  for (let i = 1n; i <= 120n; i++) { expect(frame(i * SECOND / 60n), `frame ${i}`).toEqual(whole); await turn(); }
  expect(asked.picture - before.picture).toBeLessThanOrEqual(2);
  for (let i = 1n; i <= 60n; i++) { expect(frame(i * 100n * SECOND), `fast frame ${i}`).toEqual(whole); await turn(); }
  expect([asked.rocks, asked.deposits]).toEqual([before.rocks, before.deposits]);
});

it('lacks nothing when the eye turns away for two frames and back, and asks nothing again', async () => {
  const { frame, asked } = ground();
  await vi.waitFor(() => { expect(frame(0n)).toEqual(whole); });
  const before = { ...asked };
  for (let away = 0; away < 2; away++) expect(frame(0n, false).laid).toBe(0);
  expect(frame(0n)).toEqual(whole);
  expect(asked).toEqual(before);
});

it('keeps the ground while it is read again after a change and when that reading is lost', async () => {
  const { frame, asked, state, tell, move } = ground();
  await vi.waitFor(() => { expect(frame(0n)).toEqual(whole); });
  const before = asked.picture;
  state.lost = true;
  move();
  await vi.waitFor(() => { expect(frame(0n)).toEqual(whole); expect(asked.picture).toBeGreaterThan(before); });
  await turn();
  expect(frame(0n)).toEqual(whole);
  expect(tell).toHaveBeenCalledWith(address, { kind: 'not-loaded', face: 'picture', why: 'lost hand' });
});
