import { posix } from 'node:path';
import ts from 'typescript';
import { treeOf } from '../parsed.mjs';

const entry = 'src/app/main.ts';
const base = ['index.html', entry, 'src/engine/render/frame/world.ts', 'src/engine/render/frame/render.gpu.ts', 'src/session/selection.ts', 'src/engine/render/debug-picture/pass.gpu.ts'];

const matterFamily = /^src\/engine\/simulate\/matter\/families\/[^/]+\.wgsl$/;

function photographic(file) {
  if (file.endsWith('.wgsl')) return !matterFamily.test(file) && !/^src\/(?:core\/|engine\/render\/(?:debug-picture|picture|volume|views|matter|things|crowds)\/|engine\/render\/shaders\/(?:srgb|phase|kind)\.wgsl$)/.test(file);
  return file === 'src/engine/render/waters/pass.gpu.ts'
    || /^src\/engine\/(?:render\/)?(renderer(-owner)?(\.ts)?$|photograph(\.ts)?$|film\/|drawn\/|shaders\/|shader-imports|camera\/(camera-optics|stpsf|graph\/|observe\/psf))|^src\/engine\/(?:render\/)?camera\/optics|^src\/engine\/(?:render\/)?camera\/telescope\/(?:optics\/)?psf|^src\/makers\/cosmos\/galaxy\/spectrum\/film-device/.test(file)
    || /^src\/generated\/(stpsf|effective|blue-noise|hole-far-table)\./.test(file)
    || /^data\/(parts|devices|film|camera|optics)\//.test(file);
}

function onlyTypes(node) {
  if (ts.isImportTypeNode(node)) return true;
  const clause = node.importClause;
  if (clause?.isTypeOnly || node.isTypeOnly) return true;
  if (clause?.name) return false;
  const imports = clause?.namedBindings ?? node.exportClause;
  return imports?.elements?.length && imports.elements.every(item => item.isTypeOnly);
}

/** The plain files of the kinds: what the world knows of them. */
export const worldFiles = files => [...files.keys()].filter(file => /^src\/kinds\/(?:[\w-]+\/){2}(?:(?:register-)?world|thing-jobs)\.ts$/.test(file));
export const drawing = file => (file.endsWith('.wgsl') && !matterFamily.test(file)) || file.endsWith('.gpu.ts') || photographic(file);

const GONE = /^src\/engine\/(?:render\/)?(?:renderer(?:-owner)?|photograph)(?:\.ts)?$/;

export function bareImports(files, imports, resolved, from = base, forbidden = photographic, rule = 'bare') {
  const pending = from.filter(file => files.has(file)), seen = new Set(), asked = [], violations = [];
  // What is opened on demand comes last, so a file that the first load also reaches is judged as part of it.
  const lawful = (path, opened) => !forbidden(path) || (rule === 'bare' && opened && !GONE.test(path));
  let bytes = 0;
  const walk = (file, late) => {
    if (seen.has(file)) return;
    seen.add(file);
    const text = files.get(file);
    bytes += Buffer.byteLength(text);
    const follow = (spec, line, demand = false) => {
      const opened = late || demand;
      const path = spec.split('?')[0];
      const local = path.startsWith('@engine/') ? path.replace('@engine/', 'src/') :
        path.startsWith('/') ? path.slice(1) : posix.join(posix.dirname(file), path);
      const to = resolved(files, file, './' + posix.relative(posix.dirname(file), local));
      if (!lawful(to ?? local, opened)) {
        const what = 'loads ' + (to ?? local);
        violations.push({ rule, file, line, what, key: file + ': ' + what });
      } else if (to) (opened ? asked : pending).push(to);
    };
    if (file.endsWith('.html')) {
      for (const link of text.matchAll(/<script\b[^>]*\bsrc\s*=\s*['"]([^'"]+)['"]/gi)) {
        follow(link[1], text.slice(0, link.index).split('\n').length);
      }
    }
    if (file.endsWith('.wgsl')) {
      text.split('\n').forEach((row, i) => {
        const spec = /^\/\/\s*#import\s+(\S+)/.exec(row)?.[1];
        if (spec) follow(spec, i + 1);
      });
    }
    if (!file.endsWith('.ts')) return;
    if (/import\.meta\.glob(<\w+>)?\(\s*'[^']*plug\.ts'/.test(text)) pending.push(...[...files.keys()].filter(path => path.endsWith('/plug.ts')));
    const tree = treeOf(file, text);
    for (const [spec, node] of imports(tree, true)) {
      if (onlyTypes(node)) continue;
      const line = tree.getLineAndCharacterOfPosition(node.getStart()).line + 1;
      if (spec === null) {
        const what = 'uses a computed import. Name a module directly so its dependencies can be checked';
        violations.push({ rule, file, line, what, key: file + ': ' + what });
      } else follow(spec, line, ts.isCallExpression(node) && node.expression.kind === ts.SyntaxKind.ImportKeyword);
    }
  };
  for (const file of pending) walk(file, false);
  const firstFiles = [...seen].sort();
  for (const file of asked) walk(file, true);
  return { bytes, firstFiles, files: [...seen].sort(), violations };
}
