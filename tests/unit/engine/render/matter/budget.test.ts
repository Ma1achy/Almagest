import { expect, it } from 'vitest';
import { able, runNative } from '../../../helpers/native';
import { draw } from '../../../../../src/engine/render/matter/sheet.dev';
import { SHEETS } from '../../../../../src/engine/render/matter/panels.dev';

it.runIf(able)('uses the area response without searching hidden stones or their mineral sections', () => {
  const px = 8;
  const panels = [.03, 1, 8, 60].map(widthM => ({ ...SHEETS.sun!.panels[0]!, widthM }));
  const job = draw(panels, px);
  const code = job.code.replace('fn spacedCells', 'var<private> searches: u32; fn spacedCells')
    .replace(/(fn (?:spacedCells|cells3)\([^{]+\{)/g, '$1 searches++;')
    .replace('id: vec3u) {', 'lane: vec3u) { let id = vec3u(lane.x % 8u, lane.x / 8u % 8u, lane.x / 64u);')
    .replace('  let s = matter_skin(m);', '  let foreground = searches; let s = matter_skin(m);')
    .replace('out[o] = c.x;', 'out[o] = f32(foreground);');
  const result = runNative(code, [job.table, job.given, new Float32Array(job.size)], job.size / 3);
  const count = result.filter((_,i) => i % 3 === 0);
  expect(Math.max(...count.slice(0, 64))).toBeGreaterThan(0);
  expect(Math.max(...count.slice(64)), 'Integrate subpixel grades before visiting neighbouring cells.').toBe(0);
});

it.runIf(able)('skips subpixel finish and wood ring lattice work at far footprints', () => {
  const px = 8;
  const finishes = SHEETS.finishes!.panels;
  const farFinishes = ['oak bark, 1 m', 'fur ground, 1 m', 'glass cloth, 1 m']
    .map(label => ({ ...finishes.find(p => p.label === label)!, widthM: 10 }));
  const farWood = { ...SHEETS.all!.panels.find(p => p.label === 'planks')!, widthM: 60 };
  const job = draw([...farFinishes, farWood], px, true);
  const code = job.code.replace('id: vec3u) {', 'lane: vec3u) { let id = vec3u(lane.x % 8u, lane.x / 8u % 8u, lane.x / 64u);');
  const result = runNative(code, [job.table, job.given, new Float32Array(job.size)], px * px * job.panels.length);
  const hashes = result.subarray(3 * px * px * job.panels.length);
  for (let i = 0; i < 3; i++) {
    const mean = hashes.subarray(i * 64, (i + 1) * 64).reduce((a, b) => a + b) / 64;
    expect(mean, farFinishes[i]!.label).toBeLessThan(8);
  }
  const woodMean = hashes.subarray(192, 256).reduce((a, b) => a + b) / 64;
  expect(woodMean, 'planks at 60 m').toBeLessThan(120);
});
