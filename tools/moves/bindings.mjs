// What a pipeline's entry points statically use, and whether a bind group gives exactly that. An automatic layout holds nothing else, and a real device refuses the rest.
const NOTES = /\/\*[\s\S]*?\*\/|\/\/[^\n]*/g;
const RESOURCE = /((?:@\w+\s*(?:\([^)]*\))?\s*)+)var\s*(<[^>]*>)?\s*(\w+)\s*:\s*([^;]+);/g;
const FUNCTION = /((?:@\w+\s*(?:\([^)]*\))?\s*)*)\bfn\s+(\w+)\s*\(/g;

const kindOf = (space, type) => space ? /uniform/.test(space) ? 'uniform buffer' : 'storage buffer' : /^sampler/.test(type) ? 'sampler' : /^texture_storage/.test(type) ? 'storage texture' : 'texture';

const parsed = new Map();
function parse(code) {
  const held = parsed.get(code); if (held) return held;
  const text = code.replace(NOTES, ' '), resources = new Map(), functions = new Map();
  for (const [, attributes, space, name, type] of text.matchAll(RESOURCE)) {
    const group = /@group\s*\(\s*(\d+)/.exec(attributes), binding = /@binding\s*\(\s*(\d+)/.exec(attributes);
    if (group && binding) resources.set(name, { name, group: +group[1], binding: +binding[1], kind: kindOf(space, type.trim()) });
  }
  for (const found of text.matchAll(FUNCTION)) {
    const open = text.indexOf('{', found.index); let depth = 1, end = open + 1;
    while (depth && end < text.length) { const c = text[end++]; if (c === '{') depth++; else if (c === '}') depth--; }
    const whole = text.slice(found.index + found[0].length, end), own = new Set([...whole.matchAll(/\b(?:let|const|var(?:\s*<[^>]*>)?)\s+(\w+)|(\w+)\s*:/g)].map(m => m[1] ?? m[2]));
    functions.set(found[2], { stage: /@(compute|vertex|fragment)/.exec(found[1])?.[1] ?? null, words: new Set([...whole.matchAll(/(?<![.\w])([A-Za-z_]\w*)/g)].map(m => m[1]).filter(w => !own.has(w))) });
  }
  const made = { resources, functions }; parsed.set(code, made); return made;
}

/** Bindings by group that an entry point reaches. Without a name: the only one of its stage, as a device takes it. */
export function usedBy(code, stage, entry) {
  const { resources, functions } = parse(code), first = entry ?? [...functions].find(([, f]) => f.stage === stage)?.[0], seen = new Set(), queue = [first], used = [];
  while (queue.length) {
    const name = queue.pop(); if (!name || seen.has(name)) continue; seen.add(name);
    if (resources.has(name)) used.push(resources.get(name));
    for (const word of functions.get(name)?.words ?? []) if (functions.has(word) || resources.has(word)) queue.push(word);
  }
  return used;
}

const GIVEN = { 'uniform buffer': 'buffer', 'storage buffer': 'buffer', sampler: 'sampler', texture: 'texture', 'storage texture': 'texture' };
export function faultsOf(pass, group, used, entries) {
  const wanted = new Map(used.filter(u => u.group === group).map(u => [u.binding, u])), given = new Map(entries.map(e => [e.binding, e])), faults = [];
  for (const binding of given.keys()) if (!wanted.has(binding)) faults.push(`${pass}, group ${group}: binding ${binding} is given, but the text does not use it. Take it out of the entries, or use it in the shader.`);
  for (const [binding, u] of wanted) {
    const entry = given.get(binding);
    if (!entry) { faults.push(`${pass}, group ${group}: binding ${binding} (${u.name}, ${u.kind}) is used by the text, but not given. Add it to the entries.`); continue; }
    if (entry.kind && entry.kind !== GIVEN[u.kind]) faults.push(`${pass}, group ${group}: binding ${binding} (${u.name}) is a ${u.kind} in the text, but a ${entry.kind} is given. Hand over the right resource.`);
  }
  return faults;
}
