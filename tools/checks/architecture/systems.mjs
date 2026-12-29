export const SYSTEM_SAYS = {
  system: 'One system runs the code of another here. Read the answer through its face with take(), or move what both need into core.',
};

const IMPORT = /^(?:import(?!\s+type\b)(?!\s*\()|export(?!\s+type\b)[^;'"]*\bfrom\b)([^;'"]*)['"](\.[^'"]+)['"]|\bimport\(\s*['"](\.[^'"]+)['"]\s*\)/gm;
const ONLY_TYPES = /^\s*\{\s*(?:type \w+(?: as \w+)?,?\s*)+\}/;
const GROUND = /^src\/universe(?:\/|$)/;
const ONE = ['src/makers/cosmos/galaxy/', 'src/makers/cosmos/magnetism/', 'src/makers/built/settlements/'];

export function systemPlaces(files) {
  const systems = [...files.keys()].filter(f => /^src\/.*\/gives\.ts$/.test(f)).map(f => f.slice(0, -'gives.ts'.length)).sort((a, b) => b.length - a.length);
  const systemOf = file => systems.find(system => file.startsWith(system));
  const fileAt = (from, path) => {
    const at = new URL(path, 'file:///' + from).pathname.slice(1);
    return [at, at + '.ts', at + '/index.ts'].find(f => files.has(f));
  };
  const faults = [];
  for (const [file, text] of files) {
    if (!file.endsWith('.ts') || /\.(?:dev|gen|twin)\.ts$/.test(file) || GROUND.test(file)) continue;
    const own = systemOf(file);
    if (!own) continue;
    for (const found of text.matchAll(IMPORT)) {
      const [, names, fixed, late] = found;
      if (names && ONLY_TYPES.test(names)) continue;
      const to = fileAt(file, fixed ?? late), other = to && systemOf(to);
      if (!other || GROUND.test(to) || other.startsWith(own) || own.startsWith(other) || ONE.some(group => file.startsWith(group) && to.startsWith(group))) continue;
      const what = 'runs ' + to.slice(4);
      faults.push({ rule: 'system', file, line: text.slice(0, found.index).split('\n').length, what, key: `${file}: ${what}` });
    }
  }
  return faults;
}
