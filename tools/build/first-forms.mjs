// node tools/build/first-forms.mjs: writes from the built maker what the page has before it: the first forms of the craft (kept/forms.bin) and the fire of their engines (plumes/*.json)
import { existsSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { bundle } from '../cli/twin/bundle.mjs';

const root = fileURLToPath(new URL('../..', import.meta.url));
process.chdir(root);
const made = root + 'src/makers/built/made/';
for (const file of ['burners', 'lines', 'smokes']) if (!existsSync(made + `plumes/${file}.json`)) writeFileSync(made + `plumes/${file}.json`, '{}');
const { writtenForms, writtenBurners, writtenLines, writtenSmokes } = await bundle(`export { writtenForms } from './src/makers/built/made/kept/forms'; export { writtenBurners, writtenLines, writtenSmokes } from './src/makers/built/made/plumes/write';`, {});
for (const [file, written] of [['kept/forms.bin', writtenForms], ['plumes/burners.json', writtenBurners], ['plumes/lines.json', writtenLines], ['plumes/smokes.json', writtenSmokes]]) {
  const what = written();
  writeFileSync(made + file, what);
  console.log(file, what.length);
}
