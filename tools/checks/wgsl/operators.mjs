import { WgslScanner } from 'wgsl_reflect/wgsl_reflect.module.js';

export const OPERATOR_SAYS = {
  'mixed-operators': 'Chrome refuses these two operators side by side, and naga lets them pass, so the page stays black. Put one of them in brackets.',
};

const SHIFTS = new Set(['<<', '>>']), BITS = new Set(['&', '|', '^']), LOGIC = new Set(['&&', '||']), SUMS = new Set(['+', '-', '*', '/', '%']);
const COMPARES = new Set(['==', '!=', '<', '>', '<=', '>=']);
const ENDS = new Set([',', ';', '=', '{', '}', ':', 'return', '+=', '-=', '*=', '/=', '|=', '&=', '^=', '<<=', '>>=', 'if', 'while', 'for', 'let', 'var', 'const']);

function clash(seen, next) {
  if (LOGIC.has(next)) return [...seen].find(one => LOGIC.has(one) && one !== next);
  if (BITS.has(next)) return [...seen].find(one => SHIFTS.has(one) || BITS.has(one) && one !== next || SUMS.has(one));
  if (SHIFTS.has(next)) return [...seen].find(one => BITS.has(one) || SHIFTS.has(one) || SUMS.has(one));
  if (SUMS.has(next)) return [...seen].find(one => BITS.has(one) || SHIFTS.has(one));
  return undefined;
}

// source: WGSL specification 8.19, operator precedence and associativity: these pairs do not parse without parentheses
export function mixedOperators(source) {
  const found = [], open = [new Set()], tokens = new WgslScanner(source).scanTokens();
  tokens.forEach(({ lexeme, line }, i) => {
    if (lexeme === '(' || lexeme === '[') { open.push(new Set()); return; }
    if (lexeme === ')' || lexeme === ']') { if (open.length > 1) open.pop(); return; }
    const seen = open.at(-1), before = tokens[i - 1]?.lexeme ?? ';';
    if (ENDS.has(lexeme)) { seen.clear(); return; }
    if (COMPARES.has(lexeme) || LOGIC.has(lexeme)) for (const one of seen) if (!LOGIC.has(one)) seen.delete(one);
    const unary = ['(', '['].includes(before) || ENDS.has(before) || COMPARES.has(before) || [SHIFTS, BITS, LOGIC, SUMS].some(set => set.has(before));
    if (unary || ![SHIFTS, BITS, LOGIC, SUMS].some(set => set.has(lexeme))) return;
    const other = clash(seen, lexeme);
    if (other) found.push({ line, pair: [other, lexeme] });
    seen.add(lexeme);
  });
  return found;
}

export function operatorPlaces(files) {
  return [...files].filter(([file]) => file.startsWith('src/') && file.endsWith('.wgsl')).flatMap(([file, text]) => {
    const lines = new Map(mixedOperators(text).map(({ line, pair }) => [line, pair]));
    return [...lines].map(([line, pair]) => ({ rule: 'mixed-operators', file, line, key: `${file}: ${text.split('\n')[line - 1].trim().slice(0, 80)}`, what: `mixes ${pair[0]} and ${pair[1]}` }));
  });
}
