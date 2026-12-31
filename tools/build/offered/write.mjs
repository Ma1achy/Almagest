// node tools/build/offered/write.mjs : writes the stars and galaxies of the places that the page offers, as a visit would keep them
import { writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { bundle } from '../../cli/twin/bundle.mjs';

export const OUT = fileURLToPath(new URL('../../../src/generated/offered.gen.json', import.meta.url));
if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const { offered, offeredStars } = await bundle(`export * from ${JSON.stringify(fileURLToPath(new URL('./make.ts', import.meta.url)))};`, {});
  const questions = offeredStars(), kept = offered(questions);
  writeFileSync(OUT, '{\n' + Object.keys(kept).sort().map(name => JSON.stringify(name) + ': ' + JSON.stringify(kept[name])).join(',\n') + '\n}\n');
  process.stdout.write(`${questions.length} stars, ${Object.keys(kept).length} rows\n`, () => process.exit(0));
}
