// Declarations with every named number replaced by the number: `rows[at + ROW_LIGHT]` and `rows[at + 12u]` are then one text when ROW_LIGHT is 12.
// Whole numbers are worked out (2u * 4u + 1u is 9u). Fractions are put in where a name stands for one literal, but never worked out: rounding is the
// compiler's business. Whatever is in doubt stays as it is, and is reported as a difference.
import { declarations } from './text.mjs';

const INT = /^(?:0[xX][\da-fA-F]+|\d+)[iu]?$/, NUM = /^(?:\d|\.\d)/, NAME = /^[A-Za-z_]\w*$/;
const TYPES = new Set(['u32', 'i32', 'f32', 'bool', 'vec2', 'vec3', 'vec4', 'vec2f', 'vec3f', 'vec4f', 'vec2u', 'vec3u', 'vec4u', 'vec2i', 'vec3i', 'vec4i']);
/** Before an expression begins, and after it has ended. */
const OPENS = new Set(['(', '[', ',', '=', ';', '{', '}', 'return', ':', '+=', '-=', '*=', '/=', '|=', '&=', '^=', '%=']), ENDS = new Set([')', ']', ',', ';', '{', ':']);
const COMPARES = new Set(['==', '!=', '<=', '>=', '&&', '||']);
const isNum = t => t !== undefined && NUM.test(t);
const suffix = t => /^0[xX]/.test(t) ? /[iu]$/.exec(t)?.[0] ?? '' : /[iufh]$/.exec(t)?.[0] ?? '';
const whole = t => INT.test(t) ? BigInt(t.replace(/[iu]$/, '')) : null;
/** One way to write a number. */
function plain(t) {
  if (INT.test(t)) return `${whole(t)}${suffix(t)}`;
  if (/^0[xX]/.test(t) || t.endsWith('h')) return t;
  const v = String(Number(t.replace(/f$/, '')));
  return `${/[.e]/.test(v) ? v : `${v}.0`}${t.endsWith('f') ? 'f' : ''}`;
}
/** a op b for whole numbers of one type, or null. */
function work(a, op, b) {
  const x = whole(a), y = whole(b);
  if (x === null || y === null) return null;
  const shift = op === '<<' || op === '>>';
  if (!shift && suffix(a) && suffix(b) && suffix(a) !== suffix(b) || (op === '/' || op === '%') && y === 0n || shift && y > 31n) return null;
  const v = op === '+' ? x + y : op === '-' ? x - y : op === '*' ? x * y : op === '/' ? x / y : op === '%' ? x % y : op === '<<' ? x << y : op === '>>' ? x >> y : op === '|' ? x | y : op === '&' ? x & y : op === '^' ? x ^ y : null;
  const type = shift ? suffix(a) : suffix(a) || suffix(b);
  // Past its type, or below zero: left for the compiler.
  if (v === null || v < 0n || v > (type === 'u' ? 2n ** 32n - 1n : 2n ** 31n - 1n)) return null;
  return `${v}${type}`;
}
const TIGHT = new Set(['*', '/', '%']), LOOSE = new Set(['+', '-']), BITS = new Set(['<<', '>>', '|', '&', '^']);

/** Works out what it can, until nothing changes. */
function fold(t) {
  t = t.map(x => isNum(x) ? plain(x) : x);
  for (let again = true; again;) {
    again = false;
    for (let i = 0; i < t.length; i++) {
      const before = t[i - 1], put = (n, ...x) => { t.splice(i, n, ...x); again = true; };
      // u32(5) and its kind.
      if ((t[i] === 'u32' || t[i] === 'i32' || t[i] === 'f32') && t[i + 1] === '(' && isNum(t[i + 2]) && t[i + 3] === ')') {
        const v = whole(t[i + 2]);
        if (v !== null && t[i] !== 'f32' && (t[i] === 'u32' || v < 2n ** 31n)) { put(4, `${v}${t[i][0]}`); continue; }
        if (v !== null && t[i] === 'f32' && v < 2n ** 24n) { put(4, `${v}.0f`); continue; }
      }
      if (t[i] === '(' && (before === undefined || before === 'return' || !NAME.test(before) && ![')', ']', '>'].includes(before))) {
        if (isNum(t[i + 1]) && t[i + 2] === ')') { put(3, t[i + 1]); continue; }
        // Brackets round a whole expression.
        const end = closes(t, i);
        if ((before === undefined || OPENS.has(before)) && (end === t.length - 1 || ENDS.has(t[end + 1]))) { t.splice(end, 1); put(1); continue; }
      }
      if (!isNum(t[i]) || !isNum(t[i + 2])) continue;
      const op = t[i + 1], after = t[i + 3], v = work(t[i], op, t[i + 2]);
      if (v === null) continue;
      const free = before === undefined || OPENS.has(before) || COMPARES.has(before), ended = after === undefined || ENDS.has(after) || COMPARES.has(after);
      if (TIGHT.has(op) && (free || before === '+')) put(3, v);
      else if (LOOSE.has(op) && free && (ended || LOOSE.has(after))) put(3, v);
      // x + 2u + 3u: whole numbers wrap, so the order is free. Without a type it could be a sum of fractions.
      else if (op === '+' && before === '+' && (suffix(t[i]) || suffix(t[i + 2])) && (ended || LOOSE.has(after))) put(3, v);
      else if (BITS.has(op) && free && ended) put(3, v);
    }
  }
  return t;
}
function closes(t, i) { let d = 0; for (let k = i; k < t.length; k++) { if (t[k] === '(') d++; else if (t[k] === ')' && !--d) return k; } return t.length; }
function opens(t, i) { let d = 0; for (let k = i; k >= 0; k--) { if (t[k] === ')' || t[k] === ']') d++; else if ((t[k] === '(' || t[k] === '[') && !--d) return k; } return 0; }

const OPS = new Set([...TIGHT, ...LOOSE, '|', '&', '^', '==', '!=', '<', '>', '<=', '>=']), GIVES = new Set(['+=', '-=', '*=', '/=', '%=', '|=', '&=', '^=']);
/** The letter behind a number goes where something else already fixes the type: a wrong one would not compile. */
function untyped(t, functions, constants) {
  const own = x => NAME.test(x) && !TYPES.has(x) && !constants.has(x) && x !== 'return';
  /** Has the operand that ends at i (or begins there) a type of its own? */
  const typed = (i, back) => {
    const x = t[i];
    if (x === undefined || isNum(x)) return false;
    if (back && x === ']') return true;
    if (back && x === ')') return t.slice(Math.max(0, opens(t, i) - 1), i).some(own);
    if (!back && x === '(') return t.slice(i, closes(t, i)).some(own);
    return own(x);
  };
  const calls = []; // For every open bracket: what stands before it.
  return t.map((x, i) => {
    if (x === '(' || x === '[') calls.push(x === '[' ? '[' : t[i - 1] ?? '');
    else if (x === ')' || x === ']') calls.pop();
    if (!isNum(x) || /^0[xX]/.test(x) || x.endsWith('h')) return x;
    const b = t[i - 1], a = t[i + 1], bare = x.replace(/[iuf]$/, '').replace(/\.0$/, ''), left = OPS.has(b), right = OPS.has(a);
    if (b === ',' && a === '>' && /^(;|,|>|=|\{|\))$/.test(t[i + 2] ?? ';')) return bare; // array<T, 4u>
    if (left || right) return (!left || typed(i - 2, true)) && (!right || typed(i + 2, false)) ? bare : x;
    if (b === '<<' || b === '>>' || GIVES.has(b) || b === 'case' || b === 'return') return bare;
    if (b === '[' && a === ']' || b === '(' && t[i - 3] === '@') return bare;
    if ((b === '(' || b === ',') && (a === ')' || a === ',') && functions.has(calls.at(-1))) return bare;
    if (b === '=') { let k = i - 2; while (k >= 0 && !['{', '}', ';', '('].includes(t[k])) k--; const s = t.slice(k + 1, i - 1); if (!s.some(y => y === 'let' || y === 'var' || y === 'const') || s.includes(':')) return bare; }
    // A lone fraction is an f32 with the letter or without.
    return x.endsWith('f') ? x.slice(0, -1) : x;
  });
}

/** As declarations() of text.mjs, with the numbers in the places of their names. Constants that went into the text are gone from the list, and so is const_assert. */
export function valued(code) {
  const all = declarations(code), numbers = new Map(), waiting = new Map();
  for (const d of all) if (d.kind === 'const') {
    const t = d.text.split(' '), eq = t.indexOf('='), type = t[2] === ':' ? t.slice(3, eq).join(' ') : '';
    if (waiting.has(d.name)) throw Error(`Two constants are named ${d.name}`);
    waiting.set(d.name, { type, t: t.slice(eq + 1, -1) });
  }
  const put = t => {
    // A name given again inside a function, or a member's, is not the constant.
    const own = new Set();
    t.forEach((x, i) => { if (waiting.has(x) && (['let', 'var', 'const', '>'].includes(t[i - 1]) && ['=', ':', ';'].includes(t[i + 1]) || t[i + 1] === ':' && ['(', ',', '{'].includes(t[i - 1]))) own.add(x); });
    return t.flatMap((x, i) => waiting.has(x) && !own.has(x) && t[i - 1] !== '.' ? value(x) ?? [x] : [x]);
  };
  const value = name => {
    if (numbers.has(name)) return numbers.get(name);
    numbers.set(name, null);
    const { type, t } = waiting.get(name), v = fold(put(t)), minus = v.length === 2 && v[0] === '-', n = v.length === 1 ? v[0] : minus ? v[1] : undefined;
    let out = null;
    if (isNum(n)) {
      const w = whole(n), letter = { u32: 'u', i32: 'i', f32: 'f' }[type];
      const typed = !type || suffix(n) ? n : letter === 'f' ? w === null ? `${n}f` : w < 2n ** 24n ? `${w}.0f` : null : letter && w !== null ? `${n}${letter}` : null;
      if (typed) out = minus ? ['(', '-', typed, ')'] : [typed];
    }
    numbers.set(name, out);
    return out;
  };
  const functions = new Set(all.filter(d => d.kind === 'fn').map(d => d.name)), left = new Set([...waiting.keys()].filter(n => !value(n)));
  return all.filter(d => d.kind !== 'const_assert' && !(d.kind === 'const' && !left.has(d.name)))
    .map(d => ({ ...d, text: untyped(fold(put(d.text.split(' '))), functions, left).join(' ') }));
}
