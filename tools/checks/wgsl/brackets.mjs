const TEMPLATE = /\b(array|vec[234]|mat[234]x[234]|atomic|ptr|bitcast|var|texture_\w+)\s*<[^<>;(){}]*>/g;
const TOKEN = /\/\/[^\n]*|\/\*[\s\S]*?\*\/|\n|[A-Za-z_]\w*|\d[\w.]*(?:[eE][+-]\d+\w*)?|<<=|>>=|&&|\|\||<<|>>|==|!=|<=|>=|[-+*/%&|^]=|->|\+\+|--|[^\s\w]/g;
const SUMS = new Set(['+', '-', '*', '/', '%']), BITS = new Set(['&', '|', '^']), SHIFTS = new Set(['<<', '>>']);
const EQUALS = new Set(['==', '!=', '<=', '>=']);
const CUTS = new Set([',', ';', '{', '}', '=', ':', 'return', 'if', 'while', 'case', 'let']);

const fresh = () => ({ ands: false, ors: false, seen: [] });

/** source: W3C WGSL, operator precedence and associativity: these operators do not bind to one another without brackets */
export function missingBrackets(source) {
  let text = source, before;
  do { before = text; text = text.replace(TEMPLATE, '$1'); } while (text !== before);
  const found = [], outer = [];
  let group = fresh(), line = 1, last = '';
  const tell = (a, b) => found.push({ line, says: `'${a}' and '${b}' stand side by side. Put one of them in brackets.` });
  for (const [token] of text.matchAll(TOKEN)) {
    if (token === '\n') { line++; continue; }
    if (token.startsWith('//') || token.startsWith('/*')) { line += token.split('\n').length - 1; continue; }
    const binary = /^[\w)\]]/.test(last) && last !== 'return';
    last = token;
    if (token === '(' || token === '[') { outer.push(group); group = fresh(); continue; }
    if (token === ')' || token === ']') { group = outer.pop() ?? fresh(); continue; }
    if (CUTS.has(token) || /^(<<|>>|[-+*/%&|^])=$/.test(token)) { group = fresh(); continue; }
    if (token === '&&' || token === '||') {
      if (token === '&&' ? group.ors : group.ands) tell('&&', '||');
      if (token === '&&') group.ands = true; else group.ors = true;
      group.seen = [];
      continue;
    }
    if (EQUALS.has(token)) {
      const bit = group.seen.find(op => BITS.has(op));
      if (bit) tell(bit, token);
      group.seen = [token];
      continue;
    }
    if (!binary || !SUMS.has(token) && !BITS.has(token) && !SHIFTS.has(token)) continue;
    const clash = group.seen.find(op => BITS.has(token) ? op !== token
      : BITS.has(op) || SHIFTS.has(token) && !EQUALS.has(op) || SHIFTS.has(op));
    if (clash) tell(clash, token);
    group.seen.push(token);
  }
  return found;
}
