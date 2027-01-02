import { afterEach, expect, it, vi } from 'vitest';
import { ENGINE_EVENT } from '../../../src/engine/render/gpu/recovery/state';
import type { BareSession } from '../../../src/session/index';
import { buildSave, saveHash } from '../../../src/names/saving/write';
import { UniverseChanges } from '../../../src/names/change/updates';
import { LEFT } from '../../../src/ui/saving/left';
import { SHELF } from '../../../src/ui/universe/shelf';

const page = vi.hoisted(() => ({
  draw: undefined as ((now: number) => void) | undefined,
  world: vi.fn(),
  openTitle: vi.fn(),
  steer: vi.fn(async () => undefined),
  opened: vi.fn(),
  restored: vi.fn(async () => ({ ok: true })),
  session: {
    keeping: async () => undefined,
    faces: async () => undefined,
    saveOf: () => 0,
    clock: { now: 0n },
    camera: {},
    debug: {} as Pick<BareSession['debug'], 'system'>,
    control: vi.fn(),
    markDirty: vi.fn(),
    gpu: { connect: async () => {} },
    openPlace: vi.fn(),
    whenOpened: async () => {},
    flat: undefined as Pick<NonNullable<BareSession['flat']>, 'startup' | 'numbers'> | undefined,
    frame: vi.fn(),
  },
}));

vi.mock('../../../src/session/index', () => ({ BareSession: class { constructor(_canvas: unknown, destination: unknown) { page.opened(destination); return page.session; } } }));
vi.mock('../../../src/session/flight/frame-loop', () => ({
  runFrameLoop: (_session: unknown, _canvas: unknown, draw: (now: number) => void) => { page.draw = draw; },
}));
vi.mock('../../../src/app/storage/work', () => ({ workStore: () => ({ ok: true, value: undefined }) }));
vi.mock('../../../src/app/visit', () => ({ asksForTools: () => false, visitControls: () => ({ enter: async () => {}, steer: page.steer, show() {}, frame() {}, drawn() {} }) }));
vi.mock('../../../src/app/title', () => ({ bareTitle: () => ({ digicam: { outside: true }, frame() {}, open: page.openTitle }) }));
vi.mock('../../../src/app/picture/door', async original => ({ ...await original<typeof import('../../../src/app/picture/door')>(), restorePicture: page.restored, connectPictures: () => undefined }));
vi.mock('../../../src/app/world', () => ({ openBareWorld: page.world }));

afterEach(() => {
  page.session.flat = undefined;
  vi.unstubAllGlobals();
  vi.resetModules();
  vi.clearAllMocks();
});

async function start(search: string, hash = '', left: string | null = null) {
  const canvas = { clientWidth: 640, clientHeight: 400 };
  vi.stubGlobal('document', Object.assign(new EventTarget(), {
    hidden: false,
    querySelector: (name: string) => name === 'canvas' ? canvas : { value: '' },
  }));
  vi.stubGlobal('location', { search, hash });
  vi.stubGlobal('localStorage', {
    getItem: (key: string) => key === SHELF ? JSON.stringify([{ id: 5, name: 'Visit', seed: 1 }]) : key === LEFT ? left : null,
  });
  vi.stubGlobal('window', new EventTarget());
  vi.stubGlobal('navigator', { gpu: {} });
  vi.stubGlobal('devicePixelRatio', 1);

  await import('../../../src/app/main');
  await vi.dynamicImportSettled();
}

it('uses the saved slot for changes before the full shelf loads', async () => {
  await start('?save=5');
  expect(page.world).not.toHaveBeenCalled();
  expect(page.session.saveOf()).toBe(5);

  page.session.frame.mockReturnValueOnce({ held: false });
  page.draw!(1);
  await vi.dynamicImportSettled();
  expect(page.world).toHaveBeenCalledOnce();
});

it('opens the title screen when the worker refuses the first picture', async () => {
  await start('');
  expect(page.openTitle).not.toHaveBeenCalled();
  page.session.flat = {
    startup: { firstLightMs: undefined } as NonNullable<BareSession['flat']>['startup'],
    numbers: { error: 'The first stars have not formed yet' } as NonNullable<BareSession['flat']>['numbers'],
  };
  page.draw!(1);
  await vi.dynamicImportSettled();
  expect(page.openTitle).toHaveBeenCalledOnce();
});

it('opens the title screen when the graphics device could not connect', async () => {
  await start('');
  window.dispatchEvent(new CustomEvent(ENGINE_EVENT, { detail: { state: 'stopped', text: 'Graphics unavailable' } }));
  await vi.dynamicImportSettled();
  expect(page.openTitle).toHaveBeenCalledOnce();
});

const pictured = () => {
  page.session.flat = { startup: {} as NonNullable<BareSession['flat']>['startup'], numbers: { firstMs: 1 } as NonNullable<BareSession['flat']>['numbers'] };
  page.draw!(1);
};

it('goes home after the first picture of the bare address', async () => {
  await start('');
  expect(page.steer).not.toHaveBeenCalled();
  pictured();
  await vi.dynamicImportSettled();
  expect(page.steer).toHaveBeenCalled();
});

it('opens the place of a link and neither Earth nor the place that was left last', async () => {
  const left = JSON.stringify({ made: 5, view: { hash: 'seed=9&save=5&time=3', universe: 9, moment: '3', name: 'Left', when: 0 } });
  await start('', saveHash(buildSave({ changes: new UniverseChanges({ seed: 7 }), moment: 44n })), left);
  expect(page.opened).toHaveBeenCalledWith(expect.objectContaining({ seed: 7, time: 44n }));
  expect(page.session.saveOf()).toBe(0);
  pictured();
  await vi.dynamicImportSettled();
  expect(page.steer).not.toHaveBeenCalled();
  expect(page.restored).toHaveBeenCalledOnce();
});
