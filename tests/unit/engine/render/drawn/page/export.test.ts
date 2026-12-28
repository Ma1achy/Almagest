import { valueOf } from '../../../../names/value';
import { readFileSync } from 'node:fs';
import { firstDots } from '../../../../../../src/engine/render/drawn/lines/dots';
import { describe, expect, it } from 'vitest';
import { drawnScene } from '../../../../../../src/engine/render/drawn/placement/anchors';
import { drawnSvg, gifFile, type SvgJob } from '../../../../../../src/engine/render/drawn/page/export';
import { encodeGif, encodeIndexed, type GifSpec } from '../../../../../../src/engine/render/drawn/lines/page/gif';
import { buildSvg, type ExportLayer } from '../../../../../../src/engine/render/drawn/lines/page/svg';
import { halfToFloat } from '../../../../../../src/engine/render/drawn/records';
import { defaultParams, generateProceduralSplats } from '../../../../../../src/makers/cosmos/galaxy/presets/procedural/index';
import { defaultCamera } from '../../../../../../src/engine/render/camera/flight/state';

const hash = (b: ArrayLike<number>) => { let h = 2166136261; for (let i = 0; i < b.length; i++) h = Math.imul(h ^ b[i]!, 16777619) >>> 0; return h; }, read = (n: string) => JSON.parse(readFileSync(new URL(`../../../../../../public/drawn/${n}.json`, import.meta.url), 'utf8'));
const frames = [0, 1, 2].map(f => Uint8ClampedArray.from({ length: 4 * 60 * 40 }, (_, i) => (i * 7 + f * 31 + (i >> 5)) % 256)), spec: Omit<GifSpec, 'mode'> = { width: 60, height: 40, paper: [230, 222, 206], ink: [29, 27, 25], delayCs: 8 };

describe('the first engine\'s makers', () => {
  it('give the old bytes of a GIF', () => { expect(hash(encodeGif(frames, { ...spec, mode: 'ramp' }))).toBe(1071942410); expect(hash(encodeGif(frames, { ...spec, mode: 'cube' }))).toBe(1446185126); });
  it('give the old text of an SVG, but for the engine\'s name', () => {
    const segs = Float32Array.from([100, 90, 100, 110, 200, 92, 200, 108, 0, .1, 0, 1, 200, 92, 200, 108, 300, 95, 300, 105, .1, .2, 0, 1]), segsU = new Uint32Array(segs.buffer), inst = (x: number, k: number) => ({ x, y: 2 * x, layer: 0, alpha: 1, m: [k, 0, 0, k] as const }); segsU[10] = 1; segsU[22] = 1;
    const layers: ExportLayer[] = [{ kind: 'ribbons', atlas: 'strokes', gain: 1, segs, segsU, count: 2 }, { kind: 'capsules', gain: 1, caps: Float32Array.from([10, 10, 20, 20, 1, 1, 0, 0, 20, 20, 30, 10, 1, 1, 0, 0]), count: 2, hatch: 2 }, { kind: 'sprites', atlas: 'dots', gain: 1, instances: [inst(100, 8), inst(120, 9)] }, { kind: 'sprites', atlas: 'stars', gain: 1, instances: [inst(150, 20)] }, { kind: 'sprites', atlas: 'cores', gain: 1, instances: [inst(200, 30)] }];
    expect(hash([...buildSvg(layers, { seed: 7, dotSize: [40], strokes: { thick: [10, 20], h: 64 } }).svg.replace(' · Almagest · ', '')].map(c => c.charCodeAt(0)))).toBe(2183882835);
  });
});

describe('a drawing of ours as a file', () => {
  it('writes every mark down in its own group, from the same galaxy', () => {
    const params = defaultParams({ seed: 11 }), dots = read('dots'), sheets = { strokes: read('strokes'), penlines: read('penlines'), dots: firstDots(dots), cores: read('cores'), sketches: read('sketches') }, w = 300, h = 200, light = Float32Array.from({ length: w * h }, (_, i) => .7 * Math.exp(-Math.hypot(i % w - w / 2, Math.floor(i / w) - h / 2) / 40)), scene = drawnScene(generateProceduralSplats(params), 24000, 256, 160, sheets);
    const job = (more: Partial<SvgJob['settings']>): SvgJob => ({ params, camera: { ...defaultCamera(w, h), inclDeg: 30 }, settings: { mode: 'ink', ...more }, w, h, light, sheets, hand: read('hand'), fill: (dots.extent as number[]).map(() => .8), count: [256, 160] }), a = drawnSvg(job({}), scene, sheets.strokes), b = drawnSvg(job({ lines: 'grown' }), scene, sheets.strokes);
    expect(a.svg).toMatch(/^<\?xml/); expect(a.svg).not.toContain('NaN'); expect(a.counts.dots).toBeGreaterThan(300); expect(a.counts.arms).toBeGreaterThan(3); expect(a.counts.dust).toBeGreaterThan(10); expect(a.counts.cores).toBe(1); expect(drawnSvg(job({ sketch: 'whole' }), scene, sheets.strokes).counts.drawings).toBeGreaterThan(a.counts.drawings); expect(b.counts.arms).toBeGreaterThan(0); expect(b.svg).not.toBe(a.svg); expect(drawnSvg(job({}), scene, sheets.strokes).svg).toBe(a.svg);
  });
  it('films the ink on the plate\'s own colour, for the asked time', async () => { const at: number[] = [], f = await gifFile({ settings: { mode: 'chalk' }, width: 60, height: 40, frames: 3, seconds: 1.5, at: async t => { at.push(t); }, ink: async () => frames[at.length - 1]!, encode: encodeIndexed }), b = new Uint8Array(await valueOf(f).arrayBuffer()); expect(at).toEqual([0, 1 / 3, 2 / 3]); expect(String.fromCharCode(...b.subarray(0, 6))).toBe('GIF89a'); const i = b.findIndex((v, k) => v === 0x21 && b[k + 1] === 0xf9); expect(b[i + 4]! + 256 * b[i + 5]!).toBe(50); });
  it('reads half floats', () => { expect([0x3c00, 0x3800, 0xc000, 0].map(halfToFloat)).toEqual([1, .5, -2, 0]); });
});
