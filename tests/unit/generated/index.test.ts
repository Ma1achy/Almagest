/** Each file that a tool writes: run again it gives the same bytes, or here stands why it cannot run here. Twins are held by twins.test.ts. */
import { execFileSync, spawnSync } from 'node:child_process';
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { expect, it } from 'vitest';
// @ts-expect-error a tool of the build, written in JavaScript
import { LANDS, OUT } from '../../../tools/build/law/write.mjs';

const root = join(import.meta.dirname, '../../..');
const read = (path: string) => readFileSync(join(root, path), 'utf8');
const ABI = [
  'src/generated/abi.gen.ts',
  'src/generated/shaders/abi.gen.wgsl',
  'src/generated/shaders/constants.gen.wgsl',
];
const CANNOT: Record<string, string> = {
  'src/generated/hipparcos-data.gen.ts': 'tools/build/tables/hipparcos.py reads a table fetched from the ESA Gaia archive, which is not kept here',
  'src/generated/hole-far-table.gen.ts': 'kinds/cosmos/black-hole/rust/examples/far.rs traces its rays for a long while in Rust before pack.py packs them',
  'src/universe/kernels.wasm.gen.ts': 'tools/studies/objects/universe/build-kernels.mjs needs AssemblyScript, which is not a dependency',
};
/** The tool writes beside itself: it is run from a tree of its own. */
const RUNS: Record<string, { tool: string; with: string }> = { 'src/generated/blue-noise.gen.ts': { tool: 'tools/build/tables/blue-noise.py', with: 'numpy' } };

/** Held to their data by instrument-tables.test.ts. */
const INSTRUMENTS = ['src/engine/run/config/physical-cameras.gen.ts', ...['bands', 'instrument-ids', 'survey-presets'].map(name => `src/makers/cosmos/galaxy/spectrum/${name}.gen.ts`)];

/** Held to the laws they are written from by tools/build/law/write.test.mjs. */
const CHIP = LANDS.map((id: string) => `${OUT}${id}.gen.wgsl`);

it('knows every file that a tool writes', () => {
  const written = (f: string) => !f.includes('.twin.') && /\.(ts|wgsl)$/.test(f) && (f.startsWith('src/generated/') || /^\/[/*]+\s*(Generated|Made) by /.test(read(f)));
  const there = readdirSync(join(root, 'src'), { recursive: true, encoding: 'utf8' }).map(f => `src/${f}`).filter(written);
  expect([...ABI, ...Object.keys(CANNOT), ...Object.keys(RUNS), ...INSTRUMENTS, ...CHIP, 'src/core/physics/light/planck.gen.wgsl'].sort()).toEqual(there.sort());
});

for (const [path, { tool, with: needs }] of Object.entries(RUNS)) {
  const can = spawnSync('python3', ['-c', `import ${needs}`]).status === 0;
  it.skipIf(!can)(`${path} is what ${tool} writes`, () => {
    const dir = mkdtempSync(join(tmpdir(), 'gen-'));
    try {
      mkdirSync(dirname(join(dir, tool)), { recursive: true }); mkdirSync(join(dir, 'src/generated'), { recursive: true });
      copyFileSync(join(root, tool), join(dir, tool));
      execFileSync('python3', [join(dir, tool)]);
      expect(readFileSync(join(dir, path), 'utf8')).toBe(read(path));
    } finally { rmSync(dir, { recursive: true, force: true }); }
  });
}

it('reproduces the renderer ABI from its packing definitions', () => {
  execFileSync(process.execPath, ['tools/build/tables/renderer-abi.mjs', '--check'], { cwd: root });
});
