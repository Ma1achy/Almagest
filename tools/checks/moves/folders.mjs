import { basename, dirname, join } from 'node:path';
import { crateOf } from './crates.mjs';

export const designNames = [
  'src/makers/built/made/records/craft/launch/two-step-dart.json',
  'src/makers/built/made/records/craft/orbital/first-moonlet.json',
  'src/makers/built/made/records/craft/orbital/first-round.json',
  'src/makers/built/made/records/instruments/orbit/flat-swarmer.json',
  'src/makers/life/fauna/cast/records/dinosaurs/casts/old-rock.cast',
];
const literalNames = new Set([
  ...designNames,
  ...['first-light-pass.gpu.ts', 'first-light.wgsl'].map(name => join('src/kinds/cosmos/primordial/background', name)),
  join('src/makers/shared/light/adapters/sky', 'first-light.ts'),
]);
const fixedNames = new Set([
  'src/kinds/shared/template/template.wgsl', 'src/engine/render/matter/base.wgsl',
  'src/kinds/cosmos/aurora/aurora.wasm', 'src/kinds/cosmos/primordial/early.wasm', 'src/kinds/land/weather/weather.wasm',
  'src/makers/life/fauna/small/small.wasm', 'src/makers/land/local-ground/ground.wasm', 'src/makers/built/made/made.wasm',
  ...['crags', 'faults', 'geology'].map(name => `src/makers/land/terrain/${name}/${name}.wasm`),
]);

const wholeNames = new Set(['star-life', 'sea-life']);

function checkPart(path, file, read, faults) {
  if (!/\.test\.(?:ts|mjs)$/.test(path)) {
    faults.push('Keep only *.test.ts or *.test.mjs under parts. Move the shared body above it: ' + path);
  } else {
    const lines = read(file).replace(/(?:\r\n?|\n)$/, '').split(/\r\n?|\n/);
    if (lines.length > 15) faults.push('Keep the case to 15 lines. Move the shared body above parts: ' + path);
  }
}

export function layoutFaults(files, moves, read) {
  const faults = [], folders = new Set(['src']), paths = files.map(file => moves.get(file) ?? file);
  for (const [from, to] of moves) {
    if (!['src/', 'tests/unit/'].some(root => from.startsWith(root) && to.startsWith(root)))
      faults.push('Move only within src or tests/unit. Leave fixtures in place: ' + from);
    if (fixedNames.has(from))
      faults.push('Keep the exact path required by its reader or generator: ' + from);
    if (/\/(?:plug|register-world|examples|example\.test)\.ts$/.test(from) && basename(from) !== basename(to))
      faults.push('Keep the name used for discovery: ' + from);
  }
  const projected = new Set(paths), mirrors = new Set(), caseFolders = new Set(), names = new Set();
  for (const [i, path] of paths.entries()) {
    if (path.startsWith('src/')) {
      for (let d = dirname(path); !folders.has(d); d = dirname(d)) folders.add(d);
    }
    const boundary = path.indexOf('/parts/');
    if (boundary >= 0) {
      if (path.startsWith('tests/unit/')) {
        const parent = path.slice(0, boundary);
        mirrors.add(parent);
        names.add(parent);
        caseFolders.add(dirname(path));
        checkPart(path, files[i], read, faults);
        continue;
      }
      faults.push('Use a parts folder only in tests/unit: ' + path);
    }
    if (path.startsWith('tests/')) mirrors.add(dirname(path));
    if (!crateOf(projected, path)) names.add(path);
  }
  for (const dir of mirrors) {
    if (!/^tests\/unit\/helpers(\/|$)/.test(dir) && !folders.has(dir.replace(/^tests\/unit/, 'src')))
      faults.push('Mirror the source folder in tests/unit: ' + dir);
  }
  for (const path of names) {
    if (!literalNames.has(path) && /(^|[./_-])(bare|old|new|two|first|flat|next)(?=[./_-]|$)/.test(path))
      faults.push('Name the subject instead of the stage: ' + path);
    const parts = path.split('/').map(p => p.split('.')[0]);
    if (!fixedNames.has(path) && parts.some((part, i) => i && !wholeNames.has(part) && part.split('-').includes(parts[i - 1])))
      faults.push('Drop the repeated folder name: ' + path);
  }
  const written = paths.filter(path => !/\.(gen|twin)\.\w+$|\.d\.mts$|^src\/.*\/(?:plug|gives)\.ts$/.test(path));
  for (const [dir, all] of Map.groupBy(written, dirname)) {
    if (!caseFolders.has(dir) && crateOf(projected, all[0])) continue;
    if (all.length > 12) faults.push('Split by subject to keep at most twelve files in ' + dir);
    if (caseFolders.has(dir)) continue;
    for (const [word, group] of Map.groupBy(all, path => basename(path).split(/[._-]/)[0]))
      if (group.length >= 3) faults.push('Drop the prefix and group the files under ' + join(dir, word));
  }
  return faults;
}
