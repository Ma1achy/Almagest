export const MACHINERY_SAYS = {
  'wgsl-import': 'A second reader of shader #import lines can order them differently. Use src/engine/render/gpu/wgsl-imports.mjs.',
  'shell-rungs': 'The tidal shells have one set of rungs and curves. Import them from src/engine/render/drawn/shells.ts.',
  crc32: 'This checksum is written once. Import crc32 or crc32Msb from src/core/math/crc32.ts, or node:zlib in tools.',
  'wasm-load': 'Compiled code loaded here fails without a named error. Load it through src/core/loading/wasm.ts.',
  'raw-worker': 'A worker started here can stop unseen. Start it through spawn() in src/core/workers/spawn.ts, or a crew.',
  'deaf-worker': 'A worker that waits for a top-level await loses the questions asked before. Listen first and import inside the listener.',
  'page-only-config': 'The build configuration runs in Node, where import.meta.glob does not exist. Take what it needs from a file that reaches no glob.',
  'inline-cache': 'A cache with a limit is written once. Use BoundedMap or putBounded from src/core/memory/cache.ts.',
  'png-writer': 'PNG files are written in one place. Use src/names/picture/png.ts on the page and tools/cli/png.mjs in tools.',
  'cli-studies': 'tools/cli may not import tools/studies. Move shared code into tools/cli/ instead.',
  'distance-format': 'Distances read the same everywhere. Write them through src/ui/signs/say.ts.',
  'test-wasm': 'Tests load compiled code the way the page does. Use tests/unit/helpers/wasm.ts.',
};

const WGSL_IMPORT_HOME = 'src/engine/render/gpu/wgsl-imports.mjs';
const SHELL_RUNGS_HOME = 'src/engine/render/drawn/shells.ts';
const CRC32_HOME = 'src/core/math/crc32.ts';
const WASM_HOME = 'src/core/loading/wasm.ts';
const CACHE_HOME = 'src/core/memory/cache.ts';
const PNG_HOMES = new Set(['src/names/picture/png.ts', 'src/ui/picture/png.dev.ts', 'tools/cli/png.mjs']);
const SAY_HOME = 'src/ui/signs/say.ts';
const TEST_WASM_HOME = 'tests/unit/helpers/wasm.ts';
const WGSL_REPLACE = /\.replace\s*\(\s*\/(?:\\.|[^/\n])*(?<!\?!)\\s\*#import|\.replace\s*\(\s*\/(?:\\.|[^/\n])* #import/;
const SHELL_DEF = /\bfunction\s+(?:radialHalfPeriod|shellRungs|detectRungsCpu)\b/;
const CRC32_POLY = /\b0x(?:edb88320|04c11db7)n?\b/i;
const RAW_WASM = /\bWebAssembly\.instantiate(?:Streaming)?\s*\(|\bnew\s+WebAssembly\.(?:Module|Instance)\s*\(/;
const TEST_RAW_WASM = /\bnew\s+WebAssembly\.Instance\s*\(\s*new\s+WebAssembly\.Module\s*\(/;
const NEW_WORKER = /\bnew\s+Worker\s*\(/g;
const WORKER_ROUTER = /\b(?:spawn|workerCrew|supplyWorkers)\s*\(/;
const INLINE_FIFO_CACHE = /\.keys\s*\(\s*\)\s*\.next\s*\(\s*\)/;
const PNG_SIG = /\[\s*137\s*,\s*80\s*,\s*78\s*,\s*71\s*,/;
const CLI_STUDIES = /(?:from|import|ssrLoadModule)\s*\(?\s*['"][^'"]*tools\/studies\/|(?:from|import)\s*\(?\s*['"][^'"]*\.\.\/studies\//;
const DISTANCE_SCALE = /['"]Gpc['"][\s\S]{0,160}['"]Mpc['"][\s\S]{0,160}['"]kpc['"]/;

const lineOf = (text, index) => text.slice(0, index).split('\n').length;

const STATIC_IMPORT = /^(?:import(?!\s+type\b)(?!\s*\()|export(?!\s+type\b)[^;'"]*\bfrom\b)[^;'"]*['"](\.[^'"]+)['"]/gm;
const TOP_AWAIT = /^(?:(?:export\s+)?(?:const|let)\s[^\n]*=\s*)?await\s/m;
const homeOf = (files, from, path) => {
  const at = new URL(path, 'file:///' + from).pathname.slice(1);
  return [at, at + '.ts', at + '/index.ts'].find(f => files.has(f));
};

const PAGE_GLOB = /\bimport\.meta\.glob\s*[<(]/;
const CONFIG = /(?:^|\/)(?:vite\.|vitest\.)?config\.(?:ts|mjs)$/;

function firstReached(files, entry, pattern) {
  const seen = new Set([entry]);
  for (const file of seen) {
    const source = files.get(file);
    if (pattern.test(source)) return file;
    for (const [, path] of source.matchAll(STATIC_IMPORT)) { const next = homeOf(files, file, path); if (next) seen.add(next); }
  }
  return null;
}

/** Wants every file at once: the way from an entry crosses from tools/ into src/. */
export function entryPlaces(files) {
  const faults = [];
  const add = (rule, file, what) => faults.push({ rule, file, line: 1, what, key: `${file}: ${what}` });
  for (const entry of files.keys()) {
    if (entry.startsWith('src/') && /(?:^|[./])worker\.ts$/.test(entry)) {
      const late = firstReached(files, entry, TOP_AWAIT);
      if (late) add('deaf-worker', entry, `waits for ${late}`);
    } else if (CONFIG.test(entry)) {
      const glob = firstReached(files, entry, PAGE_GLOB);
      if (glob) add('page-only-config', entry, `reaches ${glob}`);
    }
  }
  return faults;
}

export function machineryPlaces(files) {
  const faults = [];
  for (const [file, source] of files) {
    if (!/\.(?:[cm]?[jt]s)$/.test(file) || file.endsWith('.d.ts') || file.endsWith('.d.mts')) continue;
    if (file === 'tools/checks/architecture/machinery.mjs') continue;
    const add = (rule, line, what) => faults.push({ rule, file, line, what, key: `${file}: ${what}` });
    if (file.startsWith('tests/unit/')) {
      if (file !== TEST_WASM_HOME) {
        const m = TEST_RAW_WASM.exec(source);
        if (m) add('test-wasm', lineOf(source, m.index), 'instantiates WebAssembly directly in test');
      }
      continue;
    }
    if (file.endsWith('.test.mjs') || file.endsWith('.test.ts') || file.startsWith('tests/')) continue;
    if (file !== WGSL_IMPORT_HOME && !file.startsWith('tools/checks/moves/') && !file.startsWith('tools/studies/')) {
      const m = WGSL_REPLACE.exec(source);
      if (m) add('wgsl-import', lineOf(source, m.index), 'resolves WGSL #import');
    }
    if (file !== SHELL_RUNGS_HOME && !file.startsWith('tools/studies/')) {
      const m = SHELL_DEF.exec(source);
      if (m) add('shell-rungs', lineOf(source, m.index), `defines ${m[0]}`);
    }
    if (file !== CRC32_HOME && !file.startsWith('tools/studies/')) {
      const m = CRC32_POLY.exec(source);
      if (m) add('crc32', lineOf(source, m.index), `repeats CRC-32 polynomial ${m[0]}`);
    }
    if (file.startsWith('src/') && file !== WASM_HOME) {
      const m = RAW_WASM.exec(source);
      if (m) add('wasm-load', lineOf(source, m.index), 'instantiates WebAssembly directly');
    }
    if (file.startsWith('src/') && file !== 'src/session/index.ts') {
      const hasRouter = WORKER_ROUTER.test(source);
      for (const m of source.matchAll(NEW_WORKER)) {
        const before = source.slice(Math.max(0, m.index - 20), m.index);
        if (!hasRouter || !/=>\s*$/.test(before)) {
          add('raw-worker', lineOf(source, m.index), 'starts Worker without spawn()');
        }
      }
    }
    if (file.startsWith('src/') && file !== CACHE_HOME) {
      const m = INLINE_FIFO_CACHE.exec(source);
      if (m) add('inline-cache', lineOf(source, m.index), 'evicts Map inline with .keys().next()');
    }
    if (!PNG_HOMES.has(file) && !file.startsWith('tools/studies/')) {
      const m = PNG_SIG.exec(source);
      if (m) add('png-writer', lineOf(source, m.index), 'encodes PNG bytes outside shared PNG home');
    }
    if (file.startsWith('tools/cli/')) {
      const m = CLI_STUDIES.exec(source);
      if (m) add('cli-studies', lineOf(source, m.index), 'imports tools/studies from tools/cli');
    }
    if (file.startsWith('src/') && file !== SAY_HOME) {
      const m = DISTANCE_SCALE.exec(source);
      if (m) add('distance-format', lineOf(source, m.index), 'repeats AU/parsec distance formatter');
    }
  }
  return faults;
}
