import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { expect, it } from 'vitest';
import { readPlugs } from '../../../../src/session/plug/read.mjs';

it('names the card and line of an eager import even when esbuild can erase it', async () => {
  const root = await mkdtemp(join(process.cwd(), '.card-test-'));
  try {
    const src = join(root, 'src');
    await mkdir(src);
    const file = join(src, 'plug.ts');
    const card = `export default { id: 'samples', load: () => import('./sample') };`;
    await writeFile(file, `import type { Sample } from './sample';\n${card}`);
    await expect(readPlugs(root)).resolves.toMatchObject([{ id: 'samples' }]);

    await writeFile(file, `import { Sample } from './sample';\n${card}`);
    await expect(readPlugs(root)).rejects.toMatchObject({
      name: 'CardImportFault',
      faults: [{ kind: 'card-runtime-import', file: 'src/plug.ts', line: 1, say: expect.stringContaining('import()') }],
    });
  } finally {
    await rm(root, { recursive: true });
  }
});
