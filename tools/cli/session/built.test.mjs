import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readdirSync, rmSync, utimesSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, expect, it } from 'vitest';
import { builtPage, treeState } from './built.mjs';

const roots = [];
afterEach(() => { for (const root of roots.splice(0)) rmSync(root, { recursive: true, force: true }); });
function tree() {
  const top = mkdtempSync(join(tmpdir(), 'built-')), root = join(top, 'tree');
  roots.push(top);
  mkdirSync(join(root, 'src'), { recursive: true });
  const git = (...args) => execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@localhost', ...args], { cwd: root, stdio: 'ignore' });
  git('init');
  writeFileSync(join(root, 'src/page.ts'), '1');
  git('add', '.');
  git('commit', '-m', 'one');
  let made = 0;
  const build = async (_, out) => { made++; mkdirSync(out, { recursive: true }); writeFileSync(join(out, 'index.html'), 'x'.repeat(10)); };
  return { root, git, builds: join(top, 'builds'), build, log() {}, write: text => writeFileSync(join(root, 'src/page.ts'), text), made: () => made };
}

it('builds the page once for a state of the tree, whoever asks and however many at a time', async () => {
  const t = tree(), first = await Promise.all([builtPage(t), builtPage(t)]);
  expect(t.made()).toBe(1);
  expect(first[0].folder).toBe(first[1].folder);
  expect(existsSync(join(first[0].folder, 'index.html'))).toBe(true);
  t.write('2');
  const changed = await builtPage(t);
  expect(changed.state).not.toBe(first[0].state);
  t.write('1');
  expect((await builtPage(t)).state).toBe(first[0].state);
  expect(t.made()).toBe(2);
});

it('knows a new file of the page from the state before it, and none of the notes beside it', () => {
  const t = tree(), before = treeState(t.root);
  writeFileSync(join(t.root, 'REPORT.txt'), 'note');
  t.git('add', '.');
  t.git('commit', '-m', 'a note');
  expect(treeState(t.root)).toBe(before);
  writeFileSync(join(t.root, 'src/more.ts'), 'new');
  expect(treeState(t.root)).not.toBe(before);
});

it('keeps two states and every one that is still open', async () => {
  const t = tree(), states = [];
  for (let i = 0; i < 6; i++) {
    t.write('state ' + i);
    const page = await builtPage(t), then = new Date(Date.now() - 1000 * (100 - i));
    states.push(page.state);
    if (i) page.release();
    if (existsSync(page.folder)) utimesSync(page.folder, then, then);
  }
  const left = readdirSync(t.builds).filter(name => !name.includes('.'));
  expect(left.sort()).toEqual([states[0], ...states.slice(4)].sort());
});

it('leaves no half of a page behind when a build fails, and builds it again', async () => {
  const t = tree();
  await expect(builtPage({ ...t, build: async () => { throw Error('no'); } })).rejects.toThrow('no');
  expect((await builtPage(t)).folder).toBeTruthy();
  expect(t.made()).toBe(1);
});
