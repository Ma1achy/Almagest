// The modules put together from several files: the reflection parser stops at a stray brace without a word, and a pipeline's own
// compile is the first to notice. Every function of the text must have been read.
import { expect, it } from 'vitest';
import { WgslReflect } from 'wgsl_reflect/wgsl_reflect.module.js';
import * as volume from '../../src/engine/volume/fill';
import field from '../../src/engine/volume/shaders/dust-field.wgsl?raw';
import { STARLIGHT_PASS_WGSL } from '../../src/engine/volume/starlight';
import { resolveShaderImports } from '../../src/engine/shader-imports';
import { source as film } from '../../src/engine/film/pass';
import meter from '../../src/engine/camera/shaders/auto-exposure-hist.wgsl?raw';
import glare from '../../src/engine/camera/shaders/look.wgsl?raw';

const own: Record<string, string> = { film, meter: resolveShaderImports(meter, 'engine/camera/shaders/auto-exposure-hist.wgsl'), glare: resolveShaderImports(glare, 'engine/camera/shaders/look.wgsl'),
  fill: volume.VT_FILL_WGSL, regions: volume.VT_HII_BUILD_WGSL, 'stored sum': volume.VT_HII_SUM_WGSL,
  shells: volume.VT_SHELL_BUILD_WGSL, starlight: STARLIGHT_PASS_WGSL, sampler: `${field}\n${volume.VT_SAMPLER_WGSL}` };
it.each(Object.keys(own))('%s is read to its end, each function once', name => {
  const code = own[name]!, text = code.replace(/\/\/.*$/gm, '').replace(/\/\*[\s\S]*?\*\//g, '');
  const read = new Set((new WgslReflect(code) as unknown as { functions: { name: string }[] }).functions.map(f => f.name));
  const all = [...text.matchAll(/\bfn\s+(\w+)\s*\(/g)].map(m => m[1]!);
  expect(all.filter(n => !read.has(n))).toEqual([]);
  expect(all.filter((n, i) => all.indexOf(n) !== i)).toEqual([]);
});
