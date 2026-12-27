/** Each file that a tool writes: run again it gives the same bytes, or here stands why it cannot run here. Twins are held by twins.test.ts. Named here without .gen. */
import { execFileSync, spawnSync } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, it } from 'vitest';

const root = join(import.meta.dirname, '../../..');
const read = (path: string) => readFileSync(join(root, path), 'utf8');
const ELSEWHERE = 'its tool lies in the Galaxy-JEPA repository (galaxy_jepa.splats.generate_config), which this one only reads';
const CANNOT: Record<string, string> = {
  'src/generated/abi.ts': ELSEWHERE,
  'src/generated/shaders/abi.wgsl': ELSEWHERE,
  'src/generated/shaders/constants.wgsl': ELSEWHERE,
  'src/generated/hipparcos-data.ts': 'tools/stars/hipparcos.py reads a table fetched from the ESA Gaia archive, which is not kept here',
  'src/generated/hole-far-table.ts': 'kinds/black-hole/core/examples/far.rs traces its rays for a long while in Rust before pack.py packs them',
  'src/universe/kernels.wasm.ts': 'tools/objects/universe/build-kernels.mjs needs AssemblyScript, which is not a dependency',
};
/** The tool writes beside itself: it is run from a tree of its own. */
const RUNS: Record<string, { tool: string; with: string }> = { 'src/generated/blue-noise.ts': { tool: 'tools/bake-blue-noise.py', with: 'numpy' } };

/** Held to their data by instrument-tables.test.ts. */
const INSTRUMENTS = ['src/engine/config/physical-cameras.ts', ...['bands', 'instrument-ids', 'survey-presets'].map(name => `src/makers/galaxy/spectrum/${name}.ts`)];

const plain = (path: string) => path.replace('.gen.', '.');
/** The path as it is now: with .gen once the file is moved. */
const now = (path: string) => existsSync(join(root, path)) ? path : path.replace(/\.(\w+)$/, '.gen.$1');

it('knows every file that a tool writes', () => {
  const written = (f: string) => !f.includes('.twin.') && /\.(ts|wgsl)$/.test(f) && (f.startsWith('src/generated/') || /^\/[/*]+\s*(Generated|Made) by /.test(read(f)));
  const there = readdirSync(join(root, 'src'), { recursive: true, encoding: 'utf8' }).map(f => `src/${f}`).filter(written).map(plain);
  expect([...Object.keys(CANNOT), ...Object.keys(RUNS), ...INSTRUMENTS].sort()).toEqual(there.sort());
});

for (const [path, { tool, with: needs }] of Object.entries(RUNS)) {
  const can = spawnSync('python3', ['-c', `import ${needs}`]).status === 0;
  it.skipIf(!can)(`${path} is what ${tool} writes`, () => {
    const dir = mkdtempSync(join(tmpdir(), 'gen-'));
    try {
      mkdirSync(join(dir, 'tools')); mkdirSync(join(dir, 'src/generated'), { recursive: true });
      copyFileSync(join(root, tool), join(dir, tool));
      execFileSync('python3', [join(dir, tool)]);
      expect(readFileSync(join(dir, now(path)), 'utf8')).toBe(read(now(path)));
    } finally { rmSync(dir, { recursive: true, force: true }); }
  }, 600000);
}
