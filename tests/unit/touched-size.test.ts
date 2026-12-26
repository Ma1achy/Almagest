import { readFileSync } from 'node:fs';
import ts from 'typescript';
import { it, expect } from 'vitest';
import { against, places, type Listed } from '../../tools/rules.mjs';

// source: tools/rules.json and tools/rules.mjs before the size rule was retired.
const ceiling: Record<string, number> = {
  'body/pass.ts': 22021, 'body/small.ts': 23048, 'engine/renderer.ts': 144378, 'land/store.ts': 25712,
  'nebula/hii-gpu.ts': 20487, 'surface/host.ts': 28081, 'volume/dust-volume.ts': 63578,
};
const most = 20_000;

function codeSize(file: string, text: string) {
  if (file.endsWith('.wgsl')) return text.replace(/\/\*[^]*?\*\/|\/\/[^\n]*|\s+/g, '').length;
  const tree = ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true);
  const stack: ts.Node[] = [tree];
  let size = 0;
  while (stack.length) {
    const node = stack.pop()!;
    if ((ts.isImportDeclaration(node) || ts.isExportDeclaration(node)) && node.moduleSpecifier) continue;
    if (ts.isJSDoc(node) || node.parent && ts.isImportTypeNode(node.parent) && node.parent.argument === node) continue;
    const children = node.getChildren(tree);
    if (children.length) stack.push(...children);
    else size += node.getWidth(tree);
  }
  return size;
}

it('allows no growth in touched files', () => {
  const files = [
    'src/app/instruments.ts',
    'src/engine/body/aurora.ts',
    'src/engine/body/cloud.ts',
    'src/engine/body/frame.ts',
    'src/engine/body/kept.ts',
    'src/engine/body/parts.ts',
    'src/engine/body/pass.ts',
    'src/engine/body/scene.ts',
    'src/engine/body/small.ts',
    'src/engine/body/start.ts',
    'src/engine/body/sunview.ts',
    'src/engine/body/system.ts',
    'src/engine/body/traces.ts',
    'src/engine/body/zodiac.ts',
    'src/engine/choose.ts',
    'src/engine/contents.ts',
    'src/engine/gpu/pass-graph.ts',
    'src/engine/place.ts',
    'src/engine/renderer.ts',
    'src/engine/surface/draws.ts',
    'src/engine/surface/host.ts',
    'src/engine/surface/lamps.ts',
    'src/engine/surface/mist.ts',
    'src/engine/surface/pipes.ts',
    'src/engine/surface/points.ts',
    'src/engine/surface/visible.ts',
    'src/engine/visible.ts',
    'src/engine/volume/dust-volume.ts',
    'src/engine/volume/host.ts',
    'src/kinds/black-hole/layer.ts',
    'src/kinds/nebula/hii-gpu.ts',
    'src/kinds/nebula/pn-gpu.ts',
    'src/kinds/planet/giants/store.ts',
    'src/kinds/planet/land/store.ts',
    'src/kinds/planet/living/clouds.ts',
    'src/kinds/planet/living/living.ts',
    'src/kinds/planet/living/pass.ts',
    'src/kinds/remnant/maps.gpu.ts',
    'src/kinds/ring/book.ts',
    'src/kinds/ring/ring.ts',
    'src/kinds/ring/shaders/ring-tilted.wgsl',
    'src/kinds/ring/shaders/ring.wgsl',
    'src/kinds/ring/table.ts',
    'src/kinds/star/corona.ts',
    'src/kinds/star/feeding.ts',
    'src/kinds/star/nova-shell.ts',
    'src/kinds/star/sun.ts',
    'src/kinds/young-disc/layer.ts',
    'src/makers/galaxy/subsystems/near-groups.ts',
    'src/makers/galaxy/subsystems/near-limit.ts',
    'src/session/star-system.ts',
  ];
  const rules: Listed[] = JSON.parse(readFileSync('tools/rules.json', 'utf8'));
  const sources = new Map(files.map(f => [f, readFileSync(f, 'utf8')]));
  expect(against(rules, places(sources)).fresh).toEqual([]);
  for (const [file, text] of sources) {
    const key = file.split('/').slice(-2).join('/');
    expect.soft(codeSize(file, text), file + ' grew. Put new work in its own file.').toBeLessThanOrEqual(ceiling[key] ?? most);
  }
});
