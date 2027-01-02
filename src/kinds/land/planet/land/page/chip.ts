import { failed, type Result } from '../../../../../core/result';
import { sheetHolds, sheetLaw, type SheetAsk } from '../../../../../engine/render/ground/sheet';
import { chipNow, type ChipFault, type ChipMade } from '../../../../../engine/run/jobs/chip';
import type { Plan } from '../../../../../engine/run/jobs/queue';
import { siteOf } from '../../../../../makers/land/planet-sites/site-place';
import type { PageJob } from './work';

interface SheetJob extends SheetAsk { readonly law: string }

// source: the existing ground sheet plan, until the program has a timestamp
const ESTIMATE_MS = 2;
export const chipSheets = { id: 'ground on the chip',
  jobs: { sheet: { estimateMs: ESTIMATE_MS, openingMs: ({ law }: SheetJob) => chipNow()?.estimateMs(law) ?? ESTIMATE_MS } },
  async run(_job: string, { law, ...ask }: SheetJob, errorPx = 0): Promise<Result<ChipMade, ChipFault>> {
    const chip = chipNow();
    return chip ? chip.make(law, ask, errorPx) : failed<ChipFault>({ kind: 'chip', why: 'No chip is connected' });
  } } satisfies Omit<Plan, 'run'> & { run(job: string, data: SheetJob, errorPx?: number): Promise<object> };

function lawFor({ made, edits, skins }: PageJob['land']) {
  const site = !edits?.length && !skins?.length ? siteOf(made)?.site : undefined, law = site && sheetLaw(site);
  return site && law ? { law, site } : undefined;
}

export function openChipSheet(land: PageJob['land']) {
  const program = lawFor(land);
  if (program) chipNow()?.open(program.law);
}

export function chipSheetOf({ land, relief, radiusM, face, level, i, j }: PageJob): SheetJob | undefined {
  const program = relief && lawFor(land);
  return program && chipNow()?.has(program.law) && sheetHolds(radiusM, { face, level, i, j }) ?
    { ...program, radiusM, face, level, i, j } : undefined;
}
