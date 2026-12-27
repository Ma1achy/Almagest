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

export function computedPaths(file, text, moves, named) {
  if (!moves.size) return text;
  const next = path => moves.get(path) ?? path;
  if (file === 'tools/rules.mjs') {
    text = text.replace(/^(const (?:NEW|STAGE) = .*?)\/(\^src.*)\/(;|\.test)/gm, (line, before, source, after) => {
      const check = new RegExp(source);
      const added = [...moves].filter(([a, b]) => check.test(a) && !check.test(b)).map(([, b]) => b);
      if (!added.length) return line;
      const paths = [...Map.groupBy(added, dirname)].map(([dir, files]) =>
        escaped(dir + '/') + '(?:' + files.map(f => escaped(basename(f))).join('|') + ')');
      return before + '/' + source + '|^(?:' + paths.join('|') + ')$/' + after;
    });
  } else if (text.includes('src\\/') || text.includes('tools\\/')) {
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
  if (file === 'tools/moves/settings.mjs') {
    text = text.replace(/at\('([\w-]+)'\)/g, (call, name) => {
      const path = 'src/engine/drawn/' + name + '.ts';
      return moves.has(path) ? "at('" + relative('src/engine/drawn', next(path)).slice(0, -3) + "')" : call;
    });
  }
  if (file === 'tools/streams/check.mjs') {
    text = text.replace(/core\('([^']+)'\)/g, (_, name) => "core('" + relative('src/core', next('src/core/' + name)) + "')");
  }
  if (file === 'tools/fauna/casts.mjs') {
    const from = 'src/makers/fauna/cast/core/animals-2';
    const item = [...moves.keys()].find(k => k.startsWith(from + '/casts/'));
    if (item) text = text.replaceAll("'animals-2", "'" + basename(dirname(dirname(next(item)))));
  }
  if (file === 'tools/lens/check-motion.mjs') {
    const folder = 'src/engine/light/lens/shaders';
    const targets = new Set(['observer', 'fall', 'round'].map(n => dirname(next(folder + '/' + n + '.wgsl'))));
    if (targets.size === 1) text = text.replace(folder + '/', [...targets][0] + '/');
  }
  if (file === 'tests/unit/shader-names.test.ts' && moves.has('src/kinds/star/shaders/star.wgsl')) {
    text = text.replace('src/kinds/${k}/shaders', 'src/kinds/${k}');
  }
  if (file.startsWith('tools/objects/disc-volume/gpu/') && file.endsWith('.mjs')) {
    const shader = name => relative(dirname(next(file)), next(join(dirname(file), 'disc-' + name + '.wgsl')));
    text = text.replaceAll("'disc-fill.wgsl'", "'" + shader('fill') + "'")
      .replaceAll('disc-${n}.wgsl', shader('march').replace('march', '${n}'));
  }
  if (file.startsWith('tools/objects/planet-speed/') && moves.has('src/kinds/planet/shaders/planet-frame.wgsl')) {
    const root = 'src/kinds/planet';
    text = text.replace(root + "/shaders'", root + "'")
      .replace('fs.readdirSync(dir).map(', "fs.readdirSync(dir, { recursive: true }).filter(f => f.endsWith('.wgsl')).map(");
    const paths = [...moves].filter(([a]) => dirname(a) === root + '/shaders' && text.includes("'" + basename(a, '.wgsl') + "'"));
    if (paths.length) {
      const ids = Object.fromEntries(paths.map(([a, b]) => [basename(a, '.wgsl'), relative(root, b)]));
      text = text.replaceAll('resolveWgslModule(`${k}.wgsl`, WGSL)', 'resolveWgslModule((' + JSON.stringify(ids) + ' as Record<string, string>)[k]!, WGSL)');
    }
  }
  if (file === 'tools/dead-files.mjs' && moves.has('src/kinds/planet/shaders/planet-frame.wgsl')) {
    const folder = 'src/kinds/planet/shaders';
    const paths = Object.fromEntries([...moves].filter(([a]) => dirname(a) === folder).map(([a, b]) => [basename(a, '.wgsl'), b]));
    text = text.replace("'" + folder + "/' + name + '.wgsl'", JSON.stringify(paths) + '[name]');
  }
  if (file === 'tools/plug-rule.mjs' && moves.has('src/search/field-list.ts')) {
    text = text.replace('search\\/field-', 'search\\/field[-\\/]');
  }
  return text;
}
