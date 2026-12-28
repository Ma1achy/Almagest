import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { expect, it } from 'vitest';
import { bundle } from '../../../../../tools/cli/twin/bundle.mjs';

const FORM = /(?:\bfrom|\bimport)\s*\(?\s*(['"])([^'"\n]+)\?([^'"\n]+)\1/g;
const forms = new Map();
for (const file of readdirSync('src', { recursive: true, encoding: 'utf8' })) {
  if (!/\.m?ts$/.test(file)) continue;
  const at = join('src', file);
  for (const [, , path, form] of readFileSync(at, 'utf8').matchAll(FORM)) if (path.startsWith('.') && !forms.has(form)) forms.set(form, `./${join(dirname(at), path)}?${form}`);
}

it('finds the forms with a question mark that the page imports', () => { expect([...forms.keys()]).toEqual(expect.arrayContaining(['raw', 'worker&url'])); });
it.each([...forms])('the twin knows ?%s as the page does: %s', async (form, path) => {
  const { made } = await bundle(`import made from ${JSON.stringify(path)}; export { made };`, {});
  if (form === 'raw') expect(made).toBe(readFileSync(path.split('?')[0], 'utf8'));
  else expect(existsSync(fileURLToPath(made))).toBe(true);
});
