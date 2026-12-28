import { runtimeGraph } from './triage.mjs';

export const GROUPS = ['cosmos', 'land', 'life', 'built', 'shared'];

export function kindOf(file) {
  const match = /^src\/kinds\/([^/]+)\/([^/]+)\//.exec(file);
  if (!match) return;
  const [, group, kind] = match;
  if (group === 'shared' && (kind === 'registry' || kind === 'drawing')) return;
  return group + '/' + kind;
}

export function groupFaults(layer, entries) {
  const faults = [], missing = new Set(GROUPS);
  for (const entry of entries) {
    if (entry.isDirectory() && missing.delete(entry.name)) continue;
    faults.push(`Move src/${layer}/${entry.name} into one of ${GROUPS.join(', ')}.`);
  }
  for (const name of missing) faults.push(`Restore the src/${layer}/${name} group.`);
  return faults;
}

export function makerPlaces(files) {
  const makers = new Map([...files].filter(([file]) => file.startsWith('src/makers/')));
  const { lines } = runtimeGraph(makers, true);
  const faults = [];
  for (const [file, imports] of lines) {
    if (!file.startsWith('src/makers/cosmos/')) continue;
    for (const [target, line] of imports) {
      if (!/^src\/makers\/(life|built)\//.test(target)) continue;
      const what = 'imports ' + target;
      faults.push({ rule: 'cosmos', file, line, what, key: file + ': ' + what });
    }
  }
  return faults;
}
