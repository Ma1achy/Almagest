import { describe, expect, it } from 'vitest';
import { generateProceduralSplats } from '../../../src/makers/galaxy/procedural';
import { findScenario } from '../../../src/makers/galaxy/presets';
import { haPerMillionLsunR, nebulaGroupRatio, NEBULA_LOG_AGE } from '../../../src/makers/galaxy/spectra';
import { VT_SHELL_ROWS, VtPrimKind } from '../../../src/engine/volume/layout';
import { lightBox, shapeBox, SHELL_ATLAS_WIDTH, shellJob, shellMaps, shellPasses, shellScene, SHELL_SIZES } from '../../../src/kinds/remnant/maps.gpu';
import { shellPx, O3_DOUBLET } from '../../../src/kinds/remnant/shell-view';
import { Shelves } from '../../../src/engine/volume/shelves';
import { ShellKind } from '../../../src/kinds/remnant/population';

describe('remnants of a Milky Way scene', () => {
  const ctx = generateProceduralSplats(findScenario('milky_way')!.params, { obRootDonorSceneRevision: 'remnants' }).structureCtx;
  const pop = ctx.remnants!;
  it('hands the builder the same job every time', () => {
    const again = generateProceduralSplats(findScenario('milky_way')!.params, { obRootDonorSceneRevision: 'remnants' }).structureCtx.remnants!;
    for (const k of Object.values(ShellKind)) { const i = pop.shells.findIndex(s => s.kind === k); expect(new Uint32Array(shellJob(again.shells[i]!, 4730, 0, 256))).toEqual(new Uint32Array(shellJob(pop.shells[i]!, 4730, 0, 256))); }
  });
  it('puts the whole light of the law into the table rows', () => {
    const sc = shellScene([ctx], 100), ha = haPerMillionLsunR(NEBULA_LOG_AGE, 0);
    expect(sc.prims.length).toBe(pop.shells.length); expect(sc.rows.length).toBe(4 * VT_SHELL_ROWS * pop.shells.length);
    pop.shells.slice(0, 50).forEach((s, i) => {
      expect(sc.prims[i]!.kind).toBe(VtPrimKind.SHELL);
      expect(sc.rows[4 * VT_SHELL_ROWS * i + 12]! * ha / Math.max(s.ha, 1)).toBeCloseTo(s.ha > 0 ? 1 : 0, 5);
      expect(sc.rows[4 * VT_SHELL_ROWS * i + 13]! * ha * nebulaGroupRatio().high).toBeCloseTo(s.o3 * O3_DOUBLET, -Math.floor(Math.log10(Math.max(s.o3, 1))) + 4);
    });
  });
});

it('fits its maps into their atlas without overlap, and its passes into their uniform blocks', () => {
  Object.assign(globalThis, { GPUTextureUsage: { TEXTURE_BINDING: 4, COPY_DST: 2, COPY_SRC: 1 } });
  const made: { size: number[]; height: number; gone?: boolean }[] = [], copies: number[][] = [];
  const device = { createTexture: ({ size }: { size: number[] }) => { const t = { size, width: size[0]!, height: size[1]!, destroy() { made.find(x => x === t)!.gone = true; } }; made.push(t); return t; } } as never as GPUDevice;
  const enc = { copyTextureToTexture: (_: unknown, __: unknown, size: number[]) => copies.push(size) } as never as GPUCommandEncoder, maps = new Shelves(device, 'maps', SHELL_ATLAS_WIDTH);
  const slots = SHELL_SIZES.flatMap(({ n, count }) => Array.from({ length: count }, (_, i) => i).flatMap(i => {
    const both = [['shape', shapeBox(n)], ['light', lightBox(n)]] as const, put = both.map(([k, [w, h]]) => ({ ...maps.at(`${k} ${n}`, w, h, i), w, h }));
    const was = maps.texture, tex = maps.fit(enc);
    if (was && tex !== was) expect(copies.at(-1)!.slice(0, 2)).toEqual([was.width, was.height]);
    for (const b of put) expect(b.y + b.h).toBeLessThanOrEqual(tex.height);
    return put;
  }));
  const all = maps.fit(enc);
  expect(all.height).toBeLessThanOrEqual(8192);
  expect(maps.at(`shape ${SHELL_SIZES[0]!.n}`, ...shapeBox(SHELL_SIZES[0]!.n), 0)).toEqual({ x: slots[0]!.x, y: slots[0]!.y });
  slots.forEach((a, i) => {
    expect(a.x + a.w).toBeLessThanOrEqual(all.width); expect(a.y + a.h).toBeLessThanOrEqual(all.height);
    for (const b of slots.slice(0, i)) expect(a.x >= b.x + b.w || b.x >= a.x + a.w || a.y >= b.y + b.h || b.y >= a.y + a.h).toBe(true);
  });
  for (const { n } of SHELL_SIZES) for (const k of Object.values(ShellKind)) { const p = shellPasses(k, n); expect(Math.max(...[...p.shape, ...p.light].map(q => q.block))).toBeLessThan(88); }
});

it('gives maps to the shells of the frame, and lets them in without a jump when there are too many', () => {
  const look = { eye: [0, 0, 0] as [number, number, number], ahead: [0, 0, 1] as [number, number, number], half: 0.4 };
  expect(shellPx(0.1, [0, 0, 5], look, 0.001)).toBeCloseTo(20, 6);
  expect(shellPx(0.1, [0, 0, -5], look, 0.001)).toBe(0);
  expect(shellPx(0.1, [0, 0, -0.05], look, 0.001)).toBeGreaterThan(100);
  let was = 20; for (let a = 0; a < 3; a += 0.01) { const p = shellPx(0.1, [5 * Math.sin(a), 0, 5 * Math.cos(a)], look, 0.001); expect(was - p).toBeLessThan(0.7); was = p; }
  const all = SHELL_SIZES.reduce((s, x) => s + x.count, 0), few = shellMaps([100, 40, 20, 5, 1], () => 0);
  expect([...few.want.values()]).toEqual([512, 256, 128, 64]); expect(few.least).toBe(3);
  const px = Array.from({ length: 2 * all }, (_, i) => 200 / (1 + 0.05 * i)), many = shellMaps(px, () => 0);
  expect(many.want.size).toBe(all); expect(many.least).toBe(px[all]);
});
