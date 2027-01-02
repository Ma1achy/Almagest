import { transform } from 'esbuild';
import { readFileSync, readdirSync } from 'node:fs';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import ts from 'typescript';

const filesNamed = (root, name) => readdirSync(join(root, 'src'), { recursive: true }).map(String)
  .filter(file => file.split(/[\\/]/).at(-1) === name).map(file => join(root, 'src', file));
export const plugFiles = root => filesNamed(root, 'plug.ts');

export function cardImports(file, source) {
  const tree = ts.createSourceFile(file, source, ts.ScriptTarget.Latest);
  return tree.statements.filter(node => {
    if (ts.isImportDeclaration(node)) return !node.importClause?.isTypeOnly;
    if (ts.isImportEqualsDeclaration(node)) return !node.isTypeOnly;
    return ts.isExportDeclaration(node) && node.moduleSpecifier && !node.isTypeOnly;
  }).map(node => ({
    kind: 'card-runtime-import', file, line: tree.getLineAndCharacterOfPosition(node.getStart(tree)).line + 1,
    say: 'A card loads code before its functions run. Use import type for types and import() inside the function that needs code.',
  }));
}

async function card(file) {
  const { code } = await transform(readFileSync(file, 'utf8'), { loader: 'ts', format: 'esm', sourcefile: file });
  return (await import('data:text/javascript;base64,' + Buffer.from(code).toString('base64'))).default;
}

/** The cards of all systems without a build: a card imports nothing but types, so that its text alone is enough. */
export async function readPlugs(root = fileURLToPath(new URL('../../..', import.meta.url))) {
  const plugPaths = plugFiles(root), settingsPaths = filesNamed(root, 'universe-settings.ts');
  const faults = [...plugPaths, ...settingsPaths].flatMap(file => cardImports(relative(root, file), readFileSync(file, 'utf8')));
  if (faults.length) {
    const error = new Error(faults.map(({ file, line, say }) => `${file}:${line} ${say}`).join('\n'));
    error.name = 'CardImportFault';
    error.faults = faults;
    throw error;
  }
  const settings = await Promise.all(settingsPaths.map(card));
  const cards = await Promise.all(plugPaths.map(card));
  return cards.map(c => { const own = settings.find(s => s.system === c.id); return own ? { ...c, laws: own.laws } : c; })
    .sort((a, b) => a.id < b.id ? -1 : 1);
}
