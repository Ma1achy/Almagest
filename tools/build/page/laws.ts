import { createHash } from 'node:crypto';
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { dirname, join, relative } from 'node:path';
import ts from 'typescript';
import type { Plugin } from 'vite';
import { HOMES_FROM } from '../../../src/session/worlds/design/homes-from';
import { treeOf } from '../../checks/parsed.mjs';

const filesUnder = (dir: string): string[] => readdirSync(dir, { withFileTypes: true }).flatMap(found =>
  found.isDirectory() ? filesUnder(join(dir, found.name)) : [join(dir, found.name)]);

function fileOf(from: string, path: string) {
  const at = join(dirname(from), path.split('?')[0]!);
  return [at, at + '.ts', at + '/index.ts', at + '.mjs'].find(file => existsSync(file) && statSync(file).isFile());
}

const asked = new Map<string, readonly string[]>();
function opens(file: string, within: ts.Node = treeOf(file, readFileSync(file, 'utf8'))): readonly string[] {
  const found: string[] = [];
  const add = (node: ts.Node | undefined) => {
    if (!node || !ts.isStringLiteralLike(node) || !node.text.startsWith('.')) return;
    const to = fileOf(file, node.text);
    if (to) found.push(to);
  };
  const visit = (node: ts.Node) => {
    if (ts.isImportDeclaration(node) && !node.importClause?.isTypeOnly || ts.isExportDeclaration(node) && !node.isTypeOnly) add(node.moduleSpecifier);
    else if (ts.isCallExpression(node) && node.expression.kind === ts.SyntaxKind.ImportKeyword) add(node.arguments[0]);
    else if (ts.isNewExpression(node) && node.expression.getText() === 'URL') add(node.arguments?.[0]);
    ts.forEachChild(node, visit);
  };
  visit(within);
  return found;
}
function opened(file: string) {
  if (!/\.(ts|mjs)$/.test(file)) return [];
  let found = asked.get(file);
  if (!found) asked.set(file, found = opens(file));
  return found;
}

function reached(from: readonly string[]) {
  const all = new Set(from);
  for (const file of all) for (const next of opened(file)) all.add(next);
  return all;
}

function partOf(tree: ts.Node, name: string): ts.Node | undefined {
  let found: ts.Node | undefined;
  const visit = (node: ts.Node) => {
    if (found) return;
    if (ts.isPropertyAssignment(node) && node.name.getText() === name) found = node.initializer;
    else ts.forEachChild(node, visit);
  };
  visit(tree);
  return found;
}

const digestOf = (hash: ReturnType<typeof createHash>, root: string, from: readonly string[]) => {
  for (const path of [...reached(from)].sort()) hash.update(relative(root, path)).update(readFileSync(path));
  return hash.digest('hex').slice(0, 16);
};
export const filesDigest = (root: string, from: readonly string[]) => digestOf(createHash('sha256'), root, from.map(path => join(root, path)));

export interface LawDigests { readonly [source: string]: string }
// source: OURS, what a job makes depends on the files its card opens for it, and where it asks other cards, on the files that answer
export function lawDigests(root: string): LawDigests {
  const cards = filesUnder(join(root, 'src')).filter(file => file.endsWith('/plug.ts')).sort().map(file => ({ file, tree: treeOf(file, readFileSync(file, 'utf8')) }));
  const answers = cards.flatMap(({ file, tree }) => { const gives = partOf(tree, 'gives'); return gives ? opens(file, gives) : []; });
  const digests: Record<string, string> = {};
  for (const { file, tree } of cards) {
    const jobs = partOf(tree, 'jobs'), id = partOf(tree, 'id');
    if (!jobs || !id || !ts.isStringLiteralLike(id)) continue;
    const text = jobs.getText(), digest = digestOf(createHash('sha256').update(text), root, [...opens(file, jobs), ...text.includes('takeFor') ? answers : []]);
    digests[id.text] = digest;
    if (partOf(jobs, 'fallback')) digests['*'] = digest;
  }
  return digests;
}

export const lawPlugin = (root: string): Plugin => ({
  name: 'law-digests', apply: 'build',
  config: () => ({ define: { __ALMAGEST_LAWS__: JSON.stringify(lawDigests(root)), __ALMAGEST_HOME_LAWS__: JSON.stringify(filesDigest(root, HOMES_FROM)) } }),
});
