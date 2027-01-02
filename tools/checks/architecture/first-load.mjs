import { globSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { gzipSync } from 'node:zlib';
import { build } from 'esbuild';

export const LIST = 'tools/checks/architecture/first-load.json', ENTRY = 'src/app/main.ts';
const EAGER = /import\.meta\.glob(?:<[^(]*>)?\(\s*'([^']+)',\s*\{\s*eager: true,\s*import: '(\w+)'\s*\}\s*\)/g;

/** What the page's builder puts in place of a glob that is opened at once. */
export function openedAtOnce(text, folder, filesOf = pattern => globSync(pattern, { cwd: folder })) {
  const heads = [];
  const body = text.replace(EAGER, (_, pattern, name) => `({${filesOf(pattern).sort().map(file => {
    const path = file.startsWith('.') ? file : './' + file, own = 'atOnce' + heads.length;
    heads.push(`import { ${name} as ${own} } from ${JSON.stringify(path)};`);
    return `${JSON.stringify(path)}: ${own}`;
  }).join(', ')}})`);
  return heads.join(' ') + body;
}

const asThePage = {
  name: 'as the page is built',
  setup(made) {
    made.onResolve({ filter: /\?/ }, ({ path, resolveDir }) => ({ path: resolve(resolveDir, path.split('?')[0]), namespace: /[?&]raw/.test(path) ? 'text' : 'address' }));
    made.onLoad({ filter: /.*/, namespace: 'text' }, ({ path }) => ({ contents: readFileSync(path, 'utf8'), loader: 'text' }));
    made.onLoad({ filter: /.*/, namespace: 'address' }, () => ({ contents: 'export default ""' }));
    made.onResolve({ filter: /^virtual:/ }, ({ path }) => ({ path, external: true }));
    made.onLoad({ filter: /\.ts$/, namespace: 'file' }, ({ path }) => {
      const text = readFileSync(path, 'utf8');
      return text.includes('import.meta.glob') ? { contents: openedAtOnce(text, dirname(path)), loader: 'ts' } : undefined;
    });
  },
};
const EMPTY = Object.fromEntries(['css', 'woff2', 'png', 'svg', 'webp', 'avif', 'bin'].map(kind => ['.' + kind, 'empty']));

/** The modules that a visitor waits for before anything runs, by weight, each with the first that asked for it. */
export async function firstLoad(root, entry = ENTRY) {
  const { metafile: { inputs, outputs }, outputFiles } = await build({
    absWorkingDir: resolve(root), entryPoints: [entry], bundle: true, splitting: true, minify: true, format: 'esm', target: 'es2022', outdir: '/built', write: false, metafile: true,
    logLevel: 'error', packages: 'external', define: { __ALMAGEST_VERSION__: '"0"', __ALMAGEST_BUILD_SOURCE__: '{}', 'import.meta.env.DEV': 'false' }, loader: { ...EMPTY, '.html': 'text' }, plugins: [asThePage],
  });
  const waits = imports => imports.filter(({ kind, external }) => kind === 'import-statement' && !external).map(({ path }) => path);
  const chunks = new Set([Object.keys(outputs).find(path => outputs[path].entryPoint === entry)]);
  for (const path of chunks) for (const next of waits(outputs[path].imports)) chunks.add(next);
  const asker = new Map([[entry, null]]);
  for (const file of asker.keys()) for (const next of waits(inputs[file].imports)) if (!asker.has(next)) asker.set(next, file);
  const written = new Map(outputFiles.map(({ path, contents }) => [relative(resolve(root), path), contents]));
  const modules = [...chunks].flatMap(path => Object.entries(outputs[path].inputs)).filter(([file, { bytesInOutput }]) => bytesInOutput && !file.startsWith('<'))
    .map(([file, { bytesInOutput }]) => ({ file: file.replace(/^(?:text|address):/, ''), bytes: bytesInOutput, by: asker.get(file) ?? null }));
  return { chunks: chunks.size, gzipBytes: [...chunks].reduce((sum, path) => sum + gzipSync(written.get(path)).length, 0), modules: modules.sort((a, b) => b.bytes - a.bytes || (a.file < b.file ? -1 : 1)) };
}

/** What came into the first load and what left it, against the kept names. */
export function against(kept, modules) {
  const now = new Set(modules.map(({ file }) => file)), before = new Set(kept);
  return { came: modules.filter(({ file }) => !before.has(file)).map(({ file, bytes, by }) => `${file}, ${bytes} bytes${by ? `, asked for by ${by}` : ''}`), left: kept.filter(file => !now.has(file)) };
}
export const kept = (root = '.') => JSON.parse(readFileSync(join(root, LIST), 'utf8'));

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const { modules, chunks, gzipBytes } = await firstLoad('.');
  if (process.argv.includes('--write')) writeFileSync(LIST, JSON.stringify(modules.map(({ file }) => file).sort(), null, 1) + '\n');
  if (process.argv.includes('--weights')) for (const { file, bytes } of modules) console.log(String(bytes).padStart(7), file);
  const { came, left } = against(kept(), modules);
  for (const line of came) console.log('came:', line);
  for (const file of left) console.log('left:', file);
  console.log(`${gzipBytes} bytes, compressed, in ${modules.length} modules and ${chunks} chunks`);
  if (came.length || left.length) process.exitCode = 1;
}
