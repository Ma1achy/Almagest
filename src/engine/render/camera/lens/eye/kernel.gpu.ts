import { eyeOpeningCode, eyeSpreadCode, eyeWaveCode } from './shaders';
import type { Millimetres, Pixels, Radians } from '../../../../../core/units';
import { PassBook, type Pass, type Pipelines } from '../passes.gpu';
import type { Transform } from '../transform.gpu';
import type { Anatomy } from './pack';
import type { EyeRecord, Pair, Rgb } from './record';
import { eyeColours, QUICK_PASSES, FINEST_COLOUR_MM, glareShare, glareTerms, toBalancedRgb } from './vision';

export const KERNEL_HALF = 80;
const STREAKS = [720, 72] as const, CHORD = 128, MOST_PARTS = 2048;

export interface SpreadGrids {
  readonly near: Pair;
  readonly far: Pair;
  readonly stepRad: Radians;
  readonly farStep: number;
}

export interface LampView {
  readonly size: readonly [Pixels, Pixels];
  readonly stride: Pixels;
  readonly pixelRad: Radians;
  readonly at: Pair;
  readonly fluxRgb: Rgb;
  readonly facetPx: Pixels;
  readonly veil: { readonly buffer: GPUBuffer; readonly across: number; readonly down: number };
}

type WaveEntry = 'opening_made' | 'wave_enters' | 'wave_travels' | 'wave_at_pupil' | 'sum_rows' | 'sum_all' | 'gather_colours';
type SpreadEntry = 'streak_parts' | 'far_streaks' | 'near_spread' | 'far_spread' | 'middle_spread' | 'lamp_seen';
interface Field { readonly grid: number; readonly waves: readonly [GPUBuffer, GPUBuffer]; readonly lashWaves: GPUBuffer; readonly rows: GPUBuffer }

export const sheetBytes = ({ grid }: Anatomy) => 16 * (grid * grid + 1 + STREAKS[0] * STREAKS[1] + MOST_PARTS);

export class EyeKernel {
  private readonly wave: Readonly<Record<WaveEntry, Pass>>;
  private readonly spread: Readonly<Record<SpreadEntry, Pass>>;
  private readonly mapBook: PassBook;
  private readonly map: Pass;
  private readonly totals: GPUBuffer;
  readonly middle: GPUBuffer;
  private readonly fields = new Map<number, Field>();
  private near?: readonly [GPUBuffer, GPUBuffer];
  private far?: readonly [GPUBuffer, GPUBuffer];
  private gridKey = '';
  nearWaves?: GPUBuffer;
  farWaves?: GPUBuffer;
  private readonly light = eyeColours();
  private readonly quickLight = eyeColours(2 * QUICK_PASSES);

  constructor(private readonly device: GPUDevice, private readonly book: PassBook, private readonly transform: Transform, private readonly unused: GPUBuffer, pipelines?: Pipelines) {
    const waveModule = device.createShaderModule({ label: 'Eye wave', code: eyeWaveCode });
    const spreadModule = device.createShaderModule({ label: 'Eye spread', code: eyeSpreadCode });
    const wave = (entry: WaveEntry) => book.pass(waveModule, entry, ['read', 'read', 'read', 'write']);
    const spread = (entry: SpreadEntry) => book.pass(spreadModule, entry, ['read', 'read', 'read', 'write']);
    this.wave = {
      opening_made: wave('opening_made'), wave_enters: wave('wave_enters'), wave_travels: wave('wave_travels'), wave_at_pupil: wave('wave_at_pupil'),
      sum_rows: wave('sum_rows'), sum_all: wave('sum_all'), gather_colours: wave('gather_colours'),
    };
    this.spread = { streak_parts: spread('streak_parts'), far_streaks: spread('far_streaks'), near_spread: spread('near_spread'), far_spread: spread('far_spread'), middle_spread: spread('middle_spread'), lamp_seen: spread('lamp_seen') };
    this.mapBook = new PassBook(device, 'Eye opening', pipelines);
    this.map = this.mapBook.pass(device.createShaderModule({ label: 'Eye opening', code: eyeOpeningCode }), 'opening_drawn', ['read', 'write']);
    this.totals = this.store('totals', 1);
    this.middle = this.store('middle', 1);
  }

  get bytes(): number { return this.owned().reduce((sum, buffer) => sum + buffer.size, this.mapBook.bytes); }

  colourPair(encoder: GPUCommandEncoder, anatomy: GPUBuffer, plan: Anatomy, eye: EyeRecord, pair: number, opening: GPUBuffer, sheet: GPUBuffer): void {
    const n = plan.grid, square = [n, n] as const, numbers = this.waveNumbers(eye, plan, pair), { waves, lashWaves, rows } = this.fieldOf(n);
    const run = (entry: WaveEntry, from: GPUBuffer, beside: GPUBuffer, to: GPUBuffer, size: readonly [number, number] = square, group = 8) =>
      this.book.run(encoder, this.wave[entry], numbers, [anatomy, from, beside, to], size, group);
    let [field, spare] = waves;
    if (pair === 0) run('opening_made', this.unused, this.unused, opening);
    if (plan.nearLashes > 0) {
      if (pair === 0) {
        run('wave_enters', this.unused, opening, lashWaves);
        this.transform.waves(encoder, lashWaves, field, square, -1);
      }
      run('wave_travels', lashWaves, this.unused, field);
      [field, spare] = this.transform.waves(encoder, field, spare, square, 1);
    } else {
      run('wave_enters', this.unused, opening, field);
    }
    run('wave_at_pupil', field, opening, spare);
    [field, spare] = [spare, field];
    run('sum_rows', field, opening, rows, [n, 1], 64);
    run('sum_all', rows, this.unused, this.totals, [1, 1], 1);
    [field] = this.transform.waves(encoder, field, spare, square, -1);
    run('gather_colours', field, this.totals, sheet);
  }

  finish(encoder: GPUCommandEncoder, anatomy: GPUBuffer, plan: Anatomy, eye: EyeRecord, sheet: GPUBuffer, stepRad: Radians): void {
    const numbers = this.spreadNumbers(eye, plan, STREAKS, stepRad, 1), buffers = [anatomy, this.unused, this.unused, sheet];
    this.book.run(encoder, this.spread.streak_parts, numbers, buffers, [MOST_PARTS, 1], 64);
    this.book.run(encoder, this.spread.far_streaks, numbers, buffers, STREAKS);
  }

  assemble(encoder: GPUCommandEncoder, anatomy: GPUBuffer, plan: Anatomy, eye: EyeRecord, sheet: GPUBuffer, grids: SpreadGrids): void {
    this.ensureGrids(grids);
    const run = (entry: SpreadEntry, to: GPUBuffer, size: readonly [number, number], group = 8) =>
      this.book.run(encoder, this.spread[entry], this.spreadNumbers(eye, plan, size, grids.stepRad, grids.farStep), [anatomy, sheet, this.unused, to], size, group);
    run('middle_spread', this.middle, [1, 1], 1);
    const [nearA, nearB] = this.near!, [farA, farB] = this.far!;
    run('near_spread', nearA, grids.near);
    run('far_spread', farA, grids.far);
    this.nearWaves = this.transform.waves(encoder, nearA, nearB, grids.near, -1)[0];
    this.farWaves = this.transform.waves(encoder, farA, farB, grids.far, -1)[0];
  }

  lampSeen(encoder: GPUCommandEncoder, anatomy: GPUBuffer, plan: Anatomy, eye: EyeRecord, sheet: GPUBuffer, view: LampView, out: GPUBuffer): void {
    this.book.run(encoder, this.spread.lamp_seen, this.spreadNumbers(eye, plan, view.size, view.pixelRad, 1, view), [anatomy, sheet, view.veil.buffer, out], view.size);
  }

  drawOpening(encoder: GPUCommandEncoder, plan: Anatomy, opening: GPUBuffer, [width, height]: readonly [Pixels, Pixels], acrossMm: Millimetres, waveUm: number, out: GPUBuffer): void {
    const numbers = new ArrayBuffer(32);
    new Uint32Array(numbers, 0, 4).set([width, height, width, plan.grid]);
    new Float32Array(numbers, 16).set([acrossMm / plan.windowMm, waveUm]);
    this.mapBook.run(encoder, this.map, numbers, [opening, out], [width, height]);
    this.mapBook.forget();
    this.mapBook.upload();
  }

  destroy(): void {
    for (const buffer of this.owned()) buffer.destroy();
    this.mapBook.destroy();
  }

  private store(name: string, cells: number): GPUBuffer {
    return this.device.createBuffer({ label: `Eye ${name}`, size: cells * 16, usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST | GPUBufferUsage.COPY_SRC });
  }

  private owned(): readonly GPUBuffer[] {
    return [...[...this.fields.values()].flatMap(field => [...field.waves, field.lashWaves, field.rows]), this.totals, this.middle, ...(this.near ?? []), ...(this.far ?? [])];
  }

  private fieldOf(grid: number): Field {
    const kept = this.fields.get(grid);
    if (kept) return kept;
    for (const old of [...this.fields.values()].slice(0, Math.max(0, this.fields.size - 1))) {
      for (const buffer of [...old.waves, old.lashWaves, old.rows]) buffer.destroy();
      this.fields.delete(old.grid);
    }
    this.book.forget();
    const cells = grid * grid;
    const made: Field = { grid, waves: [this.store('field A', cells), this.store('field B', cells)], lashWaves: this.store('lash waves', cells), rows: this.store('row sums', grid) };
    this.fields.set(grid, made);
    return made;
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

  private waveNumbers(eye: EyeRecord, plan: Anatomy, pair: number): ArrayBuffer {
    const buffer = new ArrayBuffer(80), real = new Float32Array(buffer, 16);
    const { colours } = plan.quick ? this.quickLight : this.light, a = colours[pair * 2]!, b = colours[pair * 2 + 1]!;
    new Uint32Array(buffer, 0, 4).set([plan.grid, pair]);
    real.set([a.wavelengthNm * 1e-6, a.defocusD * eye.colourFocus, 0, plan.lashesBeforePupilMm, b.wavelengthNm * 1e-6, b.defocusD * eye.colourFocus, 0, 0, ...a.xyz, FINEST_COLOUR_MM, ...b.xyz, 0]);
    return buffer;
  }

  private spreadNumbers(eye: EyeRecord, plan: Anatomy, [width, height]: readonly [number, number], stepRad: Radians, farStep: number, lamp?: LampView): ArrayBuffer {
    const buffer = new ArrayBuffer(400), real = new Float32Array(buffer, 16);
    new Uint32Array(buffer, 0, 4).set([width, height, lamp?.stride ?? width, plan.grid]);
    const [red, green, blue] = toBalancedRgb(this.light.white), [cube, square, single, flat] = glareTerms(eye.ageYears, eye.pigment);
    // source: a strip of 1.5 mm of lash throws a ray wavelength / length wide, .00037 rad. Where the picture holds the grid's own fine rays it ends in a short ease, otherwise in a long one, whose start is an ESTIMATE
    const rayRad = Math.max(0.00037, stepRad * 0.5), cellRad = FINEST_COLOUR_MM / plan.windowMm, easeFrom = stepRad <= cellRad && !plan.quick ? 0.92 : 0.5;
    real.set([
      stepRad, farStep, cellRad, KERNEL_HALF, eye.scatter * cube, eye.scatter * square, eye.scatter * single, eye.scatter * flat,
      eye.scatter * glareShare(0.1, 90, eye.ageYears, eye.pigment), rayRad, easeFrom, Math.min(MOST_PARTS, eye.lids.length * CHORD + plan.nearLashes), ...red!, 0, ...green!, 0, ...blue!, 0,
      ...(lamp ? [...lamp.at, lamp.facetPx, 0, ...lamp.fluxRgb, 0, lamp.veil.across, lamp.veil.down, 0, 0] : []),
    ]);
    const { colours, white } = this.light, meanMm = [0, 1, 2].map(axis => colours.reduce((sum, { wavelengthNm, xyz }) => sum + xyz[axis]! * wavelengthNm * 1e-6, 0));
    real.set([...toBalancedRgb(white).map(row => row.reduce((sum, x, axis) => sum + x * meanMm[axis]!, 0)), CHORD], 36);
    real.set(colours.flatMap(({ wavelengthNm, xyz }) => [...xyz, wavelengthNm * 1e-6]), 40);
    return buffer;
  }
}
