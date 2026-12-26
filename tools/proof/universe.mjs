import { build } from 'esbuild';
import { writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const directory = new URL('./', import.meta.url);
const { outputFiles } = await build({
  stdin: {
    contents: "export { survey } from './survey'; export { tables } from './tables'; export { figures } from './figures';",
    resolveDir: fileURLToPath(directory),
  },
  platform: 'node', bundle: true, format: 'esm', write: false,
  loader: { '.wgsl': 'text' }, define: { 'import.meta.env': '{}' },
});
const source = Buffer.from(outputFiles[0].contents).toString('base64');
try {
  const { survey, tables, figures } = await import('data:text/javascript;base64,' + source);
  const results = survey();
  const output = { ...tables(results), ...figures(results) };
  for (const [name, data] of Object.entries(output)) {
    if (/NaN|undefined|Infinity/.test(data)) throw new Error('Invalid data in ' + name);
    writeFileSync(new URL(name, directory), data);
  }
  console.log(results.digests.size, 'visits matched. Wrote', Object.keys(output).join(', '));
} catch (error) {
  console.error(error.stack.replaceAll(/data:text\/javascript;base64,[A-Za-z0-9+/=]+/g, 'survey'));
  process.exitCode = 1;
}
