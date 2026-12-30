import { it, expect } from 'vitest';
import { SHEETS } from '../../../../../src/engine/render/matter/panels.dev';
import { draw } from '../../../../../src/engine/render/matter/sheet.dev';
import { able, runNative } from '../../../helpers/native';

it('compares every panel at four exact widths with the same seed and both water states', () => {
  const studies = Object.entries(SHEETS).filter(([name]) => name.startsWith('study'));
  const panels = studies.flatMap(([,sheet]) => sheet.panels);
  const set = new Set(panels.map(panel => panel.row));
  expect(set.size).toBeGreaterThanOrEqual(50);
  for (const row of set) {
    expect(panels.filter(panel => panel.row === row).map(p => [p.widthM,p.wet]))
      .toEqual([.1,1,8,60].flatMap(width => [[width,0],[width,1]]));
  }
  expect(SHEETS.pebbles!.panels).toHaveLength(16);
  expect(SHEETS.deposition!.px).toBeGreaterThanOrEqual(256);
  const deposits = SHEETS.deposition!.panels;
  expect(deposits).toHaveLength(40);
  expect(new Set(deposits.map(p => p.row.film)).size).toBe(5);
});

it.runIf(able)('keeps broad slopes visible after the last facet disappears and drains exposed crests', () => {
  const panels = SHEETS.large!.panels.filter(p => p.widthM === 60);
  const px = 32;
  const job = draw(panels, px);
  const shader = job.code.replace('id: vec3u) {', `item: vec3u) {
    let id = vec3u(item.x % ${px}u, item.x / ${px}u % ${px}u, item.x / ${px*px}u);`)
    .replace('out[o + 2u] = c.z;', 'out[o + 1u] = land.flowMS.x; out[o + 2u] = m.wet;');
  const data = runNative(shader, [job.table, job.given, new Float32Array(job.size)], job.size / 3);
  for (const [i, panel] of panels.entries()) {
    const values = data.slice(i * 3 * px * px,(i+1) * 3 * px * px);
    const transport = values.filter((_,j) => j % 3 === 1);
    expect(new Set(transport).size, 'Carry crests along one reference current across each sheet').toBe(1);
    for (const channel of [0,2]) {
      const sample = values.filter((_,j) => j % 3 === channel);
      expect.soft(Math.max(...sample) - Math.min(...sample), panel.label + ' channel ' + channel).toBeGreaterThan(.1);
    }
  }
});

it('holds each beach specimen fixed from a hand lens to the shore under both suns', () => {
  const low = SHEETS.details!;
  const high = SHEETS.cuts!;
  expect(low?.panels).toHaveLength(120);
  expect(high.panels).toEqual(low.panels.map(panel => ({ ...panel, highSun: true })));
  for (let i = 0; i < low.panels.length; i += 10) {
    const first = low.panels[i]!;
    expect(low.panels.slice(i, i + 10)).toEqual([.03,.1,1,8,60].flatMap(widthM =>
      [0,1].map(wet => ({ ...first, label: expect.any(String), widthM, wet }))));
  }
});
