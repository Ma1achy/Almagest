import { expect, it } from 'vitest';
import { SHEETS } from '../../../../../src/engine/render/matter/panels.dev';
import { draw } from '../../../../../src/engine/render/matter/sheet.dev';
import { able, runNative } from '../../../helpers/native';

it.runIf(able)('renders each material under the same sun at all five widths', () => {
  const { panels, across } = SHEETS.large!;
  const px = 96;
  const job = draw(panels, px);
  const code = job.code.replace('id: vec3u) {', `item: vec3u) {
    let id = vec3u(item.x % ${px}u, item.x / ${px}u % ${px}u, item.x / ${px*px}u);`);
  const picture = runNative(code, [job.table, job.given, new Float32Array(job.size)], job.size / 3);
  expect(picture.every(x => x >= 0 && x <= 1)).toBe(true);
  for (const [i, panel] of panels.entries()) {
    const start = 3 * i * px * px;
    const tile = picture.subarray(start, start + 3 * px * px);
    expect(tile.some(x => x > 0), panel.label).toBe(true);
    if (i % across === 0) {
      const far = picture.subarray(start + 3 * (across - 1) * px * px, start + 3 * across * px * px);
      expect(tile.some((x, k) => Math.abs(x - far[k]!) > .01), panel.label).toBe(true);
    }
  }
});
