import { basename, dirname, join, relative } from 'node:path';

const escaped = name => name.replace(/[./]/g, '\\$&');

function alternatives(pattern, named) {
  const inner = /\(([\w./-]+(?:\|[\w./-]+)+)\)/;
  const expand = text => {
    const group = inner.exec(text);
    return group ? group[1].split('|').flatMap(value => expand(text.replace(inner, value))) : [text];
  };
  return pattern.replace(/(?:src|session|app|ui|tools|tests)\\\/(?:[\w.-]|\\[/.]|\((?:[\w.|-]|\\[/.]|\([\w|-]+\))+\))+/g, part => {
    const paths = expand(part.replace(/\\([/.])/g, '$1'));
    const next = paths.map(named);
    if (next.every((path, i) => path === paths[i])) return part;
    return next.length === 1 ? escaped(next[0]) : '(?:' + [...new Set(next)].map(escaped).join('|') + ')';
  });
}

function moduleFilters(text, moves, named) {
  return text.replace(/(modules\.filter\(id => |return )\/((?:\\.|[^\\/\n])+)\/(?=\.test\((?:id|file)\))/g, (whole, prefix, source) => {
    if (!source.includes('src\\/')) return whole;
    const before = new RegExp(source), after = new RegExp(alternatives(source, named));
    const missing = [];
    for (const [from, to] of moves) {
      if (!from.endsWith('.ts') || !before.test(from) || after.test(to)) continue;
      const path = before.test(from.slice(0, -3)) ? to.slice(0, -3) : to;
      missing.push((source.startsWith('^') ? '^' : '') + escaped(path));
    }
    return missing.length ? prefix + '/' + [source, ...missing].join('|') + '/' : whole;
  });
}

export function computedPaths(file, text, moves, named) {
  if (!moves.size) return text;
  const next = path => moves.get(path) ?? path;
  if (file === 'tools/checks/rules.mjs') {
    text = text.replace(/^(const (?:NEW|STAGE) = .*?)\/(\^src.*)\/(;|\.test)/gm, (line, before, source, after) => {
      const path = source.slice(1, -1).replace(/\\([./])/g, '$1');
      if (source.endsWith('$') && moves.has(path)) return before + '/^' + escaped(next(path)) + '$/' + after;
      const check = new RegExp(source);
      const added = [...moves].filter(([a, b]) => check.test(a) && !check.test(b)).map(([, b]) => b);
      if (!added.length) return line;
      const paths = [...Map.groupBy(added, dirname)].map(([dir, files]) =>
        escaped(dir + '/') + '(?:' + files.map(f => escaped(basename(f))).join('|') + ')');
      return before + '/' + source + '|^(?:' + paths.join('|') + ')$/' + after;
    });
  } else if (text.includes('src\\/') || text.includes('tools\\/')) {
    if (file === 'tools/checks/architecture/bare-imports.mjs' || text.includes('modules.filter(id => /'))
      text = moduleFilters(text, moves, named);
    text = alternatives(text, named);
  }
  if (text.includes('resolveWgslModule(') && text.includes('#import')) {
    const virtual = /resolveWgslModule\(['"]([^'"]+\.wgsl)['"]/.exec(text)?.[1];
    if (virtual) {
      const base = dirname('src/' + virtual);
      text = text.replace(/(\/\/\s*#import\s+)(\.[\w./-]+\.wgsl)/g, (line, mark, spec) => {
        const target = moves.get(join(base, spec));
        return target ? mark + relative(base, target) : line;
      });
    }
  }
  if (text.includes('.map(')) {
    text = text.replace(/\[('[\w-]+'(?:, *'[\w-]+')*)\]\.map\((\w+) => \x60([\w/-]+\/)\$\{\2\}(\.\w+)\x60\)/g,
      (expression, list, _, base, extension) => {
        const paths = list.split(/, */).map(item => base + item.slice(1, -1) + extension);
        if (text.includes(".replace('.gen.', '.')")) {
          const plain = paths.map(path => {
            const generated = path.slice(0, -extension.length) + '.gen' + extension;
            return moves.has(generated) ? next(generated).replace('.gen.', '.') : next(path);
          });
          const folder = dirname(plain[0]) + '/';
          if (plain.every((path, i) => path === folder + basename(paths[i]))) return expression.replace(base, folder);
          return JSON.stringify(plain);
        }
        return paths.some(p => moves.has(p)) ? JSON.stringify(paths.map(next)) : expression;
      });
  }
  if (text.includes('src/makers/')) {
    text = text.replace(/(['"])([\w-]+\/[\w/-]+)\1/g, (all, q, part) => {
      const path = 'src/makers/' + part + '.ts';
      if (!moves.has(path) || !text.includes("'src/makers/' + ")) return all;
      return q + next(path).slice('src/makers/'.length, -3) + q;
    });
  }
  if (file === 'tools/checks/bindings/settings.mjs') {
    text = text.replace(/at\('([\w-]+)'\)/g, (call, name) => {
      const path = 'src/engine/render/drawn/' + name + '.ts';
      return moves.has(path) ? "at('" + relative('src/engine/render/drawn', next(path)).slice(0, -3) + "')" : call;
    });
  }
  if (file === 'tools/build/fauna/casts.mjs') {
    const from = 'src/makers/life/fauna/cast/rust/posed-animals';
    const item = [...moves.keys()].find(k => k.startsWith(from + '/casts/'));
    if (item) text = text.replaceAll("'posed-animals", "'" + basename(dirname(dirname(next(item)))));
  }
  if (file === 'tools/measure/lens/check-motion.mjs') {
    const folder = 'src/engine/render/light/lens/view';
    const targets = new Set(['observer', 'fall', 'round'].map(n => dirname(next(folder + '/' + n + '.wgsl'))));
    if (targets.size === 1) text = text.replace(folder + '/', [...targets][0] + '/');
  }
  if (text.includes('src/kinds/${k}/shaders') && [...moves.keys()].some(path => /^src\/kinds\/(?:[^/]+\/){2}shaders\//.test(path))) {
    text = text.replace('src/kinds/${k}/shaders', 'src/kinds/${k}');
  }
  if (file.startsWith('tools/studies/objects/disc-volume/gpu/') && file.endsWith('.mjs')) {
    const shader = name => relative(dirname(next(file)), next(join(dirname(file), 'disc-' + name + '.wgsl')));
    text = text.replaceAll("'disc-fill.wgsl'", "'" + shader('fill') + "'")
      .replaceAll('disc-${n}.wgsl', shader('march').replace('march', '${n}'));
  }
  if (file === 'tools/checks/architecture/plug.mjs' && [...moves.keys()].some(path => path.startsWith('src/search/field-'))) {
    text = text.replace('search\\/field-', 'search\\/field[-\\/]');
  }
  return text;
}
