import { execFileSync } from 'node:child_process';
import { existsSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const byText = (a, b) => a < b ? -1 : a > b ? 1 : 0;

export function mergedCounts(base, ours, theirs) {
  const out = {};
  for (const key of new Set([...Object.keys(ours), ...Object.keys(theirs)])) for (const rule of new Set([...Object.keys(ours[key] ?? {}), ...Object.keys(theirs[key] ?? {})])) {
    const of = side => side[key]?.[rule] ?? 0, count = of(ours) + of(theirs) - of(base);
    if (count > 0) (out[key] ??= {})[rule] = count;
  }
  return out;
}

export function mergedEntries(base, ours, theirs, nameOf) {
  const sides = [base, ours, theirs].map(list => Map.groupBy(list, nameOf)), out = [];
  for (const name of new Set([...sides[1].keys(), ...sides[2].keys()])) {
    const [was, mine, other] = sides.map(side => side.get(name) ?? []), fullest = mine.length >= other.length ? mine : other;
    const count = Math.max(0, mine.length + other.length - was.length);
    for (let i = 0; i < count; i++) out.push(fullest[i] ?? fullest.at(-1));
  }
  return out;
}

export function mergedGroups(base, ours, theirs) {
  const flat = groups => groups.flatMap(({ reason, items }) => items.map(item => ({ reason, item })));
  const kept = mergedEntries(flat(base), flat(ours), flat(theirs), e => e.item);
  return [...Map.groupBy(kept, e => e.reason)].map(([reason, items]) => ({ reason, items: [...new Set(items.map(e => e.item))] }));
}

export const ruleName = ({ rule, key }) => `${rule}\n${key}`;
export const writeRules = list => `[\n${[...list].sort((a, b) => a.rule.localeCompare(b.rule) || a.key.localeCompare(b.key)).map(x => ` ${JSON.stringify(x)}`).join(',\n')}\n]\n`;
export function writeCounts(counts) {
  const files = Object.keys(counts).sort(byText).map(key => ` ${JSON.stringify(key)}: {\n${Object.keys(counts[key]).sort(byText).map(rule => `  "${rule}": ${counts[key][rule]}`).join(',\n')}\n }`);
  return `{\n${files.join(',\n')}\n}\n`;
}

export const writeUnread = list => `[\n${[...list].sort((a, b) => a.key.localeCompare(b.key)).map(x => ` ${JSON.stringify(x)}`).join(',\n')}\n]\n`;

export const LISTS = {
  'tools/checks/slop/slop.json': { merge: mergedCounts, write: writeCounts },
  'tools/checks/rules.json': { merge: (...sides) => mergedEntries(...sides, ruleName), write: writeRules },
  'tools/checks/slop/promises.json': { merge: (...sides) => mergedEntries(...sides, e => e.text), write: list => `${JSON.stringify(list, null, 1)}\n` },
  'tools/checks/dead/dead.json': { merge: mergedGroups, write: groups => `${JSON.stringify(groups, null, 2)}\n` },
  'tools/checks/unread/unread.json': { merge: (...sides) => mergedEntries(...sides, e => e.key), write: writeUnread },
};

export function settle(root) {
  const git = (...args) => execFileSync('git', args, { cwd: root, encoding: 'utf8', maxBuffer: 1 << 28 });
  const clashing = new Set(git('diff', '--name-only', '--diff-filter=U').split('\n').filter(Boolean)), settled = [];
  for (const [path, { merge, write }] of Object.entries(LISTS)) {
    if (!clashing.has(path)) continue;
    const stages = git('ls-files', '-u', '--', path).split('\n').filter(Boolean).map(line => Number(line.split(/\s+/)[2]));
    if (!stages.includes(2) || !stages.includes(3)) continue;
    const nothing = path === 'tools/checks/slop/slop.json' ? {} : [], side = n => stages.includes(n) ? JSON.parse(git('show', `:${n}:${path}`)) : nothing;
    const at = commit => git('ls-tree', commit, '--', path) ? JSON.parse(git('show', `${commit}:${path}`)) : nothing;
    const before = (one, other) => {
      const [first, ...rest] = git('merge-base', '--all', one, other).split('\n').filter(Boolean);
      return first ? rest.reduce((sum, commit) => merge(before(first, commit), sum, at(commit)), at(first)) : nothing;
    };
    writeFileSync(join(root, path), write(merge(before('HEAD', 'MERGE_HEAD'), side(2), side(3))));
    git('add', '--', path);
    settled.push(path);
  }
  return { settled, left: [...clashing].filter(path => !settled.includes(path)) };
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const root = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
  if (process.argv[2] !== 'settle' || !existsSync(join(root, '.git'))) { console.error('In the middle of a merge: node tools/checks/lists.mjs settle'); process.exit(2); }
  const { settled, left } = settle(root);
  for (const path of settled) console.log(`${path}: both sides' changes are in. Run npm run rules, or npm run dead, to see that it holds`);
  for (const path of left) console.log(`${path}: a clash for you`);
  process.exitCode = left.length ? 1 : 0;
}
