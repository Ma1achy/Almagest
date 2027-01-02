import { readdirSync, readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { missingBrackets } from './brackets.mjs';
import { hookPlaces } from './hooks.mjs';
import { mixedOperators } from './operators.mjs';

const TEXT = /`(?:\\[\s\S]|[^`\\])*`/g, SHADER = /\bfn \w+\s*\([^)]*:\s*(?:u32|i32|f32|bool|vec|mat|ptr|[A-Z]\w*)|\blet \w+\s*=[^;`]*;[\s\S]*\b(?:vec[234][fuh]?|f32|u32|select)\s*\(/;
/** The shaders of a file with the line each begins on: the whole of a .wgsl, and every written text of a .ts that holds one. */
export function shaderTexts(file, text) {
  if (file.endsWith('.wgsl')) return [{ from: 0, text }];
  return [...text.matchAll(TEXT)].filter(([written]) => SHADER.test(written))
    .map(({ 0: written, index }) => ({ from: text.slice(0, index).split('\n').length - 1, text: written.slice(1, -1).replace(/\$\{(?:[^{}]|\{[^{}]*\})*\}/g, ' x ') }));
}
export function refusedPlaces(files) {
  const places = files.flatMap(([file, text]) => shaderTexts(file, text).flatMap(({ from, text: shader }) => {
    const lines = new Map(missingBrackets(shader).map(({ line, says }) => [line, says]));
    if (file.endsWith('.wgsl')) for (const { line, pair: [a, b] } of mixedOperators(shader)) lines.set(line, `'${a}' and '${b}' stand side by side. Put one of them in brackets.`);
    return [...lines].map(([line, says]) => `${file}:${from + line}: ${says} Chrome refuses it, naga does not, and the page stays black.`);
  }));
  return [...places, ...hookPlaces(files).map(({ file, line, what }) => `${file}:${line}: ${what}. Give this volume a number of its own.`)];
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const root = resolve(dirname(fileURLToPath(import.meta.url)), '../../..');
  const names = readdirSync(resolve(root, 'src'), { recursive: true, encoding: 'utf8' }).filter(name => /\.(wgsl|ts)$/.test(name)).map(name => 'src/' + name).sort();
  const found = refusedPlaces(names.map(name => [name, readFileSync(resolve(root, name), 'utf8')]));
  for (const place of found) console.error(place);
  console.log(`${names.length} files, ${found.length} places that Chrome refuses`);
  process.exitCode = Math.min(found.length, 1);
}
