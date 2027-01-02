// node tools/build/starlight/write.mjs : writes the light of stars in the bands of a galaxy's record, out of the library of spectra
import { writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { bundle } from '../../cli/twin/bundle.mjs';

export const OUT = fileURLToPath(new URL('../../../src/generated/starlight.gen.json', import.meta.url));
export const starlight = async () => (await bundle(`export * from ${JSON.stringify(fileURLToPath(new URL('./make.ts', import.meta.url)))};`, {})).starlight();
if (process.argv[1] === fileURLToPath(import.meta.url)) writeFileSync(OUT, JSON.stringify(await starlight()) + '\n');
