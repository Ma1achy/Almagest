import { basename, dirname, join, relative } from 'node:path';
import ts from 'typescript';
import { resolveFile } from '../../dead/source.mjs';
import { kindOf as kind } from '../../architecture/groups.mjs';
import { LAYERS } from '../../rules.mjs';
import { patternOf } from '../../../cli/twin/file-patterns.mjs';
import { embeddedPaths } from './embedded.mjs';
import { buildPaths } from './build.mjs';
import { pathBuilders } from './builders.mjs';
import { computedPaths } from './patterns.mjs';

const local = path => /^\.{1,2}(?:\/|$)/.test(path);
const dot = path => local(path) ? path : './' + path;
const pathFrom = (file, path) => relative(dirname(file), path) || '.';
const rootPath = (file, path) => local(path) ? join(dirname(file), path).replace(/\/$/, '') :
  path.replace(/^\//, '').replace(/^@engine\//, 'src/').replace(/^@measure\//, 'src/app/measure/');
const layer = path => {
  if (!path.startsWith('src/')) return -1;
  const name = path.split('/')[1];
  return name === 'app' ? LAYERS.length : LAYERS.findIndex(names => names.includes(name));
};
const upward = (a, b) => layer(a) >= 0 && layer(b) > layer(a);
const betweenKinds = (a, b) => kind(a) && kind(b) && kind(a) !== kind(b);

function address(file, spec, target) {
  if (local(spec)) return dot(pathFrom(file, target));
  if (spec.startsWith('@engine/') && target.startsWith('src/')) return '@engine/' + target.slice(4);
  if (spec.startsWith('@measure/') && target.startsWith('src/app/measure/')) return '@measure/' + target.slice(16);
  if (spec.startsWith('@')) return dot(pathFrom(file, target));
  return (spec.startsWith('/') ? '/' : '') + target;
}

function directories(files, moved) {
  const destinations = new Map();
  for (const file of files) {
    const to = moved(file);
    let parent = dirname(to);
    for (let dir = dirname(file); dir !== '.'; dir = dirname(dir)) {
      if (!destinations.has(dir)) destinations.set(dir, parent);
      else if (destinations.get(dir) !== parent) destinations.set(dir, dir);
      parent = dirname(parent);
    }
  }
  return destinations;
}

function modulePath(files, from, spec) {
  const base = rootPath(from, spec);
  if (/(^|\/)\.{1,2}\/?$/.test(spec)) return [base + '/index.ts', base + '/index.js', base + '/index.mjs'].find(f => files.has(f));
  return resolveFile(files, from, spec) ??
    [base + '.mts', base + '.mjs', base + '.d.ts', base.replace(/\.mjs$/, '.mts'), base + '/index.mjs'].find(name => files.has(name));
}

const sourceWord = /(?<![\w./@-])(?:\.\/|\/)?(?:src|tools|tests|core|generated|universe|makers|engine|kinds|session|journey|names|search|guide|observe|ui|app)\/[\w./-]*[\w-]/g;
const tableReaders = new Set(['tools/checks/moves/layout.test.mjs', 'tools/checks/moves/paths/patterns.mjs', 'tools/checks/moves/allowances.mjs']);

export function references({ files, folders }, moves, texts) {
  const moved = path => moves.get(path) ?? path;
  const dirs = directories(files, moved), after = new Set([...files].map(moved));
  const edits = new Map(), errors = [];
  let where;
  const check = (from, to) => {
    const a = moved(from), b = moved(to);
    if (upward(a, b) && !upward(from, to) || betweenKinds(a, b) && !betweenKinds(from, to))
      errors.push(`${where()} Move the shared part down. ${a} would import ${b}.`);
  };
  const named = path => {
    const slash = path.match(/^\.?\//)?.[0] ?? '', name = path.slice(slash.length);
    const prefix = /^(src|tools|tests)\//.test(name) ? '' : 'src/';
    const full = prefix + name;
    const target = moves.get(full) ?? dirs.get(full);
    if (target && target !== full) return slash + target.slice(prefix.length);
    if (folders.has(full)) return path;
    const module = modulePath(files, '.', full) ?? full + '.wgsl';
    return moves.has(module) ? slash + moved(module).slice(prefix.length).replace(/\.(?:[cm]?[jt]s|wgsl)$/, '') : path;
  };
  for (const [file, text] of texts) {
    const next = moved(file);
    const examples = tableReaders.has(file) || file.startsWith('tools/checks/moves/') && file.endsWith('.test.mjs');
    let position = 0;
    where = (at = position) => file + ':' + text.slice(0, at).split('\n').length;
    const fail = (at, why) => errors.push(where(at) + ' ' + why);
    const refuse = (node, why) => fail(node.getStart(), why);
    const repair = (spec, edge = false, directory = false, from = file) => {
      const next = moved(from);
      const [path] = spec.split(/[?#]/), tail = spec.slice(path.length);
      if (!path || /[\n\r]/.test(path)) return spec;
      const base = rootPath(from, path);
      const to = modulePath(files, from, path);
      if (!to && edge) {
        const found = modulePath(after, next, path);
        if (found && (upward(next, found) || betweenKinds(next, found))) errors.push(where() + ' Resolve this newly captured import: ' + spec);
      }
      if (to && !(directory && folders.has(base))) {
        if (edge) check(from, to);
        const target = moved(to);
        if (modulePath(after, next, path) === target) return spec;
        const choices = [];
        if (to !== base) {
          if (/\.m?js$/.test(base)) choices.push(target.replace(/ts$/, 'js'));
          if (to.startsWith(base + '/index.')) choices.push(dirname(target));
          choices.push(target.replace(/\.(?:d\.)?[cm]?[jt]sx?$/, ''));
        }
        for (const choice of [...choices, target]) {
          const value = local(path) && choice === dirname(next) ? '../' + basename(choice) : address(next, path, choice);
          if (value === '.' || value === '..') continue;
          if (modulePath(after, next, value) === target) return value + tail;
        }
        errors.push(`${where()} Give ${file} an unambiguous address for ${to} after the move.`);
      }
      if (folders.has(base) && (local(path) || directory)) {
        const target = dirs.get(base) ?? base;
        if (rootPath(next, path) === target) return spec;
        const value = address(next, path, target);
        return value + (path.endsWith('/') ? '/' : '') + tail;
      }
      return spec;
    };
    const ranges = [];
    const record = (start, end, value) => {
      if (text.slice(start, end) !== value) ranges.push({ start, end, value });
    };
    buildPaths(file, text, { files, moves, dirs, record, fail });
    if (/^tools\/(?:checks\/(?:[\w-]+\/)?)?[^/]+\.json$/.test(file)) {
      for (const key of text.matchAll(/"([\w./-]+)"\s*:/g)) {
        const name = key[1];
        const to = moves.get('src/' + name);
        if (to) record(key.index + 1, key.index + 1 + name.length, to.slice(4));
      }
    }
    const script = /\.[cm]?[jt]sx?$/.test(file);
    if (script) {
      const tree = ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true);
      const handled = !examples && /\b(?:URL|join|resolve|readdirSync)\b/.test(text)
        ? pathBuilders(tree, { file, files, folders, moves, dirs, record, refuse }) : new Set();
      const embedded = embeddedPaths(text, { record, repair(spec, at, origin = file) {
        position = at;
        if (origin !== file && !modulePath(files, origin, spec))
          return address(moved(origin), spec, rootPath(origin, spec));
        return repair(spec, false, false, origin);
      } });
      const shaders = new Map();
      for (const statement of tree.statements) {
        if (!ts.isImportDeclaration(statement)) continue;
        const spec = statement.moduleSpecifier.text;
        if (!spec.includes('.wgsl')) continue;
        const path = modulePath(files, file, spec);
        if (path) shaders.set(basename(path), path);
      }
      const glob = arg => {
        const array = ts.isArrayLiteralExpression(arg);
        const items = array ? arg.elements : [arg];
        if (!items.every(ts.isStringLiteralLike)) {
          refuse(arg, 'Use a literal import.meta.glob pattern.');
          return;
        }
        const patterns = items.map(n => n.text);
        const exclude = patterns.filter(p => p.startsWith('!')).map(p => patternOf(rootPath(file, p.slice(1))));
        const parts = [];
        for (const name of patterns) {
          const sign = name.startsWith('!') ? '!' : '', spec = name.slice(sign.length);
          const base = rootPath(file, spec), pattern = patternOf(base);
          const matches = [...files].filter(f => pattern.test(f)).sort();
          if (!sign) for (const to of matches) if (!exclude.some(re => re.test(to))) check(file, to);
          const desired = new Set(matches.map(moved));
          const fixed = base.split(/[*{]/)[0].replace(/[^/]*$/, '');
          const prefix = fixed.replace(/\/$/, '');
          const choices = [base];
          if (dirs.has(prefix)) choices.push(join(dirs.get(prefix), base.slice(fixed.length)));
          if (matches.length && matches.every(f => dirname(moved(f)) === dirname(moved(matches[0]))))
            choices.push(join(dirname(moved(matches[0])), basename(base)));
          const kept = choices.find(candidate => {
            const test = patternOf(candidate);
            return [...after].every(f => test.test(f) === desired.has(f));
          });
          if (kept) parts.push(sign + address(next, spec, kept));
          else if (matches.length) for (const to of desired) parts.push(sign + address(next, spec, to));
          else refuse(arg, 'Keep the empty pattern from matching new files: ' + name);
        }
        if (parts.length === patterns.length) {
          parts.forEach((p, i) => record(items[i].getStart() + 1, items[i].end - 1, p));
        } else record(arg.getStart(), arg.end, JSON.stringify(parts));
      };
      function visit(node) {
        if (!examples) embedded(node);
        if (handled.has(node)) return;
        if (ts.isCallExpression(node) && node.expression.getText(tree) === 'import.meta.glob' && node.arguments.length) {
          glob(node.arguments[0]);
          return;
        }
        if (ts.isStringLiteralLike(node) || ts.isTemplateHead(node)) {
          position = node.getStart();
          const parent = node.parent, name = node.text;
          const head = ts.isTemplateHead(node);
          const start = node.getStart() + 1, end = node.end - (head ? 2 : 1);
          const host = head ? parent.parent : parent;
          if (file.startsWith('tools/cli/') && ts.isArrayLiteralExpression(host) && host.elements.length === 2 && node === host.elements[0]) {
            const path = host.elements[1];
            if (ts.isStringLiteralLike(path) && moves.has(path.text) && name.startsWith('/') && path.text.endsWith(name)) {
              const suffix = moved(path.text).split('/').slice(1 - name.split('/').length).join('/');
              record(start, end, '/' + suffix);
              return;
            }
          }
          if (text.slice(start, end) !== name) {
            if (moves.has(rootPath(file, name)) || named(name) !== name)
              refuse(node, 'Write the path without escapes so it can be moved: ' + name);
            return;
          }
          const imported = (ts.isImportDeclaration(parent) || ts.isExportDeclaration(parent)) && parent.moduleSpecifier === node
            || ts.isLiteralTypeNode(parent) && ts.isImportTypeNode(parent.parent)
            || ts.isExternalModuleReference(parent)
            || ts.isCallExpression(parent) && parent.arguments[0] === node && (parent.expression.kind === ts.SyntaxKind.ImportKeyword || parent.expression.text === 'require');
          const url = ts.isNewExpression(host) && ['URL', 'Worker', 'SharedWorker'].includes(host.expression.text) && host.arguments?.[0] === (head ? parent : node);
          const call = ts.isCallExpression(parent) && /(?:^|\.)(?:join|resolve)$/.test(parent.expression.getText());
          const location = call && /^(?:__dirname|here|import\.meta\.dirname|.*import\.meta\.url.*)$/.test(parent.arguments[0]?.getText());
          if (imported || url || location || !examples && local(name) && name.includes('/') && !head) {
            const spec = (url || location) && !local(name) && !name.startsWith('/') ? './' + name : name;
            const value = repair(spec, imported || url, head || name.endsWith('/') || name === '..' || name === '.');
            if (value !== spec) record(start, end, spec === name ? value : value.replace(/^\.\//, ''));
            else if (name.startsWith('../tests/') && moves.has(name.slice(3))) record(start, end, '../' + moved(name.slice(3)));
          } else if (shaders.has(name) && text.includes('resolveWgslModule') && moves.has(shaders.get(name))) {
            const to = moved(shaders.get(name));
            if (new Set([...shaders.values()].map(p => dirname(moved(p)))).size > 1)
              record(start, end, to.replace(/^src\//, ''));
            else record(start, end, basename(to));
          }
        }
        ts.forEachChild(node, visit);
      }
      visit(tree);
    }
    if (file.endsWith('.wgsl')) {
      for (const match of text.matchAll(/^\s*\/\/\s*#import\s+["']?([^\s"']+)/gm)) {
        position = match.index;
        const spec = match[1], start = match.index + match[0].length - spec.length;
        const path = local(spec) ? spec : './' + spec;
        const value = repair(path, true);
        if (value !== path) record(start, start + spec.length, value);
      }
    }
    if (file.endsWith('.py')) {
      for (const row of text.matchAll(/^\s*(?:from\s+([\w.]+)\s+import\b|import\s+([^#;\n]+))/gm)) {
        for (const item of (row[1] ?? row[2]).split(',')) {
          const name = item.trim().split(/[.\s]/)[0];
          if (!name) continue;
          const before = join(dirname(file), name + '.py'), target = join(dirname(next), name + '.py');
          if (files.has(before) ? moved(before) !== target : after.has(target))
            errors.push(`${where(row.index)} Keep the Python import of ${name} in ${file} pointing to the same module. Move siblings together and avoid shadowing names.`);
        }
      }
    }
    if (file.endsWith('Cargo.toml')) {
      for (const list of text.matchAll(/^\s*(?:exclude|members|default-members)\s*=\s*\[[^\]]*\]/gm)) {
        for (const item of list[0].matchAll(/["']([\w./-]+)["']/g)) {
          const start = list.index + item.index + 1, path = item[1];
          const target = dirs.get(join(dirname(file), path));
          if (target) record(start, start + path.length, pathFrom(next, target));
        }
      }
    }
    if (/\.(rs|toml|html|css|py|sh|cpp|h)$/.test(file)) {
      if (!file.endsWith('.sh')) for (const m of text.matchAll(/(?:^|[\s"'`(])((?:\.\.\/)+[\w./-]+\.(?:wasm|ts|rs|wgsl))(?=[\s"'`).]|$)/gm)) {
        const start = m.index + m[0].length - m[1].length;
        if (!ranges.some(r => r.start === start)) record(start, start + m[1].length, repair(m[1]));
      }
      for (const m of text.matchAll(/["']\/?((?:\.\.\/)+[\w./-]+)["']/g)) {
        const start = m.index + m[0].length - 1 - m[1].length;
        if (!ranges.some(r => r.start === start)) record(start, start + m[1].length, repair(m[1]));
      }
      for (const m of text.matchAll(/(?:\bpath\s*=\s*|include(?:_bytes|_str)?!\(\s*|(?:src|href)=|url\(\s*)["']?([\w./?&-]+)/g)) {
        const path = m[1], start = m.index + m[0].length - path.length;
        const spec = local(path) || path.startsWith('/') ? path : './' + path;
        const value = repair(spec, true, file.endsWith('.toml'));
        if (value !== spec && !ranges.some(r => r.start === start)) record(start, start + path.length, path === spec ? value : value.replace(/^\.\//, ''));
      }
    }
    const words = chunk => examples ? chunk : chunk.replace(/(src\/[\w./-]+)\.\{([\w,]+)\}/g, (spec, base, list) => {
      const parts = list.split(',').map(ext => base + '.' + ext);
      return parts.some(f => moves.has(f)) ? parts.map(moved).join(', ') : spec;
    }).replace(sourceWord, named)
      .replace(/(\.{3}\/)(src\/[\w./-]+)/g, (_, dots, path) => dots + named(path));
    let result = '', at = 0;
    for (const { start, end, value } of ranges.sort((a, b) => a.start - b.start)) {
      if (start < at) errors.push(`${where(start)} Resolve overlapping references before moving.`);
      result += words(text.slice(at, start)) + value;
      at = end;
    }
    result += words(text.slice(at));
    if (script && !examples) result = computedPaths(file, result, moves, named);
    if (text !== result) edits.set(file, result);
  }
  return errors.length ? { ok: false, error: { kind: 'reference', message: errors.join('\n') } } : { ok: true, value: edits };
}
