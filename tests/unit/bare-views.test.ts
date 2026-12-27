import { expect, it } from 'vitest';
import { viewKey } from '../../src/app/bare-key';
import { bareView, viewOptions } from '../../src/app/bare-views';
import { views } from '../../src/engine/debug-views';
import { selectedView, selectView, type ViewHost } from '../../src/engine/view-choice';
import { DEBUG } from '../../src/engine/config';

it('offers every view of the one list, those it cannot draw as not in yet', () => {
  const options = viewOptions();
  expect(options.map(o => o.id).sort()).toEqual(views.map(v => v.id).sort());
  expect(options.filter(o => o.drawn).map(o => o.id).sort()).toEqual(['bare', 'gas', 'ionised', 'patches', 'stars', 'tree', 'volume']);
  for (const { label, drawn } of options) expect(label.endsWith(': not in yet')).toBe(!drawn);
  expect(bareView('dust')).toBeUndefined();
  expect(() => bareView('no such view')).toThrow('Choose a view');
});

it('keeps each drawn view chosen on the bare session, with its key', () => {
  const session: ViewHost = { debug: { ...DEBUG }, obs: { shaderDebugMode: 0 }, renderer: { bare: true }, markDirty() {} };
  for (const { id } of viewOptions().filter(o => o.drawn)) {
    selectView(session, id);
    expect(selectedView(session)).toBe(id);
    expect(viewKey(bareView(id)!).length).toBeGreaterThan(0);
  }
  selectView(session, 'bare');
  expect(viewKey(bareView('bare')!).map(k => k.label)).toContain('Star of the catalogue');
  expect(viewKey(bareView('patches')!, { 4: 2, 1: 6 }).map(k => k.label)).toEqual(['Ground level 1: 6 pages', 'Ground level 4: 2 pages']);
  expect(viewKey(bareView('patches')!)).toEqual([{ label: 'No ground in the picture' }]);
});
