import ts from 'typescript';
import { dirname, join, normalize } from 'node:path';

const settingType = /^(?:ObsState|ProceduralGalaxyParams|.*Config|.*Obs|.*Settings)$/;
const literal = node => node && ts.isStringLiteralLike(node) ? node.text : undefined;
const pathOf = node => node && ts.isTemplateExpression(node)
  ? node.head.text + node.templateSpans.map(s => '*' + s.literal.text).join('') : literal(node);
const members = pattern => pattern.elements.map(item => (item.propertyName ?? item.name)?.text).filter(Boolean);
const flag = (n, kind) => n.modifiers?.some(m => m.kind === kind);
const type = n => ts.isInterfaceDeclaration(n) || ts.isTypeAliasDeclaration(n);

export function resolveFile(files, file, spec) {
  if (!spec) return;
  const path = spec.split('?')[0];
  const at = path.startsWith('.') ? join(dirname(file), path) :
    normalize(path.replace(/^\//, '').replace(/^@engine\//, 'src/').replace(/^@measure\//, 'src/app/measure/'));
  return [at, at + '.ts', at + '/index.ts', at.replace(/\.js$/, '.ts'), at + '.js', at + '.tsx', at + '/index.js'].find(p => files.has(p));
}

function glob(files, file, spec) {
  const path = spec.startsWith('.') ? join(dirname(file), spec) : spec.replace(/^\//, '');
  const pattern = path.split('**/').map(s => s.split('*').map(word => word.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('[^/]*')).join('(?:.*/)?');
  const re = new RegExp('^' + pattern + '$');
  return [...files.keys()].filter(f => re.test(f));
}

function selected(node) {
  let use = node.parent;
  while (ts.isParenthesizedExpression(use) || ts.isAwaitExpression(use)) use = use.parent;
  if (ts.isVariableDeclaration(use) && ts.isObjectBindingPattern(use.name)) return members(use.name);
  if (ts.isPropertyAccessExpression(use)) {
    if (use.name.text !== 'then') return [use.name.text];
    const param = use.parent.arguments?.[0]?.parameters?.[0]?.name;
    if (param && ts.isObjectBindingPattern(param)) return members(param);
  }
  return ['*'];
}

export function source(file, text, files) {
  const tree = ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true);
  const edges = [], declarations = [], reads = new Set(), strings = new Set(), namespaces = new Map();
  const local = new Map(), forward = new Map(), stars = [], adds = [];
  const constructors = new Map(), constructed = new Set(), urls = new Map(), launched = new Set();
  function declare(node, kind, name, own = name) {
    const line = tree.getLineAndCharacterOfPosition(node.getStart()).line + 1;
    declarations.push({ kind, name, own, line });
  }
  function add(spec, names = [], mode = 'import') {
    if (!spec) return;
    const targets = spec.includes('*') ? glob(files, file, spec) : [resolveFile(files, file, spec)];
    for (const to of targets) if (to) edges.push({ to, names, mode });
  }
  function asset(spec, mode = 'asset') {
    if (!spec) return;
    if (spec.startsWith('*') || spec.startsWith('/')) spec = 'public/' + spec.slice(1);
    if (/\.[\w-]+(?:\?.*)?$/.test(spec)) add(spec, [], mode);
  }
  function visit(n) {
    if (ts.isImportDeclaration(n)) {
      const spec = n.moduleSpecifier.text, clause = n.importClause, list = clause?.namedBindings;
      if (/\?worker&url$/.test(spec)) return add(spec, [], 'worker');
      if (/\?(?:shared)?worker\b/i.test(spec)) {
        constructors.set(clause?.name?.text, spec);
        return;
      }
      if (!clause) add(spec);
      if (clause?.name) add(spec, ['default'], clause.isTypeOnly ? 'type' : 'import');
      if (list && ts.isNamespaceImport(list)) {
        const names = [];
        namespaces.set(list.name.text, names);
        add(spec, names, clause.isTypeOnly ? 'type' : 'import');
      } else if (list) {
        for (const e of list.elements) add(spec, [(e.propertyName ?? e.name).text], clause.isTypeOnly || e.isTypeOnly ? 'type' : 'import');
        if (!list.elements.length) add(spec);
      }
      return;
    }
    if (ts.isExportDeclaration(n)) {
      const spec = n.moduleSpecifier?.text, to = resolveFile(files, file, spec);
      const onlyTypes = n.isTypeOnly || n.exportClause && ts.isNamedExports(n.exportClause)
        && n.exportClause.elements.length && n.exportClause.elements.every(e => e.isTypeOnly);
      if (to) add(spec, [], onlyTypes ? 'type' : 'export');
      if (!n.exportClause && to) stars.push(to);
      if (n.exportClause && ts.isNamespaceExport(n.exportClause) && to) {
        const name = n.exportClause.name.text;
        declare(n, n.isTypeOnly ? 'type' : 'export', name);
        forward.set(name, { to, from: '*' });
      }
      if (n.exportClause && ts.isNamedExports(n.exportClause)) for (const e of n.exportClause.elements) {
        const from = (e.propertyName ?? e.name).text;
        declare(e, n.isTypeOnly || e.isTypeOnly ? 'type' : 'export', e.name.text, from);
        if (to) forward.set(e.name.text, { to, from });
      }
      return;
    }
    if (ts.isModuleDeclaration(n) && ts.isStringLiteral(n.name)) { const to = resolveFile(files, file, n.name.text); if (to) { adds.push(to); add(n.name.text, [...new Set(n.getText().match(/\b[A-Z]\w*/g))], 'type'); } }
    if (ts.isImportTypeNode(n)) add(literal(n.argument.literal), [n.qualifier?.getText().split('.')[0] ?? '*'], 'type');
    if (ts.isExportAssignment(n)) declare(n, 'export', 'default');
    if (n.parent === tree && flag(n, ts.SyntaxKind.ExportKeyword)) {
      if (ts.isVariableStatement(n)) {
        for (const d of n.declarationList.declarations) {
          if (ts.isIdentifier(d.name)) declare(d, 'export', d.name.text);
          else for (const item of d.name.elements) if (item.name) declare(item, 'export', item.name.text);
        }
      } else if (flag(n, ts.SyntaxKind.DefaultKeyword)) declare(n, 'export', 'default');
      else if (n.name) declare(n, type(n) ? 'type' : 'export', n.name.text);
    }
    if (type(n) && settingType.test(n.name.text)) {
      for (const field of n.members ?? n.type?.members ?? []) {
        if (ts.isPropertySignature(field)) declare(field, 'setting', n.name.text + '.' + field.name.text, field.name.text);
      }
    }
    if (ts.isCallExpression(n)) {
      if (n.expression.kind === ts.SyntaxKind.ImportKeyword) add(pathOf(n.arguments[0]), selected(n));
      if (ts.isPropertyAccessExpression(n.expression) && n.expression.name.text === 'glob' && n.expression.expression.getText() === 'import.meta') {
        const arg = n.arguments[0];
        const options = n.arguments[1], raw = options?.getText().includes('?raw');
        const part = options && ts.isObjectLiteralExpression(options) && options.properties.find(p => p.name?.text === 'import');
        const pick = part && literal(part.initializer);
        const patterns = (ts.isArrayLiteralExpression(arg) ? arg.elements : [arg]).map(literal).filter(Boolean);
        const exclude = new Set(patterns.filter(p => p.startsWith('!')).flatMap(p => glob(files, file, p.slice(1))));
        for (const p of patterns) if (!p.startsWith('!')) {
          for (const to of glob(files, file, p)) if (!exclude.has(to)) {
            const mode = raw && !file.startsWith('src/') ? 'scan' : 'glob';
            edges.push({ to, names: raw ? [] : [pick || '*'], mode });
          }
        }
      }
      if (n.expression.text === 'readData') add('data/instruments/' + literal(n.arguments[0]), [], 'read');
      if (n.expression.name?.text === 'open' && literal(n.arguments[0])) add(join('public', literal(n.arguments[0])), [], 'read');
      if (n.expression.text === 'fetch') asset(pathOf(n.arguments[0]));
    }
    if (ts.isNewExpression(n) && n.expression.text === 'URL') {
      const worker = ts.isNewExpression(n.parent) && ['Worker','SharedWorker'].includes(n.parent.expression.text);
      const path = pathOf(n.arguments?.[0]);
      if (ts.isVariableDeclaration(n.parent)) urls.set(n.parent.name.text, path);
      else asset(path, worker ? 'worker' : 'asset');
    }
    if (ts.isNewExpression(n)) {
      constructed.add(n.expression.text);
      if (['Worker','SharedWorker'].includes(n.expression.text)) {
        const path = n.arguments?.[0];
        if (path && ts.isIdentifier(path)) launched.add(path.text);
        else asset(literal(path), 'worker');
      }
    }
    const parent = n.parent;
    if (ts.isIdentifier(n)) {
      if (parent.name !== n || ts.isShorthandPropertyAssignment(parent)) local.set(n.text, (local.get(n.text) ?? 0) + 1);
      const names = namespaces.get(n.text);
      if (names && parent.name !== n) {
        if (ts.isPropertyAccessExpression(parent)) names.push(parent.name.text);
        else if (ts.isElementAccessExpression(parent)) names.push(literal(parent.argumentExpression) ?? '*');
        else if (ts.isQualifiedName(parent)) names.push(parent.right.text);
        else names.push('*');
      }
    }
    if (ts.isPropertyAccessExpression(n) || ts.isElementAccessExpression(n)) {
      const key = n.name?.text ?? literal(n.argumentExpression);
      if (key && !(ts.isBinaryExpression(parent) && parent.left === n && parent.operatorToken.kind === ts.SyntaxKind.EqualsToken)
          && !ts.isDeleteExpression(parent)) reads.add(key);
    }
    if (ts.isObjectBindingPattern(n)) for (const key of members(n)) reads.add(key);
    if (ts.isTemplateExpression(n)) {
      const whole = n.head.text + n.templateSpans.map(s => ' ' + s.literal.text).join('');
      if (whole.includes('(')) strings.add(whole);
    }
    if (ts.isStringLiteralLike(n) || ts.isTemplateHead(n) || ts.isTemplateMiddle(n) || ts.isTemplateTail(n)) {
      if (n.text.length < 300 || n.text.includes('(')) strings.add(n.text);
      if (!file.startsWith('src/') && !n.text.includes('*') && /\.(?:wgsl|wasm|bin|json|ts)$/.test(n.text)) add(n.text, [], 'read');
    }
    ts.forEachChild(n, visit);
  }
  visit(tree);
  for (const [name, spec] of constructors) add(spec, [], name && constructed.has(name) ? 'worker' : 'worker-import');
  for (const [name, path] of urls) asset(path, launched.has(name) ? 'worker' : 'asset');
  return { edges, declarations, local, reads, strings, forward, stars, adds };
}
