export function obsolete(moves, texts, edits) {
  const old = new Set(moves.keys()), errors = [];
  for (const name of moves.values()) old.delete(name);
  for (const [file, source] of texts) {
    if (!/^(?:src|tools|tests|\.github)\//.test(file) && !/^(?:vite\.config|tsconfig)/.test(file)) continue;
    if (file.startsWith('tools/checks/moves/') && file.endsWith('.test.mjs')) continue;
    const text = edits.get(file) ?? source;
    const words = /[\w./@-]+\/[\w./-]+/g;
    const plain = text.replace(/\\([./])/g, '$1');
    for (const word of plain.matchAll(words)) {
      const path = word[0].replace(/^[./]+|\.+$/g, '').replace(/^@engine\//, 'src/');
      const target = old.has(path) ? path : 'src/' + path;
      if (old.has(target)) {
        const line = plain.slice(0, word.index).split('\n').length;
        errors.push(file + ':' + line + ' Give the reference to ' + target + ' a literal path to ' + moves.get(target));
      }
    }
  }
  return errors;
}
