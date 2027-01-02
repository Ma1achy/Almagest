import { failed, succeeded, type Result } from '../../core/result';
import { SHEETS, type Panel, type Sheet } from '../../engine/render/matter/panels.dev';
import { draw } from '../../engine/render/matter/sheet.dev';
import { SLANT_VIEWS, slantDraw, type SlantView } from '../../engine/render/matter/slant.dev';
import { WHOLE_UNIVERSE } from '../../universe/address/place-key';

interface PanelWork {
  readonly shader: string;
  readonly workgroups: readonly [number, number, number];
  readonly tableU32: number[];
  readonly givenF32: number[];
  readonly hashesPerPixelOffset?: number;
  readonly outputFloats: number;
}

interface SheetJob extends PanelWork {
  readonly title: string;
  readonly across: number;
  readonly panelPx: number;
  readonly panels: readonly Panel[];
}

interface SlantJob extends PanelWork {
  readonly view: string;
  readonly label: string;
  readonly widthPx: number;
  readonly heightPx: number;
}

export function slantJob(name: string, view: SlantView, widthPx = 960, heightPx = 600, countHashes = false): Result<SlantJob, never> {
  const job = slantDraw(view, widthPx, heightPx, countHashes);
  return succeeded({
    ...(countHashes && { hashesPerPixelOffset: 3 * widthPx * heightPx }),
    view: name, label: view.label, widthPx, heightPx, shader: job.code, workgroups: [job.groupsX, job.groupsY, 1],
    tableU32: Array.from(job.table), givenF32: Array.from(job.given), outputFloats: job.size,
  });
}

export function slantAsked(name = 'beach-pebbles-dry', countHashes = false): Result<SlantJob, { readonly kind: 'usage'; readonly say: string }> {
  if (!Object.hasOwn(SLANT_VIEWS, name)) return failed({ kind: 'usage', say: 'Choose a slanted view from ' + Object.keys(SLANT_VIEWS).join(', ') });
  return slantJob(name, SLANT_VIEWS[name]!, 960, 600, countHashes);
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

async function catalogueAt(ask: import('../plug/contract').VerbAsk, address: string) {
  const face = await ask.take('substances');
  if (!face.ok) return face;
  const base = await face.value.of({ address: WHOLE_UNIVERSE, moment: ask.moment });
  if (!base.ok) return base;
  return base.value.withEdits ? await base.value.withEdits({ address, moment: ask.moment })
    : await face.value.of({ address, moment: ask.moment });
}

export async function slantAt(ask: import('../plug/contract').VerbAsk) {
  const name = ask.args[1] ?? 'beach-pebbles-dry';
  const countHashes = !!ask.flags.why;
  if (!ask.address || !Object.hasOwn(SLANT_VIEWS, name)) return slantAsked(name, countHashes);
  const catalogue = await catalogueAt(ask, ask.address);
  if (!catalogue.ok) return catalogue;
  const { arrange } = catalogue.value;
  const view = SLANT_VIEWS[name]!;
  return slantJob(name, arrange ? { ...view, row: arrange(view.row) } : view, 960, 600, countHashes);
}

export async function sheetAt(ask: import('../plug/contract').VerbAsk) {
  const name = ask.args[1] ?? 'all';
  const countHashes = !!ask.flags.why;
  if (!ask.address || !Object.hasOwn(SHEETS, name)) return sheetAsked(name, countHashes);
  const catalogue = await catalogueAt(ask, ask.address);
  if (!catalogue.ok) return catalogue;
  const { arrange } = catalogue.value;
  const sheet = SHEETS[name]!;
  return sheetJob(arrange ? { ...sheet, panels: sheet.panels.map(panel => ({ ...panel, row: arrange(panel.row) })) } : sheet, countHashes);
}
