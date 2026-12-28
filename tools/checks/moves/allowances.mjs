import { basename } from 'node:path';
import { scanFile, searchedTexts } from '../slop/comments.mjs';
import { writeCounts, writeRules } from '../lists.mjs';
import { slopPlaces } from '../slop/index.mjs';

const near = path => path.split('/').slice(-2).join('/');
const holdsNoName = new Set(['src', 'core', 'rust', 'shaders']);
const slopKey = path => near(path.split('/').filter((part, i) => !i || path.endsWith('.ts') || !holdsNoName.has(part)).join('/'));

export function allowances(root, texts, moves, edits) {
  const moved = name => moves.get(name) ?? name;
  const sources = [...texts.keys()].filter(f => f.startsWith('src/'));
  const rules = Map.groupBy(sources, near), slop = Map.groupBy(sources, slopKey);
  const errors = [];
  let location;
  const short = key => {
    const names = new Set((rules.get(key) ?? []).map(f => near(moved(f))));
    if (names.size > 1) errors.push(location + ' Disambiguate this rule before moving: ' + key);
    return names.size === 1 ? [...names][0] : key;
  };
  let searched;
  for (const [file, text] of texts) {
    if (!file.startsWith('tools/')) continue;
    if (basename(file) === 'rules.json') {
      const rows = JSON.parse(text);
      if (!Array.isArray(rows)) continue;
      const revised = JSON.parse(edits.get(file) ?? text);
      for (const [i, row] of rows.entries()) {
        if (!row.key) continue;
        location = file + ':' + text.slice(0, text.indexOf(JSON.stringify(row.key))).split('\n').length;
        const parts = row.key.split(': '), key = parts.shift();
        if (!rules.has(key)) continue;
        const original = parts.join(': ');
        let what = original.replace(/\b(imports|also in|of) ([\w.-]+\/[\w.-]+)/g,
          (_, verb, name) => verb + ' ' + short(name));
        const prefix = what.startsWith('says: ') ? 'says: ' : '';
        const snippet = original.slice(prefix.length);
        if (['throws', 'twice'].includes(row.rule) && snippet.includes('/')) {
          const matches = new Set();
          for (const path of rules.get(key)) {
            if (!edits.has(path)) continue;
            const after = edits.get(path).split('\n');
            for (const [n, before] of texts.get(path).split('\n').entries()) {
              if (before === after[n] || !before.includes(snippet)) continue;
              const at = before.indexOf(snippet);
              matches.add(prefix + after[n].slice(at, at + snippet.length));
            }
          }
          if (matches.size === 1) what = [...matches][0];
          if (matches.size > 1) errors.push(location + ' Give this source excerpt a unique file: ' + snippet);
        }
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
        if (Object.values(remaining).some(n => n)) errors.push(file + ':' + text.slice(0, text.indexOf(JSON.stringify(key))).split('\n').length + ' Disambiguate the counts for ' + key + ' before moving.');
      }
      for (const [path, revised] of edits) {
        const key = slopKey(moved(path));
        if (!out[key] || !path.startsWith('src/') || !/\.(?:ts|wgsl|rs)$/.test(path)) continue;
        const before = texts.get(path), revisedLines = revised.split('\n');
        if (!before.split('\n').some((line, n) => line.includes('/') && /\/[*\/]/.test(line) && line !== revisedLines[n])) continue;
        searched ??= searchedTexts(root);
        const notes = scanFile(path, before, searched), after = scanFile(moved(path), revised, searched);
        for (const [i, note] of notes.entries()) {
          const other = after[i];
          if (!other || note.line !== other.line || other.text === note.text || note.kind === other.kind) continue;
          if (![note.kind, other.kind].every(kind => kind === 'out' || kind === 'unsure')) continue;
          const was = 'comment-' + note.kind;
          if (!out[key][was]) errors.push(path + ':' + note.line + ' Check the listed comment before moving it.');
          else {
            if (--out[key][was] === 0) delete out[key][was];
            add(key, 'comment-' + other.kind, 1);
          }
        }
      }
      if (JSON.stringify(out) !== JSON.stringify(counts)) edits.set(file, writeCounts(out));
    }
  }
  return errors.length ? { ok: false, error: { kind: 'allowance', message: errors.join('\n') } } : { ok: true };
}
