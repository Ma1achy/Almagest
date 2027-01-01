import { recovery } from '../../../../src/app/storage/recovery';
import { expect, it, vi } from 'vitest';
import { BareWorld } from '../../../../src/app/world';
import { enterFlyFromOrbit } from '../../../../src/engine/render/camera/flight/state';
import { childFrame, universeFrame } from '../../../../src/core/physics/frames/coordinates';
import { BareRenderer } from '../../../../src/engine/render/frame/render.gpu';
import type { BareAnswer, BareRequest } from '../../../../src/engine/render/frame/choice';
import { PRESETS } from '../../../../src/makers/cosmos/galaxy/presets/galaxies';
import type { FlatHost } from '../../../../src/engine/render/debug-picture/pass.gpu';
import { FrameLight } from '../../../../src/engine/render/debug-picture/light';
import { STELLAR_POINT_FLOATS } from '../../../../src/makers/cosmos/galaxy/types';
import { BareSession } from '../../../../src/session/index';

const root = universeFrame();
const first = childFrame(root, { id: '9/1/0/0/0', kind: 'galaxy', unitPc: 5000 });
const second = childFrame(root, { id: '9/2/0/0/0', kind: 'galaxy', unitPc: 8000, cell: [0, 1, 0] });

function page() {
  const session = new BareSession({} as HTMLCanvasElement, { seed: 1, at: null }, {}, () => {}, recovery(undefined));
  const host = { see: () => false, view: { nowS: 0 }, webMarks: { count: 0 }, picture: { needs: () => false, laidRows: () => 0 }, light: new FrameLight(), redraw: vi.fn() } as unknown as FlatHost;
  const prepare = vi.fn(), requests: BareRequest[] = [];
  const worker = { postMessage: (data: BareRequest) => requests.push(structuredClone(data)), terminate() {} } as unknown as Worker;
  const flat = session.hosts.flat = new BareRenderer(host, session.gpu, { worker: () => worker, learn() {}, font: {} },
    { prepare, draw: () => false, readings: [] });
  session.orbitIn({ frame: first, params: PRESETS.spiral }, false);
  const render = () => flat.render(session, false, 0);
  const answer = (extras: Partial<BareAnswer>) => {
    const eye = requests.at(-1)!;
    const data = { coarse: false, spaces: [], edits: [], reading: { eye, ms: {}, faults: [] }, ...extras };
    worker.onmessage!({ data } as MessageEvent);
  };
  render();
  return { flat, session, prepare, requests, render, answer };
}

it('holds the picture after a leap to another galaxy and saves its own axes before the worker catches up', () => {
  const { session, prepare, answer, render } = page();
  answer({});
  enterFlyFromOrbit(session.camera);
  session.orbitIn({ frame: second, params: PRESETS.barred });
  render();
  expect(prepare).not.toHaveBeenCalled();
  const world = new BareWorld(session, new URLSearchParams(), undefined, () => {});
  expect(new URLSearchParams(world.saved().hash).get('at')).toBe(second.id);
  expect(world.name()).toBe(second.id);
  answer({});
  render();
  expect(prepare.mock.calls.at(-1)![0].frames.scene.id).toBe(second.id);
});

it('cannot pick a star from old axes while the destination only has its first dots', async () => {
  const { session, answer, render } = page();
  const base = new Float32Array(STELLAR_POINT_FLOATS);
  const structure = { params: PRESETS.spiral, anchors: [] } as unknown as BareAnswer['structure'];
  answer({ base, structure });
  expect([...(await session.survey()).renderer.heldStars()][0]).toBe(base);
  enterFlyFromOrbit(session.camera);
  session.orbitIn({ frame: second, params: PRESETS.barred });
  const travel = await session.survey();
  expect([...travel.renderer.heldStars()]).toHaveLength(0);
  render();
  answer({});
  expect([...travel.renderer.heldStars()]).toHaveLength(0);
  expect(travel.renderer.structure).toBeNull();
  render();
  const arrived = base.slice();
  answer({ base: arrived, structure: { ...structure!, params: PRESETS.barred } });
  expect([...travel.renderer.heldStars()][0]).toBe(arrived);
});

it('returns a galaxy answer to the click that asked for it during another inquiry', async () => {
  const { flat, requests, render, answer } = page();
  answer({});
  const one = flat.inquire({ of: 'late' });
  render();
  const first = requests.at(-1)!;
  const two = flat.inquire({ of: 'galaxy', at: [3, 4] });
  answer({ inquiryId: first.inquiryId, told: { late: [] } });
  render();
  const second = requests.at(-1)!;
  expect(second.inquire?.of).toBe('galaxy');
  expect(second.inquiryId).not.toBe(first.inquiryId);
  answer({ inquiryId: second.inquiryId, told: null });
  expect(await one).toEqual({ ok: true, value: { late: [] } });
  expect(await two).toEqual({ ok: true, value: null });
});

it('reports the failed inquiry if the picture closes with a galaxy click in flight', async () => {
  const { flat } = page();
  const pointed = flat.inquire({ of: 'galaxy', at: [3, 4] });
  flat.destroy();
  expect(await pointed).toEqual({ ok: false, error: { kind: 'picture failed', say: 'Picture closed' } });
});

it('keeps each galaxy frame known when the eye orbits another and returns', () => {
  const { session } = page();
  session.orbitIn({ frame: second, params: PRESETS.barred }, false);
  expect(session.flightFrames().known).toContain(first);
  expect(session.params).toBe(PRESETS.barred);
  session.orbitIn({ frame: first, params: PRESETS.spiral }, false);
  expect(session.flightFrames().known).toContain(second);
  expect(session.flightFrames().known.filter(f => f.id === first.id)).toHaveLength(1);
  expect(session.params).toBe(PRESETS.spiral);
});
