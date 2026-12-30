import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const ENTRY = /@(?:compute|vertex|fragment)\b/, NAMED = /(?:code|shader|wgsl|source)$/i;

/** Shader texts that the modules of src hand out by themselves: strings, and functions that ask for nothing. */
export async function foundTexts(server, root) {
  Object.assign(globalThis, { GPUShaderStage: globalThis.GPUShaderStage ?? { VERTEX: 1, FRAGMENT: 2, COMPUTE: 4 },
    GPUBufferUsage: globalThis.GPUBufferUsage ?? {}, GPUTextureUsage: globalThis.GPUTextureUsage ?? {} });
  const files = execFileSync('git', ['ls-files', '--', 'src/*.ts'], { cwd: root, encoding: 'utf8' }).split('\n')
    .filter(file => file && !file.startsWith('src/old/') && !file.endsWith('.d.ts') && /wgsl/i.test(readFileSync(join(root, file), 'utf8')));
  const texts = {}, closed = [], named = new Map();
  for (const file of files) {
    const words = [...readFileSync(join(root, file), 'utf8').matchAll(/createShaderModule\(\{[^}]*?\bcode\s*:\s*([A-Za-z_]\w*)/g)].map(m => m[1]);
    for (const word of words) named.set(word, file);
  }
  for (const file of files) {
    let module;
    try { module = await server.ssrLoadModule('/' + file); } catch (cause) { closed.push({ file, why: String(cause).split('\n')[0] }); continue; }
    for (const [name, value] of Object.entries(module)) {
      if (!NAMED.test(name) || (typeof value !== 'string' && !(typeof value === 'function' && value.length === 0))) continue;
      let text;
      try { text = typeof value === 'string' ? value : value(); } catch (cause) { closed.push({ file: `${file} ${name}`, why: String(cause).split('\n')[0] }); continue; }
      if (typeof text === 'string' && ENTRY.test(text)) texts[`${file.slice(4)} ${name}`] = text;
    }
  }
  const got = new Set(Object.keys(texts).map(key => key.split(' ')[1]));
  return { texts, closed, unreached: [...named].filter(([word]) => !got.has(word)).map(([word, file]) => `${file} ${word}`) };
}
