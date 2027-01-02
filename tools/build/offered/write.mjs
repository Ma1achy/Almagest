// node tools/build/offered/write.mjs : writes what the page offers, as a visit would keep it: the stars and galaxies of its places, and apart what an opening asks for first
import { writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { bundle } from '../../cli/twin/bundle.mjs';

const generated = name => fileURLToPath(new URL('../../../src/generated/' + name, import.meta.url));
export const OUT = generated('offered.gen.json'), OPENING = generated('opening.gen.json');
export const makers = () => bundle(`export * from ${JSON.stringify(fileURLToPath(new URL('./make.ts', import.meta.url)))};`, {});
const write = (file, kept) => writeFileSync(file, '{\n' + Object.keys(kept).sort().map(name => JSON.stringify(name) + ': ' + kept[name]).join(',\n') + '\n}\n');
if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const { offered, offeredOpening, offeredStars } = await makers(), opening = await offeredOpening();
  write(OPENING, opening);
  const questions = offeredStars(), kept = offered(questions);
  write(OUT, kept);
  process.stdout.write(`${questions.length} stars, ${Object.keys(kept).length} rows, ${Object.keys(opening).length} for the opening\n`, () => process.exit(0));
}
