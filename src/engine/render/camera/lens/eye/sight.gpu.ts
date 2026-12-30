import { DARK, HAIR_AT, RED, sentByHair } from '../../../../../core/physics/matter/substances/hair';
import { rec709Luma } from '../../../../../core/physics/light/srgb.twin';
import type { CandelaPerM2, Pixels } from '../../../../../core/units';
import anatomyWgsl from '../../shaders/eye/anatomy.wgsl?raw';
import seenWgsl from '../../shaders/eye/seen.wgsl?raw';
import veilWgsl from '../../shaders/eye/veil.wgsl?raw';
import { nextPowerOfTwo } from '../gpu-pack';
import { PassBook, type Pass } from '../passes.gpu';
import { Transform, type Plane } from '../transform.gpu';
import { EyeKernel, FAR_STEP, SPREAD_SIZE, type SpreadGrids } from './kernel.gpu';
import { eyeAt, type EyeMoment } from './motion';
import { packAnatomy, type Anatomy } from './pack';
import type { EyeRecord, EyeState, Pair, Rgb } from './record';
import { lightSentBack, lightThroughLid, type SkinNumbers } from './skin';
import { EYE_PASSES, glareTerms, pupilDiameterMm } from './vision';

export interface EyeLamp { readonly xPx: Pixels; readonly yPx: Pixels; readonly fluxRgb: Rgb }
export interface EyeScene {
  readonly plane: Plane;
  readonly pixelRad: number;
  readonly lamps: readonly EyeLamp[];
  readonly meanRgb: Rgb;
  readonly adaptingCdM2: CandelaPerM2;
}

const MOST_LAMPS = 6;
const LARGEST_GRID = 1024;
const VEIL_ACROSS = 72;
const DARKEST: Rgb = [0, 0, 0];

interface Lit { readonly toward: Rgb; readonly light: Rgb; readonly inView: boolean }

function lampsOf({ plane, pixelRad, lamps }: EyeScene): readonly Lit[] {
  return [...lamps].sort((a, b) => rec709Luma(b.fluxRgb) - rec709Luma(a.fluxRgb)).slice(0, MOST_LAMPS).map(({ xPx, yPx, fluxRgb }) => {
    const x = (xPx - (plane.width - 1) / 2) * pixelRad, y = ((plane.height - 1) / 2 - yPx) * pixelRad, length = Math.hypot(x, y, 1);
    const scale = pixelRad * pixelRad;
    return { toward: [x / length, y / length, 1 / length], light: [fluxRgb[0] * scale, fluxRgb[1] * scale, fluxRgb[2] * scale], inView: xPx >= 0 && yPx >= 0 && xPx < plane.width && yPx < plane.height };
  });
}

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
  private readonly passes: Readonly<Record<'lashes' | 'veil' | 'behind' | 'sums' | 'through', Pass>>;
  private readonly kept = new Map<string, GPUBuffer>();
  private anatomyKey = '';
  private kernelKey = '';
  private stale = 0;
  private nextPair = 0;
  private plan?: Anatomy;

  constructor(private readonly device: GPUDevice, private readonly skin?: SkinNumbers) {
    this.book = new PassBook(device, 'Eye');
    this.unused = device.createBuffer({ label: 'Eye unused', size: 256, usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST });
    this.transform = new Transform(device, this.book, this.unused);
    this.kernel = new EyeKernel(device, this.book, this.transform, this.unused);
    const veil = device.createShaderModule({ label: 'Eye veil', code: anatomyWgsl + veilWgsl });
    const seen = device.createShaderModule({ label: 'Eye seen', code: seenWgsl });
    const last = (entry: string) => this.book.pass(seen, entry, ['read', 'read', 'read', 'read', 'read', 'write']);
    this.passes = {
      lashes: this.book.pass(veil, 'light_lashes', ['read', 'read', 'write']), veil: this.book.pass(veil, 'veil_over_view', ['read', 'read', 'write']),
      behind: last('behind_veil'), sums: last('spread_sums'), through: last('through_eye'),
    };
  }

  get bytes(): number {
    return this.book.bytes + this.kernel.bytes + this.unused.size + [...this.kept.values()].reduce((sum, buffer) => sum + buffer.size, 0);
  }

  encode(encoder: GPUCommandEncoder, eye: EyeRecord, state: EyeState, scene: EyeScene, out: GPUBuffer): void {
    const moment = eyeAt(eye, state), lamps = lampsOf(scene);
    const { plan, anatomy } = this.anatomyFor(eye, moment, scene, lamps);
    const { plane } = scene;
    const veiledSize = plane.stride * plane.height * 16;
    const layout = spreadGrids(plane.width, plane.height, scene.pixelRad);
    const veil = this.veilOver(encoder, eye, plan, anatomy, scene, lamps, layout.grids.stepRad * FAR_STEP * (SPREAD_SIZE >> 1));
    const shut = moment.shut > 0.995;
    const veiled = shut ? out : this.buffer('veiled', veiledSize);
    const numbers = this.seenNumbers(eye, scene, veil, layout);
    this.book.run(encoder, this.passes.behind, numbers, [plane.buffer, veil.buffer, this.unused, this.unused, this.unused, veiled], [plane.width, plane.height]);
    if (!shut) this.spreadLight(encoder, eye, plan, anatomy, { ...plane, buffer: veiled }, layout, numbers, out);
    this.book.upload();
  }

  destroy(): void {
    for (const buffer of this.kept.values()) buffer.destroy();
    this.kernel.destroy();
    this.unused.destroy();
    this.book.destroy();
  }

  private spreadLight(encoder: GPUCommandEncoder, eye: EyeRecord, plan: Anatomy, anatomy: GPUBuffer, veiled: Plane, layout: ReturnType<typeof spreadGrids>, numbers: ArrayBuffer, out: GPUBuffer): void {
    const { step, grids, coarse, far } = layout;
    const key = `${this.anatomyKey}|${grids.stepRad}|${grids.near}|${grids.far}`;
    const first = this.kernelKey === '';
    if (key !== this.kernelKey) { this.kernelKey = key; this.stale = EYE_PASSES; }
    const sums = this.buffer('sums', 48);
    if (this.stale > 0) {
      for (let k = 0; k < (first ? EYE_PASSES : 1); k++, this.stale--) {
        this.kernel.colourPair(encoder, anatomy, plan, eye, this.nextPair, grids.stepRad);
        this.nextPair = (this.nextPair + 1) % EYE_PASSES;
      }
      this.kernel.assemble(encoder, anatomy, plan, eye, grids);
      this.book.run(encoder, this.passes.sums, numbers, [this.kernel.middle, this.unused, this.kernel.nearWaves!, this.kernel.farWaves!, this.unused, sums], [1, 1], 1);
    }
    const sheet = (name: string, [width, height]: Pair, stride = width): Plane => ({ buffer: this.buffer(name, stride * height * 16), width, height, stride });
    const coarsePlane = step === 1 ? veiled : sheet('coarse light', coarse);
    if (step > 1) this.transform.smaller(encoder, veiled, step, coarsePlane);
    const farPlane = sheet('far light', far);
    this.transform.smaller(encoder, veiled, step * FAR_STEP, farPlane);
    const waves = (name: string, [w, h]: Pair) => [this.buffer(`${name} A`, w * h * 16), this.buffer(`${name} B`, w * h * 16)] as const;
    const [near] = this.transform.spread(encoder, coarsePlane, this.kernel.nearWaves!, waves('near waves', grids.near), grids.near);
    const [wide] = this.transform.spread(encoder, farPlane, this.kernel.farWaves!, waves('far waves', grids.far), grids.far);
    this.book.run(encoder, this.passes.through, numbers, [veiled.buffer, this.unused, near, wide, sums, out], [veiled.width, veiled.height]);
  }

  private anatomyFor(eye: EyeRecord, moment: EyeMoment, scene: EyeScene, lamps: readonly Lit[]) {
    const unrest = moment.momentS === 0 ? 0 : 0.08 * Math.sin(1.55 * moment.momentS) + 0.04 * Math.cos(0.62 * moment.momentS + 0.8);
    const pupilMm = (eye.pupilMm ?? pupilDiameterMm(scene.adaptingCdM2, eye.ageYears)) + unrest;
    const lamp = lamps.find(one => one.inView);
    const toward: Pair = lamp ? [lamp.toward[0] / lamp.toward[2], lamp.toward[1] / lamp.toward[2]] : [0, 0];
    const key = JSON.stringify([eye, moment.squint.toFixed(3), moment.shut.toFixed(3), moment.gazeUpDeg.toFixed(1), moment.tearAgeS.toFixed(1), moment.momentS === 0 ? 0 : moment.momentS.toFixed(1), pupilMm.toFixed(2), toward.map(x => x.toFixed(2))]);
    if (key !== this.anatomyKey || !this.plan) {
      this.plan = packAnatomy(eye, moment, pupilMm, toward);
      this.anatomyKey = key;
      this.device.queue.writeBuffer(this.buffer('anatomy', this.plan.words.byteLength), 0, this.plan.words);
    }
    return { plan: this.plan, anatomy: this.buffer('anatomy', this.plan.words.byteLength) };
  }

  private veilOver(encoder: GPUCommandEncoder, eye: EyeRecord, plan: Anatomy, anatomy: GPUBuffer, scene: EyeScene, lamps: readonly Lit[], reachRad: number) {
    const { plane, pixelRad } = scene;
    const across = VEIL_ACROSS, down = Math.max(12, Math.round((VEIL_ACROSS * plane.height) / plane.width));
    const buffer = this.buffer('veil', across * down * 32), lit = this.buffer('lit lashes', Math.max(1, plan.lashCount) * 16);
    const lid = eye.lids[0], hair = eye.lids.find(one => one.lashes)?.lashes?.pigment ?? [0, 0];
    const through = this.skin && lid ? lightThroughLid(this.skin, lid.thicknessMm) : DARKEST, back = this.skin ? lightSentBack(this.skin) : DARKEST;
    const numbers = new ArrayBuffer(16 * 27), whole = new Uint32Array(numbers, 0, 4), real = new Float32Array(numbers, 16);
    whole.set([across, down, plan.lashCount, lamps.length]);
    const redFirst = (values: readonly number[]) => [values[2]!, values[1]!, values[0]!];
    real.set([
      plane.width * pixelRad, plane.height * pixelRad, reachRad, 0, ...through, 0, ...back, 0, ...scene.meanRgb, 0, ...glareTerms(eye.ageYears, eye.pigment),
      ...redFirst(DARK), hair[0]!, ...redFirst(RED), hair[1]!, ...redFirst(HAIR_AT.map(um => sentByHair(hair[0]!, hair[1]!, um))), 0,
      ...lamps.flatMap(one => [...one.toward, 0, ...one.light, 0, one.inView ? 1 : 0, 0, 0, 0]),
    ]);
    if (plan.lashCount > 0) this.book.run(encoder, this.passes.lashes, numbers, [anatomy, this.unused, lit], [plan.lashCount, 1], 64);
    this.book.run(encoder, this.passes.veil, numbers, [anatomy, lit, buffer], [across, down]);
    return { buffer, across, down };
  }

  private seenNumbers(eye: EyeRecord, { plane, pixelRad }: EyeScene, veil: { readonly across: number; readonly down: number }, { step, coarse, far, grids }: ReturnType<typeof spreadGrids>): ArrayBuffer {
    const numbers = new ArrayBuffer(80), whole = new Uint32Array(numbers, 0, 12), real = new Float32Array(numbers, 48);
    whole.set([plane.width, plane.height, plane.stride, step, ...coarse, ...grids.near, ...far, ...grids.far]);
    const inPixels = (degrees = 0) => (degrees * Math.PI) / 180 / pixelRad;
    real.set([inPixels(eye.facets?.apartDeg), FAR_STEP, veil.across, veil.down, inPixels(eye.facets?.acceptDeg)]);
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
