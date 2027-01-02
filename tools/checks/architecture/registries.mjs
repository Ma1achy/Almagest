export const REGISTRY_SAYS = {
  registry: 'Other files add to this list as they load, so what is read here depends on what the thread has loaded. Choose from a list that is whole at once, such as growth/species/earth.ts.',
};

const MADE = /^export const ([A-Z]\w+)(?::[^=]*?)? = (?:\{|\[|new (?:Map|Set)\b)/gm;
const IMPORT = /^import (?!type\b)\{([^}]*)\} from ['"](\.[^'"]+)['"]/gm, AGAIN = /^export \{([^}]*)\} from ['"](\.[^'"]+)['"]/gm;
const named = names => names.split(',').map(name => name.trim()).filter(name => name && !name.startsWith('type ')).map(name => { const [from, to = from] = name.split(/ as /); return [from.trim(), to.trim()]; });
const lineOf = (text, at) => text.slice(0, at).split('\n').length;
const isTool = file => /\.(?:dev|gen|twin)\.ts$/.test(file) || !file.startsWith('src/') || !file.endsWith('.ts');

const bare = text => text.replace(/\/\/.*$/gm, said => ' '.repeat(said.length));

export function registryPlaces(all) {
  const files = new Map([...all].map(([file, text]) => [file, isTool(file) ? text : bare(text)]));
  const made = new Map(), again = new Map();
  const fileAt = (from, path) => { const at = new URL(path, 'file:///' + from).pathname.slice(1); return [at, at + '.ts', at + '/index.ts'].find(file => files.has(file)); };
  for (const [file, text] of files) if (!isTool(file)) {
    for (const [, name] of text.matchAll(MADE)) made.set(file + ' ' + name, { added: [], read: [] });
    for (const [, names, path] of text.matchAll(AGAIN)) for (const [from, to] of named(names)) again.set(file + ' ' + to, fileAt(file, path) + ' ' + from);
  }
  const listOf = key => { for (let n = 0; n < 5 && again.has(key); n++) key = again.get(key); return made.get(key); };
  for (const [file, text] of files) if (!isTool(file)) {
    const known = [...text.matchAll(MADE)].map(([, name]) => [name, file + ' ' + name]);
    for (const [, names, path] of text.matchAll(IMPORT)) for (const [from, to] of named(names)) known.push([to, fileAt(file, path) + ' ' + from]);
    for (const [name, key] of known) {
      const list = listOf(key);
      if (!list) continue;
      const own = String.raw`(?<![\w.$])${name}`;
      const adds = new RegExp(String.raw`${own}(?:\[[^\]\n]+\]|\.\w+) ?(?:\?\?|\|\|)?=(?![=>])|${own}\.(?:push|unshift|add|set)\(|Object\.assign\(${name}\b`);
      const reads = new RegExp(String.raw`Object\.(?:keys|values|entries)\(${name}\)|${own}\.(?:keys|values|entries|filter|map|flatMap|forEach|reduce|find|findIndex|some|every|sort|size|length)\b|\bof ${name}\)|\bin ${name}\)|\.\.\.${name}\b(?![.\[])`, 'g');
      if (adds.test(text) && !key.startsWith(file + ' ')) list.added.push(file);
      for (const found of text.matchAll(reads)) list.read.push({ file, name, line: lineOf(text, found.index) });
    }
  }
  return [...made.values()].filter(({ added }) => added.length).flatMap(({ added, read }) => read.map(({ file, name, line }) => {
    const what = `reads all of ${name}, to which ${added[0].slice(4)} adds`;
    return { rule: 'registry', file, line, what, key: `${file}: ${what}` };
  }));
}
