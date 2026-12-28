// WGSL cut into its declarations, so that two texts can be compared without their comments, spaces and order.
// The longest signs first: `> >` and `>>` are different code.
const TOKEN = /[A-Za-z_]\w*|(?:0[xX][\da-fA-F.]+(?:[pP][+-]?\d+)?|\d*\.?\d+\.?\d*(?:[eE][+-]?\d+)?)[iufh]?|<<=|>>=|->|&&|\|\||==|!=|<=|>=|<<|>>|\+\+|--|[-+*/%&|^]=|\S/g;
const HEAD = /^(enable|requires|diagnostic)$/;

/** Comments out. Block comments of WGSL nest. */
export function bare(code) {
  let out = '', deep = 0;
  for (let i = 0; i < code.length; i++) {
    const two = code.slice(i, i + 2);
    if (two === '/*') { deep++; i++; out += ' '; } else if (deep && two === '*/') { deep--; i++; } else if (deep) continue;
    else if (two === '//') { while (i < code.length && code[i] !== '\n') i++; out += '\n'; } else out += code[i];
  }
  if (deep) throw Error('A comment is not closed');
  return out;
}

/** The declarations of a module in their order: `name`, `kind` and the tokens as one line of text. */
export function declarations(code) {
  const out = [], tokens = bare(code).match(TOKEN) ?? [];
  let now = [], deep = 0;
  const end = () => {
    if (now.length === 1 && now[0] === ';') { now = []; return; }
    const at = attributesEnd(now), kind = now[at] ?? '', text = now.join(' ');
    let n = at + 1;
    // var<storage, read_write> name
    if (kind === 'var' && now[n] === '<') { while (now[n] !== '>') n++; n++; }
    out.push({ kind, name: HEAD.test(kind) || kind === 'const_assert' ? text : now[n] ?? text, text });
    now = [];
  };
  for (const t of tokens) {
    now.push(t);
    if (t === '{' || t === '(' || t === '[') deep++;
    else if (t === '}' || t === ')' || t === ']') { if (--deep < 0) throw Error(`A bracket too many: ${now.slice(-12).join(' ')}`); if (t === '}' && !deep) end(); }
    else if (t === ';' && !deep) end();
  }
  if (deep || now.length) throw Error(`The text ends inside a declaration: ${now.slice(0, 12).join(' ')}`);
  return out;
}
function attributesEnd(t) {
  let i = 0;
  while (t[i] === '@') {
    i += 2;
    if (t[i] === '(') { let d = 0; do { if (t[i] === '(') d++; else if (t[i] === ')') d--; i++; } while (d); }
  }
  return i;
}

/** What differs between two modules, one line each; empty when one is the other with its declarations in another order. */
export function differences(before, after, read = declarations) {
  const a = read(before), b = read(after), out = [];
  const group = list => { const m = new Map(); for (const d of list) m.set(`${d.kind} ${d.name}`, [...m.get(`${d.kind} ${d.name}`) ?? [], d.text]); return m; };
  const was = group(a), is = group(b);
  for (const [name, texts] of was) {
    const now = is.get(name);
    if (!now) out.push(`gone: ${name}`);
    else if (now.length !== texts.length) out.push(`${texts.length} times, now ${now.length}: ${name}`);
    else if ([...texts].sort().join('\n') !== [...now].sort().join('\n')) out.push(`changed: ${name}${where(texts[0], now[0])}`);
  }
  for (const name of is.keys()) if (!was.has(name)) out.push(`new: ${name}`);
  const head = b.findIndex(d => !HEAD.test(d.kind));
  if (head >= 0 && b.slice(head).some(d => HEAD.test(d.kind))) out.push('a directive stands after a declaration');
  return out;
}
function where(a, b) {
  const x = a.split(' '), y = b.split(' ');
  let i = 0; while (i < x.length && x[i] === y[i]) i++;
  return `\n    was: ${x.slice(Math.max(0, i - 6), i + 10).join(' ')}\n    is:  ${y.slice(Math.max(0, i - 6), i + 10).join(' ')}`;
}
