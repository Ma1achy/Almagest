import { failed, succeeded, type Result } from '../../../../../core/result';
import { sheetHolds, sheetLaw, type SheetAsk } from '../../../../../engine/render/ground/sheet';
import { chipNow, type ChipFault } from '../../../../../engine/run/jobs/chip';
import type { Plan } from '../../../../../engine/run/jobs/queue';
import { siteOf } from '../../../../../makers/land/planet-sites/site-place';
import type { PageJob } from './work';

export interface ChipSheet { readonly texels: ArrayBuffer }
interface SheetJob extends SheetAsk { readonly law: string }

export const chipSheets = { id: 'ground on the chip', jobs: { sheet: { estimateMs: 2 } },
  async run(_job: string, { law, ...ask }: SheetJob, errorPx = 0): Promise<Result<ChipSheet, ChipFault>> {
    const chip = chipNow(), made = chip ? await chip.make(law, ask, errorPx) : failed<ChipFault>({ kind: 'chip', why: 'No chip is connected' });
    return made.ok ? succeeded({ texels: made.value }) : made;
  } } satisfies Omit<Plan, 'run'> & { run(job: string, data: SheetJob, errorPx?: number): Promise<object> };

export function chipSheetOf({ land: { made, edits, skins }, relief, radiusM, face, level, i, j }: PageJob): SheetJob | undefined {
  const site = relief && !edits?.length && !skins?.length ? siteOf(made)?.site : undefined, law = site && sheetLaw(site);
  return law && sheetHolds(radiusM, { face, level, i, j }) && chipNow()?.has(law) ? { law, site, radiusM, face, level, i, j } : undefined;
}
