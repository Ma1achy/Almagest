import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { WgslReflect, WgslScanner } from 'wgsl_reflect/wgsl_reflect.module.js';
import { resolveWgslImports } from '../../../src/engine/render/gpu/wgsl-imports.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const shadersRoot = path.resolve(__dirname, '../../../src');
const words = JSON.parse(fs.readFileSync(new URL('./words.json', import.meta.url), 'utf8'));
const reserved = new Set([...words.reserved, ...words.legacy]);
const keywords = new Set(words.keywords);
const contextual = new Set(words.contextual);
const declarations = new Set(['alias', 'const', 'fn', 'let', 'override', 'struct', 'var']);

function validateIdentifiers(source, filename) {
  const tokens = new WgslScanner(source).scanTokens();
  for (const [i, { lexeme, line }] of tokens.entries()) {
    if (!reserved.has(lexeme) && !keywords.has(lexeme) && !contextual.has(lexeme)) continue;
    const prev = tokens[i - 1]?.lexeme;
    const next = tokens[i + 1]?.lexeme;
    const afterNext = tokens[i + 2]?.lexeme;

    // The reflection parser accepts keyword tokens in several name positions.
    // A switch clause can also end with a colon before its compound statement.
    const switchLabel = ['default', 'true', 'false'].includes(lexeme)
      && (afterNext === '{' || afterNext === '@');
    const diagnosticName = (prev === '(' && tokens[i - 2]?.lexeme === 'diagnostic')
      || (prev === ',' && tokens[i - 4]?.lexeme === 'diagnostic');
    const namePosition = declarations.has(prev) || prev === '.' || diagnosticName
      || (prev === '@' && lexeme !== 'diagnostic')
      || (next === ':' && !switchLabel) || (prev === '>' && next === '=');
    const templateHead = tokens[i - 2]?.lexeme;
    const contextualUse = lexeme === 'ptr' ? next === '<'
      : prev === '<' && (templateHead === 'var' || templateHead === 'ptr');
    if (reserved.has(lexeme) || namePosition || (contextual.has(lexeme) && !contextualUse)) {
      throw new Error(`${filename}:${line}: Reserved WGSL identifier '${lexeme}'`);
    }
  }
}

/** The language refuses a shift beside `&`, `|` or `^`, and `&&` beside `||`, without parentheses; the reflection parser takes both. */
function validateMixes(source, filename) {
  const text = source.replace(/\/\*[\s\S]*?\*\/|\/\/.*/g, all => all.replace(/[^\n]/g, ' ')), depth = [{}];
  for (const { 0: sign, index } of text.matchAll(/&&|\|\||[<>=!]=|[-+*/%&|^]=| (?:<<|>>|[&|^]) |[()[\]{},;=]/g)) {
    if ('([{'.includes(sign)) { depth.push({}); continue; }
    if (')]}'.includes(sign)) depth.pop();
    const seen = depth.at(-1), kind = sign === '&&' ? 'and' : sign === '||' ? 'or' : /^ (<<|>>) $/.test(sign) ? 'shift' : /^ . $/.test(sign) ? 'bits' : undefined;
    if (!kind) {
      if (/^[=!<>]=$/.test(sign)) depth[depth.length - 1] = { and: seen.and, or: seen.or };
      else if (!')]'.includes(sign)) depth[depth.length - 1] = {};
      continue;
    }
    seen[kind] = true;
    if (seen.and && seen.or || seen.shift && seen.bits) throw new Error(`${filename}:${text.slice(0, index).split('\n').length}: ${seen.and && seen.or ? '&& beside ||' : 'A shift beside & | or ^'} needs parentheses`);
    if (kind === 'and' || kind === 'or') seen.shift = seen.bits = false;
  }
}

function resolveImports(filePath) {
  return resolveWgslImports(path.resolve(filePath), (abs) => {
    const src = fs.readFileSync(abs, 'utf8');
    validateIdentifiers(src, path.relative(shadersRoot, abs));
    validateMixes(src, path.relative(shadersRoot, abs));
    return src;
  });
}

function collectWgsl(dir) {
  const out = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, entry.name);
    if (entry.isDirectory()) out.push(...collectWgsl(p));
    else if (entry.name.endsWith('.wgsl')) out.push(p);
  }
  return out.sort();
}

/** The reflection parser stops at a stray brace without a word: every function of the text must have been read. */
function reflectWhole(code) {
  const reflect = new WgslReflect(code), read = new Set(reflect.functions.map((f) => f.name));
  const text = code.replace(/\/\/.*$/gm, '').replace(/\/\*[\s\S]*?\*\//g, '');
  const lost = [...text.matchAll(/\bfn\s+(\w+)\s*\(/g)].map((m) => m[1]).filter((name) => !read.has(name));
  if (lost.length) throw new Error(`The parser stopped before ${lost.slice(0, 5).join(', ')}${lost.length > 5 ? ` and ${lost.length - 5} more` : ''}`);
  return reflect;
}

const EXPECTED_STRUCT_SIZES = {
  StellarPoint: 64,
  TileProjectedPrim: 80,
  PreppedSpike: 32,
  SplatResidual: 64,
  ProjectedSplat2D: 64,
  ObsUniform: 320,
  VolumetricUniform: 1024,
  InkSample: 32,
  VtNode: 80,
  VtSystem: 224,
  VtPrim: 96,
  VtFrame: 48,
};

const args = process.argv.slice(2);
if (args.some((arg) => arg.startsWith('-') && arg !== '--native')) {
  console.error('Usage: node tools/checks/wgsl/validate.mjs [--native] [shader.wgsl ...]');
  process.exit(2);
}
const requestedFiles = args.filter((arg) => arg !== '--native');
const files = requestedFiles.length ? requestedFiles.map((file) => path.resolve(file)) : collectWgsl(shadersRoot);
const native = args.includes('--native');
const modules = [];
let failed = 0;
// Files of today that break a rule of this check, and how. A new one fails; one that is mended comes off the list.
const known = new Map(Object.entries(JSON.parse(fs.readFileSync(new URL('./known.json', import.meta.url), 'utf8'))));
for (const f of files) {
  const rel = path.relative(shadersRoot, f);
  try {
    const code = resolveImports(f);
    const reflect = reflectWhole(code);
    for (const s of reflect.structs) {
      if (s.name === 'StellarPoint') {
        // Independent ABI assertion, including the scalar following each vec3.
        const layout = s.members.map(({ name, offset, type }) =>
          [name, offset, type.format ? `${type.name}<${type.format.name}>` : type.name]);
        const expected = [
          ['pos', 0, 'vec3<f32>'], ['meta_word', 12, 'u32'], ['scale', 16, 'vec3<f32>'],
          ['dust_or_neb', 28, 'f32'], ['quat', 32, 'vec4<f32>'], ['log_amp', 48, 'f32'],
          ['spec01', 52, 'u32'], ['spec23', 56, 'u32'], ['seed_id', 60, 'u32'],
        ];
        if (s.align !== 16 || JSON.stringify(layout) !== JSON.stringify(expected)) {
          throw new Error('Unexpected splat layout ' + JSON.stringify(layout));
        }
        for (const { type } of reflect.storage) {
          if (type.format?.name === s.name && type.stride !== 64) {
            throw new Error('Unexpected splat array stride ' + type.stride);
          }
        }
      }
      if (s.name in EXPECTED_STRUCT_SIZES && s.size !== EXPECTED_STRUCT_SIZES[s.name]) {
        throw new Error(
          `Struct ${s.name} size mismatch: WGSL=${s.size}B, expected=${EXPECTED_STRUCT_SIZES[s.name]}B`,
        );
      }
    }
    const eps = [
      ...reflect.entry.compute.map((e) => `compute:${e.name}`),
      ...reflect.entry.vertex.map((e) => `vertex:${e.name}`),
      ...reflect.entry.fragment.map((e) => `fragment:${e.name}`),
    ];
    if (native) modules.push({ label: rel, code });
    console.log(`OK  ${rel}  [${eps.join(', ') || 'library'}]`);
  } catch (err) {
    const why = err instanceof Error ? err.message : String(err);
    if (known.get(rel) === why.replace(/^\S+?:\d+: /, '')) { known.delete(rel); console.log(`KNOWN ${rel}: ${why}`); continue; }
    failed++;
    console.error(`ERR ${rel}: ${why}`);
  }
}
if (!requestedFiles.length) for (const rel of known.keys()) { failed++; console.error(`ERR ${rel}: mended, take it off tools/checks/wgsl/known.json`); }

if (native && modules.length) {
  const { chromium } = await import('@playwright/test');
  const { softBrowser } = await import('../../cli/browser/soft-browser.mjs');
  const browser = await softBrowser(chromium);
  let deadline;
  try {
    const page = await browser.newPage();
    const url = 'http://localhost/shader-validation';
    await page.route(url, (route) => route.fulfill({ contentType: 'text/html', body: '<!doctype html>' }));
    await page.goto(url);
    const compilationCheck = page.evaluate(async (sources) => {
      const adapter = await navigator.gpu?.requestAdapter();
      if (!adapter) throw new Error('No WebGPU adapter available for native shader validation');
      const device = await adapter.requestDevice();
      try {
        const results = [];
        for (const { label, code } of sources) {
          device.pushErrorScope('validation');
          const module = device.createShaderModule({ label, code });
          const compilation = await module.getCompilationInfo();
          const validationError = await device.popErrorScope();
          const errors = compilation.messages
            .filter((message) => message.type === 'error')
            .map((message) => `${message.lineNum}:${message.linePos} ${message.message}`);
          if (!errors.length && validationError) errors.push(validationError.message);
          results.push({ label, errors });
        }
        return results;
      } finally {
        device.destroy();
      }
    }, modules);
    const timeout = new Promise((_, reject) => {
      deadline = setTimeout(() => reject(new Error('Native shader validation timed out after 30 seconds')), 30_000);
    });
    const report = await Promise.race([compilationCheck, timeout]);
    for (const { label, errors } of report) {
      if (errors.length) {
        failed++;
        for (const error of errors) console.error(`ERR native ${label}: ${error}`);
      } else {
        console.log(`OK  native ${label}`);
      }
    }
  } finally {
    clearTimeout(deadline);
    await browser.close();
  }
}

if (failed > 0) {
  process.exit(1);
}
console.log(`Validated ${files.length} WGSL files with 0 errors.`);
