import { it, expect } from 'vitest';
import { SHEETS } from '../../../../../src/engine/render/matter/panels.dev';
import { draw } from '../../../../../src/engine/render/matter/sheet.dev';
import { able, runNative } from '../../../helpers/native';

it.runIf(able)('drains the shoulders of beach stones and casts their shadows beyond one pixel', () => {
  const px = 80;
  const job = draw([0,.5,1].map(wet => ({ ...SHEETS.sun!.panels[0]!, wet, widthM: .12 })), px);
  const shader = job.code.replace('id: vec3u) {', `item: vec3u) {
    let id = vec3u(item.x % ${px}u, item.x / ${px}u % ${px}u, item.x / ${px*px}u);`)
    .replace('let young = mat_young', `
    let ray = normalize(sun - n * dot(n,sun));
    let nearM = materialHeightM(u32(a.x), p + fp * ray, n, fp, cause);
    let young = mat_young`)
    .replace('  let s = matter_skin(m);', '  let topM = heightM; let s = matter_skin(m);')
    .replace('out[o] = c.x; out[o + 1u] = c.y; out[o + 2u] = c.z;',
      'out[o] = m.wet; out[o + 1u] = topM; out[o + 2u] = select(0.0,1.0,visible == 0.0 && nearM <= topM);');
  const data = runNative(shader, [job.table, job.given, new Float32Array(job.size)], job.size / 3);
  const channel = (panel: number, k: number) => data.slice(panel * px * px * 3, (panel+1) * px * px * 3).filter((_,i) => i % 3 === k);
  expect(new Set(channel(0,0))).toEqual(new Set([0]));
  expect(new Set(channel(2,0))).toEqual(new Set([1]));
  const wet = channel(1,0);
  const heights = channel(1,1);
  const high = wet.filter((_,i) => heights[i]! > .01);
  const low = wet.filter((_,i) => heights[i]! < .001);
  const mean = (values: Float32Array) => values.reduce((a,b) => a + b) / values.length;
  expect.soft(mean(low)).toBeGreaterThan(mean(high) + .25);
  expect.soft(mean(channel(1,2))).toBeGreaterThan(.01);
});


it.runIf(able)('leaves bare crests and keeps the mean transmission of salt and silt over the bed', () => {
  const panels = SHEETS.deposition!.panels.filter(p => /^(salt|silt) on shingle 1$/.test(p.label));
  expect(panels).toHaveLength(2);
  // source: 240 across, over nine times the places of 80, where the least open places were some 170 in a few hollows and their mean was chance
  const px = 240;
  const job = draw(panels, px);
  const shader = job.code.replace('id: vec3u) {', `item: vec3u) {
    let id = vec3u(item.x % ${px}u, item.x / ${px}u % ${px}u, item.x / ${px*px}u);`)
    .replace('out[o] = c.x; out[o + 1u] = c.y; out[o + 2u] = c.z;', `
      let scatter = substance_row(m.film).scatter;
      let coarse = mat_at(u32(a.x),p,n,1.0,cause);
      out[o] = exp(-2e-6 * m.film_um * scatter);
      out[o+1u] = exp(-2e-6 * coarse.film_um * scatter);
      out[o+2u] = m.open;
    `);
  const data = runNative(shader, [job.table, job.given, new Float32Array(job.size)], job.size/3);
  for (let i = 0; i < panels.length; i++) {
    const sample = data.slice(i*3*px*px,(i+1)*3*px*px);
    const channel = (k: number) => sample.filter((_,j) => j%3 === k);
    const fine = channel(0), coarse = channel(1), open = channel(2);
    const mean = (v: Float32Array) => v.reduce((a,b) => a+b) / v.length;
    expect.soft(Math.max(...fine)).toBeGreaterThan(.99);
    expect.soft(Math.min(...fine)).toBeLessThan(.5);
    expect.soft(Math.abs(mean(fine)-mean(coarse))).toBeLessThan(.08);
    expect.soft(mean(fine.filter((_,j) => open[j]! > .9))).toBeGreaterThan(mean(fine.filter((_,j) => open[j]! < .5)));
  }
});
