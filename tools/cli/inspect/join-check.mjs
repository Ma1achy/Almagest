import { existsSync } from 'node:fs';
import { resolve, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { inventory } from '../../checks/dead/files.mjs';
import { addedBreaches } from '../../checks/join.mjs';
import { folderPlaces, places, read, SAYS } from '../../checks/rules.mjs';
import { testsOf } from '../../checks/dead/readers.mjs';
import { cardStartup, transports } from '../../measure/proof/startup.mjs';
import { revision, runCommand, withRevision } from '../../measure/proof/revision.mjs';

const instruction = 'node tools/cli/inspect/join-check.mjs --base REF --types-runner SCRIPT --test-runner SCRIPT';
const state = told => told.status === 0 ? 'passed' : 'failed';

function check(root, script, args, fallback) {
  if (!script) return { state: 'not run', reason: 'Supply the prescribed wrapper.', next: fallback };
  const told = runCommand(root, 'zsh', [script, ...args]);
  return { state: state(told), status: told.status, transcript: told.error?.message || `${told.stdout}${told.stderr}`.trim() };
}

export function compare(before, after, next) {
  if (before.state === 'not run' || after.state === 'not run') return { state: 'not run', before, after, next };
  if (before.state === 'absent' || after.state === 'absent') return { state: after.state === 'failed' ? 'new failure' : after.state === 'absent' ? 'removed' : 'passed', before, after, next };
  if (after.state === 'passed') return { state: 'passed', before, after };
  if (before.state === 'passed') return { state: 'new failure', before, after, next };
  const named = run => {
    const text = run.transcript.replace(/\u001b\[[0-9;]*m/g, '');
    const types = [...text.matchAll(/^(.+?)\(\d+,\d+\):\s+(error TS\d+: .+)$/gm)].map(([, file, error]) => `${file}: ${error}`);
    const tests = [...text.matchAll(/^\s*FAIL\s+([^\n]+)$/gm)].map(([, name]) => name.trim());
    return [...types, ...tests];
  };
  const previous = new Set(named(before)), current = named(after);
  if (previous.size && current.length) {
    const fresh = current.filter(name => !previous.has(name)), existing = current.filter(name => previous.has(name));
    return { state: fresh.length ? 'new failure' : 'existing failure', fresh, existing, before, after, next };
  }
  return { state: 'failed on both', before, after, next };
}

function ruleRows(root) {
  const files = read(root);
  return [...places(files), ...folderPlaces(files)];
}

export async function joinTrees(root, base, files, options) {
  const [oldCards, cards] = await Promise.all([cardStartup(base), cardStartup(root)]);
  const oldStartup = transports(base), startup = transports(root);
  const oldRules = ruleRows(base), currentRules = ruleRows(root);
  const rules = addedBreaches(oldRules, currentRules, new Set(Object.keys(SAYS))).map(row => ({ ...row, next: 'npm run rules', say: SAYS[row.rule] }));
  const tests = [...new Set([...testsOf(inventory(base), files), ...testsOf(inventory(root), files)])];
  const typesNext = options.typesRunner ? `zsh "${options.typesRunner}"` : instruction;
  const types = compare(check(base, options.typesRunner, [], typesNext), check(root, options.typesRunner, [], typesNext), typesNext);
  const tested = tests.map(file => {
    const next = options.testRunner ? `zsh "${options.testRunner}" "${file}"` : instruction;
    const run = tree => existsSync(join(tree, file)) ? check(tree, options.testRunner, [file], next) : { state: 'absent' };
    return { file, ...compare(run(base), run(root), next) };
  });
  const prior = new Set([...oldCards.faults, ...oldStartup.faults].map(fault => JSON.stringify([fault.kind, fault.file, fault.reason])));
  const faults = [...cards.faults, ...startup.faults].map(fault => ({ ...fault,
    existed: prior.has(JSON.stringify([fault.kind, fault.file, fault.reason])), next: fault.next ?? 'node tools/cli/almagest.mjs help --json' }));
  const failures = rules.length + faults.filter(fault => !fault.existed).length + [types, ...tested].filter(row => row.state === 'new failure').length;
  const unresolved = [types, ...tested].filter(row => ['not run', 'failed on both'].includes(row.state)).length;
  const summary = { touched: files.length, tests: tests.length, newFailures: failures, unresolved,
    existingStartupFaults: faults.filter(fault => fault.existed).length, existingCheckFailures: [types, ...tested].filter(row => row.existing?.length).length };
  const short = rows => options.full ? rows : rows.slice(0, 8);
  return { state: failures ? 'fails' : unresolved || faults.length || files.length && !tests.length ? 'needs review' : 'passed',
    summary, units: Object.fromEntries(Object.keys(summary).map(key => [key, 'count'])), touched: short(files), rules: short(rules),
    cards: { before: oldCards.count, after: cards.count }, startup: { before: oldStartup, after: startup, faults }, types, tests: short(tested),
    coverage: 'Source rules and import readers. Types and test files use the supplied wrappers.',
    next: `${instruction} --full`,
  };
}

export async function joinCheck(root, options) {
  const base = revision(root, options.base);
  if (!base.ok) return base;
  const head = revision(root, 'HEAD');
  if (!head.ok) return head;
  const changed = runCommand(root, 'git', ['--no-optional-locks', 'diff', '--no-renames', '--name-only', '-z', base.value, head.value, '--']);
  if (changed.status !== 0) return { ok: false, error: { kind: 'cannot-list-changes', reason: changed.error?.message ?? changed.stderr.trim(), next: instruction } };
  const touched = changed.stdout.split('\0').filter(Boolean);
  const checked = await withRevision(root, base.value, before => withRevision(root, head.value,
    async current => ({ base: base.value, head: head.value, ...await joinTrees(current, before, touched, options) })));
  return checked.ok ? checked.value : checked;
}

async function main() {
  const args = parseArgs({ options: { base: { type: 'string' }, 'types-runner': { type: 'string' }, 'test-runner': { type: 'string' }, full: { type: 'boolean' } } }).values;
  if (!args.base) return { ok: false, error: { kind: 'usage', next: instruction } };
  return joinCheck(process.cwd(), { base: args.base, full: args.full,
    typesRunner: args['types-runner'] ?? process.env.ALMAGEST_TYPES_RUNNER, testRunner: args['test-runner'] ?? process.env.ALMAGEST_TEST_RUNNER });
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    const result = await main();
    process.stdout.write(JSON.stringify(result) + '\n');
    if (!result.ok || result.value.state !== 'passed') process.exitCode = 1;
  } catch (error) {
    process.stdout.write(JSON.stringify({ ok: false, error: { kind: 'join-check-failed', reason: String(error), next: instruction } }) + '\n');
    process.exitCode = 1;
  }
}
