const NUMBER = /^(?:0[xX][0-9a-fA-F]+|\d+)u$/;
const plain = source => source.replace(/\/\*[\s\S]*?\*\//g, text => text.replace(/[^\n]/g, ' ')).replace(/\/\/[^\n]*/g, '');
const number = word => BigInt(word.replace(/u$/, ''));

function valueOf(text, known) {
  const tokens = text.match(/0[xX][0-9a-fA-F]+u?|\d+u?|\w+|<<|>>|[()|&^+*-]/g) ?? [];
  if (tokens.join('') !== text.replace(/\s/g, '') || !tokens.some(token => NUMBER.test(token) || known.has(token))) return undefined;
  const words = tokens.map(token => /^[()|&^+*<>-]+$/.test(token) ? token : /^\d/.test(token) ? number(token) + 'n' : known.has(token) ? known.get(token) + 'n' : undefined);
  if (words.includes(undefined)) return undefined;
  const value = Function(`return ${words.join(' ')}`)();
  return value >= 0n && value < 1n << 32n ? value : undefined;
}

function constants(text) {
  const known = new Map();
  for (const [, name, type, value] of text.matchAll(/^\s*const\s+(\w+)\s*(?::\s*(\w+))?\s*=\s*([^;]+);/gm)) {
    if (type && type !== 'u32') continue;
    const found = valueOf(value, known);
    if (found !== undefined) known.set(name, found);
  }
  return known;
}

// source: WGSL specification 8.9, bit expressions: a shift of a constant to the left that loses a set bit is no shader
export function lostBits(source) {
  const text = plain(source), known = constants(text), found = [];
  for (const { 1: word, 2: by, index } of text.matchAll(/(?<![\w.])(0[xX][0-9a-fA-F]+u|\d+u|[A-Za-z_]\w*)\s*<<\s*(\d+)u?(?!\w)/g)) {
    const value = NUMBER.test(word) ? number(word) : known.get(word);
    if (value !== undefined && value << BigInt(by) >= 1n << 32n) found.push({ line: text.slice(0, index).split('\n').length, word, by: Number(by) });
  }
  return found;
}
