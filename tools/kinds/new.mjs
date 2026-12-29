import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

export function newKind(root, name) {
  if (!name || !/^[a-z][a-z0-9]*(-[a-z0-9]+)*$/.test(name)) throw Error('Use small letters and digits joined with hyphens. Start with a letter.');
  const kinds = join(root, 'src/kinds'), from = file => readFileSync(join(kinds, 'template', file), 'utf8');
  const folder = join(kinds, name), shader = name.replaceAll('-', '_');
  const kind = from('index.ts').replace(/^\/\*\*.*?\*\/\n/, '')
    .replace('./template.wgsl', './' + name + '.wgsl')
    .replace('const template = kind(', 'const example = kind(')
    .replace("id: 'template'", "id: '" + name + "'");
  const files = {
    'index.ts': kind,
    'record.ts': from('record.ts'),
    'maker.ts': from('maker.ts'),
    [name + '.wgsl']: from('template.wgsl').replaceAll('template_', shader + '_'),
    'register.ts': "export { example as default } from './index';\n",
    'examples.ts': from('scenes.ts'),
    'example.test.ts': `import { expect, it } from 'vitest';
import example from './register';
import { scenes } from './examples';

it('draws ${name} from its own record', () => {
  expect(example.id).toBe('${name}');
  const item = scenes[0]!.items[0]!;
  expect(example.reachM(item)).toBeGreaterThanOrEqual(item.data.radiusM);
  expect(example.levels[0]!.corners).toBeGreaterThan(0);
});
`,
  };
  if (!kind.includes('const example = kind(') || !kind.includes(`id: '${name}'`)) throw Error('Update the generator to match the kind template');
  mkdirSync(folder);
  for (const [file, text] of Object.entries(files)) writeFileSync(join(folder, file), text, { flag: 'wx' });
  return folder;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  if (process.argv.length !== 3) throw Error('Use npm run new:kind NAME');
  newKind(process.cwd(), process.argv[2]);
  console.log(`Created ${process.argv[2]}. Run npm run thing ${process.argv[2]} to see it.`);
}
