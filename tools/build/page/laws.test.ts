import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { afterEach, expect, it, vi } from 'vitest';

const made: string[] = [];
afterEach(() => { for (const dir of made.splice(0)) rmSync(dir, { recursive: true }); vi.resetModules(); });

async function digestsOf(files: Record<string, string>) {
  const root = mkdtempSync(join(tmpdir(), 'laws-'));
  made.push(root);
  for (const [name, text] of Object.entries(files)) {
    mkdirSync(dirname(join(root, 'src', name)), { recursive: true });
    writeFileSync(join(root, 'src', name), text);
  }
  vi.resetModules();
  return (await import('./laws')).lawDigests(root);
}

const world = {
  'land/plug.ts': "export default { id: 'land', jobs: async () => [(await import('./jobs')).jobs], picture: { open: async () => import('./paint') } };",
  'land/jobs.ts': "import law from './law.wgsl?raw';\nimport type { Sort } from './sort';\nexport const jobs = [law];",
  'land/law.wgsl': 'fn law() {}',
  'land/sort.ts': 'export interface Sort { a: 1 }',
  'land/paint.ts': 'export const paint = 1;',
  'sea/plug.ts': "export default { id: 'sea', jobs: async takeFor => [(await import('./jobs')).jobs(takeFor)] };",
  'sea/jobs.ts': 'export const jobs = () => [];',
  'air/plug.ts': "export default { id: 'air', gives: { climate: { open: async () => (await import('./climate')).climate } } };",
  'air/climate.ts': 'export const climate = 1;',
};

it('changes the digest of a card when a file that its jobs are made by changes, and of no other', async () => {
  const before = await digestsOf(world);
  expect(Object.keys(before).sort()).toEqual(['land', 'sea']);
  const changed = async (file: keyof typeof world, text: string) => {
    const after = await digestsOf({ ...world, [file]: text });
    return Object.keys(before).filter(id => before[id] !== after[id]);
  };
  expect(await digestsOf(world)).toEqual(before);
  expect(await changed('land/law.wgsl', 'fn law() { return; }')).toEqual(['land']);
  expect(await changed('land/sort.ts', 'export interface Sort { a: 2 }')).toEqual([]);
  expect(await changed('land/paint.ts', 'export const paint = 2;')).toEqual([]);
  expect(await changed('air/climate.ts', 'export const climate = 2;'), 'a card that asks others').toEqual(['sea']);
});
