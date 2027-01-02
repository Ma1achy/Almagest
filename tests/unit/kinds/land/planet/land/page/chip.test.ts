import { expect, it, vi } from 'vitest';
import { texelM } from '../../../../../../../src/core/math/geometry/cube';
import { succeeded } from '../../../../../../../src/core/result';
import * as chipJobs from '../../../../../../../src/engine/run/jobs/chip';
import { sheetLaw } from '../../../../../../../src/engine/render/ground/sheet';
import type { Jobs } from '../../../../../../../src/engine/run/jobs/queue';
import { chipSheetOf, chipSheets } from '../../../../../../../src/kinds/land/planet/land/page/chip';
import { pageMaker } from '../../../../../../../src/kinds/land/planet/land/page/maker';
import type { PageJob } from '../../../../../../../src/kinds/land/planet/land/page/work';
import { PLACE } from '../../../../../../../src/makers/land/terrain/landforms/scene';
import { tileForDirection } from '../../../../../../../src/universe/address/tile-spot';

it('asks for a supported ground program when choosing the world before asking for a relief page', async () => {
  const messages: unknown[] = [];
  const port = { postMessage: (message: unknown) => { messages.push(message); }, onmessage: (_event: MessageEvent) => {} };
  const site = 'kind-terraces-white', radiusM = 6371e3, law = sheetLaw(site);
  expect(law).toBeDefined();
  const land: PageJob['land'] = { seed: 1, gravity: 9.8, oldestGyr: 1, made: { site, radiusM, gravity: 9.8 } } as PageJob['land'];
  const tile = tileForDirection(PLACE, radiusM, texelM(radiusM, 12));
  const job: PageJob = { land, radiusM, ...tile, relief: true };
  const request = vi.fn(async () => {
    expect(messages).toEqual([{ open: law }]);
    return { coarse: false, pages: [] };
  });
  const chip = vi.spyOn(chipJobs, 'chipNow').mockReturnValue(new chipJobs.Chip(port as unknown as MessagePort));
  try {
    expect(chipSheetOf(job)).toBeUndefined();
    expect(messages).toEqual([]);
    const maker = pageMaker(undefined, { request } as unknown as Jobs);
    await maker.first!({ land, radiusM }, 'chosen', () => 0);
    expect(chipSheetOf(job)).toBeUndefined();
    port.onmessage(new MessageEvent('message', { data: { opened: law } }));
    const ready = chipSheetOf(job)!;
    expect(ready).toEqual({ law, site, radiusM, ...tile });
    expect(messages).toEqual([{ open: law }]);
    expect(chipSheets.jobs.sheet.openingMs(ready)).toBe(chipSheets.jobs.sheet.estimateMs);
    const made = chipSheets.run('sheet', ready), result = succeeded({ texels: new ArrayBuffer(0), chipMs: 1.25 });
    port.onmessage(new MessageEvent('message', { data: { id: 1, reply: result } }));
    expect(await made).toEqual(result);
    expect(chipSheets.jobs.sheet.openingMs(ready)).toBe(1.25);
  } finally {
    chip.mockRestore();
  }
});
