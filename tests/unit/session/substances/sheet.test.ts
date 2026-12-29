import { able, runNative } from '../../helpers/native';
import { substance } from '../../../../src/core/physics/matter/substances';
import { expect, it } from 'vitest';
import { WgslReflect } from 'wgsl_reflect/wgsl_reflect.module.js';
import { SHEETS } from '../../../../src/engine/render/matter/panels.dev';
import { draw } from '../../../../src/engine/render/matter/sheet.dev';
import { KINDS } from '../../../../src/engine/simulate/matter/kinds';
import { commonIn } from '../../../../src/universe/common';
import { facesFor } from '../../../../src/session/plug/faces';
import substances from '../../../../src/session/substances/plug';
import { sheetAsked } from '../../../../src/session/substances/sheet.dev';
import { sure } from '../../engine/sound/ask';

it('keeps all 43 recipes at the reference sizes and sends the live shader through the bare verb', async () => {
  const all = [...SHEETS.side!.panels, ...SHEETS.more!.panels];
  expect(all).toHaveLength(43);
  expect(all.map(p => p.label)).toEqual(Object.keys(KINDS));
  for (const view of ['all', 'sky', 'near', 'far', 'soaked', 'frozen', 'dusty', 'worn']) {
    expect(SHEETS[view]!.panels.map(p => p.row)).toEqual(all.map(p => p.row));
  }
  expect(SHEETS.all!.panels).toEqual(all);
  const job = draw(all, SHEETS.all!.px);
  const seed = 1, how = commonIn({}), take = facesFor([substances], { seed, how })(substances);
  const answer = await substances.verbs[0]!.answer({ args: ['sheet'], flags: {}, seed, how, address: null, moment: 0n, take });
  expect(sure<unknown>(answer)).toMatchObject({ shader: job.code, givenF32: Array.from(job.given), workgroups: [40, 40, 43] });
  expect(new WgslReflect(job.code).entry.compute[0]!.name).toBe('main');
  expect(sheetAsked('constructor')).toMatchObject({ ok: false, error: { kind: 'usage' } });
});

it('shows the same clear slab on shingle at each optical depth', () => {
  const { panels } = sure(sheetAsked('depth'));
  expect(panels.map(p => p.row.thickM)).toEqual([.05, .6, 2, 10]);
  for (const panel of panels) {
    expect(panel.row.sub[0]).toBe(KINDS.ice().sub[0]);
    expect(panel.row).toEqual({ ...panels[0]!.row, thickM: panel.row.thickM });
  }
});

it('resolves the bubbles separately in each ice family', () => {
  const crystal = substance('bubble-free ice');
  for (const make of [KINDS.ice, KINDS['blue ice']]) {
    expect(make().sub.slice(0, 2)).toEqual([crystal, substance('bubbly ice')]);
  }
});

it.runIf(able)('shows the water returning light through the ice instead of the reference gravel', () => {
  const over = (waterReturn: readonly [number, number, number]) => {
    const job = draw([{ ...SHEETS.depth!.panels[1]!, waterReturn }], 1);
    return runNative(job.code, [job.table, job.given, new Float32Array(job.size)], 1);
  };
  const dark = over([0, 0, 0]), blue = over([0, 0, .1]);
  expect(blue[0]).toBe(dark[0]);
  expect(blue[2]).toBeGreaterThan(dark[2]!);
});
