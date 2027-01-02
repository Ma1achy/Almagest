// node tools/build/change-fields/write.mjs : writes the fields of a galaxy that a change may set, each with its type, out of the scenarios
import { writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { bundle } from '../../cli/twin/bundle.mjs';

export const OUT = fileURLToPath(new URL('../../../src/generated/change-fields.gen.json', import.meta.url));
export const galaxyFields = async () => (await bundle(`export * from ${JSON.stringify(fileURLToPath(new URL('./make.ts', import.meta.url)))};`, {})).galaxyFields();
if (process.argv[1] === fileURLToPath(import.meta.url)) writeFileSync(OUT, JSON.stringify(await galaxyFields()) + '\n');
