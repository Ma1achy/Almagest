import { usage, wordsOf } from '../../../src/ui/verbs.mjs';
import { git, visited } from './tree.mjs';

export function checkOf(words) {
  const [verb, ...rest] = words;
  if (verb === 'doctor') {
    const name = rest.join(' ');
    return { words: ['doctor', '--quick'], says: ({ checks = [] }) => checks.filter(line => line.state === 'fails' && (!name || line.of === name)).map(line => `${line.of}: ${line.says}`)[0] };
  }
  if (verb === 'why') return { words, says: ({ steps = [], says }) => steps.some(step => step.is === 'fails') ? says : undefined };
  return usage('Give a check of doctor or why, as "doctor refused work" or "why 160 100"');
}

export async function halved({ good, bad, between, test, tell = () => {} }) {
  const verdicts = new Map(), at = async commit => { if (!verdicts.has(commit)) { verdicts.set(commit, await test(commit)); tell(commit, verdicts.get(commit)); } return verdicts.get(commit); };
  const first = await at(bad), last = await at(good);
  if (first.is !== 'bad') return { found: null, why: `The later commit ${first.is === 'good' ? 'passes the check' : 'could not be asked'}: ${first.says}` };
  if (last.is !== 'good') return { found: null, why: `The earlier commit ${last.is === 'bad' ? 'fails the check already' : 'could not be asked'}: ${last.says}` };
  const goods = [good];
  let worst = bad;
  for (;;) {
    const open = (await between(worst, goods)).filter(commit => commit !== worst && !verdicts.has(commit));
    if (!open.length) {
      const skipped = (await between(worst, goods)).filter(commit => commit !== worst);
      return { found: worst, says: verdicts.get(worst).says, asked: verdicts.size, ...skipped.length && { orEarlier: skipped } };
    }
    const verdict = await at(open[0]);
    if (verdict.is === 'bad') worst = open[0]; else if (verdict.is === 'good') goods.push(open[0]);
  }
}

export async function firstBad(root, { args: [good, bad, view, ...check], flags }, progress) {
  if (!check.length) usage('Use first-bad GOOD BAD VIEW CHECK, as first-bad v1 main "meadow" doctor refused work');
  const { words, says } = checkOf(check.length === 1 ? wordsOf(check[0]) : check), on = flags.on ?? 'twin';
  if (on === 'chip' || on === 'screen') usage('Commits are halved off the chip: --on twin or --on soft');
  const named = [good, bad].map(ref => { const found = git(root, 'rev-parse', '--verify', '--end-of-options', ref + '^{commit}'); return found.ok ? found.value : usage(`There is no commit ${ref}`); });
  if (!git(root, 'merge-base', '--is-ancestor', ...named).ok) usage(`${good} is no ancestor of ${bad}`);
  const test = async commit => {
    const read = await visited(root, commit, { view, on, size: flags.size ?? '320x200', seed: flags.seed, within: Number(flags.within ?? 120), checks: [words] }, flags.tools);
    const told = read.ok ? read.value.said[words.join(' ')] : undefined;
    if (!told?.value) return { is: 'skip', says: read.ok ? told?.fault ?? 'no answer' : read.error.reason ?? read.error.kind };
    const fault = says(told.value);
    return { is: fault ? 'bad' : 'good', says: fault ?? 'the check passes' };
  };
  // source: git rev-list --bisect-all, the commits that halve what is left come first
  const between = async (worst, goods) => { const list = git(root, 'rev-list', '--bisect-all', worst, ...goods.map(one => '^' + one)); return list.ok ? list.value.split('\n').filter(Boolean).map(row => row.split(' ')[0]) : usage(list.error.reason); };
  const log = [], result = await halved({ good: named[0], bad: named[1], between, test, tell: (commit, verdict) => { const row = { commit: commit.slice(0, 9), ...verdict }; log.push(row); progress?.(row); } });
  return { ...result, ...result.found && { title: git(root, 'log', '-1', '--format=%h %s', result.found).value }, check: check.join(' '), view, log };
}
