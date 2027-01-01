import ts from 'typescript';
import { treeOf } from '../parsed.mjs';

export const CAST_TAKE_SAYS = {
  'cast-take': 'A cast hides a word that the face no longer tells, so the test stays green on a name that is gone. Hand the stand-ins to standIns or inWordsOf in tests/unit/names/stand-in.ts.',
};
const HOME = 'tests/unit/names/stand-in.ts';
const near = file => file.split('/').slice(-3).join('/');

export function castTakes(files) {
  const out = [];
  for (const [file, text] of files) {
    if (!/^tests\/.*\.ts$/.test(file) || file === HOME || !/\bas\s+Take\b/.test(text)) continue;
    const tree = treeOf(file, text);
    (function walk(n) {
      if (ts.isAsExpression(n) && n.type.getText(tree) === 'Take')
        out.push({ rule: 'cast-take', file, line: tree.getLineAndCharacterOfPosition(n.type.getStart(tree)).line + 1, key: near(file), what: 'casts its stand-ins to Take' });
      ts.forEachChild(n, walk);
    })(tree);
  }
  return out;
}
