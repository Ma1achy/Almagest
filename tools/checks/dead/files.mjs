import { planetShaderPath } from '../../studies/objects/planet-speed/shader-path.mjs';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { basename, dirname, join, relative } from 'node:path';
import { source, resolveFile } from './source.mjs';

const script = /\.[cm]?[jt]sx?$/;
const code = /\.(?:wgsl|rs|css|html|py|sh|cpp|toml)$/;
export function inventory(root) {
  const files = new Map();
  for (const file of ['index.html', 'vite.config.ts']) {
    if (existsSync(join(root, file))) files.set(file, readFileSync(join(root, file), 'utf8'));
  }
  for (const folder of ['src', 'tests', 'tools', 'assets', 'data', 'public']) {
    for (const d of readdirSync(join(root, folder), { recursive: true, withFileTypes: true })) {
      if (!d.isFile() || d.name.startsWith('.') || /(?:\.d\.[cm]?ts|\.md|\.lock|^NOTICE.*|.*LICENSE|^\.)$/.test(d.name)) continue;
      const path = join(d.parentPath, d.name), file = relative(root, path);
      const read = script.test(file) || code.test(file) || file === 'data/instruments/registry.json';
      if (!file.includes('/.cargo/') && (read || !['tools', 'tests'].includes(folder))) files.set(file, read ? readFileSync(path, 'utf8') : '');
    }
  }
  return new Map([...files].sort(([a], [b]) => a.localeCompare(b)));
}

export const workerName = /(?:^|[./-])worker\.[cm]?[jt]s$/;
export function category(file) {
  if (workerName.test(file)) return 'worker';
  if (file.endsWith('.wgsl')) return 'shader';
  return script.test(file) || /\.(rs|toml|css|py)$/.test(file) ? 'file' : 'asset';
}

function other(file, text, files) {
  const edges = [], at = dirname(file);
  function link(spec, mode = 'read') {
    const to = resolveFile(files, file, spec);
    if (to) edges.push({ to, names: [], mode });
  }
  const code = text.replace(/\/\*[^]*?\*\//g, '').replace(/\/\/(?!\s*#import).*$/gm, '');
  if (file.endsWith('.wgsl')) {
    for (const m of code.matchAll(/^\s*\/\/\s*#import\s+(\S+)/gm)) link(m[1], 'shader');
  } else if (file.endsWith('.html')) {
    for (const m of code.replace(/<!--[^]*?-->/g, '').matchAll(/(?:src|href)=["']([^"']+)["']/g)) {
      link(m[1]); link(join('public', m[1]));
    }
  } else if (file.endsWith('.css')) {
    for (const m of code.matchAll(/url\(['"]?([^'")]+)/g)) link(m[1].startsWith('/') ? 'public' + m[1] : join(at, m[1]));
  } else if (file.endsWith('.rs')) {
    for (const m of code.matchAll(/include(?:_bytes|_str)?!\(\s*"([^"]+)"/g)) { link(join(at, m[1]), 'rust'); link(join('src', m[1]), 'rust'); }
    const base = /\/(?:lib|main|mod)\.rs$/.test(file) ? at : file.slice(0,-3);
    function modules(text, folder, paths) {
      const outer = text.replace(/\bmod\s+(\w+)\s*\{([^]*?)\}(?=\s*(?:$|#|pub mod))/gm, (_, name, body) => {
        const child = join(folder, name);
        modules(body, child, child);
        return '';
      });
      for (const m of outer.matchAll(/(?:#\[path\s*=\s*"([^"]+)"\]\s*(?:pub(?:\([^)]*\))?\s+)?)?\bmod\s+(\w+)\s*;/g)) {
        if (m[1]) link(join(paths, m[1]), 'rust');
        else for (const end of ['.rs','/mod.rs']) link(join(folder, m[2] + end), 'rust');
      }
    }
    modules(code, base, at);
  } else if (file.endsWith('Cargo.toml')) {
    for (const name of ['src/lib.rs', 'src/main.rs', 'build.rs']) link(join(at, name), 'rust');
    for (const m of code.matchAll(/\bpath\s*=\s*"([^"]+)"/g)) link(join(at, m[1], m[1].endsWith('.rs') ? '' : 'Cargo.toml'), 'rust');
  } else if (file === 'data/instruments/registry.json') {
    for (const m of text.matchAll(/"([^"]+\.(?:csv|json))"/g)) link(join(at, m[1]));
  } else if (file.startsWith('tools/')) {
    for (const m of code.matchAll(/["']([^"'\n]*\.(?:wgsl|ts|bin|wasm|json))["']/g)) link(m[1]);
  }
  return { edges };
}

export function graph(files, distinguishStudies = false) {
  const nodes = new Map();
  for (const [file, text] of files) {
    const info = script.test(file) ? source(file, text, files) : other(file, text, files);
    nodes.set(file, { ...info, who: new Set(), from: new Set(), launches: new Set() });
  }
  const add = (file, to, mode = 'read') => {
    if (files.has(to)) nodes.get(file)?.edges.push({ to, mode, names: [] });
  };
  for (const file of files.keys()) {
    if (file.startsWith('assets/drawings/bitmap/') && /\.(?:png|json)$/.test(file)) {
      const id = basename(file).split('.')[0];
      for (const [module, node] of nodes) if (module.startsWith('tools/studies/drawn/') && node.strings?.has(id)) add(module, file);
    }
    if (file.startsWith('public/drawn/')) {
      const id = basename(file).split('.')[0];
      const names = nodes.get('src/engine/render/drawn/paint/stage.gpu.ts')?.strings;
      if (names?.has(id) || names?.has(basename(file))) add('src/engine/render/drawn/paint/stage.gpu.ts', file);
    }
  }
  for (const [file, node] of nodes) if (file.startsWith('src/')) for (const module of node.adds ?? []) add(module, file, 'type');
  for (const [file, node] of nodes) {
    for (const { to, mode } of node.edges) if (mode === 'worker' || mode === 'worker-import') nodes.get(to).worker = true;
    for (const name of node.strings ?? []) {
      if (file.startsWith('tools/studies/objects/planet-speed/')) add(file, 'src/kinds/land/planet/shaders/' + planetShaderPath(name));
      if (file === 'tools/build/fauna/casts.mjs') add(file, 'src/makers/life/fauna/cast/records/' + name);
    }
  }
  const queue = [];
  function mark(file, who, from) {
    const node = nodes.get(file);
    if (!node) return;
    if (from) node.from.add(from);
    if (node.who.has(who)) return;
    node.who.add(who);
    queue.push([file, who]);
  }
  mark('index.html', 'page');
  for (const file of files.keys()) {
    if (distinguishStudies && file.startsWith('tools/studies/')) mark(file, 'study');
    else if (file.startsWith('tools/') || file === 'vite.config.ts' || file.endsWith('.py')) mark(file, 'tools');
    if (file.startsWith('tests/') || /\/(?:tests|examples)\/.*\.rs$/.test(file)) mark(file, 'tests');
    if (file.endsWith('/Cargo.toml')) mark(file, 'rust');
  }
  for (const [file, who] of queue) {
    for (const { to, mode } of nodes.get(file).edges) {
      if (mode === 'scan' || mode === 'worker-import') continue;
      if (who === 'types' && mode === 'worker') continue;
      if (mode === 'worker') nodes.get(to).launches.add(who);
      const by = mode === 'type' || who === 'types' ? 'types' : mode === 'worker' ? 'worker:' + to : who;
      mark(to, by, file);
    }
  }
  return nodes;
}
