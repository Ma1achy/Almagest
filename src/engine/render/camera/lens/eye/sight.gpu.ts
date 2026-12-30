import { eyeSeenCode, eyeVeilCode } from './shaders';
import { DARK, RED } from '../../../../../core/physics/matter/substances/hair';
import { rec709Luma } from '../../../../../core/physics/light/srgb.twin';
import type { CandelaPerM2, Pixels } from '../../../../../core/units';
import type { GpuBrightSource } from '../../picture-layout';
import { nextPowerOfTwo } from '../gpu-pack';
import { PassBook, type Pass } from '../passes.gpu';
import { Transform, type Plane } from '../transform.gpu';
import { EyeKernel, FAR_STEP, LAMP_CELLS, MOST_LAMPS, SPREAD_SIZE, type SpreadGrids } from './kernel.gpu';
import { eyeAt, type EyeMoment } from './motion';
import { lashPieces } from './lashes';
import { packAnatomy, type Anatomy } from './pack';
import type { EyeRecord, EyeState, Pair, Rgb } from './record';
import { lidLight } from './skin';
import { EYE_PASSES, glareTerms, pupilDiameterMm } from './vision';

export interface EyeScene {
  readonly plane: Plane;
  readonly pixelRad: number;
  readonly sources: readonly GpuBrightSource[];
  readonly meanRgb: Rgb;
  readonly adaptingCdM2: CandelaPerM2;
}

const MOST_LIGHTS = 6;
const LARGEST_GRID = 1024;
const VEIL_ACROSS = 72;
const PAIRS_A_FRAME = 2;
const NO_LIGHT: Rgb = [0, 0, 0];

interface Lit extends GpuBrightSource { readonly toward: Rgb; readonly light: Rgb; readonly inView: boolean }
interface Spread { readonly key: string; readonly toward: Pair; readonly plan: Anatomy; readonly lamp?: number }
interface Job { readonly spread: Spread; pair: number }

function lightsOf({ plane, pixelRad, sources }: EyeScene): readonly Lit[] {
  return [...sources].sort((a, b) => rec709Luma(b.fluxRgb) - rec709Luma(a.fluxRgb)).map(source => {
    const { xPx, yPx, fluxRgb: [r, g, b] } = source, scale = pixelRad * pixelRad;
    const x = (xPx - (plane.width - 1) / 2) * pixelRad, y = ((plane.height - 1) / 2 - yPx) * pixelRad, length = Math.hypot(x, y, 1);
    return { ...source, toward: [x / length, y / length, 1 / length], light: [r * scale, g * scale, b * scale], inView: xPx >= 0 && yPx >= 0 && xPx <= plane.width - 1 && yPx <= plane.height - 1 };
  });
}

const slopeOf = ({ toward: [x, y, z] }: Lit): Pair => [Math.round((50 * x) / z) / 50, Math.round((50 * y) / z) / 50];

export function spreadGrids(width: Pixels, height: Pixels, pixelRad: number): { readonly step: number; readonly grids: SpreadGrids; readonly coarse: Pair; readonly far: Pair } {
  const room = SPREAD_SIZE >> 1;
  let step = 1;
  while (nextPowerOfTwo(Math.ceil(Math.max(width, height) / step) + room) > LARGEST_GRID) step++;
  const cells = (size: number, across: number) => Math.ceil(size / across);
  const coarse: Pair = [cells(width, step), cells(height, step)], far: Pair = [cells(width, step * FAR_STEP), cells(height, step * FAR_STEP)];
  const grid = ([w, h]: Pair): Pair => [nextPowerOfTwo(w + room), nextPowerOfTwo(h + room)];
  return { step, coarse, far, grids: { near: grid(coarse), far: grid(far), stepRad: pixelRad * step } };
}

export class EyeSight {
  private readonly book: PassBook;
  private readonly transform: Transform;
  private readonly kernel: EyeKernel;
  private readonly unused: GPUBuffer;
  private readonly passes: Readonly<Record<'lashes' | 'veil' | 'behind' | 'sums' | 'through' | 'lamps', Pass>>;
  private readonly kept = new Map<string, GPUBuffer>();
  private anatomyKey = '';
  private plan?: Anatomy;
  private pieces?: ReturnType<typeof lashPieces>;
  private readonly plans = new Map<string, Anatomy>();
  private scene = '';
  private whole?: Spread;
  private readonly own: (Spread | undefined)[] = new Array<Spread | undefined>(MOST_LAMPS).fill(undefined);
  private job?: Job;
  private wanted = 0;

  constructor(private readonly device: GPUDevice) {
    this.book = new PassBook(device, 'Eye');
    this.unused = device.createBuffer({ label: 'Eye unused', size: 256, usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST });
    this.transform = new Transform(device, this.book, this.unused);
    this.kernel = new EyeKernel(device, this.book, this.transform, this.unused);
    const veil = device.createShaderModule({ label: 'Eye veil', code: eyeVeilCode });
    const seen = device.createShaderModule({ label: 'Eye seen', code: eyeSeenCode });
    const last = (entry: string) => this.book.pass(seen, entry, ['read', 'read', 'read', 'read', 'read', 'write']);
    this.passes = {
      lashes: this.book.pass(veil, 'light_lashes', ['read', 'read', 'write']), veil: this.book.pass(veil, 'veil_over_view', ['read', 'read', 'write']),
      behind: last('behind_veil'), sums: last('spread_sums'), through: last('through_eye'), lamps: last('lamps_seen'),
    };
  }

  get bytes(): number {
    return this.book.bytes + this.kernel.bytes + this.unused.size + [...this.kept.values()].reduce((sum, buffer) => sum + buffer.size, 0);
  }

  get waiting(): number { return this.wanted + (this.job ? 1 : 0); }

  encode(encoder: GPUCommandEncoder, eye: EyeRecord, state: EyeState, scene: EyeScene, out: GPUBuffer): void {
    const moment = eyeAt(eye, state), lights = lightsOf(scene), { plane } = scene;
    const unrest = moment.momentS === 0 ? 0 : 0.08 * Math.sin(1.55 * moment.momentS) + 0.04 * Math.cos(0.62 * moment.momentS + 0.8);
    const pupilMm = (eye.pupilMm ?? pupilDiameterMm(scene.adaptingCdM2, eye.ageYears)) + unrest;
    const anatomy = this.anatomyFor(eye, moment, pupilMm);
    const layout = spreadGrids(plane.width, plane.height, scene.pixelRad);
    const veil = this.veilOver(encoder, eye, this.plan!, anatomy, scene, lights.slice(0, MOST_LIGHTS), layout.grids.stepRad * FAR_STEP * (SPREAD_SIZE >> 1));
    const shut = moment.shut > 0.995;
    const cut = shut ? [] : this.makeSpreads(encoder, eye, moment, pupilMm, scene, lights, layout);
    const lamps = this.lampRows(cut);
    const numbers = this.seenNumbers(eye, scene, veil, layout, cut.length);
    const veiled = shut ? out : this.buffer('veiled', plane.stride * plane.height * 16);
    this.book.run(encoder, this.passes.behind, numbers, [plane.buffer, veil.buffer, lamps, this.unused, this.unused, veiled], [plane.width, plane.height]);
    if (!shut) {
      const seen = cut.length > 0 ? this.buffer('seen', plane.stride * plane.height * 16) : out;
      this.spreadLight(encoder, { ...plane, buffer: veiled }, layout, numbers, seen);
      if (cut.length > 0) this.book.run(encoder, this.passes.lamps, numbers, [seen, veil.buffer, lamps, this.buffer('stamps', LAMP_CELLS * 16), this.unused, out], [plane.width, plane.height]);
    }
    this.book.upload();
  }

  destroy(): void {
    for (const buffer of this.kept.values()) buffer.destroy();
    this.kernel.destroy();
    this.unused.destroy();
    this.book.destroy();
  }

  private makeSpreads(encoder: GPUCommandEncoder, eye: EyeRecord, moment: EyeMoment, pupilMm: number, scene: EyeScene, lights: readonly Lit[], layout: ReturnType<typeof spreadGrids>): readonly { readonly lit: Lit; readonly slot: number }[] {
    const { grids, step } = layout, still = [this.anatomyKey, grids.stepRad, grids.near, grids.far].join('|');
    if (this.scene !== [grids.stepRad, grids.near, grids.far].join('|')) {
      this.scene = [grids.stepRad, grids.near, grids.far].join('|');
      this.whole = this.job = undefined;
      this.own.fill(undefined);
    }
    const spreadFor = (toward: Pair, lamp?: number): Spread => {
      const place = String(toward), plan = this.plans.get(place) ?? packAnatomy(eye, moment, pupilMm, toward, this.pieces);
      this.plans.set(place, plan);
      return { key: `${still}|${place}`, toward, lamp, plan };
    };
    const disc = lights.find(lit => lit.inView && (lit.radiusPx ?? 0) > 1);
    const wide = spreadFor(disc ? slopeOf(disc) : [0, 0]);
    const points = lights.filter(lit => lit.inView && (lit.radiusPx ?? 0) <= 1).slice(0, MOST_LAMPS);
    const free = new Set(this.own.keys()), cut: { lit: Lit; slot: number }[] = [], wishes: Spread[] = [];
    for (const lit of points) {
      const toward = slopeOf(lit), distance = (slot: number) => { const own = this.own[slot]; return own ? Math.hypot(own.toward[0] - toward[0], own.toward[1] - toward[1]) : 9; };
      const slot = [...free].reduce((best, one) => (distance(one) < distance(best) ? one : best));
      free.delete(slot);
      const wish = spreadFor(toward, slot);
      if (!wish.plan.cut) { this.own[slot] = undefined; continue; }
      if (this.own[slot]?.key !== wish.key) wishes.push(wish);
      if (distance(slot) < 0.12) cut.push({ lit, slot });
    }
    if (this.whole?.key !== wide.key) wishes.unshift(wide);
    if (!this.job && wishes.length > 0) {
      this.job = { spread: wishes[0]!, pair: 0 };
      this.device.queue.writeBuffer(this.buffer('anatomy of one spread', this.job.spread.plan.words.byteLength), 0, this.job.spread.plan.words);
    }
    this.wanted = wishes.filter(wish => wish.key !== this.job?.spread.key || wish.lamp !== this.job.spread.lamp).length;
    if (this.job) this.workOn(encoder, eye, this.job, scene, grids, step, this.whole ? PAIRS_A_FRAME : EYE_PASSES);
    return cut.filter(({ slot }) => this.own[slot]);
  }

  private workOn(encoder: GPUCommandEncoder, eye: EyeRecord, job: Job, scene: EyeScene, grids: SpreadGrids, step: number, pairs: number): void {
    const { plan, lamp } = job.spread, anatomy = this.buffer('anatomy of one spread', plan.words.byteLength);
    const [stepRad, farStep] = lamp === undefined ? [grids.stepRad, FAR_STEP] : [scene.pixelRad, FAR_STEP * step];
    for (let k = 0; k < pairs && job.pair < EYE_PASSES; k++) this.kernel.colourPair(encoder, anatomy, plan, eye, job.pair++, stepRad, farStep);
    if (job.pair < EYE_PASSES) return;
    if (lamp === undefined) {
      this.kernel.assemble(encoder, anatomy, plan, eye, grids);
      this.book.run(encoder, this.passes.sums, new ArrayBuffer(80), [this.kernel.middle, this.unused, this.kernel.nearWaves!, this.kernel.farWaves!, this.unused, this.buffer('sums', 48)], [1, 1], 1);
      this.whole = job.spread;
    } else {
      this.kernel.stamp(encoder, anatomy, plan, eye, lamp, stepRad, farStep, this.buffer('stamps', LAMP_CELLS * 16));
      this.own[lamp] = job.spread;
    }
    this.job = undefined;
  }

  private lampRows(cut: readonly { readonly lit: Lit; readonly slot: number }[]): GPUBuffer {
    const rows = this.buffer('lamps', MOST_LAMPS * 32);
    if (cut.length > 0) this.device.queue.writeBuffer(rows, 0, Float32Array.from(cut.flatMap(({ lit, slot }) => [lit.xPx, lit.yPx, slot, 0, ...lit.fluxRgb, 0])));
    return rows;
  }

  private spreadLight(encoder: GPUCommandEncoder, veiled: Plane, { step, grids, coarse, far }: ReturnType<typeof spreadGrids>, numbers: ArrayBuffer, out: GPUBuffer): void {
    const sheet = (name: string, [width, height]: Pair, stride = width): Plane => ({ buffer: this.buffer(name, stride * height * 16), width, height, stride });
    const coarsePlane = step === 1 ? veiled : sheet('coarse light', coarse);
    if (step > 1) this.transform.smaller(encoder, veiled, step, coarsePlane);
    const farPlane = sheet('far light', far);
    this.transform.smaller(encoder, veiled, step * FAR_STEP, farPlane);
    const waves = (name: string, [w, h]: Pair) => [this.buffer(`${name} A`, w * h * 16), this.buffer(`${name} B`, w * h * 16)] as const;
    const [near] = this.transform.spread(encoder, coarsePlane, this.kernel.nearWaves!, waves('near waves', grids.near), grids.near);
    const [wide] = this.transform.spread(encoder, farPlane, this.kernel.farWaves!, waves('far waves', grids.far), grids.far);
    this.book.run(encoder, this.passes.through, numbers, [veiled.buffer, this.unused, near, wide, this.buffer('sums', 48), out], [veiled.width, veiled.height]);
  }

  private anatomyFor(eye: EyeRecord, moment: EyeMoment, pupilMm: number): GPUBuffer {
    const halves = (seconds: number) => Math.round(seconds * 2) / 2;
    const key = JSON.stringify([eye, moment.squint.toFixed(3), moment.shut.toFixed(3), moment.gazeUpDeg.toFixed(1), halves(moment.tearAgeS), halves(moment.momentS), pupilMm.toFixed(1)]);
    if (key !== this.anatomyKey || !this.plan) {
      this.pieces = lashPieces(eye, moment);
      this.plans.clear();
      this.plan = packAnatomy(eye, moment, pupilMm, [0, 0], this.pieces);
      this.anatomyKey = key;
      this.device.queue.writeBuffer(this.buffer('anatomy', this.plan.words.byteLength), 0, this.plan.words);
    }
    return this.buffer('anatomy', this.plan.words.byteLength);
  }

  private veilOver(encoder: GPUCommandEncoder, eye: EyeRecord, plan: Anatomy, anatomy: GPUBuffer, scene: EyeScene, lights: readonly Lit[], reachRad: number) {
    const { plane, pixelRad } = scene;
    const across = VEIL_ACROSS, down = Math.max(12, Math.round((VEIL_ACROSS * plane.height) / plane.width));
    const buffer = this.buffer('veil', across * down * 32), lit = this.buffer('lit lashes', Math.max(1, plan.lashCount) * 16);
    const lid = eye.lids[0], hair = eye.lids.find(one => one.lashes)?.lashes?.pigment ?? [0, 0];
    const skin = lid ? lidLight(eye.skin, lid.thicknessMm) : { through: NO_LIGHT, lossPerMm: NO_LIGHT, sentBack: NO_LIGHT };
    const numbers = new ArrayBuffer(16 * 27), whole = new Uint32Array(numbers, 0, 4), real = new Float32Array(numbers, 16);
    whole.set([across, down, plan.lashCount, lights.length]);
    const redFirst = (values: readonly number[]) => [values[2]!, values[1]!, values[0]!];
    real.set([
      plane.width * pixelRad, plane.height * pixelRad, reachRad, 0, ...skin.through, 0, ...skin.sentBack, 0, ...skin.lossPerMm, 0, ...scene.meanRgb, 0, ...glareTerms(eye.ageYears, eye.pigment),
      ...redFirst(DARK), hair[0]!, ...redFirst(RED), hair[1]!,
      ...lights.flatMap(one => [...one.toward, 0, ...one.light, 0, one.inView ? 1 : 0, 0, 0, 0]),
    ]);
    if (plan.lashCount > 0) this.book.run(encoder, this.passes.lashes, numbers, [anatomy, this.unused, lit], [plan.lashCount, 1], 64);
    this.book.run(encoder, this.passes.veil, numbers, [anatomy, lit, buffer], [across, down]);
    return { buffer, across, down };
  }

  private seenNumbers(eye: EyeRecord, { plane, pixelRad }: EyeScene, veil: { readonly across: number; readonly down: number }, { step, coarse, far, grids }: ReturnType<typeof spreadGrids>, lamps: number): ArrayBuffer {
    const numbers = new ArrayBuffer(80), whole = new Uint32Array(numbers, 0, 12), real = new Float32Array(numbers, 48);
    whole.set([plane.width, plane.height, plane.stride, step, ...coarse, ...grids.near, ...far, ...grids.far]);
    const inPixels = (degrees = 0) => (degrees * Math.PI) / 180 / pixelRad;
    real.set([inPixels(eye.facets?.apartDeg), FAR_STEP, veil.across, veil.down, inPixels(eye.facets?.acceptDeg), lamps, SPREAD_SIZE, FAR_STEP * step]);
    return numbers;
  }

  private buffer(name: string, size: number): GPUBuffer {
    const kept = this.kept.get(name);
    if (kept && kept.size >= size) return kept;
    kept?.destroy();
    this.book.forget();
    const made = this.device.createBuffer({ label: `Eye ${name}`, size, usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST | GPUBufferUsage.COPY_SRC });
    this.kept.set(name, made);
    return made;
  }
}
