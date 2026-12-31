// node tools/build/first-forms.mjs: writes the first forms of the craft (src/makers/built/made/kept/forms.bin) from the built maker
import { writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { bundle } from '../cli/twin/bundle.mjs';

const root = fileURLToPath(new URL('../..', import.meta.url));
process.chdir(root);
const { writtenForms } = await bundle(`export { writtenForms } from './src/makers/built/made/kept/forms';`, {}), bytes = writtenForms();
writeFileSync(root + 'src/makers/built/made/kept/forms.bin', bytes);
console.log('forms.bin', bytes.length);
