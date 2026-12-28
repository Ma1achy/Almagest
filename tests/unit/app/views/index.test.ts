import { workerFaults } from '../../../../src/core/workers/spawn';
import { valueOf } from '../../names/value';
import { expect, it } from 'vitest';
import { viewKey } from '../../../../src/app/views/key.dev';
import { bareView, notInYet, viewCards, viewOptions } from '../../../../src/app/views/cards.dev';
import { viewByName, views } from '../../../../src/engine/render/views/debug/views.dev';
import { selectedView, selectView, type ViewHost } from '../../../../src/engine/render/views/view-choice.dev';
import { DEBUG } from '../../../../src/engine/run/config/debug-overlay';

it('offers every view of the one list, those it cannot draw as not in yet', () => {
  const options = viewOptions();
  expect(options.map(o => o.id).sort()).toEqual(views.map(v => v.id).sort());
  const drawn = options.filter(o => o.drawn).map(o => o.id);
  expect(drawn).toEqual(expect.arrayContaining(['bare', 'gas', 'ionised', 'patches', 'stars', 'tree', 'volume', 'depth', 'normals', 'overdraw', 'seams', 'waits', 'lag']));
  for (const id of drawn) expect(viewByName(id)!.onBare?.waits).toBeUndefined();
  for (const { label, drawn } of options) expect(label.endsWith(': not in yet')).toBe(!drawn);
  expect(valueOf(bareView('dust'))).toBeUndefined();
  expect(bareView('no such view')).toMatchObject({ ok: false, error: { kind: 'view', message: expect.stringContaining('Choose a view') } });
});

it('keeps each drawn view chosen on the bare session, with its key', () => {
  const session: ViewHost = { debug: { ...DEBUG }, obs: { shaderDebugMode: 0 }, markDirty() {} };
  for (const { id } of viewOptions().filter(o => o.drawn)) {
    selectView(session, id);
    expect(selectedView(session)).toBe(id);
    expect(viewKey(valueOf(bareView(id))!).length).toBeGreaterThan(0);
  }
  selectView(session, 'bare');
  expect(viewKey(valueOf(bareView('bare'))!).map(k => k.label)).toContain('Star of the catalogue');
  expect(viewKey(valueOf(bareView('patches'))!, { 4: 2, 1: 6 }).map(k => k.label)).toEqual(['Ground level 1: 6 pages', 'Ground level 4: 2 pages']);
  expect(viewKey(valueOf(bareView('patches'))!)).toEqual([{ label: 'No ground in the picture' }]);
});

it('tells an agent the same: what is drawn, with its words here, and what each of the others waits for', () => {
  const cards = viewCards([]);
  expect(cards.map(c => c.id).sort()).toEqual(viewOptions().filter(o => o.drawn).map(o => o.id).sort());
  expect(cards).toContainEqual(expect.objectContaining({ id: 'overdraw', sentence: 'Count how often each pixel is painted, before anything hides anything.' }));
  expect(notInYet(viewByName('dust')!)).toBe('Dust depth: not in yet. It waits for gas and dust in the new picture');
});

it('reports an unknown choice without leaving the visible view', () => {
  const session: ViewHost = { debug: { ...DEBUG }, obs: { shaderDebugMode: 0 }, markDirty() {} };
  selectView(session, 'patches');
  selectView(session, 'absent');
  expect(selectedView(session)).toBe('patches');
  expect(workerFaults).toContain('Choose a view from views\nabsent');
});
