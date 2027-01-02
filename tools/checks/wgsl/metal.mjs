// Builds each pipeline for the chip of this Mac by Apple's own compiler, without drawing: node tools/checks/wgsl/metal.mjs [part of a name]
// Chrome writes the text for Metal with Tint and not with naga, so the seconds, those of the processor, are an estimate; indices are held inside their bounds, as Chrome does. Needs `naga` (cargo) and the Metal tools of Xcode; says so when they are missing.
import { execFileSync, spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { createServer } from 'vite';
import { pipelineEntries } from './pipelines.mjs';

const pixels = { rgba32uint: 'RGBA32Uint', rgba32float: 'RGBA32Float', bgra8unorm: 'BGRA8Unorm', 'bgra8unorm-srgb': 'BGRA8Unorm_sRGB' };
const plain = { u32: '1u', i32: '1i', bool: 'true' };

export const settled = (code, constants = {}) => code.replace(/^override (\w+)(?: *: *(\w+))?(?: *= *([^;]+))?;/gm, (_, name, type, usual) => `const ${name}${type ? ': ' + type : ''} = ${constants[name] ?? usual ?? plain[type] ?? '1.0'};`);
export const metalName = (text, entry) => new RegExp(`\\b(?:kernel|vertex|fragment) \\w+ (${entry}_?)\\(`).exec(text)?.[1];

// source: metal-tt, the description of a pipeline beside its libraries
export function described(plan, called) {
  const paths = [...new Set(Object.values(called).map(({ label }) => label))].map(label => ({ label, path: label + '.metallib' }));
  const at = stage => `alias:${called[stage].label}#${called[stage].name}`;
  return { libraries: { paths }, pipelines: plan.compute ? { compute_pipelines: [{ compute_function: at('compute') }] } : { render_pipelines: [{
    vertex_function: at('vertex'), ...plan.fragment && { fragment_function: at('fragment') },
    color_attachments: (plan.formats ?? []).map(format => ({ pixel_format: pixels[format] })),
    depth_attachment_pixel_format: 'Depth32Float', raster_sample_count: plan.samples ?? 1,
  }] } };
}

function builder(dir, naga) {
  const arch = execFileSync('xcrun', ['metal-arch'], { encoding: 'utf8' }).trim(), made = new Map();
  const run = args => {
    const { status, stderr } = spawnSync('/usr/bin/time', ['-p', 'xcrun', ...args], { cwd: dir, encoding: 'utf8', maxBuffer: 1 << 28 });
    if (status !== 0) throw Error(stderr.slice(0, 1500));
    return Number(/^user ([\d.]+)/m.exec(stderr)[1]);
  };
  const library = code => {
    if (!made.has(code)) {
      const label = 'text' + made.size, file = join(dir, label);
      writeFileSync(file + '.wgsl', code);
      execFileSync(naga, ['--index-bounds-check-policy', 'Restrict', '--metal-version', '3.0', file + '.wgsl', file + '.metal'], { stdio: ['ignore', 'ignore', 'pipe'] });
      const seconds = run(['metal', '-w', '-std=metal3.0', '-c', label + '.metal', '-o', label + '.air']) + run(['metallib', label + '.air', '-o', label + '.metallib']);
      made.set(code, { label, seconds, text: readFileSync(file + '.metal', 'utf8') });
    }
    return made.get(code);
  };
  return (code, plan) => {
    const called = {}, libraries = new Set();
    for (const stage of ['compute', 'vertex', 'fragment']) if (plan[stage]) {
      const from = library(settled(stage === 'vertex' && plan.vertexCode || code, plan.constants));
      libraries.add(from);
      called[stage] = { label: from.label, name: metalName(from.text, plan[stage]) };
    }
    writeFileSync(join(dir, 'one.mtlp-json'), JSON.stringify(described(plan, called)));
    const chipS = run(['metal-tt', '-arch', arch, '-platform_version', 'macos', '27.0', '27.0', ...[...libraries].map(({ label }) => label + '.metallib'), 'one.mtlp-json', '-o', 'one.gpu']);
    return { textS: [...libraries].reduce((sum, { seconds }) => sum + seconds, 0), chipS, bytes: readFileSync(join(dir, 'one.gpu')).length };
  };
}

async function check(only) {
  const naga = [process.env.NAGA, join(homedir(), '.cargo/bin/naga')].find(p => p && existsSync(p));
  if (!naga) { console.error('No naga program found (set NAGA to its path).'); return 2; }
  if (spawnSync('xcrun', ['-f', 'metal-tt']).status !== 0) { console.error('No Metal tools found; they come with Xcode.'); return 2; }
  const root = resolve(import.meta.dirname, '../../..'), dir = mkdtempSync(join(tmpdir(), 'metal-'));
  const server = await createServer({ root, configFile: false, envFile: false, logLevel: 'error', cacheDir: join(dir, 'vite'), server: { middlewareMode: true, hmr: false, watch: null, ws: false }, optimizeDeps: { noDiscovery: true } });
  let bad = 0, count = 0;
  try {
    const { shaders } = await server.ssrLoadModule('/tests/unit/engine/render/shaders.ts'), things = await server.ssrLoadModule('/tests/unit/engine/render/things/codes.ts');
    const { pipelineTexts, settings } = await server.ssrLoadModule('/tests/unit/engine/render/pipelines.ts'), build = builder(dir, naga);
    for (const [name, code] of Object.entries(pipelineTexts({ ...shaders(), ...await things.shaders() }))) if (name.includes(only)) for (const plan of pipelineEntries(code, settings)) {
      const label = name + ' ' + [plan.compute, plan.vertex, plan.fragment].filter(Boolean).join(' + ');
      count++;
      try {
        const { textS, chipS, bytes } = build(code, plan);
        console.log(`ok   ${label} | ${textS.toFixed(1)} s text | ${chipS.toFixed(1)} s chip | ${Math.round(bytes / 1024)} KB`);
      } catch (cause) { bad++; console.log(`FAIL ${label}\n${String(cause.stderr ?? cause.message).slice(0, 1500)}`); }
    }
  } finally { await server.close(); rmSync(dir, { recursive: true, force: true }); }
  if (!count) { console.error(`No pipeline has "${only}" in its name`); return 1; }
  return bad ? 1 : 0;
}

if (process.argv[1] && resolve(process.argv[1]) === import.meta.filename) process.exit(await check(process.argv[2] ?? ''));
