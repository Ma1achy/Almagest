import { expect, it } from 'vitest';
import { makeDefaultDebugConfig } from '../../../../../../src/engine/render/camera/defaults';
import { WORLD_KINDS } from '../../../../../../src/kinds/shared/registry/world';
import { isSnapshot, levelViews, viewByName, views } from '../../../../../../src/engine/render/views/debug/views.dev';
import { liveView, selectedView, selectView, viewControl, whenLeft, type ViewHost } from '../../../../../../src/engine/render/views/view-choice.dev';

it('lists the levels of every host and kind with the other views', () => {
  expect(new Set(views.map(v => v.id)).size).toBe(views.length);
  for (const name of levelViews) {
    const view = viewByName('levels/' + name)!;
    expect(view.levels).toBe(name);
    expect(view.live).toBe(true);
  }
  expect(viewByName('universe')?.levels).toBe('universe');
  expect(viewByName('stars')?.levels).toBeUndefined();
  expect(levelViews.slice(-WORLD_KINDS.length)).toEqual(WORLD_KINDS.map(kind => kind.id).sort());
});
it('switches off what a view asked for when another is chosen', () => {
  const s: ViewHost = { debug: makeDefaultDebugConfig(), obs: {}, markDirty() {} };
  let off = 0;
  selectView(s, 'universe');
  expect(liveView(s)?.id).toBe('levels/universe');
  whenLeft(s, () => { off++; });
  selectView(s, 'photometric');
  selectView(s, 'depth');
  expect(off).toBe(1);
});
it('has one choice for the photograph, the cells, the snapshots and the bare picture', () => {
  const s: ViewHost = { debug: makeDefaultDebugConfig(), obs: {}, markDirty() {} };
  for (const { id } of views) {
    selectView(s, id);
    expect(selectedView(s)).toBe(id);
  }
  selectView(s, 'bare');
  selectView(s, 'tree');
  expect(selectedView(s)).toBe('tree');
  expect(s.debug).toMatchObject({ showOctree: true, octreeChannel: 'whole' });
  selectView(s, 'dust');
  expect(selectedView(s)).toBe('dust');
  expect(s.obs.shaderDebugMode).toBe(1);
  const offered = Object.values(viewControl(s).options);
  expect(offered.filter(id => isSnapshot(viewByName(id)!))).toEqual([]);
  expect(offered).toContain('bare');
  expect(isSnapshot(viewByName('empty')!)).toBe(true);
});
