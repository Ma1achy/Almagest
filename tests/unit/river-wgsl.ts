/** The interpreter multiplies whole numbers in doubles, which loses low bits, and its shifts to the right drag a sign along, which a u32 has not: the same in halves, and the high bits cut off. */
export const exact = (code: string) => {
  const out = code.replace('{ return a * b; }', '{ let lo = (a & 65535u) * (b & 65535u); let hi = (cut(a, 16u) * (b & 65535u) + (a & 65535u) * cut(b, 16u)) & 65535u; return lo + hi * 65536u; }').replace(/\((\w+) >> (\d+)u\)/g, '(cut($1, $2u))').replace('(q ^ (cut(q, 16u))) >> 8u', 'cut(q ^ cut(q, 16u), 8u)');
  if (/>>/.test(out.replace(/\/\/.*/g, '')) || out === code) throw Error('a shift or a product is left as it was');
  return `fn cut(a: u32, n: u32) -> u32 { return (a >> n) & ((1u << (32u - n)) - 1u); }\n${out}`;
};
