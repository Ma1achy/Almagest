import { afterEach, describe, expect, it, vi } from 'vitest';
import * as psf from '../../src/engine/camera/observe/psf';
import { cellKernel, seeingLevels, splitSharpKernel } from '../../src/engine/gpu/telescope-split';
import { PHYSICAL_CAMERA_PRESETS } from '../../src/engine/config/physical-cameras.gen';
import { SURVEY_PRESETS } from '../../src/makers/galaxy/survey-presets.gen';
import * as plans from '../../src/engine/gpu/telescope-plan';
import { type Kernel } from '../../src/engine/camera/observe/psf';
import { TELESCOPE_PRESETS } from '../../src/engine/camera/observe/telescope';
import { coarseKernel, trimWings, WING_EPSILON } from '../../src/engine/gpu/telescope-plan';

afterEach(() => new Promise<void>((resolve) => setImmediate(resolve)));

const sum = (a: ArrayLike<number>) => {
  let s = 0;
  for (let i = 0; i < a.length; i++) s += a[i]!;
  return s;
};

function gaussian(radius: number, sigma: number): Kernel {
  const n = 2 * radius + 1;
  const flux = new Float64Array(n * n);
  for (let y = -radius; y <= radius; y++)
    for (let x = -radius; x <= radius; x++)
      flux[(y + radius) * n + x + radius] = Math.exp(-(x * x + y * y) / (2 * sigma * sigma));
  const total = sum(flux);
  return { radius, flux: flux.map((v) => v / total) };
}

// The shader's tent chain on the CPU: the cells a source at p reaches after
// `levels` halvings. Interpolation back to p reads the same cells and weights.
function cellsOf(p: number, levels: number) {
  let cells = new Map([[p, 1]]);
  for (let l = 0; l < levels; l++) {
    const next = new Map<number, number>();
    for (const [i, w] of cells) {
      const c = Math.floor(i / 2), side = i % 2 ? c + 1 : c - 1;
      next.set(c, (next.get(c) ?? 0) + .75 * w);
      next.set(side, (next.get(side) ?? 0) + .25 * w);
    }
    cells = next;
  }
  return cells;
}

const taken = (k: Kernel, y: number, x: number) => Math.max(Math.abs(y), Math.abs(x)) <= k.radius
  ? k.flux[(y + k.radius) * (2 * k.radius + 1) + x + k.radius]! : 0;

// What a unit source at (sy,sx) leaves at (y,x) after the wing's passes.
function throughCells(k: Kernel, levels: number, [sy, sx]: number[], [y, x]: number[]) {
  let v = 0;
  for (const [cy, wy] of cellsOf(y!, levels)) for (const [cx, wx] of cellsOf(x!, levels))
    for (const [ky, uy] of cellsOf(sy!, levels)) for (const [kx, ux] of cellsOf(sx!, levels))
      v += wy * wx * uy * ux * taken(k, cy - ky, cx - kx);
  return v / 4 ** levels;
}

describe('approximate live telescope plans', () => {
  it('packs edge masses by source cell on a cropped rectangular field', () => {
    const w = 4, h = 7, r = 4;
    const bands = [1, 2, 3].map(sigma => gaussian(r, sigma));
    const table = Float32Array.from(bands.flatMap(k => Array.from(psf.integralImage(k))));
    const packed = plans.edgeMasses(table, r, w, h);
    for (let y=0; y<h; y++) for (let x=0; x<w; x++) {
      bands.forEach((kernel, c) => {
        let expected = 0;
        for (let j=0; j<h; j++) for (let i=0; i<w; i++) {
          if (Math.abs(j-y)<=r) expected += kernel.flux[(j-y+r)*(2*r+1)+i-x+r]!;
        }
        expect(packed[3*(y*w+x)+c]).toBeCloseTo(expected, 6);
      });
    }
  });

  it('keeps the outer ring in a single short-step transfer', () => {
    const k = gaussian(5, 3);
    const blocks = [...psf.kernelBlocks(k, 12, 12, 16, true)];
    expect(blocks).toHaveLength(1);
    expect(blocks[0]!.otf[0]).toBeCloseTo(1, 6);
    expect(() => [...psf.kernelBlocks(k, 12, 12, 8, true)]).toThrow(/exceeds/);
  });

  it('moves flux between cells by the overlap of every pixel pair', () => {
    let seed = 91;
    const random = () => ((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 2 ** 32);
    const r = 7, d = 4, side = 2 * r + 1;
    const k = { radius: r, flux: Float64Array.from({ length: side * side }, random) };
    const c = coarseKernel(k, d);
    expect(sum(c.flux)).toBeCloseTo(sum(k.flux), 10);
    const m = 2 * c.radius + 1;
    for (let j = -c.radius; j <= c.radius; j++)
      for (let i = -c.radius; i <= c.radius; i++) {
        let moved = 0;
        for (let uy = 0; uy < d; uy++) for (let ux = 0; ux < d; ux++)
          for (let vy = j * d; vy < j * d + d; vy++) for (let vx = i * d; vx < i * d + d; vx++) {
            const dx = vx - ux, dy = vy - uy;
            if (Math.abs(dx) <= r && Math.abs(dy) <= r) moved += k.flux[(dy + r) * side + dx + r]!;
          }
        expect(c.flux[(j + c.radius) * m + i + c.radius]).toBeCloseTo(moved / (d * d), 12);
      }
  });

  it('partitions the ACS kernel without separately normalising the wings', () => {
    const k = gaussian(40, 13);
    const {core, wing} = plans.splitKernel(k, 24, 4);
    expect(sum(core.flux) + sum(wing.flux)).toBeCloseTo(1, 12);
    expect(core.flux[24*49+24]).toBe(k.flux[40*81+40]);
    expect(core.flux[24*49]).toBe(0);
    expect(wing.flux[10*21+10]).toBe(0);
  });

  it('uses the unsplit edge integral and transfers both live spectra', () => {
    const k = gaussian(300, 28);
    // Keep a thin diffraction feature at the edge of the pupil image.
    k.flux[300*601] = .001;
    k.flux[300*601+600] = .001;
    const stub = vi.spyOn(psf, 'telescopeKernels').mockReturnValue([k,k,k]);
    try {
      const live = plans.buildTransferPlan(TELESCOPE_PRESETS.hst, 640, 480, {}, undefined, true);
      expect(live.wing?.fullRadius).toBe(300);
      expect(live.wing?.radius).toBe(75);
      expect(live.entries[0]!.sums.length).toBe(3*602**2);
      const buffers = plans.transferBuffers(live);
      expect(buffers).toContain(live.wing!.transfer.buffer);
      expect(buffers.reduce((bytes,b) => bytes+b.byteLength,0)).toBe(live.bytes);
      const exact = plans.buildTransferPlan(TELESCOPE_PRESETS.hst, 640, 480, {});
      expect(exact.wing).toBeUndefined();
      expect(exact.r).toBe(300);
    } finally {
      stub.mockRestore();
    }
  });

  it('returns the trimmed far wing to the kernel', () => {
    // A Moffat profile with a long, faint wing.
    const r = 600, side = 2 * r + 1, flux = new Float64Array(side * side);
    for (let y = -r; y <= r; y++) for (let x = -r; x <= r; x++) flux[(y + r) * side + x + r] = (1 + (x * x + y * y) / 9) ** -2.5;
    const total = sum(flux);
    const k = { radius: r, flux: flux.map((v) => v / total) };
    const [t] = trimWings([k]);
    expect(t!.radius).toBeLessThan(r);
    expect(sum(t!.flux)).toBeCloseTo(1, 12);
    // Only the wing changes: the core keeps its shape to the renormalisation.
    const centre = (q: Kernel) => q.flux[q.radius * (2 * q.radius + 1) + q.radius]!;
    expect(centre(t!) / centre(k) - 1).toBeLessThanOrEqual(2 * WING_EPSILON + 1e-12);
    expect(centre(t!) / centre(k) - 1).toBeGreaterThan(0);
  });

  // The Ideal camera face-on: an Airy core of 1.3 pixels on 36 pixels of rings. Then a longer lens: 3 to 4 pixels.
  it.each([[2, .0437, .6, .001], [3, .014, .6266, .012]])('splits a sharp PSF into native taps out to %i and half-size cells', (reach, pixelScaleArcsec, um, most) => {
    const grid = { camera: { ...PHYSICAL_CAMERA_PRESETS.ideal_space, ...(reach > 2 && { apertureDiameterM: 2.4 }) }, pixelScaleArcsec, survey: { bandIds: [], wavelengthsUm: [um, um, um] } };
    const k = trimWings(psf.telescopeKernels(grid as unknown as psf.OpticalGrid, 100))[0]!;
    const split = splitSharpKernel(k, reach);
    if (reach > 2) expect(splitSharpKernel(k).error).toBeGreaterThan(plans.SPLIT_TOLERANCE);
    expect(split.error).toBeLessThan(plans.SPLIT_TOLERANCE);
    const orbit = (y: number, x: number) => {
      const [a, b] = [Math.abs(y), Math.abs(x)].sort();
      return split.core[[[0, 0], [0, 1], [1, 1], [0, 2], [1, 2], [2, 2], [0, 3], [1, 3], [2, 3], [3, 3]].findIndex(o => o[0] === a && o[1] === b)] ?? 0;
    };
    const peak = taken(k, 0, 0), r = k.radius + 4;
    for (const [sy, sx] of [[200, 200], [200, 201], [201, 201]] as const) {
      let flux = 0, worst = 0;
      for (let y = -r; y <= r; y++) for (let x = -r; x <= r; x++) {
        const v = orbit(y, x) + throughCells(split.coarse, 1, [sy, sx], [sy + y, sx + x]);
        flux += v;
        worst = Math.max(worst, Math.abs(v - taken(k, y, x)));
      }
      // No star changes brightness with its position on the cells.
      expect(flux).toBeCloseTo(sum(k.flux), 3);
      expect(worst / peak).toBeLessThan(most);
    }
  });

  it('applies a wide PSF on cells as it would on pixels', () => {
    // A seeing disc of 16 pixels FWHM, integrated over pixels and over cells.
    const levels = seeingLevels(16), d = 2 ** levels, sigma = 16 / 2.3548;
    expect(levels).toBe(2);
    expect(seeingLevels(3.7)).toBe(0);
    const over = (size: number, radius: number): Kernel => {
      const n = 2 * radius + 1;
      const axis = Float64Array.from({ length: n }, (_, i) => {
        const x = (i - radius) * size, z = Math.SQRT2 * sigma;
        return .5 * (psf.erf((x + size / 2) / z) - psf.erf((x - size / 2) / z));
      });
      return { radius, flux: Float64Array.from({ length: n * n }, (_, i) => axis[Math.floor(i / n)]! * axis[i % n]!) };
    };
    const native = over(1, 48), cells = cellKernel(over(d, 12), levels), peak = taken(native, 0, 0);
    expect(sum(cells.flux)).toBeCloseTo(1, 6);
    for (const [sy, sx] of [[400, 400], [401, 402], [403, 400]] as const)
      for (let y = -24; y <= 24; y += 3) for (let x = -24; x <= 24; x += 3) {
        const v = throughCells(cells, levels, [sy, sx], [sy + y, sx + x]);
        expect(Math.abs(v - taken(native, y, x)) / peak).toBeLessThan(1e-2);
      }
  });

  it('chooses the grid from the delivered width', () => {
    const at = (camera: keyof typeof PHYSICAL_CAMERA_PRESETS, pixelScaleArcsec: number, more = {}) => plans.buildTransferPlan({
      camera: { ...PHYSICAL_CAMERA_PRESETS[camera], ...more }, pixelScaleArcsec, survey: { bandIds: [], wavelengthsUm: [.62, .62, .62] },
    } as unknown as psf.OpticalGrid, 1512, 945, {}, undefined, true, !Object.keys(more).length);
    // SDSS seeing on the default face-on framing spans 30 pixels.
    const wide = at('sdss_2p5m', .0442);
    expect(wide.split).toMatchObject({ levels: 2, cores: [] });
    expect(wide.pyramid).toBeUndefined();
    expect(wide.bytes).toBeLessThan(64 << 20);
    const sharp = at('ideal_space', .0442).split!;
    expect(sharp.levels).toBe(1);
    expect(sharp.cores[0]).toHaveLength(6);
    // From a longer lens on, between the two: 7x7 taps, never one transform of the whole frame.
    for (const scale of [.0156, .014, .0124, .011]) expect(at('ideal_space', scale, { apertureDiameterM: 2.4 }).split?.cores[0]).toHaveLength(10);
  });
});

const numbers = (p: plans.TransferPlan) => [...p.entries.flatMap(e => [e.sums, ...e.groups.map(g => g.packed)]), ...p.wing ? [p.wing.transfer] : [], p.pinhole.flat(), p.split?.cores.flat(2) ?? []];
const finite = (p: plans.TransferPlan) => numbers(p).every(a => Array.prototype.every.call(a, Number.isFinite));

it('holds only finite numbers in the plan drawn while the optics are computed, for every camera and scale', () => {
  for (const camera of Object.values(PHYSICAL_CAMERA_PRESETS)) for (const pixelScaleArcsec of [0.05, 1, 5, 20, 54.7, 200])
    expect(finite(plans.buildTransferPlan({ camera, survey: SURVEY_PRESETS.alexa65_rgb, pixelScaleArcsec }, 400, 256, {}, undefined, true, true)), `${camera.presetId} ${pixelScaleArcsec}`).toBe(true);
}, 60_000);

// A lens of a few cm in front of a wide field: diffraction and seeing are lost inside a pixel.
it('keeps the light of a PSF inside one pixel', () => {
  for (const id of ['alexa65', 'amateur_cmos', 'hst_acs'] as const) for (const draft of [true, false]) {
    const p = plans.buildTransferPlan({ camera: PHYSICAL_CAMERA_PRESETS[id], survey: SURVEY_PRESETS.alexa65_rgb, pixelScaleArcsec: 54.7 }, 400, 256, {}, undefined, true, draft);
    expect(finite(p)).toBe(true);
    const centre = p.split ? p.split.cores[0]![0]! : [0, 1, 2].map(c => 1 - 4 * (p.pinhole[0]![2 * c]! + p.pinhole[0]![2 * c + 1]!));
    for (const v of centre) expect(v).toBeGreaterThan(0.94);
  }
}, 60_000);

it('sends as much light past every distance when only the middle of a wide kernel has fine cells for the seeing', () => {
  // At 30" a pixel the whole kernel has fine cells, at 10" only its middle, 24 pixels wide each way. Three pixels of one are one of the other.
  const past = (px: number, m: number[]) => { const k = psf.bandKernel(PHYSICAL_CAMERA_PRESETS.alexa65, 0.55, px, 3023, 0.45, false, 0.63), n = 2 * k.radius + 1;
    return m.map(m => k.flux.reduce((a, v, i) => a + (Math.max(Math.abs(i % n - k.radius), Math.abs(Math.floor(i / n) - k.radius)) > m ? v : 0), 0)); };
  const at = [1, 3, 5, 7, 8, 10, 14], fine = past(10, at.map(m => 3 * m + 1));
  past(30, at).forEach((x, i) => expect(Math.abs(fine[i]! / x - 1), `past ${at[i]} pixels of 30"`).toBeLessThan(0.02));
}, 60000);
