import { afterEach, expect, it, vi } from 'vitest';
import { visitBar } from '../../../../src/app/flight/bar';
import { bareControls } from '../../../../src/app/views/controls.dev';
import { toggleInspect } from '../../../../src/app/views/inspect.dev';
import { DEBUG } from '../../../../src/engine/run/config/debug-overlay';

vi.mock('../../../../src/search/fields', () => ({
  fields: [{ id: 'land.height', name: 'Height', unit: 'm', shape: 'ground', scale: 'ground', state: 'ready' }],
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
  const controls = bareControls(session, page.canvas, new URLSearchParams('field=land.height'), visitBar());
  await vi.waitFor(() => expect(session.debug.fields?.list.map(field => field.id)).toEqual(['land.height']));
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
