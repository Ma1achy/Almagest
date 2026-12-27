import ts from 'typescript';

const kept = new Map();

export function treeOf(file, text) {
  const had = kept.get(file);
  if (had?.text === text) return had;
  const kind = /\.m?js$/.test(file) ? ts.ScriptKind.JS : ts.ScriptKind.TS;
  const tree = ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true, kind);
  kept.set(file, tree);
  return tree;
}
