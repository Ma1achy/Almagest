import { basename, dirname } from 'node:path';
import { searchedTexts } from '../comments.mjs';
import { writeCounts, writeRules } from '../lists.mjs';
import { slopPlaces } from '../slop.mjs';

const near = path => path.split('/').slice(-2).join('/');
const holdsNoName = new Set(['src', 'core', 'shaders']);
const slopKey = path => near(path.split('/').filter((part, i) => !i || path.endsWith('.ts') || !holdsNoName.has(part)).join('/'));

export function allowances(root, texts, moves, edits) {
  const moved = name => moves.get(name) ?? name;
  const sources = [...texts.keys()].filter(f => f.startsWith('src/'));
  const rules = Map.groupBy(sources, near), slop = Map.groupBy(sources, slopKey);
  const errors = [];
  const short = key => {
    const names = new Set((rules.get(key) ?? []).map(f => near(moved(f))));
    if (names.size > 1) errors.push('Disambiguate this rule before moving: ' + key);
    return names.size === 1 ? [...names][0] : key;
  };
  let searched;
  for (const [file, text] of texts) {
    if (!file.startsWith('tools/')) continue;
    if (file === 'tools/old-engine.json') {
      const paths = Object.entries(JSON.parse(text)).flatMap(([folder, names]) => names.map(n => folder + '/' + n));
      if (paths.some(path => moves.has(path))) {
        const groups = Map.groupBy(paths.map(moved).sort(), dirname);
        const rows = [...groups].map(([folder, names]) => '  ' + JSON.stringify(folder) + ': ' + JSON.stringify(names.map(f => basename(f))));
        edits.set(file, '{\n' + rows.join(',\n') + '\n}\n');
      }
    }
    if (basename(file) === 'rules.json') {
      const rows = JSON.parse(text);
      if (!Array.isArray(rows)) continue;
      const revised = JSON.parse(edits.get(file) ?? text);
      for (const [i, row] of rows.entries()) {
        if (!row.key) continue;
        const parts = row.key.split(': '), key = parts.shift();
        if (!rules.has(key)) continue;
        const what = parts.join(': ').replace(/\b(imports|also in|of) ([\w.-]+\/[\w.-]+)/g,
          (_, verb, name) => verb + ' ' + short(name));
        revised[i].key = short(key) + ': ' + what;
      }
      if (JSON.stringify(revised) !== JSON.stringify(rows)) edits.set(file, writeRules(revised));
    }
    if (basename(file) === 'slop.json') {
      const out = {}, counts = JSON.parse(text);
      const add = (key, rule, n) => {
        const dest = out[key] ??= {};
        dest[rule] = (dest[rule] ?? 0) + n;
      };
      for (const [key, entries] of Object.entries(counts)) {
        const paths = slop.get(key) ?? [];
        const names = new Set(paths.map(f => slopKey(moved(f))));
        if (names.size < 2) {
          const next = names.size ? [...names][0] : moved(key);
          for (const [rule, n] of Object.entries(entries)) add(next, rule, n);
          continue;
        }
        searched ??= searchedTexts(root);
        const remaining = { ...entries };
        for (const path of paths) for (const { rule } of slopPlaces(path, texts.get(path), searched)) {
          if (!(rule in remaining)) continue;
          add(slopKey(moved(path)), rule, 1);
          remaining[rule]--;
        }
        if (Object.values(remaining).some(n => n)) errors.push('Disambiguate the counts for ' + key + ' before moving.');
      }
      if (JSON.stringify(out) !== JSON.stringify(counts)) edits.set(file, writeCounts(out));
    }
  }
  return errors.length ? { ok: false, error: { kind: 'allowance', message: errors.join('\n') } } : { ok: true };
}
