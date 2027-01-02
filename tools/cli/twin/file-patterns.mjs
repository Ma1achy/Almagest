// What Vite makes of `import.meta.glob`, for bundles that Vite does not make.
import { readdirSync } from 'node:fs';
import { join, posix } from 'node:path';
import ts from 'typescript';

const PIECES = { '**/': '(?:.*/)?', '*': '[^/]*', '{': '(?:', '}': ')', ',': '|' };
export const patternOf = glob => new RegExp('^' + glob.replace(/\*\*\/|[*{},]|[.+?^$()|[\]\\]/g, piece => PIECES[piece] ?? '\\' + piece) + '$');

export function filesOf(folder, glob) {
  if (Array.isArray(glob)) {
    const excluded = glob.filter(part => part.startsWith('!')).map(part => patternOf(posix.join(folder, part.slice(1))));
    const included = glob.filter(part => !part.startsWith('!')).flatMap(part => filesOf(folder, part));
    return [...new Set(included)].filter(file => !excluded.some(pattern => pattern.test(posix.join(folder, file)))).sort();
  }
  const fixed = glob.slice(0, glob.search(/[*{]/)).replace(/[^/]*$/, ''), pattern = patternOf(glob);
  return readdirSync(join(folder, fixed), { recursive: true }).map(file => fixed + String(file).replaceAll('\\', '/')).filter(file => pattern.test(file) && !/(^|\/)\.[^./]/.test(file.slice(fixed.length))).sort();
}

function asked(node) {
  const [glob, options] = node.arguments, told = {};
  const patterns = glob && ts.isArrayLiteralExpression(glob) ? glob.elements : [glob];
  if (!glob || !patterns.every(ts.isStringLiteralLike)) return;
  for (const { name, initializer } of options?.properties ?? []) if (name && initializer) told[name.text] = initializer.kind === ts.SyntaxKind.TrueKeyword || (ts.isStringLiteralLike(initializer) ? initializer.text : false);
  return { glob: patterns.map(part => part.text), ...told };
}

const MAGIC = /[?*\[\]{}()!+@\\]/g;

function matcher(pattern) {
  const magic = [...pattern.matchAll(MAGIC)];
  const prefix = pattern.slice(0, magic[0]?.index ?? pattern.length);
  const last = magic.at(-1);
  const suffix = last ? pattern.slice(last.index + 1).replace(/^\//, '') : '';
  return path => path.startsWith(prefix) && path.endsWith(suffix) && posix.matchesGlob(path, pattern);
}

export function globFiles(files, file, node) {
  if (!ts.isCallExpression(node) || node.expression.name?.text !== 'glob' || node.expression.getText() !== 'import.meta.glob') return;
  const request = asked(node);
  if (!request) return;
  const include = [], exclude = [];
  for (const part of request.glob) {
    const negative = part.startsWith('!'), path = negative ? part.slice(1) : part;
    const pattern = path.startsWith('/') ? path.slice(1) : posix.join(posix.dirname(file), path);
    (negative ? exclude : include).push(matcher(pattern));
  }
  const matches = (path, patterns) => patterns.some(pattern => pattern(path));
  const paths = [...files.keys()].filter(path => matches(path, include) && !matches(path, exclude));
  return { paths, eager: request.eager };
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
    const request = asked(node);
    if (!request) throw new Error('A file pattern that is no plain text: ' + node.getText());
    const { glob, eager, query = '', import: name } = request;
    const rows = filesOf(folder, glob).map(file => {
      const from = JSON.stringify(file + query), pick = name ? `[${JSON.stringify(name)}]` : '';
      if (eager) { const own = `file${heads.length}`; heads.push(`import * as ${own} from ${from};`); return `${JSON.stringify(file)}: ${own}${pick}`; }
      return `${JSON.stringify(file)}: ` + (file.endsWith('.json') && name === 'default' ? `async () => JSON.parse(readTable(${JSON.stringify(join(folder, file))}, 'utf8'))` : `() => import(${from}).then(all => all${pick})`);
    });
    out = `${out.slice(0, node.getStart())}({ ${rows.join(', ')} })${out.slice(node.end)}`;
  }
  return heads.join('') + out;
}
