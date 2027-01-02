import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, it } from 'vitest';
import { privateCommits, privatePlaces } from '../../tools/checks/code/private.mjs';

const at = (...parts: string[]) => parts.join('');
const HOME = at('/Us', 'ers/marta/engine'), DISC = at('/Vol', 'umes/Archive/films'), KEY = at('gh', 'p_', 'a1'.repeat(18));
const found = (text: string, file = 'tools/a.mjs') => privatePlaces(new Map([[file, text]]));
const rules = (text: string, file?: string) => found(text, file).map(p => p.rule);

it.each([
  ['private-path', `const out = '${HOME}/out';`],
  ['private-path', `cd ${DISC}`],
  ['private-path', at('C:\\\\Us', 'ers\\\\marta\\\\x')],
  ['scratch', at("read('.jo", "b/older/laws')")],
  ['private-address', at('write to marta', '@', 'posteo.de')],
  ['private-address', at('http://192.', '168.1.20:5173/')],
  ['credential', `const key = '${KEY}';`],
  ['credential', at('-----BEGIN ', 'PRIVATE KEY-----')],
  ['credential', at('https://marta:', 'hunter22', '@host.org/a.git')],
  ['credential', at('api_key = "', '9f8e7d6c5b4a3210"')],
])('%s: %s', (rule, text) => { expect(rules(text)).toEqual([rule]); });

it('a path inside a built core, and a file of settings', () => {
  expect(rules(`\0asm\0${HOME}/src/lib.rs`, 'src/kinds/a/a.wasm')).toEqual(['private-path']);
  expect(rules('A=1', '.env.local')).toEqual(['credential']);
});

it('tells the place and never what stands there', () => {
  const [place] = found(`\n\nconst key = '${KEY}';`);
  expect(place).toMatchObject({ file: 'tools/a.mjs', line: 3 });
  expect(JSON.stringify(place)).not.toContain(KEY);
});

it.each([
  'at /Users/someone/thing.js', 'https://site.org/files/home/hst/data', 'noreply@anthropic.com', 'you@example.com', 'git@github.com:a/b.git', 'moon@2x.png',
  'const token = readToken(process.env.TOKEN);', 'version 10.12.4', "import x from '@playwright/test';", 'https://a.b/c@v5', 'rgb = X@np.array([1, 2])',
])('is nobody\'s: %s', text => { expect(rules(text)).toEqual([]); });

it('looks through the commits of a push, also what a later one took out, and their messages', () => {
  const root = mkdtempSync(join(tmpdir(), 'private-'));
  const git = (...args: string[]) => execFileSync('git', ['-c', 'user.name=a', '-c', 'user.email=a@example.com', ...args], { cwd: root, encoding: 'utf8' });
  const commit = (text: string, message: string) => { writeFileSync(join(root, 'a.txt'), text); git('add', '.'); git('commit', '-qm', message); };
  git('init', '-q');
  commit('one', 'First');
  commit(`see ${HOME}`, 'Second');
  commit('three', `Third, made in ${DISC}`);
  expect(privateCommits(root, 'HEAD~2..HEAD').map(p => p.rule)).toEqual(['private-path', 'private-path']);
  commit('four', 'Fourth');
  expect(privateCommits(root, 'HEAD~1..HEAD')).toEqual([]);
  rmSync(root, { recursive: true });
});
