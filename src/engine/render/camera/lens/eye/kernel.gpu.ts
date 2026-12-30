import { eyeSpreadCode, eyeWaveCode } from './shaders';
import type { Radians } from '../../../../../core/units';
import type { Pass, PassBook } from '../passes.gpu';
import type { Transform } from '../transform.gpu';
import { WAVE_GRID, type Anatomy } from './pack';
import type { EyeRecord } from './record';
import { EYE_PASSES, eyeColours, glareShare, glareTerms, toBalancedRgb } from './vision';

export const SPREAD_SIZE = 161;
export const FAR_STEP = 3;
export const MOST_LAMPS = 8;
export const LAMP_CELLS = 64 + MOST_LAMPS * 2 * SPREAD_SIZE ** 2;
const STREAK_CELLS = 720 * 144;

export interface SpreadGrids {
  readonly near: readonly [number, number];
  readonly far: readonly [number, number];
  readonly stepRad: Radians;
}

type WaveEntry = 'lash_shadows' | 'wave_enters' | 'wave_travels' | 'wave_shaded' | 'wave_at_pupil' | 'sum_rows' | 'sum_all' | 'gather_colours';
type SpreadEntry = 'far_streaks' | 'near_spread' | 'far_spread' | 'middle_spread' | 'lamp_spread' | 'lamp_sum';

export class EyeKernel {
  private readonly wave: Readonly<Record<WaveEntry, Pass>>;
  private readonly spread: Readonly<Record<SpreadEntry, Pass>>;
  private readonly fields: readonly [GPUBuffer, GPUBuffer];
  private readonly shadows: GPUBuffer;
  private readonly rows: GPUBuffer;
  private readonly totals: GPUBuffer;
  private readonly colours: GPUBuffer;
  private readonly streaks: GPUBuffer;
  readonly middle: GPUBuffer;
  private near?: readonly [GPUBuffer, GPUBuffer];
  private far?: readonly [GPUBuffer, GPUBuffer];
  private gridKey = '';
  nearWaves?: GPUBuffer;
  farWaves?: GPUBuffer;
  private readonly light = eyeColours();

  constructor(private readonly device: GPUDevice, private readonly book: PassBook, private readonly transform: Transform, private readonly unused: GPUBuffer) {
    const waveModule = device.createShaderModule({ label: 'Eye wave', code: eyeWaveCode });
    const spreadModule = device.createShaderModule({ label: 'Eye spread', code: eyeSpreadCode });
    const wave = (entry: WaveEntry) => book.pass(waveModule, entry, ['read', 'read', 'read', 'write']);
    const spread = (entry: SpreadEntry) => book.pass(spreadModule, entry, ['read', 'read', 'read', 'read', 'write']);
    this.wave = {
      lash_shadows: wave('lash_shadows'), wave_enters: wave('wave_enters'), wave_travels: wave('wave_travels'), wave_shaded: wave('wave_shaded'),
      wave_at_pupil: wave('wave_at_pupil'), sum_rows: wave('sum_rows'), sum_all: wave('sum_all'), gather_colours: wave('gather_colours'),
    };
    this.spread = { far_streaks: spread('far_streaks'), near_spread: spread('near_spread'), far_spread: spread('far_spread'), middle_spread: spread('middle_spread'), lamp_spread: spread('lamp_spread'), lamp_sum: spread('lamp_sum') };
    const cells = WAVE_GRID * WAVE_GRID;
    this.fields = [this.store('field A', cells), this.store('field B', cells)];
    this.shadows = this.store('lash shadows', cells);
    this.rows = this.store('row sums', WAVE_GRID);
    this.totals = this.store('totals', 1);
    this.colours = this.store('colours', SPREAD_SIZE ** 2 * EYE_PASSES * 2);
    this.streaks = this.store('streaks', STREAK_CELLS);
    this.middle = this.store('middle', 1);
  }

  get bytes(): number { return this.owned().reduce((sum, buffer) => sum + buffer.size, 0); }

  colourPair(encoder: GPUCommandEncoder, anatomy: GPUBuffer, plan: Anatomy, eye: EyeRecord, pair: number, stepRad: Radians, farStep = FAR_STEP): void {
    const n = WAVE_GRID, square = [n, n] as const;
    const numbers = (slab: number, travelMm: number, size = 0, layer = 0, step = 0) => this.waveNumbers(eye, pair, slab, plan.slabsMm.length, travelMm, size, layer, step);
    const run = (entry: WaveEntry, code: ArrayBuffer, from: GPUBuffer, to: GPUBuffer, size: readonly [number, number] = square, shade = this.shadows, group = 8) =>
      this.book.run(encoder, this.wave[entry], code, [anatomy, from, shade, to], size, group);
    let [field, spare] = this.fields;
    const slabs = plan.slabsMm;
    if (slabs.length > 0) run('lash_shadows', numbers(0, 0), this.unused, this.shadows, square, this.unused);
    run('wave_enters', numbers(Math.max(0, slabs.length - 1), 0), this.unused, field);
    for (let k = slabs.length - 1; k >= 0; k--) {
      const travelMm = slabs[k]! - (k > 0 ? slabs[k - 1]! : 0);
      [field, spare] = this.transform.waves(encoder, field, spare, square, -1);
      run('wave_travels', numbers(k, travelMm), field, spare);
      [field, spare] = this.transform.waves(encoder, spare, field, square, 1);
      if (k > 0) {
        run('wave_shaded', numbers(k - 1, 0), field, spare);
        [field, spare] = [spare, field];
      }
    }
    run('wave_at_pupil', numbers(0, 0), field, spare);
    [field, spare] = [spare, field];
    run('sum_rows', numbers(0, 0), field, this.rows, [n, 1], this.unused, 64);
    run('sum_all', numbers(0, 0), this.rows, this.totals, [1, 1], this.unused, 1);
    [field, spare] = this.transform.waves(encoder, field, spare, square, -1);
    const sheet = [SPREAD_SIZE, SPREAD_SIZE] as const;
    run('gather_colours', numbers(0, 0, SPREAD_SIZE, pair, stepRad), field, this.colours, sheet, this.totals);
    run('gather_colours', numbers(0, 0, SPREAD_SIZE, EYE_PASSES + pair, stepRad * farStep), field, this.colours, sheet, this.totals);
  }

  assemble(encoder: GPUCommandEncoder, anatomy: GPUBuffer, plan: Anatomy, eye: EyeRecord, grids: SpreadGrids): void {
    this.ensureGrids(grids);
    const run = (entry: SpreadEntry, to: GPUBuffer, size: readonly [number, number], group = 8) =>
      this.book.run(encoder, this.spread[entry], this.spreadNumbers(eye, plan, size, grids.stepRad, FAR_STEP, 0), [anatomy, this.colours, entry === 'far_streaks' ? this.unused : this.streaks, this.totals, to], size, group);
    run('far_streaks', this.streaks, [720, 144]);
    run('middle_spread', this.middle, [1, 1], 1);
    const [nearA, nearB] = this.near!, [farA, farB] = this.far!;
    run('near_spread', nearA, grids.near);
    run('far_spread', farA, grids.far);
    this.nearWaves = this.transform.waves(encoder, nearA, nearB, grids.near, -1)[0];
    this.farWaves = this.transform.waves(encoder, farA, farB, grids.far, -1)[0];
  }

  stamp(encoder: GPUCommandEncoder, anatomy: GPUBuffer, plan: Anatomy, eye: EyeRecord, lamp: number, stepRad: Radians, farStep: number, stamps: GPUBuffer): void {
    const numbers = this.spreadNumbers(eye, plan, [1, 1], stepRad, farStep, lamp);
    const run = (entry: SpreadEntry, from: GPUBuffer, to: GPUBuffer, size: readonly [number, number], group = 8) =>
      this.book.run(encoder, this.spread[entry], numbers, [anatomy, this.colours, from, this.totals, to], size, group);
    run('far_streaks', this.unused, this.streaks, [720, 144]);
    run('lamp_spread', this.streaks, stamps, [SPREAD_SIZE, 2 * SPREAD_SIZE]);
    run('lamp_sum', this.streaks, stamps, [1, 1], 1);
  }

  destroy(): void { for (const buffer of this.owned()) buffer.destroy(); }

  private store(name: string, cells: number): GPUBuffer {
    return this.device.createBuffer({ label: `Eye ${name}`, size: cells * 16, usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST | GPUBufferUsage.COPY_SRC });
  }

  private owned(): readonly GPUBuffer[] {
    return [...this.fields, this.shadows, this.rows, this.totals, this.colours, this.streaks, this.middle, ...(this.near ?? []), ...(this.far ?? [])];
  }

  private ensureGrids({ near, far }: SpreadGrids): void {
    const key = [near, far].join('x');
    if (key === this.gridKey) return;
    for (const buffer of [...(this.near ?? []), ...(this.far ?? [])]) buffer.destroy();
    this.book.forget();
    this.near = [this.store('near spread A', near[0] * near[1]), this.store('near spread B', near[0] * near[1])];
    this.far = [this.store('far spread A', far[0] * far[1]), this.store('far spread B', far[0] * far[1])];
    this.gridKey = key;
  }

  private waveNumbers(eye: EyeRecord, pair: number, slab: number, slabs: number, travelMm: number, size: number, layer: number, stepRad: number): ArrayBuffer {
    const buffer = new ArrayBuffer(96), whole = new Uint32Array(buffer, 0, 8), real = new Float32Array(buffer, 32);
    const [a, b] = [this.light.colours[pair * 2]!, this.light.colours[pair * 2 + 1]!];
    whole.set([WAVE_GRID, slab, slabs, 0, size, layer, 0, 0]);
    real.set([a.wavelengthNm * 1e-6, a.defocusD, 0, travelMm, b.wavelengthNm * 1e-6, b.defocusD, 0, eye.directional ? 0.05 : 0, ...a.xyz, stepRad, ...b.xyz, 0]);
    return buffer;
  }

  private spreadNumbers(eye: EyeRecord, plan: Anatomy, grid: readonly [number, number], stepRad: Radians, farStep: number, lamp: number): ArrayBuffer {
    const buffer = new ArrayBuffer(416), whole = new Uint32Array(buffer, 0, 8), real = new Float32Array(buffer, 32);
    whole.set([...grid, lamp, 0, SPREAD_SIZE, EYE_PASSES, EYE_PASSES, WAVE_GRID]);
    const [red, green, blue] = toBalancedRgb(this.light.white);
    // source: ESTIMATE: a streak is no thinner than the eye's own blur, some 4 arcmin
    real.set([stepRad, farStep, Math.max(0.0012, stepRad * 0.5), 0, ...glareTerms(eye.ageYears, eye.pigment)]);
    real.set([glareShare(0.1, 90, eye.ageYears, eye.pigment), eye.corona, plan.windowMm, eye.fringes, ...red!, 0, ...green!, 0, ...blue!, 0], 8);
    this.light.colours.forEach((colour, i) => real.set([colour.wavelengthNm * 1e-6], 24 + i));
    this.light.colours.forEach((colour, i) => real.set(colour.xyz, 40 + i * 4));
    return buffer;
  }
}
