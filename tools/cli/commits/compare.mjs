import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { usage } from '../../../src/ui/verbs.mjs';
import { sheet } from '../inspect/evidence.mjs';
import { git, visited } from './tree.mjs';

const plain = says => says.replace(/[-+]?\d[\d.e+-]*/g, '#');
export function firstDifference(before, after) {
  const names = [...new Set([...before, ...after].map(({ step }) => step))];
  for (const step of names) {
    const a = before.find(one => one.step === step), b = after.find(one => one.step === step);
    if (a?.is !== b?.is || plain(a?.says ?? '') !== plain(b?.says ?? '')) return { step, before: a ?? null, after: b ?? null };
  }
  return null;
}

export function lateDifference(before = [], after = []) {
  const counts = rows => Object.fromEntries(rows.filter(row => row.of === 'late' || row.of === 'too coarse').map(row => [row.says.replace(/^\d+ (of )?/, '').split(':')[0].split(' are ')[0], row.value]));
  const a = counts(before), b = counts(after);
  return Object.fromEntries([...new Set([...Object.keys(a), ...Object.keys(b)])].filter(key => a[key] !== b[key]).map(key => [key, { before: a[key] ?? 0, after: b[key] ?? 0 }]));
}

const failsOf = said => (said.doctor?.value?.checks ?? []).filter(line => line.state === 'fails').map(({ of, says }) => `${of}: ${says}`);

export async function compareCommits(root, { args: [before, after, ...view], flags }) {
  const size = flags.size ?? '320x200', [wide, high] = size.split('x').map(Number), at = flags.pixel ? flags.pixel.split(',').map(Number) : [wide >> 1, high >> 1];
  const on = flags.on ?? 'soft', folder = flags.out ?? 'compare-commits';
  if (on === 'chip' || on === 'screen') usage('Two commits are compared off the chip: --on soft or --on twin');
  mkdirSync(folder, { recursive: true });
  const visits = [];
  for (const [i, ref] of [before, after].entries()) {
    const read = await visited(root, ref, { view: view.join(' '), on, size, seed: flags.seed, within: Number(flags.within ?? 120), at, picture: join(root, folder, `${i ? 'after' : 'before'}.png`) }, flags.tools);
    if (!read.ok) usage(`${ref}: ${read.error.reason ?? read.error.kind}`);
    visits.push({ ref, title: git(root, 'log', '-1', '--format=%s', read.value.commit).value, ...read.value });
  }
  const [a, b] = visits, steps = [a, b].map(({ said }) => said.why?.value?.steps), known = steps.every(Boolean);
  const first = known ? firstDifference(...steps) : undefined, fails = [a, b].map(({ said }) => failsOf(said));
  const times = Object.fromEntries(['openMs', ...['go', 'look']].map(key => [key, [a, b].map(one => key === 'openMs' ? one.openMs : one.said[key]?.ms ?? null)]));
  const pictures = visits.flatMap(({ said }, i) => said.look?.value?.file ? [{ file: said.look.value.file, legend: i ? 'NEW' : 'OLD' }] : []);
  writeFileSync(join(folder, 'visits.json'), JSON.stringify(visits, null, 1));
  if (pictures.length) sheet(visits.map(({ title, said }, i) => ({ pictures: [pictures[i]].filter(Boolean), summary: { why: said.why?.value?.says ?? said.why?.fault }, findings: [{ text: title }] })), join(folder, 'sheet.html'));
  return { pixel: at, commits: visits.map(({ commit, title }) => ({ commit, title })), says: !known ? `Not known which step differs: ${[a, b].map(({ said }) => said.why?.fault).filter(Boolean).join('; ')}. Give --tools COMMIT to bring these tools into both`
    : first ? `The first step that differs is "${first.step}". Before: ${first.before?.says ?? 'not reached'}. After: ${first.after?.says ?? 'not reached'}` : 'No step of this pixel differs',
  firstStep: first ?? null, fails: { before: fails[0].filter(text => !fails[1].includes(text)), after: fails[1].filter(text => !fails[0].includes(text)) },
  late: lateDifference(a.said.doctor?.value?.checks, b.said.doctor?.value?.checks), times, saved: join(folder, 'visits.json'), pictures };
}
