/**
 * What the display makes of light: a ramp of light levels developed by the
 * frame's own exposure and tone curve (sky-and-lensing.wgsl develop_ramp),
 * read back a few frames later. It says how much light may be missing or too
 * much at each level before the picture shows it, in every mode alike.
 */
export const RAMP_LEVELS = 96, RAMP_ROWS = 4;
const MOST = 0.25; // of the light itself: past this the longest steps are allowed (dust-closure-march.wgsl CL_NOISE x CL_LONGEST)

/** Light a pixel may be off by, at each of a row of levels evenly spaced in stops. */
export interface LightTolerance { /** log2 of the first level. */ first: number; /** Stops between levels. */ stops: number; error: Float32Array }

/**
 * `ramp`: rgba of each level, light in alpha, row by row (all bands, then one at a time). `codes`: the change that may
 * pass, in 1/255 of the display's range. An error is judged on whatever light lies over the level too: the least that
 * shows at that level or above it.
 */
export function lightTolerance(ramp: Float32Array, codes: number): LightTolerance {
  const light = (i: number) => ramp[4 * i + 3]!, n = RAMP_LEVELS, error = new Float32Array(n).fill(Infinity), q = codes / 255;
  for (let row = 0; row < RAMP_ROWS; row++) {
    const at = (i: number, c: number) => ramp[4 * (row * n + i) + c]!;
    for (let i = n - 1, least = Infinity; i >= 0; i--) {
      // The first level above that differs by q, between its neighbours.
      for (let c = 0; c < 3; c++) for (let j = i + 1; j < n; j++) {
        const d = Math.abs(at(j, c) - at(i, c));
        if (d < q) continue;
        const e = Math.abs(at(j - 1, c) - at(i, c)), k = Math.min(1, (q - e) / Math.max(d - e, 1e-30));
        least = Math.min(least, light(j - 1) + k * (light(j) - light(j - 1)) - light(i)); break;
      }
      error[i] = Math.min(error[i]!, least);
    }
  }
  // Where the display clips, any error passes: as much as is ever of use.
  for (let i = 0; i < n; i++) error[i] = Math.min(error[i]!, MOST * light(i));
  return { first: Math.log2(light(0)), stops: Math.log2(light(1) / light(0)), error };
}

/** The least ratio of what `now` tolerates to what `then` did, over the levels both know. */
export function toleranceRatio(now: LightTolerance, then: LightTolerance): number {
  let least = Infinity;
  for (let i = 0; i < now.error.length; i++) {
    const x = (now.first + i * now.stops - then.first) / then.stops, k = Math.floor(x);
    if (k < 0 || k + 1 >= then.error.length) continue;
    least = Math.min(least, now.error[i]! / (then.error[k]! + (x - k) * (then.error[k + 1]! - then.error[k]!)));
  }
  return Number.isFinite(least) ? least : 0;
}

export class DisplayRamp {
  /** The last ramp read back; null until there is one. */
  tolerance: LightTolerance | null = null;
  private readonly target: GPUTexture;
  private readonly read: GPUBuffer;
  private readonly pipe: GPURenderPipeline;
  private state: 'free' | 'copied' | 'mapping' = 'free';
  private gone = false;

  constructor(device: GPUDevice, module: GPUShaderModule, private readonly codes = 0.25) {
    this.target = device.createTexture({ label: 'display ramp', size: [RAMP_LEVELS, RAMP_ROWS], format: 'rgba32float', usage: GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.COPY_SRC });
    this.read = device.createBuffer({ label: 'display ramp', size: RAMP_LEVELS * RAMP_ROWS * 16, usage: GPUBufferUsage.MAP_READ | GPUBufferUsage.COPY_DST });
    this.pipe = device.createRenderPipeline({ layout: 'auto', vertex: { module, entryPoint: 'vs_main' },
      fragment: { module, entryPoint: 'fs_display', constants: { RAMP: 1 }, targets: [{ format: 'rgba32float' }] } });
  }
  get layout(): GPUBindGroupLayout { return this.pipe.getBindGroupLayout(0); }

  /** Develop the ramp as this frame is developed, unless one is still on its way. */
  encode(enc: GPUCommandEncoder, group: GPUBindGroup): void {
    if (this.state !== 'free') return;
    const p = enc.beginRenderPass({ label: 'display ramp', colorAttachments: [{ view: this.target.createView(), loadOp: 'clear', storeOp: 'store' }] });
    p.setPipeline(this.pipe); p.setBindGroup(0, group); p.draw(3); p.end();
    enc.copyTextureToBuffer({ texture: this.target }, { buffer: this.read, bytesPerRow: RAMP_LEVELS * 16 }, [RAMP_LEVELS, RAMP_ROWS]);
    this.state = 'copied';
  }
  /** After the frame's submit. */
  submitted(): void {
    if (this.state !== 'copied') return;
    this.state = 'mapping';
    this.read.mapAsync(GPUMapMode.READ).then(() => {
      const ramp = new Float32Array(this.read.getMappedRange()), ok = ramp.every(Number.isFinite) && ramp[3]! > 0;
      this.tolerance = ok ? lightTolerance(ramp, this.codes) : null;
      this.read.unmap(); this.state = 'free';
    }, () => { if (!this.gone) this.state = 'free'; });
  }
  destroy(): void { this.gone = true; this.target.destroy(); this.read.destroy(); }
}
