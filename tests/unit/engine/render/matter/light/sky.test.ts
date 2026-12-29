import { expect, it } from 'vitest';
import { SHEETS } from '../../../../../../src/engine/render/matter/panels.dev';
import { draw } from '../../../../../../src/engine/render/matter/sheet.dev';
import { able, runNative } from '../../../../helpers/native';

it.runIf(able)('keeps features visible on the evenly lit reference sheet after display quantisation', () => {
  const { panels, px } = SHEETS.sky!;
  const names = ['marble', 'brushed aluminium', 'dune sand', 'old snow'];
  const job = draw(names.map(name => panels.find(panel => panel.label === name)!), px);
  const area = px * px;
  const shader = job.code.replace('id: vec3u) {', `lane: vec3u) {
    let id = vec3u(lane.x % ${px}u, lane.x / ${px}u % ${px}u, lane.x / ${area}u);`);
  const pixels = runNative(shader, [job.table, job.given, new Float32Array(job.size)], area * names.length);
  for (const [i, name] of names.entries()) {
    const green = Array.from({ length: area }, (_, j) => Math.round(pixels[3 * (area * i + j) + 1]! * 255)).sort((a, b) => a - b);
    // source: at least a display level either side of the mean after rounding, excluding isolated glints
    expect(green[area * .99]! - green[area * .01]!, name).toBeGreaterThan(2);
  }
});
