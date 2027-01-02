import { afterEach, expect, it, vi } from 'vitest';
import { childFrame, PC_PER_KM, universeFrame } from '../../../../../src/core/physics/frames/coordinates';
import { FlatScene, waterRows } from '../../../../../src/engine/render/debug-picture/scene';
import type { FlatFrame, Host } from '../../../../../src/engine/render/frame/hosts';
import { waterLater } from '../../../../../src/engine/render/waters/pass.gpu';
import { wavesKey } from '../../../../../src/engine/render/waters/part';
import { isUnderWay, Passing } from '../../../../../src/engine/run/level/passing';
import { WORLDS } from '../../../../../src/makers/land/planet-sites/living/record';
import { strictGpuDevice } from '../picture/strict-device';
import { waterVertex, waveTable } from '../../../helpers/water';

afterEach(() => { vi.restoreAllMocks(); vi.unstubAllGlobals(); });

function sea() {
  const scene = new FlatScene(), body = scene.space(childFrame(universeFrame(), { id: 'water', kind: 'body', unitPc: PC_PER_KM / 1000 })), words = new Float32Array(waterRows.rows * 4);
  waterRows.writeSome({ location: [0, 0, 0, 5], boundary: [0.00465, 1, 100, 0] }, words);
  for (const at of [[-30, -30, -100], [90, -30, -100], [-30, 90, -100]] as const) waterVertex(scene, body, at, words.subarray(8));
  waveTable(scene, [[0, 0, 0, 0]]);
  scene.volumes.hold({ key: wavesKey(body), revision: 1, data: new Float32Array(4) });
  return { scene } as unknown as FlatFrame;
}

// source: OURS, a device whose search for the waves is done when the test says so
async function opened(frame: FlatFrame) {
  const gpu = strictGpuDevice(), build = gpu.createComputePipelineAsync.getMockImplementation()!;
  let end!: (how: 'made' | 'refused') => void;
  gpu.createComputePipelineAsync.mockImplementation(asked => asked.label !== 'Water surface' ? build(asked)
    : new Promise((done, no) => { end = how => { if (how === 'made') done(build(asked)); else no(Error('refused')); }; }));
  const host: Host<FlatFrame> = await waterLater({ device: gpu.device } as never).comes!(frame, false, true)!();
  const passing = new Passing(1);
  return { host, passing, settle: async (how: 'made' | 'refused') => { end(how); await new Promise(go => setTimeout(go)); },
    frame: (afterMs: number) => { passing.frame(passing.nowS + afterMs / 1000); host.prepare({ ...frame, passing }); return Number(host.surfaceRevision!.replace('risen ', '')); } };
}

it('shows an even sea until the search is made, and lets the waves rise by the step of every arrival, in frames that are asked for', async () => {
  const { host, passing, settle, frame } = await opened(sea());
  expect([frame(16), frame(16)]).toEqual([0, 0]);
  expect(host.waiting).toBe(true);
  await settle('made');
  const risen: number[] = [];
  for (let i = 0; i < 40; i++) {
    risen.push(frame(1000 / 60));
    expect(isUnderWay(passing), `frame ${i}`).toBe(risen[i] !== 1);
  }
  expect(host.waiting).toBe(false);
  risen.forEach((share, i) => expect(share, `frame ${i}`).toBeCloseTo(Math.min(1, (i + 1) / 24), 6));
});

it('lets a slow frame count for no more than a quarter of the rise', async () => {
  const { settle, frame } = await opened(sea());
  frame(16);
  await settle('made');
  expect(frame(5000)).toBeCloseTo(0.25, 6);
});

it('has the waves whole at once where no even sea was ever shown', async () => {
  const empty = { scene: new FlatScene(), bodies: [] } as unknown as FlatFrame, wet = sea(), { host, passing, settle } = await opened(wet);
  host.prepare({ ...empty, passing });
  host.prepare({ ...wet, scene: Object.assign(Object.create(wet.scene), { volumes: new Map() }) } as unknown as FlatFrame);
  await settle('made');
  host.prepare({ ...wet, passing: passing.frame(9) });
  expect(host.surfaceRevision).toBe('risen 1');
});

it('keeps the even sea when the search cannot be made', async () => {
  const { host, settle, frame } = await opened(sea());
  frame(16);
  await settle('refused');
  expect([frame(16), frame(16)]).toEqual([0, 0]);
  expect(host.waiting).toBe(false);
});

it('asks for the light of a world with seas before its water is open, and for none of a dry one', () => {
  const later = waterLater({ device: {} } as never);
  expect([WORLDS.wet, WORLDS.dry].map(planet => later.expects!({ planet: { ...planet, seed: 1 } }))).toEqual([true, false]);
  expect(later.volumeShaderParts!().map(({ id }) => id)).toEqual(['waters']);
});
