import { afterEach, expect, it, vi } from 'vitest';
import { ENGINE_EVENT } from '../../../src/engine/render/gpu/recovery/state';
import type { BareSession } from '../../../src/session/index';
import { SHELF } from '../../../src/ui/universe/shelf';

const page = vi.hoisted(() => ({
  draw: undefined as ((now: number) => void) | undefined,
  world: vi.fn(),
  openTitle: vi.fn(),
  session: {
    saveOf: () => 0,
    clock: { now: 0n },
    camera: {},
    debug: {} as Pick<BareSession['debug'], 'system'>,
    control: vi.fn(),
    markDirty: vi.fn(),
    gpu: { connect: async () => {} },
    openPlace: vi.fn(),
    flat: undefined as Pick<NonNullable<BareSession['flat']>, 'startup' | 'numbers'> | undefined,
    frame: vi.fn(),
  },
}));

vi.mock('../../../src/session/index', () => ({ BareSession: class { constructor() { return page.session; } } }));
vi.mock('../../../src/session/flight/frame-loop', () => ({
  runFrameLoop: (_session: unknown, _canvas: unknown, draw: (now: number) => void) => { page.draw = draw; },
}));
vi.mock('../../../src/app/storage/work', () => ({ workStore: () => ({ ok: true, value: undefined }) }));
vi.mock('../../../src/app/visit', () => ({ asksForTools: () => false, visitControls: () => ({ enter: async () => {}, frame() {}, drawn() {} }) }));
vi.mock('../../../src/app/title', () => ({ bareTitle: () => ({ digicam: { outside: true }, frame() {}, open: page.openTitle }) }));
vi.mock('../../../src/app/world', () => ({ openBareWorld: page.world }));

afterEach(() => {
  page.session.flat = undefined;
  vi.unstubAllGlobals();
  vi.resetModules();
  vi.clearAllMocks();
});

async function start(search: string) {
  const canvas = { clientWidth: 640, clientHeight: 400 };
  vi.stubGlobal('document', Object.assign(new EventTarget(), {
    hidden: false,
    querySelector: (name: string) => name === 'canvas' ? canvas : { value: '' },
  }));
  vi.stubGlobal('location', { search });
  vi.stubGlobal('localStorage', {
    getItem: (key: string) => key === SHELF ? JSON.stringify([{ id: 5, name: 'Visit', seed: 1 }]) : null,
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
