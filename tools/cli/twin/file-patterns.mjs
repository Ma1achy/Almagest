// What Vite makes of `import.meta.glob`, for bundles that Vite does not make.
import { readdirSync } from 'node:fs';
import { join, posix } from 'node:path';
import ts from 'typescript';

const PIECES = { '**/': '(?:.*/)?', '*': '[^/]*', '{': '(?:', '}': ')', ',': '|' };
export const patternOf = glob => new RegExp('^' + glob.replace(/\*\*\/|[*{},]|[.+?^$()|[\]\\]/g, piece => PIECES[piece] ?? '\\' + piece) + '$');

export function filesOf(folder, glob) {
  const fixed = glob.slice(0, glob.search(/[*{]/)).replace(/[^/]*$/, ''), pattern = patternOf(glob);
  return readdirSync(join(folder, fixed), { recursive: true }).map(file => fixed + String(file).replaceAll('\\', '/')).filter(file => pattern.test(file) && !/(^|\/)\.[^./]/.test(file.slice(fixed.length))).sort();
}

function asked(node) {
  const [glob, options] = node.arguments, told = {};
  const patterns = ts.isArrayLiteralExpression(glob) ? [...glob.elements] : [glob];
  if (!patterns.every(ts.isStringLiteralLike)) throw new Error('A file pattern that is no plain text: ' + glob.getText());
  for (const { name, initializer } of options?.properties ?? []) told[name.getText()] = initializer.kind === ts.SyntaxKind.TrueKeyword || (ts.isStringLiteralLike(initializer) ? initializer.text : false);
  return { patterns: patterns.map(p => p.text), ...told };
}

function chosen(folder, patterns) {
  const left = new Set(patterns.filter(p => p.startsWith('!')).flatMap(p => filesOf(folder, p.slice(1))).map(file => join(folder, file)));
  return [...new Set(patterns.filter(p => !p.startsWith('!')).flatMap(p => filesOf(folder, p)))].filter(file => !left.has(join(folder, file)));
}

/** The same source with each pattern as the files it names. A table that is loaded late is read from the disk then, for some are large. */
export function withFiles(text, path) {
  const tree = ts.createSourceFile(path, text, ts.ScriptTarget.Latest, true), folder = posix.dirname(path), calls = [], heads = [];
  const visit = node => {
    if (ts.isCallExpression(node) && node.expression.getText() === 'import.meta.glob') calls.push(node);
    ts.forEachChild(node, visit);
  };
  visit(tree);
  let out = text;
  for (const node of calls.reverse()) {
    const { patterns, eager, query = '', import: name } = asked(node);
    const rows = chosen(folder, patterns).map(file => {
      const from = JSON.stringify(file + query), pick = name ? `[${JSON.stringify(name)}]` : '';
      if (eager) { const own = `file${heads.length}`; heads.push(`import * as ${own} from ${from};`); return `${JSON.stringify(file)}: ${own}${pick}`; }
      return `${JSON.stringify(file)}: ` + (file.endsWith('.json') && name === 'default' ? `async () => JSON.parse(readTable(${JSON.stringify(join(folder, file))}, 'utf8'))` : `() => import(${from}).then(all => all${pick})`);
    });
    out = `${out.slice(0, node.getStart())}({ ${rows.join(', ')} })${out.slice(node.end)}`;
  }
  return heads.join('') + out;
}
