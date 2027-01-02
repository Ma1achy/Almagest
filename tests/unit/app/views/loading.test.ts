import { afterEach, expect, it, vi } from 'vitest';
import { visitControls } from '../../../../src/app/visit';
import { answerFrame } from '../../../../src/session/frames';
import { jobTimes } from '../../../../src/engine/run/profile/job-times';
import type { BareSelection } from '../../../../src/session/selection';
import type { BareSession } from '../../../../src/session';
import type { BareRequest } from '../../../../src/engine/render/frame/choice';
import { defaultCamera } from '../../../../src/engine/render/camera/flight/state';
import { sessionFor, visitCanvas } from '../../engine/render/frame/session';

const calls = vi.hoisted(() => ({
  controls: vi.fn((_session: BareSession, _canvas: HTMLCanvasElement, _query: URLSearchParams, _flight: unknown, _asked: unknown) => ({ button: vi.fn(() => ({ setAttribute: vi.fn() })), steerLook: vi.fn() })),
  bar: { button: vi.fn(() => ({ setAttribute: vi.fn() })) },
  watch: vi.fn(() => vi.fn()),
  panel: vi.fn(() => vi.fn()),
  hands: vi.fn(() => ({ steer: {}, frame: vi.fn() })),
}));
vi.mock('../../../../src/app/flight/bar', () => ({ visitBar: () => calls.bar }));
vi.mock('../../../../src/app/views/controls.dev', () => ({ bareControls: calls.controls }));
vi.mock('../../../../src/app/measure/frame/late.dev', () => ({ watchFrames: calls.watch }));
vi.mock('../../../../src/app/views/picture.dev', () => ({ barePanel: calls.panel }));
vi.mock('../../../../src/app/flight/hands', () => ({ bareHands: calls.hands }));
vi.mock('../../../../src/app/views/world.dev', () => ({ worldControls: () => vi.fn() }));
vi.mock('../../../../src/app/quiet', () => ({ loadInQuiet: vi.fn() }));
afterEach(() => { vi.unstubAllGlobals(); vi.clearAllMocks(); });

it.each(['', 'numbers=0'])('opens the requested view once on entry and honours %s', async flags => {
  const canvas = visitCanvas();
  const session = sessionFor(1, defaultCamera(), undefined, canvas);
  const visit = visitControls(session, canvas, new URLSearchParams('view=patches&' + flags), () => false, vi.fn());
  visit.frame(1);
  visit.drawn(true);
  await vi.dynamicImportSettled();
  expect(calls.controls).not.toHaveBeenCalled();
  expect(calls.watch).not.toHaveBeenCalled();
  expect(calls.panel).not.toHaveBeenCalled();
  visit.show();
  await visit.enter();
  await vi.dynamicImportSettled();
  expect(calls.controls).toHaveBeenCalledOnce();
  const [received, element, query, flight, asked] = calls.controls.mock.calls[0]!;
  expect(received).toBe(session);
  expect(element).toBe(canvas);
  expect(query.get('view')).toBe('patches');
  expect(flight).toBe(calls.bar);
  expect(asked).toMatchObject({ value: { view: 'patches' } });
  expect(calls.watch).toHaveBeenCalledOnce();
  expect(calls.panel).toHaveBeenCalledTimes(flags ? 0 : 1);
});

it('brings the hands that steer right after the first picture, before anything is touched', async () => {
  const canvas = visitCanvas(), session = sessionFor(1, defaultCamera(), undefined, canvas), numbers = { firstMs: null as number | null };
  Object.defineProperty(session, 'flat', { value: { numbers } });
  const visit = visitControls(session, canvas, new URLSearchParams(), () => false, vi.fn(), false);
  await visit.enter();
  visit.drawn(false);
  await vi.dynamicImportSettled();
  expect(calls.hands).not.toHaveBeenCalled();
  numbers.firstMs = 1;
  visit.drawn(true);
  await vi.dynamicImportSettled();
  expect(calls.hands).toHaveBeenCalledOnce();
});

it('steers from behind the menu, before the bar of the page was ever shown', async () => {
  const canvas = visitCanvas(), session = sessionFor(1, defaultCamera(), undefined, canvas), numbers = { firstMs: null as number | null };
  Object.defineProperty(session, 'flat', { value: { numbers } });
  const visit = visitControls(session, canvas, new URLSearchParams(), () => true, vi.fn(), false);
  expect(await visit.steer()).toBeUndefined();
  numbers.firstMs = 1;
  expect(await visit.steer()).toBeDefined();
  expect(calls.hands).toHaveBeenCalledOnce();
});

it('loads developer views on a published page only when tools are asked for', async () => {
  const canvas = visitCanvas();
  const session = sessionFor(1, defaultCamera(), undefined, canvas);
  const quiet = visitControls(session, canvas, new URLSearchParams('view=plain'), () => false, vi.fn(), false);
  await quiet.enter();
  await vi.dynamicImportSettled();
  expect(calls.controls.mock.calls.length).toBe(0);
  expect(calls.watch.mock.calls.length).toBe(0);
  expect(calls.panel.mock.calls.length).toBe(0);

  const light = visitControls(session, canvas, new URLSearchParams('view=light-picture/plain'), () => false, vi.fn(), false);
  await light.enter();
  await vi.dynamicImportSettled();
  expect(calls.controls.mock.calls.length).toBe(0);

  const asked = visitControls(session, canvas, new URLSearchParams('tools=1'), () => false, vi.fn(), false);
  await asked.enter();
  await vi.dynamicImportSettled();
  expect(calls.controls.mock.calls.length).toBe(1);
  expect(calls.watch.mock.calls.length).toBe(1);
  expect(calls.panel.mock.calls.length).toBe(1);

  const debugView = visitControls(session, canvas, new URLSearchParams('view=patches'), () => false, vi.fn(), false);
  await debugView.enter();
  await vi.dynamicImportSettled();
  expect(calls.controls.mock.calls.length).toBe(2);
});

it('loads the worker overlay and timing log only when requested and forwards each span once', async () => {
  const selection = { answer: () => ({ result: {}, transfer: [] }) } as unknown as BareSelection;
  const request = { debug: {} } as BareRequest;
  const frames = [await answerFrame(selection, request, vi.fn())];
  expect(selection.overlay).toBeUndefined();
  expect(jobTimes.log).toBeUndefined();
  request.profile = request.debug.showAxesAndDustBox = true;
  frames.push(await answerFrame(selection, request, vi.fn()));
  expect(selection.overlay).toBeTypeOf('function');
  const span = { lane: 'maker', name: 'tiles', startMs: 1, ms: 2 };
  jobTimes.log!.note(span);
  frames.push(await answerFrame(selection, request, vi.fn()));
  frames.push(await answerFrame(selection, request, vi.fn()));
  expect(frames.map(({ result }) => result.spans)).toEqual([undefined, undefined, [span], undefined]);
});
