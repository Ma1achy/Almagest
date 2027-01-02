import { expect, it } from 'vitest';
import { keepingDevice } from '../../../../tools/cli/twin/device.mjs';
import { bareTwin } from '../../../../tools/cli/twin/page.mjs';
import { settings } from '../../../../tools/cli/session/driver.mjs';
import { parse } from '../../../../src/ui/verbs.mjs';

it('draws view and overlay changes at the held eye and date', async () => {
  const graphics = keepingDevice('drawn nowhere');
  // source: app/destination.ts, a visit without a seed flies home to Earth, and this one begins out in its galaxy
  const page = await bareTwin({ seed: '1', size: '64x48', view: 'light-picture/exact' }, settings.define, graphics);
  const ask = (...words) => page.run(parse(words));
  try {
    await ask('stop');
    const before = globalThis.almagestPlace();
    expect(before.settings.view).toBe('light-picture/exact');
    for (const name of ['direct-light', 'normals', 'material']) {
      const frame = globalThis.almagestPlace().pictureFrame;
      const shown = await ask('view', name, '--within', '10');
      expect(shown.after).toBe(name);
      expect(shown.late).toBeUndefined();
      expect(globalThis.almagestPlace().pictureFrame).toBeGreaterThan(frame);
      graphics.draws.length = 0;
      expect((await ask('look')).held).toBe(true);
      if (name !== 'material') expect(graphics.draws.some(draw => draw.pass === 'Look paint')).toBe(true);
    }
    expect((await ask('state')).debug.fields.list.some(field => field.id === 'ground.matter')).toBe(true);
    const frame = globalThis.almagestPlace().pictureFrame;
    expect((await ask('overlay', 'axes', '--within', '10')).stillLate).toBeUndefined();
    const after = globalThis.almagestPlace();
    expect(after.pictureFrame).toBeGreaterThan(frame);
    expect(after).toMatchObject({ moment: before.moment, address: before.address, cell: before.cell, rows: before.rows });
    expect((await ask('look')).held).toBe(true);
  } finally { await page.close(); }
});
