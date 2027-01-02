import { describe, expect, it } from 'vitest';
import { automaticSeconds, filmDevice, type FilmId } from '../../../../../src/makers/cosmos/galaxy/spectrum/film-device';
import { runFilmWgsl } from './wgsl-run';

const mag = (m: number) => 108864 * 10 ** (-0.4 * m);

function makeSpiralScene(w: number, h: number): Float32Array {
  const data = new Float32Array(w * h * 4);
  const cx = w / 2;
  const cy = h / 2;
  const rMax = Math.min(w, h) * 0.42;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const dx = (x + 0.5 - cx) / rMax;
      const dy = (y + 0.5 - cy) / (rMax * 0.65);
      const r = Math.hypot(dx, dy);
      let rgb: [number, number, number] = [1e-12, 1e-12, 1e-12];
      if (r < 1.0) {
        const theta = Math.atan2(dy, dx);
        const bulge = Math.exp(-r * 6.0) * mag(19.5);
        const spiral = 0.5 + 0.5 * Math.cos(2 * theta - 4.2 * Math.log(r + 0.08));
        const disc = Math.exp(-r * 2.4) * (0.25 + 0.75 * spiral * spiral) * mag(22.2);
        rgb = [
          bulge * 1.15 + disc * 0.85,
          bulge * 1.0 + disc * 0.95,
          bulge * 0.75 + disc * 1.25,
        ];
      }
      const o = (y * w + x) * 4;
      data[o] = rgb[0];
      data[o + 1] = rgb[1];
      data[o + 2] = rgb[2];
    }
  }
  return data;
}

function makeFlatScene(w: number, h: number, levelCd: number): Float32Array {
  const data = new Float32Array(w * h * 4);
  for (let i = 0; i < w * h; i++) {
    data[i * 4] = levelCd;
    data[i * 4 + 1] = levelCd;
    data[i * 4 + 2] = levelCd;
  }
  return data;
}

function meanRgb(rgba: Uint8Array, w: number, h: number): [number, number, number] {
  let r = 0, g = 0, b = 0;
  const n = w * h;
  for (let i = 0; i < n; i++) {
    r += rgba[i * 4]!;
    g += rgba[i * 4 + 1]!;
    b += rgba[i * 4 + 2]!;
  }
  return [r / n, g / n, b / n];
}

function pixelLuma(rgba: Uint8Array, w: number, x: number, y: number): number {
  const o = (y * w + x) * 4;
  return 0.2126 * rgba[o]! + 0.7152 * rgba[o + 1]! + 0.0722 * rgba[o + 2]!;
}

describe('old film grey-field fixes and balance-temperature grey-card invariance', () => {
  it('meters a spiral galaxy cleanly even when halation is off and cfg[1021..1023] is zero', async () => {
    const w = 32, h = 24;
    const spiral = makeSpiralScene(w, h);
    const { lens } = filmDevice('portra');
    const result = await runFilmWgsl(
      spiral,
      w,
      h,
      {
        id: 'portra',
        cdPerUnit: 1,
        skyCd: 0,
        seconds: automaticSeconds('portra'),
        fNumber: lens.fRange![0]!,
        automatic: true,
        program: 'Auto',
        metering: 'centre',
        tracking: true,
        crop: 1,
        frame: 714,
      },
      { halation: false, lensBlur: false, grain: false, skipFlatMatrix: true },
    );

    const core = pixelLuma(result.rgba, w, w >> 1, h >> 1);
    const arm = pixelLuma(result.rgba, w, Math.floor(w * 0.34), h >> 1);
    const sky = pixelLuma(result.rgba, w, 0, 0);
    expect(result.exposure[1]).toBeLessThan(3600);
    expect(core).toBeGreaterThan(150);
    expect(core).toBeLessThan(245);
    expect(arm - sky).toBeGreaterThan(12);
    expect(sky).toBeLessThan(25);
  });

  it('snaps immediately on the first lit galaxy frame after an empty initial frame instead of sticking at 150 h', async () => {
    const w = 32, h = 24;
    const empty = new Float32Array(w * h * 4);
    const spiral = makeSpiralScene(w, h);

    for (const id of ['portra', 'cinestill', 'instant'] as FilmId[]) {
      const { lens } = filmDevice(id);
      const frame = {
        id,
        cdPerUnit: 1,
        skyCd: 0,
        seconds: automaticSeconds(id),
        fNumber: lens.fRange![0]!,
        automatic: true,
        program: 'Auto' as const,
        metering: 'centre' as const,
        tracking: true,
        crop: 1,
        frame: 714,
      };
      const direct = await runFilmWgsl(spiral, w, h, frame, { halation: false, lensBlur: false, grain: false });
      const afterEmpty = await runFilmWgsl(spiral, w, h, frame, {
        halation: false,
        lensBlur: false,
        grain: false,
        priorScenes: [{ rgba: empty, blendAlpha: 0.05 }],
      });

      expect(afterEmpty.exposure[1], id).toBeCloseTo(direct.exposure[1], 1);
      const core = pixelLuma(afterEmpty.rgba, w, w >> 1, h >> 1);
      const sky = pixelLuma(afterEmpty.rgba, w, 0, 0);
      expect(core - sky, id).toBeGreaterThan(60);
      expect(core, id).toBeLessThan(245);
    }
  });

  it('exposes a neutral grey card at balance temperature to neutral middle grey across stocks and three output sizes', async () => {
    const stocks: FilmId[] = ['portra', 'cinestill', 'ektar', 'trix', 'velvia_50', 'provia_100f', 'instant', 'polaroid_600', 'iiia_j'];
    const sizes: readonly [number, number][] = [[16, 12], [24, 18], [40, 30]];

    for (const id of stocks) {
      const { lens } = filmDevice(id);
      const lumas: number[] = [];
      for (const [w, h] of sizes) {
        await new Promise<void>(resolve => setImmediate(resolve));
        const card = makeFlatScene(w, h, 300);
        const res = await runFilmWgsl(
          card,
          w,
          h,
          {
            id,
            cdPerUnit: 1,
            skyCd: 0,
            seconds: 1 / 125,
            fNumber: lens.fRange![0]!,
            automatic: true,
            program: 'Auto',
            metering: 'centre',
            tracking: true,
            crop: 1,
            frame: 714,
          },
          { halation: false, lensBlur: false, grain: false, leaks: false },
        );
        const [r, g, b] = meanRgb(res.rgba, w, h);
        const luma = 0.2126 * r + 0.7152 * g + 0.0722 * b;
        const spread = Math.max(r, g, b) - Math.min(r, g, b);
        expect(luma, `${id} ${w}x${h} luma`).toBeGreaterThan(85);
        expect(luma, `${id} ${w}x${h} luma`).toBeLessThan(165);
        expect(spread, `${id} ${w}x${h} neutrality`).toBeLessThan(10);
        lumas.push(luma);
      }
      const sizeDrift = Math.max(...lumas) - Math.min(...lumas);
      expect(sizeDrift, `${id} size drift`).toBeLessThan(6);
    }
  }, 120000);

  it('keeps single-frame film grain on untracked daylight Auto shots', async () => {
    const w = 64, h = 64;
    const crop635 = (Math.min(36 / w, 24 / h) * 1000) / 6.35;
    const card = makeFlatScene(w, h, 300);
    const { lens } = filmDevice('trix');
    const res = await runFilmWgsl(
      card,
      w,
      h,
      {
        id: 'trix',
        cdPerUnit: 1,
        skyCd: 0,
        seconds: 1 / 125,
        fNumber: lens.fRange![0]!,
        automatic: true,
        program: 'Auto',
        metering: 'centre',
        tracking: false,
        still: false,
        crop: crop635,
        frame: 123,
      },
      { halation: false, lensBlur: false, grain: true, leaks: false, workers: 1 },
    );
    expect(res.exposure[1]).toBeLessThan(1);
    expect(res.exposure[3]).toBeLessThanOrEqual(1);
    const stdOf = (rgba: Uint8Array) => {
      const vals: number[] = [];
      for (let y = 8; y < h - 8; y++) for (let x = 8; x < w - 8; x++) vals.push(rgba[(y * w + x) * 4]!);
      const mean = vals.reduce((a, b) => a + b, 0) / vals.length;
      return Math.sqrt(vals.reduce((a, b) => a + (b - mean) ** 2, 0) / vals.length);
    };
    const stacked = await runFilmWgsl(
      card,
      w,
      h,
      {
        id: 'trix',
        cdPerUnit: 1,
        skyCd: 0,
        seconds: 1 / 125,
        fNumber: lens.fRange![0]!,
        automatic: true,
        program: 'Auto',
        metering: 'centre',
        tracking: true,
        crop: crop635,
        frame: 123,
      },
      { halation: false, lensBlur: false, grain: true, leaks: false, workers: 1 },
    );
    expect(stacked.exposure[3]).toBeGreaterThanOrEqual(8);
    const singleStd = stdOf(res.rgba);
    const stackedStd = stdOf(stacked.rgba);
    expect(singleStd).toBeGreaterThan(5);
    expect(singleStd).toBeGreaterThan(stackedStd * 2);
  });

  it('preserves green and blue channels on Aerochrome 1443 and Ektachrome EIR instead of zeroing them with negative scanBalance', async () => {
    const w = 16, h = 12;
    const white = makeFlatScene(w, h, 0.9);
    for (const id of ['aerochrome_1443', 'ektachrome_eir'] as FilmId[]) {
      const { stock, lens } = filmDevice(id);
      const fNumber = 4;
      const seconds = ((8.125 / stock.params.iso) * 4 * fNumber * fNumber) / (Math.PI * lens.transmission! * 0.18);
      const res = await runFilmWgsl(
        white,
        w,
        h,
        {
          id,
          cdPerUnit: 1,
          skyCd: 0,
          seconds,
          fNumber,
          unlockOptics: true,
          automatic: false,
          tracking: false,
          still: false,
          crop: 1,
          frame: 714,
        },
        { halation: false, lensBlur: false, grain: false, leaks: false, workers: 1 },
      );
      const [r, g, b] = meanRgb(res.rgba, w, h);
      expect(res.params[1004 * 4 + 1]!, `${id} G scanBalance >= 0`).toBeGreaterThanOrEqual(0);
      expect(res.params[1004 * 4 + 2]!, `${id} B scanBalance >= 0`).toBeGreaterThanOrEqual(0);
      expect(r, `${id} white R`).toBeGreaterThan(40);
      expect(g, `${id} white G`).toBeGreaterThan(100);
      expect(b, `${id} white B`).toBeGreaterThan(100);
    }
  });
});
