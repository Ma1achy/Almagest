import { TelescopePass } from '../../src/engine/gpu/telescope';
import { unpackLight } from '../../src/engine/gpu/packed-light';
import { PHYSICAL_CAMERA_PRESETS as cameras } from '../../src/engine/config/physical-cameras.gen';
import { SURVEY_PRESETS } from '../../src/makers/galaxy/survey-presets.gen';
import { telescopeKernels, type OpticalGrid } from '../../src/engine/camera/observe/psf';

const width = 640, height = 400;
/** Star centres in pixels: every position on the half-size cells, then a subpixel one. */
const stars: [number, number][] = [[320, 200], [321, 200], [320, 201], [321, 201], [317.3, 198.6]];

/** One star of unit flux through a live frame's packed planes and through the exact plan,
 * each against a double-precision sum over the kernel. Errors are fractions of its peak. */
export async function live(survey: keyof typeof SURVEY_PRESETS, pixelScaleArcsec: number, virtual = false) {
  const device = window.__galaxyRenderer!.device!;
  const pass = new TelescopePass(device, width, height);
  const records = device.createBuffer({ size: 32, usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST });
  const preset = SURVEY_PRESETS[survey];
  const grid: OpticalGrid = { camera: virtual ? cameras.ideal_space : cameras[preset.camera], survey: preset, pixelScaleArcsec };
  const kernels = telescopeKernels(grid, width - 1).slice(-3);
  const rows = [];
  for (const defer of [true, false]) for (const at of stars) {
    device.queue.writeBuffer(records, 0, new Float32Array([at[0] + .5, at[1] + .5, 0, 0, 1, 1, 1, 0]));
    const points = { records, count: 1, pixelScaleArcsec, bandIds: preset.bandIds };
    // A real camera draws Gaussians until the worker returns its kernels.
    const start = performance.now();
    do {
      pass.prepare(grid, points, false, defer);
      if (pass.pending) await new Promise(done => setTimeout(done, 50));
    } while (pass.pending && performance.now() - start < 120000);
    const words = pass.packed ? 1 : 4;
    const out = device.createBuffer({ size: width * height * 4 * words, usage: GPUBufferUsage.MAP_READ | GPUBufferUsage.COPY_DST });
    const enc = device.createCommandEncoder();
    enc.clearBuffer(pass.input);
    pass.encode(enc, undefined, undefined, undefined, true);
    enc.copyBufferToBuffer(pass.result, 0, out, 0, out.size);
    device.queue.submit([enc.finish()]);
    await out.mapAsync(GPUMapMode.READ);
    const image = pass.packed ? unpackLight(new Uint32Array(out.getMappedRange())) : new Float32Array(out.getMappedRange());
    const bands = kernels.map(({ flux, radius: r }, c) => {
      const n = 2 * r + 1;
      const value = (x: number, y: number) => Math.abs(x) <= r && Math.abs(y) <= r ? flux[(y + r) * n + x + r]! : 0;
      const x0 = Math.floor(at[0]), y0 = Math.floor(at[1]), fx = at[0] - x0, fy = at[1] - y0;
      let peak = 0, worst = 0, got = 0, want = 0;
      for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
        const exact = (1 - fy) * ((1 - fx) * value(x - x0, y - y0) + fx * value(x - x0 - 1, y - y0)) +
          fy * ((1 - fx) * value(x - x0, y - y0 - 1) + fx * value(x - x0 - 1, y - y0 - 1));
        const v = image[4 * (y * width + x) + c]!;
        peak = Math.max(peak, exact);
        worst = Math.max(worst, Math.abs(v - exact));
        got += v;
        want += exact;
      }
      return { worst: worst / peak, flux: got - 1, reference: want };
    });
    rows.push({ defer, at, packed: pass.packed, pyramid: !!pass.activePyramid, pending: pass.pending, bands });
    out.destroy();
  }
  records.destroy();
  pass.destroy();
  return rows;
}
