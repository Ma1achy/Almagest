import { failed, succeeded, type Result } from '../../core/result';
import { SHEETS, type Panel, type Sheet } from '../../engine/render/matter/panels.dev';
import { draw } from '../../engine/render/matter/sheet.dev';
import { WHOLE_UNIVERSE } from '../../universe/address/place-key';

interface SheetJob {
  readonly title: string;
  readonly across: number;
  readonly panelPx: number;
  readonly panels: readonly Panel[];
  readonly shader: string;
  readonly workgroups: readonly [number, number, number];
  readonly tableU32: number[];
  readonly givenF32: number[];
  readonly hashesPerPixelOffset?: number;
  readonly outputFloats: number;
}

export function sheetJob({ title, across, px, panels }: Sheet, countHashes = false): Result<SheetJob, never> {
  const job = draw(panels, px, countHashes);
  return succeeded({ ...(countHashes && { hashesPerPixelOffset: 3 * px * px * panels.length }), title, across, panelPx: px, panels, shader: job.code, workgroups: [job.groups, job.groups, panels.length],
    tableU32: Array.from(job.table), givenF32: Array.from(job.given), outputFloats: job.size });
}

export function sheetAsked(name = 'all', countHashes = false): Result<SheetJob, { readonly kind: 'usage'; readonly say: string }> {
  if (!Object.hasOwn(SHEETS, name)) return failed({ kind: 'usage', say: 'Choose a sheet from ' + Object.keys(SHEETS).join(', ') });
  return sheetJob(SHEETS[name]!, countHashes);
}

export async function sheetAt(ask: import('../plug/contract').VerbAsk) {
  const name = ask.args[1] ?? 'all';
  const countHashes = !!ask.flags.why;
  if (!ask.address || !Object.hasOwn(SHEETS, name)) return sheetAsked(name, countHashes);
  const face = await ask.take('substances');
  if (!face.ok) return face;
  const base = await face.value.of({ address: WHOLE_UNIVERSE, moment: ask.moment });
  if (!base.ok) return base;
  const catalogue = base.value.withEdits ? await base.value.withEdits({ address: ask.address, moment: ask.moment })
    : await face.value.of({ address: ask.address, moment: ask.moment });
  if (!catalogue.ok) return catalogue;
  const { arrange } = catalogue.value;
  const sheet = SHEETS[name]!;
  return sheetJob(arrange ? { ...sheet, panels: sheet.panels.map(panel => ({ ...panel, row: arrange(panel.row) })) } : sheet, countHashes);
}
