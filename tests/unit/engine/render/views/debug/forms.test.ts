import { expect, it } from 'vitest';
import { plugCards } from '../../../../../../src/core/plugs/cards';
import { plugs } from '../../../../../../src/session/plug/cards';
import { viewOptions } from '../../../../../../src/app/views/cards.dev';
import { plugViewForm } from '../../../../../../src/engine/render/views/view-forms.dev';
import { viewByName, views } from '../../../../../../src/engine/render/views/debug/views.dev';
import { viewsIn } from '../../../../../../src/session/plug/register';
import { availableViews } from '../../../../../../src/session/surface/readings.dev';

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

it('marks waiting unordered plug views as not in yet across options and availableViews', () => {
  const plugged = viewsIn(plugs);
  const options = viewOptions(plugged);
  const available = availableViews();
  expect(available.ok).toBe(true);
  const listedIds = new Set((available.ok ? available.value : []).map(v => v.id));
  for (const id of ['lens-and-shutter/focus-coc', 'gpu-crowds/levels', 'light-within/diffuse', 'rock-wall/rock-faces', 'laid-records/real-sky']) {
    const card = plugged.find(v => v.id === id);
    expect(card, id).toBeDefined();
    expect(plugViewForm(id.split('/')[0]!, card!)?.waits, id).toBeTruthy();
    expect(options.find(o => o.id === id), id).toMatchObject({ drawn: false });
    expect(listedIds.has(id), id).toBe(false);
  }
});
