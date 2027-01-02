export const CATALOGUE_SAYS = {
  catalogue: 'Take the catalogue of galaxies from src/universe/catalogue/shared. A second one of the same universe makes the same fields again and keeps them beside the first.',
};
const HOMES = new Set(['src/universe/catalogue/index.ts', 'src/universe/catalogue/shared.ts', 'src/universe/serve.ts']);

export function cataloguePlaces(files) {
  const out = [];
  for (const [file, text] of files) {
    if (!file.startsWith('src/') || !file.endsWith('.ts') || HOMES.has(file)) continue;
    text.split('\n').forEach((line, i) => {
      if (/\bopenCatalogue\b/.test(line) && !/^\s*(?:\/\/|\*)/.test(line)) out.push({ rule: 'catalogue', file, line: i + 1, key: `${file}: openCatalogue`, what: 'opens a catalogue of its own' });
    });
  }
  return out;
}
