// source: SPIR-V 1.6 specification, sections 2.3 and 3.42, the words of a module and the numbers of its instructions
const OP = { name: 5, line: 8, entry: 15, int: 21, float: 22, bool: 20, vector: 23, matrix: 24, array: 28, struct: 30, pointer: 32, constant: 43, begin: 54, end: 56, call: 57, variable: 59, noLine: 317 };
const said = words => { const bytes = Buffer.from(Uint32Array.from(words).buffer); return bytes.subarray(0, bytes.indexOf(0)).toString(); };

export function laidOut(binary) {
  const words = new Uint32Array(binary.buffer.slice(binary.byteOffset, binary.byteOffset + binary.byteLength)), size = new Map(), to = new Map(), numbers = new Map(), names = new Map(), entries = [], bodies = new Map();
  let body;
  for (let at = 5; at < words.length; at += words[at] >>> 16) {
    const op = words[at] & 0xffff, a = words.subarray(at + 1, at + (words[at] >>> 16));
    if (op === OP.name) names.set(a[0], said(a.subarray(1)));
    else if (op === OP.entry) entries.push([said(a.subarray(2)), a[1]]);
    else if (op === OP.int || op === OP.float || op === OP.bool) size.set(a[0], 1);
    else if (op === OP.vector || op === OP.matrix) size.set(a[0], a[2] * size.get(a[1]));
    else if (op === OP.array) size.set(a[0], (size.get(a[1]) ?? 1) * (numbers.get(a[2]) ?? 1));
    else if (op === OP.struct) size.set(a[0], a.subarray(1).reduce((sum, type) => sum + (size.get(type) ?? 1), 0));
    else if (op === OP.pointer) to.set(a[0], a[2]);
    else if (op === OP.constant) numbers.set(a[1], a[2]);
    else if (op === OP.begin) bodies.set(a[1], body = { own: 0, words: 0, calls: [] });
    else if (op === OP.end) body = undefined;
    else if (body && op !== OP.line && op !== OP.noLine) {
      body.own++;
      if (op === OP.call) body.calls.push(a[2]);
      if (op === OP.variable) body.words += size.get(to.get(a[0])) ?? 1;
    }
  }
  const wholes = new Map();
  const whole = id => {
    if (!wholes.has(id)) { const { own, words, calls } = bodies.get(id); wholes.set(id, calls.reduce((sum, call) => ({ instructions: sum.instructions + whole(call).instructions, words: sum.words + whole(call).words }), { instructions: own, words })); }
    return wholes.get(id);
  };
  return entries.map(([entry, id]) => {
    const times = new Map(), order = [], seen = new Set(), visit = one => { if (seen.has(one)) return; seen.add(one); bodies.get(one).calls.forEach(visit); order.unshift(one); };
    visit(id);
    times.set(id, 1);
    for (const one of order) for (const call of bodies.get(one).calls) times.set(call, (times.get(call) ?? 0) + times.get(one));
    return { entry, ...whole(id), laid: order.map(one => ({ name: names.get(one) ?? entry, times: times.get(one), each: whole(one).instructions })) };
  });
}

// source: OURS, the function whose further copies cost most
export function mostLaid({ laid }) {
  const { name, times, each } = laid.reduce((most, one) => (one.times - 1) * one.each > (most.times - 1) * most.each ? one : most);
  return times > 1 ? `${name}, ${times} times ${each} instructions` : 'nothing twice';
}

export function judged(known, now) {
  const keys = Object.keys(now), over = key => now[key].instructions > known[key].instructions || now[key].words > known[key].words;
  const larger = keys.filter(key => known[key] && over(key)), fresh = keys.filter(key => !known[key]);
  const smaller = keys.filter(key => known[key] && !over(key) && (now[key].instructions < known[key].instructions || now[key].words < known[key].words));
  const next = Object.fromEntries(keys.map(key => [key, larger.includes(key) ? known[key] : now[key]]));
  return { larger, fresh, smaller, next };
}
