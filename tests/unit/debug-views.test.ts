import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { build, type Rollup } from 'vite';
import { expect, it } from 'vitest';
import { WgslExec, WgslParser } from 'wgsl_reflect/wgsl_reflect.module.js';
import config from '../../vite.config';
import { available, findView, levelViews, overlayOf, selectView, views, whenLeft, type ViewHost } from '../../src/engine/views';

it('lists the levels of every host and kind with the other views', () => {
  expect(new Set(views.map(v => v.name)).size).toBe(views.length);
  for (const name of levelViews) {
    const view = findView('levels/' + name)!;
    expect(view.levels).toBe(name);
    expect(available(view)).toBe(true);
  }
  expect(findView('universe')?.levels).toBe('universe');
  expect(findView('stars')?.levels).toBeUndefined();
});
it('switches off what a view asked for when another is chosen', () => {
  const s = { debug: {}, obs: {}, markDirty() {} } as ViewHost;
  let off = 0;
  selectView(s, 'universe');
  expect(overlayOf(s)).toBe('levels/universe');
  whenLeft(s, () => { off++; });
  selectView(s, 'photometric');
  selectView(s, 'depth');
  expect(off).toBe(1);
});
it('keeps every view in the published build', async () => {
  const files = readdirSync('src', { recursive: true }).map(f => join('src', String(f))).filter(f => /\.ts$/.test(f));
  expect(files.filter(f => readFileSync(f, 'utf8').includes('import.meta.env.DEV'))).toEqual([]);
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
