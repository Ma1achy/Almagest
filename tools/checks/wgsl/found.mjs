import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { join, relative } from 'node:path';

const ENTRY = /@(?:compute|vertex|fragment)\b/, NAMED = /(?:code|shader|wgsl|source)$/i, ASKED = 'shadersAskedHere';

function closing(source, from) {
  let quote = '', depth = 1;
  for (let i = from; i < source.length; i++) {
    const c = source[i];
    if (quote) { if (c === '\\') i++; else if (c === quote) quote = ''; continue; }
    if ('\'"`'.includes(c)) quote = c;
    else if ('([{'.includes(c)) depth++;
    else if (')]}'.includes(c) && !--depth) return i;
    else if (c === ',' && depth === 1) return i;
  }
  return source.length;
}

/** Every call that gives the chip a shader, and the expression of its text. */
export function shaderSites(source) {
  return [...source.matchAll(/\.createShaderModule\(\s*\{/g)].map(({ index, 0: call }) => {
    const line = source.slice(0, index).split('\n').length;
    for (let at = index + call.length; at < source.length;) {
      const end = closing(source, at), [, name, text] = source.slice(at, end).match(/^\s*(\w+)\s*(?::([\s\S]*))?$/) ?? [];
      if (name === 'code') return { line, text: (text ?? name).trim() };
      if (source[end] !== ',') break;
      at = end + 1;
    }
    return { line, text: '' };
  });
}

/** Lets each module of src hand out the very texts that it gives the chip, as far as they are known outside a function. */
export const askedShaders = root => ({
  name: 'asked-shaders', enforce: 'pre',
  transform(source, id) {
    const file = relative(root, id.split('?')[0]);
    if (!file.startsWith('src/') || !file.endsWith('.ts') || id.includes('?')) return;
    const sites = shaderSites(source);
    return sites.length ? `${source}\nexport const ${ASKED} = [${sites.map(({ text }) => `() => (${text || 'undefined'})`).join(', ')}];\n` : undefined;
  },
});

/** Calls whose text only a function knows, without the name of a compiled text; and names kept for calls that are gone. */
export function unnamedSites(hidden, named, texts) {
  const asked = new Set(hidden);
  return [
    ...hidden.filter(site => !Object.hasOwn(named, site)).map(site => `${site} is compiled by no check. Name its texts in throughVariables`),
    ...Object.keys(named).filter(site => !asked.has(site)).map(site => `${site} asks for no shader through a variable any more. Take it out of throughVariables`),
    ...Object.entries(named).flatMap(([site, names]) => names.length ? names.filter(name => !Object.hasOwn(texts, name)).map(name => `${site} names ${name}, which is not compiled`) : [`${site} names no text`]),
  ];
}

/** Shader texts that the modules of src give the chip or hand out by themselves: strings, and functions that ask for nothing. */
export async function foundTexts(server, root) {
  Object.assign(globalThis, { GPUShaderStage: globalThis.GPUShaderStage ?? { VERTEX: 1, FRAGMENT: 2, COMPUTE: 4 },
    GPUBufferUsage: globalThis.GPUBufferUsage ?? {}, GPUTextureUsage: globalThis.GPUTextureUsage ?? {} });
  const files = execFileSync('git', ['ls-files', '--', 'src/*.ts'], { cwd: root, encoding: 'utf8' }).split('\n')
    .filter(file => file && !file.startsWith('src/old/') && !file.endsWith('.d.ts') && /wgsl|createShaderModule/i.test(readFileSync(join(root, file), 'utf8')));
  const texts = {}, closed = [], hidden = new Set();
  for (const file of files) {
    let module;
    try { module = await server.ssrLoadModule('/' + file); } catch (cause) { closed.push({ file, why: String(cause).split('\n')[0] }); continue; }
    const sites = shaderSites(readFileSync(join(root, file), 'utf8'));
    if (sites.length && !module[ASKED]) closed.push({ file, why: 'its shaders were not asked; add askedShaders to the server' });
    for (const [i, ask] of (module[ASKED] ?? []).entries()) {
      const site = `${file.slice(4)} ${sites[i].text.split('\n')[0].slice(0, 60)}`;
      let text;
      try { text = ask(); } catch (cause) {
        if (cause instanceof ReferenceError || cause instanceof TypeError) hidden.add(site); else closed.push({ file: site, why: String(cause).split('\n')[0] });
        continue;
      }
      if (typeof text === 'string' && ENTRY.test(text)) texts[`asked ${site}`] = text; else hidden.add(site);
    }
    for (const [name, value] of Object.entries(module)) {
      if (!NAMED.test(name) || (typeof value !== 'string' && !(typeof value === 'function' && value.length === 0))) continue;
      let text;
      try { text = typeof value === 'string' ? value : value(); } catch (cause) { closed.push({ file: `${file} ${name}`, why: String(cause).split('\n')[0] }); continue; }
      if (typeof text === 'string' && ENTRY.test(text)) texts[`${file.slice(4)} ${name}`] = text;
    }
  }
  return { texts, closed, hidden: [...hidden] };
}
