const HOME = 'core/math/numbers.wgsl', ONE = String.raw`(?:vec\d(?:f|<f32>)\(1\.?0?\)|1\.?0?)`;

function inside(code, open) {
  let deep = 0, at = open;
  do { deep += code[at] === '(' ? 1 : code[at] === ')' ? -1 : 0; at++; } while (deep && at < code.length);
  return code.slice(open + 1, at - 1).trim();
}

// source: WGSL specification 15.7.4.1, log near one is wrong by up to 2^-21, acos and asin past one and a power of a number below nought have no value
export function roughEdges(source, name) {
  if (name.endsWith(HOME)) return [];
  const code = source.replace(/\/\/[^\n]*/g, text => ' '.repeat(text.length)), found = [];
  for (const { index, 0: call, 1: word } of code.matchAll(/\b(log2?|sqrt|acos|asin|pow)\s*\(/g)) {
    const given = inside(code, index + call.length - 1);
    const use = /^log/.test(word) && new RegExp(`^${ONE}\\s*\\+`).test(given) ? 'log_one_plus or softplus of core/math/numbers.wgsl'
      : word === 'sqrt' && /^-\s*2\.?0?\s*\*\s*log\(/.test(given) ? 'normal_radius of core/math/numbers.wgsl'
      : /^a/.test(word) && !/^clamp\s*\(/.test(given) ? 'a clamp from -1 to 1 inside the call'
      : word === 'pow' && new RegExp(`^${ONE}\\s*-[\\s\\S]*,\\s*5\\.?0?$`).test(given) ? 'schlick of core/physics/light/schlick.wgsl' : undefined;
    if (use) found.push({ line: code.slice(0, index).split('\n').length, call: word, use });
  }
  return found;
}
