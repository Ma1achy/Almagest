export const MARCH_SAYS = {
  'march-step': 'A step added to a long way must be larger than f32 can tell apart there, or the ray stands still. Add ray_step(t, step, least) from core/math/integration/ray-step.wgsl.',
};

const near = file => file.split('/').slice(-2).join('/');
const plain = text => text.replace(/\/\*[\s\S]*?\*\/|\/\/[^\n]*/g, found => found.replace(/[^\n]/g, ' '));

function closes(text, open) {
  let depth = 0;
  for (let i = open; i < text.length; i++) {
    if (text[i] === '{') depth++;
    else if (text[i] === '}' && !--depth) return i;
  }
  return text.length;
}

function inner(body, at) {
  for (const loop of body.matchAll(/\b(?:for \(|while \(|loop \{)/g)) {
    const open = body.indexOf('{', loop.index);
    if (loop.index < at && at < closes(body, open)) return true;
  }
  return false;
}

function alone(body) {
  let out = body;
  for (const loop of [...body.matchAll(/\b(?:for \(|while \(|loop \{)/g)].reverse()) out = out.slice(0, loop.index) + out.slice(closes(body, body.indexOf('{', loop.index)));
  return out;
}

/** A loop is a march when a number that grows in it both places the point on the ray and ends the loop. */
export function marchPlaces(files) {
  const out = [];
  for (const [file, source] of files) {
    if (!file.endsWith('.wgsl') || !file.startsWith('src/') || file.startsWith('src/old/')) continue;
    const text = plain(source), told = new Set();
    for (const loop of text.matchAll(/\b(?:for \(|while \(|loop \{)/g)) {
      const open = text.indexOf('{', loop.index), end = closes(text, open), head = text.slice(loop.index, open), body = text.slice(open, end);
      for (const step of body.matchAll(/(?<![\w.])([a-zA-Z_]\w*) \+= ([^;]+);/g)) {
        const [what, way, by] = step, at = open + step.index;
        if (told.has(at) || by.includes('ray_step(')) continue;
        const word = `(?<![\\w.])${way}\\b`, whole = head + alone(body);
        const placed = new RegExp(`[=(,] ?[a-zA-Z_][\\w.]* \\+ (?:[\\w.]+ \\* \\(?${word}|${word} \\* [\\w.]+)`).test(body);
        if (inner(body, step.index)) continue;
        const ends = new RegExp(`${word} >=? |${word} <=? |[<>]=? ${word}`).test(whole);
        if (!placed || !ends) continue;
        told.add(at);
        const line = text.slice(0, at).split('\n').length;
        out.push({ rule: 'march-step', file, line, what: `adds ${what.slice(0, 80)}`, key: `${near(file)}: ${what.slice(0, 80)}` });
      }
    }
  }
  return out;
}
