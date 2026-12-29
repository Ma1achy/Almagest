// The shaders of the stages and of the marches they stand on, as the renderer assembles them: a JSON of label, code, entry points and constants.
import { writeFileSync, readFileSync } from 'node:fs';
import { resolveShaderImports } from '../../src/photometric/renderer';
import { VT_MARCH_WGSL } from '../../src/photometric/volume/fill';
const read = (f: string) => readFileSync(new URL(`../../src/shaders/photometric/${f}`, import.meta.url), 'utf8');
const march = resolveShaderImports(read('dust-volume-march.wgsl').replace('// #import ./volume/vt-sample.wgsl', `// #import ./dust-field.wgsl\n${VT_MARCH_WGSL}`));
writeFileSync(process.argv[2]!, JSON.stringify([
  { label: 'picture average', code: resolveShaderImports(read('picture-average.wgsl')), entries: ['average', 'put_back'] },
  { label: 'depth shells', code: resolveShaderImports(read('dust-shells.wgsl')), entries: ['pack_main', 'near_main', 'cover', 'tile_main', 'draw_frame'] },
  { label: 'dust layers', code: resolveShaderImports(read('dust-layers.wgsl')), entries: ['depths', 'gains', 'accumulate', 'shrink', 'soften', 'resolve'] },
  { label: 'march', code: march, entries: [] },
  { label: 'layers march', code: `${march}\n${resolveShaderImports(read('dust-layers-march.wgsl'))}`, entries: [] },
  { label: 'closure march', code: `${march}\n${resolveShaderImports(read('dust-closure-march.wgsl'))}`, entries: [] },
]));
