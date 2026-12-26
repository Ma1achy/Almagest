import { readFileSync } from 'node:fs';
import { build, type Rollup } from 'vite';
import { expect, it } from 'vitest';
import { WgslExec, WgslParser } from 'wgsl_reflect/wgsl_reflect.module.js';
import config from '../../vite.config';
import { isSnapshot, levelViews, viewByName, views } from '../../src/engine/debug-views';
import { liveView, selectedView, selectView, viewControl, whenLeft, type ViewHost } from '../../src/engine/view-choice';

it('lists the levels of every host and kind with the other views', () => {
  expect(new Set(views.map(v => v.id)).size).toBe(views.length);
  for (const name of levelViews) {
    const view = viewByName('levels/' + name)!;
    expect(view.levels).toBe(name);
    expect(view.live).toBe(true);
  }
  expect(viewByName('universe')?.levels).toBe('universe');
  expect(viewByName('stars')?.levels).toBeUndefined();
});
it('switches off what a view asked for when another is chosen', () => {
  const s = { debug: {}, obs: {}, markDirty() {} } as ViewHost;
  let off = 0;
  selectView(s, 'universe');
  expect(liveView(s)?.id).toBe('levels/universe');
  whenLeft(s, () => { off++; });
  selectView(s, 'photometric');
  selectView(s, 'depth');
  expect(off).toBe(1);
});
it('has one choice for the photograph, the cells, the snapshots and the bare picture', () => {
  const renderer = { bare: false }, setBare = (on: boolean) => { renderer.bare = on; };
  const s = { debug: {}, obs: {}, renderer, setBare, markDirty() {} } as unknown as ViewHost;
  for (const { id } of views) {
    selectView(s, id);
    expect(selectedView(s)).toBe(id);
  }
  selectView(s, 'bare');
  selectView(s, 'tree');
  expect(renderer.bare).toBe(true);
  expect(s.debug).toMatchObject({ showOctree: true, octreeChannel: 'whole' });
  selectView(s, 'dust');
  expect(renderer.bare).toBe(false);
  expect(s.obs.shaderDebugMode).toBe(1);
  const offered = Object.values(viewControl(s).options);
  expect(offered.filter(id => isSnapshot(viewByName(id)!))).toEqual([]);
  expect(offered).toContain('bare');
  expect(isSnapshot(viewByName('steps')!)).toBe(true);
});
it('keeps every view in the published build', async () => {
  // What a development server alone does is to change a kind while it runs (engine/jobs.ts); nothing that a view reads may wait for it.
  for (const file of ['engine/surface/draws', 'engine/surface/points', 'engine/surface/planes', 'engine/body/planes', 'kinds/ring/ring', 'kinds/planet/land/choose', 'universe/worker', 'ui/view-picture', 'ui/level-view'])
    expect(readFileSync('src/' + file + '.ts', 'utf8'), file).not.toContain('import.meta.env');
  expect(readFileSync('src/app/boot.ts', 'utf8')).toContain("import('../ui/view-picture')");
  const { output } = await build({ configFile: false, logLevel: 'error', worker: config({ command: 'build', mode: 'production' }).worker, build: { write: false, minify: false, target: 'es2022',
    rollupOptions: { preserveEntrySignatures: 'strict', input: { view: 'src/ui/view-picture.ts', worker: 'src/universe/worker.ts' } } } }) as Rollup.RollupOutput;
  const code = output.map(o => o.type === 'chunk' ? o.code : '').join('\n');
  for (const part of ['Full with stars', 'Draw the catalogue sky before reading it', 'fn copy_distances', 'function* survey']) expect(code).toContain(part);
}, 120000);
it('copies each distance to its own place', () => {
  const code = readFileSync('src/engine/shaders/layer-distance.wgsl', 'utf8');
  const exec = new WgslExec(new WgslParser().parse(code)), width = 3, height = 2, out = new Float32Array(width * height);
  const km = Float32Array.from({ length: width * height }, (_, i) => i + 1);
  exec.dispatchWorkgroups('copy_distances', [1, 1, 1], { 0: {
    0: { texture: [new Uint8Array(km.buffer)], descriptor: { format: 'r32float', size: [width, height], mipLevelCount: 1 } }, 1: out } });
  expect([...out]).toEqual([...km]);
});
