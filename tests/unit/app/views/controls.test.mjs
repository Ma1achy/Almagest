import { afterEach, expect, it, vi } from 'vitest';
import { visitBar } from '../../../../src/app/flight/bar';
import { bareControls } from '../../../../src/app/views/controls.dev';
import { toggleInspect } from '../../../../src/app/views/inspect.dev';
import { universeFrame } from '../../../../src/core/physics/frames/coordinates';
import { FlatScene } from '../../../../src/engine/render/debug-picture/scene';
import { ask, choose, make } from '../../../../src/engine/render/level/choice';
import { DEBUG } from '../../../../src/engine/run/config/debug-overlay';
import { viewWords } from '../../../../src/session/views/view-words.dev';
import { emptyReading, makeTestEye } from '../../engine/render/level/sample';

vi.mock('../../../../src/search/fields', () => ({
  fields: [{ id: 'land.relief', name: 'Height', unit: 'm', shape: 'ground', scale: 'ground', state: 'ready' }],
}));

const createPage = async () => {
  const { fakePage } = await import('../../../../tools/cli/twin/dom.mjs');
  const page = fakePage(undefined, 320, 240);
  vi.stubGlobal('document', page.document);
  vi.stubGlobal('Option', function (text, value) { return { text, value }; });
  return page;
};

afterEach(() => vi.unstubAllGlobals());

it('leaves a field requested in the URL when the visitor chooses another view', async () => {
  const page = await createPage();
  const session = {
    obs: { shaderDebugMode: 0 }, debug: { ...DEBUG }, viewing: {}, markDirty: vi.fn(),
  };
  const controls = bareControls(session, page.canvas, new URLSearchParams('field=land.relief'), visitBar());
  await vi.waitFor(() => expect(session.debug.fields?.list.map(field => field.id)).toEqual(['land.relief']));
  const list = page.document.querySelectorAll('select').find(node => node.getAttribute('aria-label') === 'View');
  list.value = 'patches';
  list.dispatchEvent({ type: 'change' });
  expect(session.debug.fields).toBeUndefined();
  expect(controls.view().id).toBe('patches');
  expect(list.value).toBe('patches');
});

it('sends a quoted command argument as one word from Inspect', async () => {
  const page = await createPage();
  const ask = vi.fn(async () => ({ value: {} }));
  vi.stubGlobal('window', { almagest: { ask } });
  toggleInspect();
  try {
    page.document.querySelectorAll('input')[0].value = 'plugs "stellar nurseries"';
    page.document.querySelectorAll('button').find(node => node.textContent === 'Ask').click();
    await vi.waitFor(() => expect(ask).toHaveBeenCalledWith(['plugs', 'stellar nurseries']));
  } finally {
    toggleInspect();
  }
});

it('waits for an address-requested plug view until its parent level is reached, then takes it', async () => {
  const chooseReading = (levels, roots) => {
    const eye = { ...makeTestEye(universeFrame(), [0, 0, 0], 0n), focalPx: 100 };
    const reading = emptyReading(eye);
    const world = { roots, levels };
    const asked = ask(world, reading, { address: 'root' }, roots);
    make(world, reading, choose(world, reading, asked, { errorPx: 1, budget: 64 }), new FlatScene());
    return reading;
  };
  const galaxyOnly = chooseReading({
    galaxies: { here: () => [{ address: 'g0' }], size: () => ({ distanceM: 10, radiusM: 5, errorM: 0 }), children: () => [], flat: () => {} },
  }, ['galaxies']);
  const withGround = chooseReading({
    systems: { here: () => [{ address: 's0' }], size: () => ({ distanceM: 10, radiusM: 10, errorM: 5 }), children: () => ['ground'], flat: () => {} },
    ground: { here: () => [{ address: 'g0' }], size: () => ({ distanceM: 10, radiusM: 1, errorM: 0 }), children: () => [], flat: () => {} },
  }, ['systems']);

  const page = await createPage();
  const session = {
    obs: { shaderDebugMode: 0 }, debug: { ...DEBUG }, viewing: {}, markDirty: vi.fn(), flat: undefined,
  };
  const controls = bareControls(session, page.canvas, new URLSearchParams('view=reef/cover'), visitBar(), viewWords('reef/cover'));
  await vi.waitFor(() => expect(controls.message.textContent).toMatch(/waiting/i));
  expect(controls.message.textContent).toMatch(/ground/i);
  expect(session.debug.system).toBeUndefined();

  session.flat = { answer: { reading: galaxyOnly } };
  controls.steerLook();
  expect(session.debug.system).toBeUndefined();
  expect(controls.message.textContent).toMatch(/ground/i);

  session.flat = { answer: { reading: withGround } };
  controls.steerLook();
  expect(session.debug.system).toBe('reef/cover');
  expect(controls.message.textContent).toBe('');
  controls.view();
  const firstList = page.document.querySelectorAll('select').find(node => node.getAttribute('aria-label') === 'View');
  expect(firstList.value).toBe('reef/cover');
  expect(session.markDirty).toHaveBeenCalled();

  const second = {
    obs: { shaderDebugMode: 0 }, debug: { ...DEBUG }, viewing: {}, markDirty: vi.fn(), flat: undefined,
  };
  const secondControls = bareControls(second, page.canvas, new URLSearchParams('view=reef/cover'), visitBar(), viewWords('reef/cover'));
  await vi.waitFor(() => expect(secondControls.message.textContent).toMatch(/waiting/i));
  const list = page.document.querySelectorAll('select').filter(node => node.getAttribute('aria-label') === 'View').at(-1);
  list.value = 'patches';
  list.dispatchEvent({ type: 'change' });
  second.flat = { answer: { reading: withGround } };
  secondControls.steerLook();
  expect(second.debug.system).toBe('patches');
});
