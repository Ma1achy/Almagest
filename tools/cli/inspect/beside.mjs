import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { pictures } from './compare.mjs';
import { sheet } from './evidence.mjs';
import { shotPlan } from '../../measure/proof/guarded-look.mjs';
import { revision, runCommand, withRevision } from '../../measure/proof/revision.mjs';

const instruction = 'node tools/cli/inspect/beside.mjs VIEW --old OLD.png --new NEW.png --out sheet.html';
const check = (kind, reason, next = instruction) => ({ ok: false, error: { kind, reason, next } });
const json = file => JSON.parse(readFileSync(file, 'utf8'));

function saved(input) {
  if (/\.png$/i.test(input)) {
    const metadata = `${input}.json`;
    const read = existsSync(metadata) ? json(metadata) : {};
    const data = read.data ?? read;
    return { stamp: data.stamp ?? data.capture, laws: data.laws, file: input };
  }
  const read = json(input), data = read.data ?? read;
  const file = data.file ?? data.out ?? read.pictures?.[0]?.file;
  return { file: typeof file === 'string' ? resolve(dirname(input), file) : undefined, stamp: data.stamp ?? data.capture, laws: data.laws };
}

function captions(panels, report) {
  return panels.map(({ file }, i) => {
    const label = i === 0 ? 'OLD' : 'NEW', side = i === 0 ? 'old' : 'new';
    const unit = report.units.mean;
    const summary = { 'Mean': report.mean[side].toPrecision(5) };
    const units = { 'Mean': unit };
    for (const row of report.scales) {
      const contrast = `Contrast at ${row.sizePx} px`, edges = `Edges at ${row.sizePx} px`;
      summary[contrast] = row.contrast[side].toPrecision(5);
      units[contrast] = report.units.contrast;
      if (row.edges) { summary[edges] = row.edges[side].toPrecision(5); units[edges] = report.units.edges; }
    }
    const first = report.firstLaw;
    const note = first.state === 'different' ? `First differing reading: ${(i === 0 ? first.old : first.new)?.law ?? 'absent'}.`
      : first.state === 'same' ? 'The recorded law readings agree.' : 'First differing law is unavailable.';
    return { pictures: [{ file, legend: label }], summary, units, findings: [{ text: note }] };
  });
}

async function panel(input, root, asked, file) {
  if (/\.(png|json)$/i.test(input)) {
    const from = saved(input);
    return from.file ? { ok: true, value: from } : check('picture-file-missing', `The record ${input} has no picture path.`);
  }
  if (!asked.plan) return check('missing-shot', 'Give --shot FILE for a revision. It specifies the seed, address, seconds and camera commands.');
  const ref = revision(root, input);
  if (!ref.ok) return ref;
  const child = fileURLToPath(new URL('../../measure/proof/guarded-look.mjs', import.meta.url));
  const read = await withRevision(root, ref.value, tree => {
    const told = runCommand(tree, process.execPath, [child], { input: JSON.stringify({ ...asked, file }) });
    if (told.status === 86) return check('graphics-stopped', 'The graphics guard stopped capture. Check its stop marker before retrying.');
    if (!told.stdout.trim()) return check('capture-failed', told.error?.message ?? told.stderr.trim());
    return JSON.parse(told.stdout);
  });
  return read.ok ? read.value : read;
}

export async function besideFiles({ view, old, fresh, out, plan, device = 'soft', size = '320x240', root = process.cwd() }) {
  if (!/\.html$/i.test(out) || [old, fresh].some(input => resolve(input) === resolve(out))) return check('sheet-path', 'Give a separate HTML path with --out.');
  const folder = mkdtempSync(join(root, '.beside-'));
  try {
    const asked = { view, device, size, plan };
    const first = await panel(old, root, asked, join(folder, 'old.png'));
    if (!first.ok) return first;
    const second = await panel(fresh, root, asked, join(folder, 'new.png'));
    if (!second.ok) return second;
    const panels = [first.value, second.value];
    if (panels.some(({ stamp }) => stamp?.view && stamp.view !== view)) return check('different-view', 'Use the view named in both picture records.');
    const compared = await pictures(async ({ read, load }) => {
      const { comparePanels } = await load('/src/ui/inspect/beside.dev.ts');
      const data = panels.map(({ file, stamp, laws }) => ({ picture: read(file), stamp, laws }));
      return comparePanels(...data);
    });
    if (!compared.ok) return compared;
    const made = sheet(captions(panels, compared.value), out);
    const traceFaults = panels.flatMap(({ traceFault }) => traceFault ? [traceFault] : []);
    return { ok: true, value: { ...compared.value, ...made, view, traceFaults } };
  } catch (error) { return check('picture-comparison-failed', String(error)); }
  finally { rmSync(folder, { recursive: true, force: true }); }
}

async function main() {
  const { values, positionals } = parseArgs({ allowPositionals: true, options: {
    old: { type: 'string' }, new: { type: 'string' }, out: { type: 'string' }, shot: { type: 'string' }, on: { type: 'string' }, size: { type: 'string' },
  } });
  if (positionals.length !== 1 || !values.old || !values.new) return check('usage', 'Give a view and two sources.');
  if (values.on && !['soft', 'chip'].includes(values.on)) return check('device', 'Use the guarded soft or chip renderer for a revision.');
  const plan = values.shot ? shotPlan(json(values.shot)) : undefined;
  if (plan && !plan.ok) return plan;
  return besideFiles({ view: positionals[0], old: values.old, fresh: values.new, out: values.out ?? 'beside.html', plan: plan?.value, device: values.on, size: values.size });
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  let result;
  try { result = await main(); }
  catch (error) { result = check('picture-comparison-failed', String(error)); }
  process.stdout.write(JSON.stringify(result) + '\n');
  if (!result.ok) process.exitCode = 1;
}
