import { writeFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { able, runNative } from '../../../helpers/native';
import { SLANT_VIEWS, slantDraw } from '../../../../../src/engine/render/matter/slant.dev';
import { SHEETS } from '../../../../../src/engine/render/matter/panels.dev';
import { draw } from '../../../../../src/engine/render/matter/sheet.dev';
import { slantAsked, slantJob } from '../../../../../src/session/substances/sheet.dev';
import substances from '../../../../../src/session/substances/plug';
import { facesFor } from '../../../../../src/session/plug/faces';
import { commonIn } from '../../../../../src/universe/common';
import { valueOf } from '../../../names/value';

function renderSlant(name: string, widthPx: number, heightPx: number, counted: boolean) {
  const job = valueOf(slantJob(name, SLANT_VIEWS[name]!, widthPx, heightPx, counted));
  const code = job.shader.replace('id: vec3u) {', `linear: vec3u) {
    let id = vec3u(linear.x % ${widthPx}u, linear.x / ${widthPx}u, 0u);`);
  const count = widthPx * heightPx;
  const out = runNative(code, [Uint32Array.from(job.tableU32), Float32Array.from(job.givenF32), new Float32Array(job.outputFloats)], count);
  return { rgb: out.slice(0, 3 * count), work: out.slice(3 * count), label: job.label };
}

it.runIf(able)('answers stuff slant through the bare verb and counts hashes without altering pixels', async () => {
  const seed = 1, how = commonIn({}), take = facesFor([substances], { seed, how })(substances);
  const answer = await substances.verbs[0]!.answer({ args: ['slant', 'granite-face'], flags: {}, seed, how, address: null, moment: 0n, take });
  expect(valueOf(answer)).toMatchObject({ view: 'granite-face', widthPx: 960, heightPx: 600 });
  expect(slantAsked('unknown-view')).toMatchObject({ ok: false, error: { kind: 'usage' } });

  // source: since 4ba477855 a stone narrower than its pixel is not looked for; at 32 pixels across, those at the foot of the picture are wider
  const plain = renderSlant('beach-pebbles-dry', 32, 20, false);
  const counted = renderSlant('beach-pebbles-dry', 32, 20, true);
  expect(plain.rgb.every(Number.isFinite)).toBe(true);
  expect(counted.rgb).toEqual(plain.rgb);
  expect(counted.work).toHaveLength(640);
  expect(counted.work[19 * 32 + 16]).toBeGreaterThan(0);
});

it.runIf(able)('keeps seabed sand wave ripples at 1 m dry and wet and restores porphyry groundmass contrast', () => {
  const px = 128;
  const sandPanels = SHEETS.details!.panels.filter(p => p.label === 'seabed sand 1' || p.label === 'seabed sand 1 wet');
  const porphyry = SHEETS.all!.panels.find(p => p.label === 'porphyry')!;
  const wetFar = SHEETS.details!.panels.find(p => p.label === 'shingle 60 wet')!;
  const panels = [...sandPanels, porphyry, wetFar];
  const job = draw(panels, px);
  const code = job.code.replace('id: vec3u) {', `linear: vec3u) {
    let id = vec3u(linear.x % ${px}u, linear.x / ${px}u % ${px}u, linear.x / ${px * px}u);`);
  const count = px * px * panels.length;
  const out = runNative(code, [job.table, job.given, new Float32Array(job.size)], count);
  const contrast = (panelIndex: number) => {
    let sum = 0;
    const base = panelIndex * 3 * px * px;
    for (let y = 0; y < px; y++) for (let x = 0; x < px - 1; x++) {
      const a = base + 3 * (y * px + x) + 1;
      const b = base + 3 * (y * px + x + 1) + 1;
      sum += Math.abs(out[b]! - out[a]!);
    }
    return sum / (px * (px - 1));
  };
  const stdDev = (panelIndex: number) => {
    const base = panelIndex * 3 * px * px;
    let mean = 0;
    for (let i = 0; i < px * px; i++) mean += out[base + 3 * i + 1]!;
    mean /= px * px;
    let v = 0;
    for (let i = 0; i < px * px; i++) v += (out[base + 3 * i + 1]! - mean) ** 2;
    return Math.sqrt(v / (px * px));
  };
  expect(stdDev(0), `sandDry=${stdDev(0).toFixed(4)} sandWet=${stdDev(1).toFixed(4)} porph=${contrast(2).toFixed(4)} wetFar=${contrast(3).toFixed(4)}`).toBeGreaterThan(0.035);
  expect(stdDev(1)).toBeGreaterThan(0.025);
  expect(contrast(2)).toBeGreaterThan(0.04);
  expect(contrast(3)).toBeLessThan(0.04);
});

const slantOut = process.env.MATTER_SLANT;
if (slantOut) for (const name of (process.env.MATTER_SLANT_VIEWS ?? Object.keys(SLANT_VIEWS).join(',')).split(',')) {
  it.runIf(able)('renders slanted standing-height view ' + name, () => {
    const w = Number(process.env.MATTER_W ?? 960);
    const h = Number(process.env.MATTER_H ?? 600);
    const { rgb, work, label } = renderSlant(name, w, h, true);
    expect(rgb.every(Number.isFinite)).toBe(true);
    const meanHashes = work.reduce((a, b) => a + b, 0) / (w * h);
    writeFileSync(slantOut + name + '.json', JSON.stringify({ name, label, widthPx: w, heightPx: h, meanHashes }));
    writeFileSync(slantOut + name + '.rgb', Uint8Array.from(rgb, x => Math.round(255 * Math.min(Math.max(x, 0), 1))));
  });
}

void slantDraw;
