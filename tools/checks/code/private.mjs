import { execFileSync } from 'node:child_process';
import { basename, dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

export const PRIVATE_SAYS = {
  'private-path': 'This is a folder of one person\'s machine. Take the place from an argument, the environment, or the file\'s own address.',
  'private-address': 'This is somebody\'s address. Write noreply@example.com, or leave it out.',
  scratch: 'This is a worker\'s own scratch folder, which nobody else has. Keep the numbers of the old program in a fixture beside the test, and write pictures where the environment says.',
  credential: 'This looks like a key or password. Take it out, make a new one, and read it from the environment. It stays in every commit that had it.',
};

const STAND_IN = /^(?:some(?:one|body)|alice|bob|user(?:name)?|you|me|name|runner|node|web_user|Shared|\.\.\.)$/i;
const HOME = /(?<![\w.-])\/(?:Users|home)\/([\w.-]+)|\b[A-Za-z]:\\+Users\\+([\w.-]+)|(?<![\w.-])\/Volumes\/([\w.-]+)/g;
const SCRATCH = /(?<![\w-])\.job\//g;
const MAIL = /(?<![\w.%+/-])[\w.%+-]+@((?:[a-z\d-]+\.)+[a-z]{2,})(?![\w/([-])/gi;
const PUBLIC_MAIL = /^(?:no-?reply|git)@|@(?:[\w-]+\.)*(?:example\.(?:com|org|net)|noreply\.github\.com|[\w-]+\.(?:test|invalid))$|@[\w.-]*\.(?:png|jpe?g|svg|ts|js|mjs|wgsl|json)$/i;
const NETWORK = /(?<![\d.])(?:192\.168|172\.(?:1[6-9]|2\d|3[01]))\.\d{1,3}\.\d{1,3}(?![\d.])/g;
const KEYS = [
  /-----BEGIN (?:[A-Z]+ )*PRIVATE KEY-----/g,
  /\b(?:AKIA|ASIA)[A-Z\d]{16}\b/g,
  /\b(?:gh[pousr]_[A-Za-z\d]{36}|github_pat_\w{40,}|glpat-[\w-]{20,}|npm_[A-Za-z\d]{36}|hf_[A-Za-z]{34})\b/g,
  /\bsk-(?:ant-|proj-)?[\w-]{32,}/g,
  /\bxox[abprs]-[\w-]{10,}/g,
  /\bAIza[\w-]{35}(?![\w-])/g,
  /\b[a-z][a-z\d+.-]*:\/\/[^\s/:@'"`$<{]+:[^\s/@'"`$<{]{4,}@/gi,
  /\b(?:password|passwd|secret|api_?key|access_?token|auth_?token)["']?\s*[:=]\s*["'](?=[^"'\s]*\d)[^"'\s$<{]{12,}["']/gi,
];
const ENV_FILE = /(?:^|\/)\.env(?:\.(?!example$|sample$)[\w-]+)?$/;

export function* privateIn(text) {
  const written = !text.includes('\0');
  for (const m of text.matchAll(HOME)) if (!STAND_IN.test(m[1] ?? m[2] ?? m[3])) yield ['private-path', m.index, 'a folder of one machine'];
  if (written) for (const m of text.matchAll(SCRATCH)) yield ['scratch', m.index, 'a scratch folder'];
  if (written) for (const m of text.matchAll(MAIL)) if (!PUBLIC_MAIL.test(m[0])) yield ['private-address', m.index, 'a mail address'];
  if (written) for (const m of text.matchAll(NETWORK)) yield ['private-address', m.index, 'an address in a home network'];
  for (const key of KEYS) for (const m of text.matchAll(key)) yield ['credential', m.index, 'a key or password'];
}

export function privatePlaces(files) {
  const out = [], near = f => f.split('/').slice(-2).join('/');
  for (const [file, text] of files) {
    const put = (rule, line, what) => out.push({ rule, file, line, key: `${near(file)}: ${what}`, what });
    if (ENV_FILE.test(file)) put('credential', 1, 'is a file of settings that are kept to oneself');
    for (const [rule, at, what] of privateIn(text)) put(rule, text.slice(0, at).split('\n').length, what);
  }
  return out;
}

export function privateCommits(root, range) {
  const log = execFileSync('git', ['log', '-p', '--no-color', '--no-ext-diff', '--format=%x00%H%n%B', range], { cwd: root, encoding: 'latin1', maxBuffer: 1 << 30 });
  return log.split('\0').slice(1).flatMap(commit => {
    const id = commit.slice(0, 40), said = commit.slice(41), from = said.indexOf('\ndiff --git ');
    const message = from < 0 ? said : said.slice(0, from), added = from < 0 ? [] : said.slice(from).split('\n').filter(l => l.startsWith('+') && !l.startsWith('+++'));
    return [...privateIn([message, ...added.map(l => l.slice(1))].join('\n'))].map(([rule, , what]) => ({ commit: id, rule, what }));
  });
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const range = process.argv[2];
  if (!range) { console.error(`Name the commits that are to be pushed: node tools/${basename(process.argv[1])} main..HEAD`); process.exit(2); }
  const found = privateCommits(resolve(dirname(fileURLToPath(import.meta.url)), '../../..'), range);
  for (const { commit, rule, what } of found) console.error(`${commit.slice(0, 9)}: ${what}. ${PRIVATE_SAYS[rule]}`);
  console.log(`${found.length} private things in ${range}`);
  process.exitCode = found.length ? 1 : 0;
}
