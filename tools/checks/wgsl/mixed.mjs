const OPEN = new Set(['(', '[']), CLOSE = new Set([')', ']']), ENDS = new Set([';', ',', '{', '}', '=', '?', ':']);

// source: WGSL, sections 8.7 to 8.9 and the grammar of relational and binary expressions, which Chrome holds to and our parser does not
function mixes(words) {
  const has = word => words.includes(word), shift = has('<<') || has('>>'), bits = ['&', '|', '^'].filter(has);
  if (has('&&') && has('||')) return "'&&' and '||'";
  if (bits.length && shift) return `a shift and '${bits[0]}'`;
  if (bits.length > 1) return bits.map(word => `'${word}'`).join(' and ');
}

/** The first place where operators stand side by side that Chrome refuses without parentheses. */
export function mixedOperators(source) {
  const text = source.replace(/\/\/.*$/gm, '').replace(/\/\*[\s\S]*?\*\//g, all => all.replace(/[^\n]/g, ' '));
  const levels = [[]];
  let line = 1;
  for (const [word] of text.matchAll(/\n|&&|\|\||<<|>>|[<>=!]=|return\b|[&|^()[\];,{}=?:]/g)) {
    if (word === '\n') { line++; continue; }
    if (OPEN.has(word)) { levels.push([]); continue; }
    if (CLOSE.has(word) || ENDS.has(word) || word === 'return') {
      if (CLOSE.has(word) && levels.length > 1) levels.pop(); else levels[levels.length - 1] = [];
      continue;
    }
    const here = levels.at(-1);
    here.push(word);
    const what = mixes(here);
    if (what) return { line, what };
  }
}
