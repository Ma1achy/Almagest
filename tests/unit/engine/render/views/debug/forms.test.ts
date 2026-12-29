import { expect, it } from 'vitest';
import { plugCards } from '../../../../../../src/core/plugs/cards';
import { viewByName, views } from '../../../../../../src/engine/render/views/debug/views.dev';

it('gets every engine form including panels from its own view card', () => {
  for (const { id, onBare } of views) {
    if (!onBare || id.startsWith('levels/')) continue;
    const plug = plugCards.find(card => card.views?.some(view => view.id === id && view.order !== undefined));
    expect(plug, 'Declare ' + id + ' on a plug').toBeDefined();
    if (plug?.id !== 'engine-debug' && plug?.id !== 'picture-readings') continue;
    expect(plug.views!.find(view => view.id === id)?.onBare, 'Declare the form for ' + id + ' on its view card').toBeDefined();
  }
});

it('reads the panel, units, colours and availability from the cards', () => {
  expect(viewByName('lag')?.onBare?.panel).toBe('lag');
  expect(viewByName('points')?.onBare?.look).toMatchObject({ what: 'tiles', unit: 'marks', channel: [0, 0, 1, 0] });
  expect(viewByName('size')?.onBare?.look?.colours).toEqual(viewByName('points')?.onBare?.look?.colours);
  expect(viewByName('photometric')?.onBare?.waits).toContain('light');
});
