import { describe, expect, it } from 'vitest';
import { generateProceduralSplats } from '../../src/photometric/procedural';
import { findScenario } from '../../src/photometric/presets';
import { balmerHalpha, blastRadius, blastSpeed, HA_PER_HB, opticalUntil, OPTICAL_KMS, shellLight, shellRadius, shellTime, shockHbeta } from '../../src/photometric/physics/nebular/remnant';
import { haPerMillionLsunR, nebulaGroupRatio, NEBULA_LOG_AGE } from '../../src/photometric/spectra';
import { VT_SHELL_ROWS, VtPrimKind } from '../../src/photometric/volume/layout';
import { lightBox, shapeBox, SHELL_ATLAS_WIDTH, shellJob, shellMaps, shellPasses, shellPx, shellScene, SHELL_SIZES, O3_DOUBLET } from '../../src/photometric/volume/remnant-gpu';
import { Shelves } from '../../src/photometric/volume/shelves';
import { ShellKind } from '../../src/photometric/volume/remnants';

const median = (x: number[]) => [...x].sort((a, b) => a - b)[Math.floor(x.length / 2)]!;

describe('laws of remnants', () => {
  it('forms shells as in Kim & Ostriker, and slows to the optical limit at the ages in the notes', () => {
    for (const [n, t, R, until] of [[0.1, 156, 59, 280], [1, 44, 23, 120], [10, 12, 9, 52]] as const) {
      expect(shellTime(n) / t).toBeCloseTo(1, 1); expect(shellRadius(n) / R).toBeCloseTo(1, 1);
      expect(blastRadius(shellTime(n), n) / shellRadius(n)).toBeCloseTo(1, 0.8);
      expect(opticalUntil(n) / until).toBeGreaterThan(0.75); expect(opticalUntil(n) / until).toBeLessThan(1.25);
      expect(blastSpeed(opticalUntil(n), n)).toBeCloseTo(OPTICAL_KMS, 0);
    }
  });
  it('gives SN 1006 its size: 9-10 pc after 1000 yr in 0.05 per cm^3', () => {
    expect(blastRadius(1, 0.05)).toBeGreaterThan(8.5); expect(blastRadius(1, 0.05)).toBeLessThan(10);
  });
  it('follows the shock laws: a whole cooled shell in n = 1 gives a few 1e36 erg/s of H-alpha', () => {
    const l = shellLight(23, 150, 1, 1), area = 4 * Math.PI * (23 * 3.0857e18) ** 2;
    expect(l.ha).toBeCloseTo(HA_PER_HB * shockHbeta(150, 1) * area, -30);
    expect(l.ha).toBeGreaterThan(1e36); expect(l.ha).toBeLessThan(6e36);
    expect(shellLight(23, 150, 1, 0.3).ha / l.ha).toBeCloseTo(0.3, 9);
    // Too fast to cool: hydrogen alone, far fainter than the same gas cooling.
    expect(balmerHalpha(2000, 1)).toBeLessThan(0.2 * HA_PER_HB * shockHbeta(200, 100));
  });
});

describe('remnants of a Milky Way scene', () => {
  const ctx = generateProceduralSplats(findScenario('milky_way')!.params, { obRootDonorSceneRevision: 'remnants' }).structureCtx;
  const pop = ctx.remnants!, of = (k: number) => pop.shells.filter(s => s.kind === k);
  it('has the counts the rules give', () => {
    expect(pop.ccRate).toBeGreaterThan(1.3); expect(pop.ccRate).toBeLessThan(2.1);
    expect(pop.iaRate / pop.ccRate).toBeCloseTo(0.2, 6);
    // The notes: 350-550 cooled ones at 40-50 % outside cavities, by even-gas laws; our gas is thinner in places.
    // Fewer here: explosions inside an older one of their own group light nothing.
    expect(pop.optical).toBeGreaterThan(220); expect(pop.optical).toBeLessThan(750);
    expect(pop.windBubbles).toBeGreaterThan(280); expect(pop.windBubbles).toBeLessThan(550);
    expect(of(ShellKind.THREADS).length / 2).toBeLessThan(50);
  });
  it('has the sizes and brightness of the surveys, roughly', () => {
    const old = of(ShellKind.OLD), d = median(old.map(s => 2 * s.radiusPc));
    expect(d).toBeGreaterThan(35); expect(d).toBeLessThan(80);
    // M31: log L(H-alpha) 34.8-37.2.
    expect(median(old.map(s => Math.log10(s.ha)))).toBeGreaterThan(34.5); expect(Math.max(...old.map(s => Math.log10(s.ha)))).toBeLessThan(37.3);
    for (const s of pop.shells) { expect(s.radiusPc).toBeGreaterThan(0.04); expect(s.radiusPc).toBeLessThan(150); expect(s.ha).toBeGreaterThanOrEqual(0); }
  });
  it('takes the light of its wind shells from the diffuse gas, once', () => {
    const wind = pop.shells.filter(s => s.id[0] === 'w').reduce((a, s) => a + s.ha, 0) / 1.37e-12;
    expect(pop.photons / wind).toBeCloseTo(1, 9); expect(wind).toBeGreaterThan(0);
    const without = generateProceduralSplats({ ...findScenario('milky_way')!.params, smallNebulae: false }, { obRootDonorSceneRevision: 'remnants' }).structureCtx;
    expect(without.remnants).toBeUndefined();
    expect((without.hii!.diffuseQ - ctx.hii!.diffuseQ) / wind).toBeCloseTo(1, 6);
    expect(wind / without.hii!.diffuseQ).toBeLessThan(0.05);
  });
  it('is the same every time, with no two alike', () => {
    // The same seed again, from nothing: every number of every shell, and what the builder is handed.
    const again = generateProceduralSplats(findScenario('milky_way')!.params, { obRootDonorSceneRevision: 'remnants' }).structureCtx.remnants!;
    expect(again).toEqual(pop);
    for (const k of Object.values(ShellKind)) { const i = pop.shells.findIndex(s => s.kind === k); expect(new Uint32Array(shellJob(again.shells[i]!, 4730, 0, 256))).toEqual(new Uint32Array(shellJob(pop.shells[i]!, 4730, 0, 256))); }
    expect(new Set(pop.shells.map(s => s.id)).size).toBe(pop.shells.length);
    expect(new Set(of(ShellKind.OLD).map(s => s.radiusPc)).size).toBe(of(ShellKind.OLD).length);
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
    // The texture is as high as what has a place so far, and what was in it is copied over.
    const was = maps.texture, tex = maps.fit(enc);
    if (was && tex !== was) expect(copies.at(-1)!.slice(0, 2)).toEqual([was.width, was.height]);
    for (const b of put) expect(b.y + b.h).toBeLessThanOrEqual(tex.height);
    return put;
  }));
  // The size every WebGPU device can make.
  const all = maps.fit(enc);
  expect(all.height).toBeLessThanOrEqual(8192);
  // A place once given stays.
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
  // Turning brings a shell in bit by bit.
  let was = 20; for (let a = 0; a < 3; a += 0.01) { const p = shellPx(0.1, [5 * Math.sin(a), 0, 5 * Math.cos(a)], look, 0.001); expect(was - p).toBeLessThan(0.7); was = p; }
  const all = SHELL_SIZES.reduce((s, x) => s + x.count, 0), few = shellMaps([100, 40, 20, 5, 1], () => 0);
  expect([...few.want.values()]).toEqual([512, 256, 128, 64]); expect(few.least).toBe(3);
  // Ever more of them: every one with a map is at least as large as the largest without.
  const px = Array.from({ length: 2 * all }, (_, i) => 200 / (1 + 0.05 * i)), many = shellMaps(px, () => 0);
  expect(many.want.size).toBe(all); expect(many.least).toBe(px[all]);
});
