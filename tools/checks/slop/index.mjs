import ts from 'typescript';
import { COMMENT_SAYS, isWrittenFile, scanFile } from './comments.mjs';
import { treeOf } from '../parsed.mjs';

export const LIMITS = { repeatedLines: 6 };

export const SLOP_SAYS = {
  'comment-out': COMMENT_SAYS,
  'comment-unsure': 'This comment may hold a unit, a range or a source. Put units and ranges into the name or the type, write where a number comes from as `// source:`, and take out the rest.',
  'unsafe-type': 'This tells the types to look away. Give the value its true type, or check it where it comes in.',
  'shared-variable': 'Whoever imports this can change it. Hold it in one owner and hand out what is needed.',
  repeated: `The same ${LIMITS.repeatedLines} lines or more stand twice. Write them once.`,
};

const exported = n => ts.canHaveModifiers(n) && !!ts.getModifiers(n)?.some(m => m.kind === ts.SyntaxKind.ExportKeyword);
const skipped = (file, text) => !/^src\/.*\.(ts|wgsl|rs)$/.test(file) || file.endsWith('.d.ts') || file.includes('/target/') || file.endsWith('.gen.ts') || isWrittenFile(file, text);
const HOLDS_NO_NAME = new Set(['src', 'core', 'rust', 'shaders']);
const keyOf = file => file.split('/').filter((part, i) => !i || file.endsWith('.ts') || !HOLDS_NO_NAME.has(part)).slice(-2).join('/');
const WHOLE = 'all of src';

export function slopPlaces(file, text, searched) {
  const out = scanFile(file, text, searched).filter(c => c.kind === 'out' || c.kind === 'unsure').map(c => ({ rule: `comment-${c.kind}`, file, line: c.line }));
  if (!file.endsWith('.ts')) return out;
  const tree = treeOf(file, text);
  const put = (rule, at) => out.push({ rule, file, line: tree.getLineAndCharacterOfPosition(at).line + 1 });
  const visit = n => {
    if (n.kind === ts.SyntaxKind.AnyKeyword || ts.isAsExpression(n) && ts.isAsExpression(n.expression)) put('unsafe-type', n.getStart());
    if (ts.isVariableStatement(n) && exported(n) && !(n.declarationList.flags & ts.NodeFlags.Const)) put('shared-variable', n.getStart());
    ts.forEachChild(n, visit);
  };
  visit(tree);
  return out;
}

export function repeatedPlaces(files) {
  const windows = new Map(), out = [], size = LIMITS.repeatedLines;
  for (const [file, text] of files) {
    if (!file.endsWith('.ts')) continue;
    const lines = text.split('\n').map((l, i) => [l.trim().replace(/\s+/g, ' '), i + 1]).filter(([l]) => l.length > 3 && !l.startsWith('import ') && !l.startsWith('//'));
    let until = -1;
    for (let i = 0; i + size <= lines.length; i++) {
      const key = lines.slice(i, i + size).map(([l]) => l).join('\n');
      if (key.length < 160) continue;
      if (!windows.has(key)) windows.set(key, `${file}:${lines[i][1]}`);
      else if (i > until) {
        out.push({ rule: 'repeated', file, line: lines[i][1], of: windows.get(key) });
        until = i + size - 1;
      }
    }
  }
  return out;
}

export function slopCounts(files, searched) {
  const own = [...files].filter(([file, text]) => !skipped(file, text)).sort(([a], [b]) => a < b ? -1 : 1), counts = {}, found = own.flatMap(([file, text]) => slopPlaces(file, text, searched));
  for (const { file, rule } of found) {
    const key = keyOf(file), of = counts[key] ??= {};
    of[rule] = (of[rule] ?? 0) + 1;
  }
  const repeated = repeatedPlaces(own);
  if (repeated.length) counts[WHOLE] = { repeated: repeated.length };
  return { counts, found: [...found.map(p => ({ ...p, key: keyOf(p.file) })), ...repeated.map(p => ({ ...p, key: WHOLE, at: `${p.file}:${p.line} is ${p.of}` }))] };
}

export function slopAgainst(allowed, counts) {
  const worse = [], better = [];
  for (const key of new Set([...Object.keys(allowed), ...Object.keys(counts)])) for (const rule of new Set([...Object.keys(allowed[key] ?? {}), ...Object.keys(counts[key] ?? {})])) {
    const may = allowed[key]?.[rule] ?? 0, has = counts[key]?.[rule] ?? 0;
    if (has > may) worse.push({ key, rule, may, has });
    if (has < may) better.push({ key, rule, may, has });
  }
  return { worse, better };
}
