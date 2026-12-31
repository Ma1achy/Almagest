import { WgslScanner } from 'wgsl_reflect/wgsl_reflect.module.js';

// source: WGSL specification, operator precedence. A shift takes single terms, and so do & | ^ and a mix of && and ||.
const BIT = new Set(['&', '|', '^']), SHIFT = new Set(['<<', '>>']), LOGIC = new Set(['&&', '||']);
const ENDS = new Set([',', ';', '=', '{', '}', ':', 'return']), OPENS = new Set(['(', '[']), CLOSES = new Set([')', ']']);
const isTerm = token => !!token && (/^[\w.]+$/.test(token) && token !== 'return' || CLOSES.has(token));

/** The first line that mixes operators no browser takes without parentheses. The reflection parser lets them pass. */
export function mixedOperators(source) {
  const tokens = new WgslScanner(source).scanTokens(), open = [new Set()];
  for (const [i, { lexeme, line }] of tokens.entries()) {
    if (OPENS.has(lexeme)) { open.push(new Set()); continue; }
    if (CLOSES.has(lexeme)) { open.pop(); continue; }
    if (ENDS.has(lexeme)) { open.at(-1)?.clear(); continue; }
    const kind = BIT.has(lexeme) || SHIFT.has(lexeme) || LOGIC.has(lexeme);
    if (!kind || !isTerm(tokens[i - 1]?.lexeme)) continue;
    const beside = open.at(-1);
    if (!beside) continue;
    beside.add(lexeme);
    const has = set => [...beside].filter(x => set.has(x));
    const [bits, shifts, logic] = [has(BIT), has(SHIFT), has(LOGIC)];
    if (!logic.length && (bits.length > 1 || bits.length && shifts.length)) return { line, words: [...bits, ...shifts] };
    if (logic.length > 1) return { line, words: logic };
    if (logic.length) for (const x of [...bits, ...shifts]) beside.delete(x);
  }
  return undefined;
}
