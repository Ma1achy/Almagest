import { eyeSeenCode, eyeVeilCode } from './shaders';
import { DARK, RED } from '../../../../../core/physics/matter/substances/hair';
import { rec709Luma } from '../../../../../core/physics/light/srgb.twin';
import type { CandelaPerM2, Degrees, Millimetres, Pixels, Radians, Seconds, UnitInterval } from '../../../../../core/units';
import type { GpuBrightSource } from '../../picture-layout';
import { partsIn } from '../../../memory/room';
import { PicturesStood } from '../../../../run/level/passing';
import { nextPowerOfTwo } from '../gpu-pack';
import { PassBook, type Pass, type Pipelines } from '../passes.gpu';
import { Transform, type Plane } from '../transform.gpu';
import { EyeKernel, KERNEL_HALF, sheetBytes, type SpreadGrids } from './kernel.gpu';
import { eyeAt } from './motion';
import { lashPieces } from './lashes';
import { packAnatomy, waveWindow, type Anatomy } from './pack';
import type { EyeRecord, EyeState, Pair, Rgb } from './record';
import { lidLight } from './skin';
import { EYE_PASSES, glareTerms, pupilDiameterMm, QUICK_PASSES } from './vision';

export interface EyeScene {
  readonly plane: Plane;
  readonly pixelRad: Radians;
  readonly sources: readonly GpuBrightSource[];
  readonly meanRgb: Rgb;
  readonly adaptingCdM2: CandelaPerM2;
}

const MOST_LIGHTS = 6;
const MOST_LAMPS = 8;
const MOST_SPARE = 2;
const LARGEST_GRID = 1024;
const FINEST_FAR_STEP = 3;
const VEIL_ACROSS = 72;
const CELLS_A_FRAME = 2 * 512 * 512;
const NO_LIGHT: Rgb = [0, 0, 0];

interface Lit extends GpuBrightSource { readonly toward: Rgb; readonly light: Rgb; readonly inView: boolean }
interface Pose { readonly eye: EyeRecord; readonly eyeKey: string; readonly state: EyeState; readonly pupilMm: Millimetres }
interface Spread { readonly key: string; readonly pose: Pose; readonly toward: Pair; readonly plan: Anatomy; readonly sheet: GPUBuffer; readonly opening?: GPUBuffer; readonly madeAtS?: Seconds }
interface Wish { readonly key: string; readonly pose: Pose; readonly toward: Pair; readonly plan: Anatomy; readonly slot?: number }
interface Drawn { readonly spread: Spread; readonly share: UnitInterval }
interface Job { readonly wish: Wish; readonly sheet: GPUBuffer; readonly opening: GPUBuffer; pair: number }

function lightsOf({ plane, pixelRad, sources }: EyeScene): readonly Lit[] {
  return [...sources].sort((a, b) => rec709Luma(b.fluxRgb) - rec709Luma(a.fluxRgb)).map(source => {
    const { xPx, yPx, fluxRgb: [r, g, b] } = source, scale = pixelRad * pixelRad;
    const x = (xPx - (plane.width - 1) / 2) * pixelRad, y = ((plane.height - 1) / 2 - yPx) * pixelRad, length = Math.hypot(x, y, 1);
    return { ...source, toward: [x / length, y / length, 1 / length], light: [r * scale, g * scale, b * scale], inView: xPx >= 0 && yPx >= 0 && xPx <= plane.width - 1 && yPx <= plane.height - 1 };
  });
}

const slopeOf = ({ toward: [x, y, z] }: Lit): Pair => [Math.round((50 * x) / z) / 50, Math.round((50 * y) / z) / 50];

interface Layout { readonly step: number; readonly grids: SpreadGrids; readonly coarse: Pair; readonly far: Pair }

export function spreadGrids(width: Pixels, height: Pixels, pixelRad: Radians): Layout {
  const larger = Math.max(width, height);
  let step = 1;
  while (nextPowerOfTwo(Math.ceil(larger / step) + KERNEL_HALF) > LARGEST_GRID) step++;
  const farStep = Math.max(FINEST_FAR_STEP, Math.ceil(larger / step / KERNEL_HALF));
  const shrunk = (by: number): Pair => [Math.ceil(width / by), Math.ceil(height / by)], coarse = shrunk(step), far = shrunk(step * farStep);
  const grid = ([w, h]: Pair): Pair => [nextPowerOfTwo(w + KERNEL_HALF), nextPowerOfTwo(h + KERNEL_HALF)];
  return { step, coarse, far, grids: { near: grid(coarse), far: grid(far), stepRad: pixelRad * step, farStep } };
}

const MOST_READY = 4;
// source: ESTIMATE of a change too slow to be seen as a jump; following lids that move must be quicker
const EASES_S = { fine: 0.15, quick: 0.03 };
// source: ESTIMATE of what is not noticed: lids .1 mm, pupil .15 mm, one degree of gaze
const alike = (a: Pose, b: Pose) => a.eyeKey === b.eyeKey && Math.abs(a.state.squint - b.state.squint) < 0.03 && Math.abs(a.state.shut - b.state.shut) < 0.012
  && Math.abs(a.pupilMm - b.pupilMm) < 0.15 && Math.abs(a.state.gazeUpDeg - b.state.gazeUpDeg) < 1;
const keyOf = ({ eyeKey, state, pupilMm }: Pose, plan: Anatomy, toward: Pair) =>
  [eyeKey, state.squint, state.shut, state.gazeUpDeg, pupilMm, plan.windowMm, plan.grid, toward].join('|');

const ROUND_THE_PUPIL_MM = 4.8;

export class EyeSight {
  private readonly book: PassBook;
  private readonly transform: Transform;
  private readonly kernel: EyeKernel;
  private readonly unused: GPUBuffer;
  private readonly passes: Readonly<Record<'lashes' | 'veil' | 'behind' | 'sums' | 'through' | 'ease', Pass>>;
  private readonly kept = new Map<string, GPUBuffer>();
  private anatomyKey = '';
  private plan?: Anatomy;
  private pieces?: ReturnType<typeof lashPieces>;
  private readonly own: (Spread | undefined)[] = new Array<Spread | undefined>(MOST_LAMPS).fill(undefined);
  private ready: Spread[] = [];
  private quick?: Spread;
  private whole?: Spread;
  private lastPose?: Pose;
  private eyeKey?: { readonly eye: EyeRecord; readonly key: string };
  private spare: GPUBuffer[] = [];
  private filterKey = '';
  private job?: Job;
  private wanted = 0;
  private start?: Pick<Job, 'pair'> & Omit<Wish, 'slot'>;
  private nowS: Seconds = 0;
  private readonly pictures = new PicturesStood();
  private stoodMs = 0;
  private fined = false;
  private eased?: { readonly key: string; readonly grids: string; readonly fromS: Seconds; readonly atS: Seconds };
  private heldSince?: Seconds;

  constructor(private readonly device: GPUDevice, pipelines?: Pipelines, private readonly eases = false) {
    this.book = new PassBook(device, 'Eye', pipelines);
    this.unused = device.createBuffer({ label: 'Eye unused', size: 256, usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST });
    this.transform = new Transform(device, this.book, this.unused);
    this.kernel = new EyeKernel(device, this.book, this.transform, this.unused, pipelines);
    const veil = device.createShaderModule({ label: 'Eye veil', code: eyeVeilCode });
    const seen = device.createShaderModule({ label: 'Eye seen', code: eyeSeenCode });
    const last = (entry: string) => this.book.pass(seen, entry, ['read', 'read', 'read', 'read', 'read', 'write']);
    this.passes = {
      lashes: this.book.pass(veil, 'light_lashes', ['read', 'read', 'write']), veil: this.book.pass(veil, 'veil_over_view', ['read', 'read', 'write']),
      behind: last('behind_veil'), sums: last('spread_sums'), through: last('through_eye'), ease: last('ease_in'),
    };
  }

  get bytes(): number {
    return this.book.bytes + this.kernel.bytes + this.unused.size + [...this.kept.values(), ...this.sheets()].reduce((sum, buffer) => sum + buffer.size, 0);
  }

  get finedOnce(): boolean { return this.fined; }
  get waiting(): number { return this.wanted + (this.job ? 1 : 0); }

  opens(encoder: GPUCommandEncoder, eye: EyeRecord, state: EyeState, { plane, pixelRad, adaptingCdM2 }: EyeScene): boolean {
    if (this.whole) return true;
    const { grids } = spreadGrids(plane.width, plane.height, pixelRad);
    if (!this.start) {
      const pose = { eye, eyeKey: this.keyOfEye(eye), state: eyeAt(eye, state), pupilMm: eye.pupilMm ?? pupilDiameterMm(adaptingCdM2, eye.ageYears) }, toward: Pair = [0, 0];
      this.anatomyFor(eye, pose.state, pose.pupilMm, pixelRad);
      const plan = packAnatomy(eye, pose.state, pose.pupilMm, toward, pixelRad, this.pieces, true);
      this.start = { pose, toward, plan, key: keyOf(pose, plan, toward), pair: 0 };
    }
    const { start } = this, { pose, toward, plan, key } = start;
    if (start.pair <= QUICK_PASSES) this.quickPairs(encoder, plan, eye, start.pair, ++start.pair, grids.stepRad);
    else {
      this.whole = this.quick = { key, pose, toward, plan, sheet: this.buffer('quick sheet', sheetBytes(plan)), opening: this.buffer('quick opening', 16 * plan.grid ** 2) };
      this.lastPose = pose;
      this.start = undefined;
      this.makeFilter(encoder, this.buffer('anatomy', this.plan!.words.byteLength), eye, grids);
    }
    this.book.upload();
    return false;
  }

  encode(encoder: GPUCommandEncoder, eye: EyeRecord, state: EyeState, scene: EyeScene, out: GPUBuffer): void {
    this.nowS = state.momentS;
    this.stoodMs = 1000 * this.pictures.next(this.nowS);
    const now = eyeAt(eye, state), lights = lightsOf(scene), { plane, pixelRad } = scene, size = [plane.width, plane.height] as const;
    const pupilMm = eye.pupilMm ?? pupilDiameterMm(scene.adaptingCdM2, eye.ageYears);
    const anatomy = this.anatomyFor(eye, now, pupilMm, pixelRad);
    const layout = spreadGrids(...size, pixelRad);
    const veil = this.veilOver(encoder, eye, this.plan!, anatomy, scene, lights.slice(0, MOST_LIGHTS));
    const shut = now.shut > 0.995;
    const lamps = shut ? [] : this.makeSpreads(encoder, { eye, eyeKey: this.keyOfEye(eye), state: now, pupilMm }, pixelRad, lights, layout);
    if (this.eases) this.easeIn(encoder, layout, this.nowS);
    const rows = this.buffer('lamps', MOST_LAMPS * 32);
    if (lamps.length > 0) this.device.queue.writeBuffer(rows, 0, Float32Array.from(lamps.flatMap(({ lit }) => [lit.xPx, lit.yPx, 0, 0, ...lit.fluxRgb, 0])));
    const numbers = this.seenNumbers(eye, scene, veil, layout, lamps.length);
    const veiled = shut ? out : this.buffer('veiled', plane.stride * plane.height * 16);
    this.book.run(encoder, this.passes.behind, numbers, [plane.buffer, veil.buffer, rows, this.unused, this.unused, veiled], size);
    if (!shut) {
      this.spreadLight(encoder, { ...plane, buffer: veiled }, layout, numbers, out);
      const facetPx = this.inPixels(pixelRad, eye.facets?.apartDeg);
      for (const { lit, drawn } of lamps) for (const { spread, share } of drawn) {
        const [r, g, b] = lit.fluxRgb, fluxRgb: Rgb = [r * share, g * share, b * share];
        this.kernel.lampSeen(encoder, anatomy, spread.plan, eye, spread.sheet, { size, stride: plane.stride, pixelRad, at: [lit.xPx, lit.yPx], fluxRgb, facetPx, veil }, out);
      }
    }
    this.book.upload();
  }

  encodeOpening(encoder: GPUCommandEncoder, eye: EyeRecord, size: readonly [Pixels, Pixels], out: GPUBuffer): boolean {
    const shown = this.whole;
    if (!shown?.opening) return false;
    const acrossMm = Math.min(shown.plan.windowMm, 2 * shown.plan.pupilRadiusMm + ROUND_THE_PUPIL_MM);
    this.kernel.drawOpening(encoder, shown.plan, shown.opening, size, acrossMm, Math.max(0.1, 1.5 * Math.hypot(...Object.values(eye.waveUm).flat())), out);
    return true;
  }

  destroy(): void {
    for (const buffer of [...this.kept.values(), ...this.sheets()]) buffer.destroy();
    this.kernel.destroy();
    this.unused.destroy();
    this.book.destroy();
  }

  private makeSpreads(encoder: GPUCommandEncoder, pose: Pose, pixelRad: Radians, lights: readonly Lit[], layout: Layout): readonly { readonly lit: Lit; readonly drawn: readonly Drawn[] }[] {
    const { stepRad } = layout.grids, disc = lights.find(lit => lit.inView && (lit.radiusPx ?? 0) > 1), straight = disc ? slopeOf(disc) : [0, 0] as const;
    const points = lights.filter(lit => lit.inView && (lit.radiusPx ?? 0) <= 1).slice(0, MOST_LAMPS);
    const { windowMm, grid } = waveWindow(pose.eye, pose.pupilMm, pixelRad), fits = (one: Spread) => one.plan.grid === grid && Math.abs(one.plan.windowMm - windowMm) < 0.4 && alike(one.pose, pose);
    const held = this.ready.find(one => fits(one) && String(one.toward) === String(straight));
    const still = !this.lastPose || alike(this.lastPose, pose), wishes: Wish[] = [];
    this.lastPose = pose;
    if (held) this.ready = [held, ...this.ready.filter(one => one !== held)];
    else {
      this.quickSpread(encoder, pose, straight, pixelRad, stepRad);
      if (still) wishes.push(this.wishFor(pose, straight, pixelRad));
    }
    this.whole = held ?? this.quick!;
    const atS = this.nowS;
    this.heldSince = held ? this.heldSince ?? atS : undefined;
    const fine = this.easedShare(this.heldSince, atS);
    this.fined ||= !!held && fine > 0.98;
    const drawnWith = points.map(lit => {
      const own = held ? this.lampSpread(slopeOf(lit), held, pixelRad, wishes) : undefined, now = this.easedShare(own?.madeAtS, atS);
      const parts = own ? [{ spread: own, share: fine * now }, { spread: held!, share: fine * (1 - now) }, { spread: this.quick ?? own, share: 1 - fine }] : [{ spread: this.whole!, share: 1 }];
      return { lit, drawn: parts.filter(({ share }) => share > 0.003) };
    });
    this.wanted = held ? wishes.length : Math.max(1, wishes.length);
    if (this.job && (held || wishes.length > 0) && !wishes.some(({ toward, pose: wanted }) => String(toward) === String(this.job!.wish.toward) && alike(wanted, this.job!.wish.pose))) this.dropJob();
    const wish = wishes[0];
    if (!this.job && wish) {
      this.job = { wish, sheet: this.sheetOf(sheetBytes(wish.plan)), opening: this.sheetOf(16 * wish.plan.grid ** 2), pair: 0 };
      this.device.queue.writeBuffer(this.buffer('anatomy of one spread', wish.plan.words.byteLength), 0, wish.plan.words);
    }
    if (this.job) this.workOn(encoder, this.job, stepRad);
    this.makeFilter(encoder, this.buffer('anatomy', this.plan!.words.byteLength), pose.eye, layout.grids);
    return drawnWith;
  }

  private lampSpread(toward: Pair, held: Spread, pixelRad: Radians, wishes: Wish[]): Spread {
    if (String(toward) === String(held.toward)) return held;
    const away = (own?: Spread) => (own ? Math.hypot(own.toward[0] - toward[0], own.toward[1] - toward[1]) : 9), current = (own?: Spread) => own?.pose === held.pose;
    const mine = this.own.find(own => own && current(own) && away(own) === 0);
    if (mine) return mine;
    const taken = new Set(wishes.map(({ slot }) => slot)), free = [...this.own.keys()].filter(slot => !taken.has(slot));
    const slot = free.find(one => !current(this.own[one])) ?? free.reduce((far, one) => (away(this.own[one]) > away(this.own[far]) ? one : far), free[0]!);
    if (!wishes.some(wish => String(wish.toward) === String(toward))) wishes.push({ ...this.wishFor(held.pose, toward, pixelRad), slot });
    const nearest = this.own.filter(own => current(own)).reduce<Spread | undefined>((best, own) => (away(own) < away(best) ? own : best), undefined);
    return away(nearest) < 0.12 ? nearest! : held;
  }

  private wishFor(pose: Pose, toward: Pair, pixelRad: Radians): Wish {
    const plan = packAnatomy(pose.eye, pose.state, pose.pupilMm, toward, pixelRad);
    return { key: keyOf(pose, plan, toward), pose, toward, plan };
  }

  private quickSpread(encoder: GPUCommandEncoder, pose: Pose, toward: Pair, pixelRad: Radians, stepRad: Radians): void {
    if (this.quick && alike(this.quick.pose, pose) && String(this.quick.toward) === String(toward)) return;
    const plan = packAnatomy(pose.eye, pose.state, pose.pupilMm, toward, pixelRad, this.pieces, true), key = keyOf(pose, plan, toward);
    this.quick = { key, pose, toward, plan, ...this.quickPairs(encoder, plan, pose.eye, 0, QUICK_PASSES + 1, stepRad) };
  }

  private quickPairs(encoder: GPUCommandEncoder, plan: Anatomy, eye: EyeRecord, from: number, to: number, stepRad: Radians): Pick<Spread, 'sheet' | 'opening'> {
    const sheet = this.buffer('quick sheet', sheetBytes(plan)), opening = this.buffer('quick opening', 16 * plan.grid ** 2), anatomy = this.buffer('quick anatomy', plan.words.byteLength);
    if (from === 0) this.device.queue.writeBuffer(anatomy, 0, plan.words);
    for (let pair = from; pair < Math.min(to, QUICK_PASSES); pair++) this.kernel.colourPair(encoder, anatomy, plan, eye, pair, opening, sheet);
    if (to > QUICK_PASSES) this.kernel.finish(encoder, anatomy, plan, eye, sheet, stepRad);
    return { sheet, opening };
  }

  private easedShare(sinceS: Seconds | undefined, atS: Seconds): UnitInterval {
    return this.eases && sinceS !== undefined ? 1 - Math.exp(Math.min(0, sinceS - atS) / EASES_S.fine) : 1;
  }

  private easeIn(encoder: GPUCommandEncoder, { grids: { near, far } }: Layout, atS: Seconds): void {
    const before = this.eased, grids = [near, far].join('x'), sums = this.buffer('sums', 48), constant = this.whole?.plan.quick ? EASES_S.quick : EASES_S.fine;
    const fresh = !before || before.grids !== grids || atS < before.atS;
    const fromS = !fresh && before.key === this.filterKey ? before.fromS : atS;
    if (!fresh && atS - fromS > 7 * constant && before.atS - fromS > 7 * constant) return;
    this.eased = { key: this.filterKey, grids, fromS, atS };
    const last = atS - fromS > 7 * constant, share = fresh || last ? 1 : 1 - Math.exp(-(atS - before.atS) / constant);
    const pairs: readonly (readonly [string, GPUBuffer, Pair])[] = [['near shown', this.kernel.nearWaves!, near], ['far shown', this.kernel.farWaves!, far], ['sums shown', sums, [3, 1]]];
    for (const [name, made, size] of pairs) {
      const numbers = new ArrayBuffer(80);
      new Uint32Array(numbers, 0, 2).set(size);
      new Float32Array(numbers, 48, 1)[0] = share;
      this.book.run(encoder, this.passes.ease, numbers, [this.unused, this.unused, made, this.unused, this.unused, this.buffer(name, size[0] * size[1] * 16)], size);
    }
  }

  private filterOf(name: 'near' | 'far' | 'sums'): GPUBuffer {
    if (this.eases) return this.kept.get(`${name} shown`)!;
    return name === 'sums' ? this.buffer('sums', 48) : name === 'near' ? this.kernel.nearWaves! : this.kernel.farWaves!;
  }

  private workOn(encoder: GPUCommandEncoder, job: Job, stepRad: Radians): void {
    const { plan, slot, key, toward, pose } = job.wish, anatomy = this.buffer('anatomy of one spread', plan.words.byteLength);
    const pairs = Math.max(1, Math.floor(CELLS_A_FRAME / plan.grid ** 2)) * partsIn(this.stoodMs);
    for (let k = 0; k < pairs && job.pair < EYE_PASSES; k++) this.kernel.colourPair(encoder, anatomy, plan, pose.eye, job.pair++, job.opening, job.sheet);
    if (job.pair < EYE_PASSES) return;
    this.kernel.finish(encoder, anatomy, plan, pose.eye, job.sheet, stepRad);
    const made: Spread = { key, pose, toward, plan, sheet: job.sheet, opening: slot === undefined ? job.opening : undefined, madeAtS: this.nowS };
    if (slot === undefined) {
      this.ready.unshift(made);
      for (const old of this.ready.splice(MOST_READY)) this.spare.push(old.sheet, old.opening!);
    } else {
      const old = this.own[slot];
      this.spare.push(job.opening, ...(old ? [old.sheet] : []));
      this.own[slot] = made;
    }
    this.job = undefined;
  }

  private makeFilter(encoder: GPUCommandEncoder, anatomy: GPUBuffer, eye: EyeRecord, grids: SpreadGrids): void {
    const whole = this.whole!, key = [whole.key, grids.near, grids.far, grids.stepRad].join('|');
    if (key === this.filterKey) return;
    this.filterKey = key;
    this.kernel.assemble(encoder, anatomy, whole.plan, eye, whole.sheet, grids);
    this.book.run(encoder, this.passes.sums, new ArrayBuffer(80), [this.kernel.middle, this.unused, this.kernel.nearWaves!, this.kernel.farWaves!, this.unused, this.buffer('sums', 48)], [1, 1], 1);
  }

  private dropJob(): void {
    if (this.job) this.spare.push(this.job.sheet, this.job.opening);
    this.job = undefined;
  }

  private sheets(): readonly GPUBuffer[] {
    return [...this.spare, ...(this.job ? [this.job.sheet, this.job.opening] : []), ...[...this.ready, ...this.own].flatMap(spread => (spread ? [spread.sheet, ...(spread.opening ? [spread.opening] : [])] : []))];
  }

  private sheetOf(size: number): GPUBuffer {
    const fitting = this.spare.find(one => one.size === size);
    this.spare = this.spare.filter(one => one !== fitting);
    while (this.spare.length > MOST_SPARE) this.spare.shift()!.destroy();
    if (fitting) return fitting;
    this.book.forget();
    return this.device.createBuffer({ label: 'Eye spread sheet', size, usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST | GPUBufferUsage.COPY_SRC });
  }

  private spreadLight(encoder: GPUCommandEncoder, veiled: Plane, { step, grids, coarse, far }: Layout, numbers: ArrayBuffer, out: GPUBuffer): void {
    const sheet = (name: string, [width, height]: Pair, stride = width): Plane => ({ buffer: this.buffer(name, stride * height * 16), width, height, stride });
    const coarsePlane = step === 1 ? veiled : sheet('coarse light', coarse);
    if (step > 1) this.transform.smaller(encoder, veiled, step, coarsePlane);
    const farPlane = sheet('far light', far);
    this.transform.smaller(encoder, veiled, step * grids.farStep, farPlane);
    const waves = (name: string, [w, h]: Pair) => [this.buffer(`${name} A`, w * h * 16), this.buffer(`${name} B`, w * h * 16)] as const;
    const [near] = this.transform.spread(encoder, coarsePlane, this.filterOf('near'), waves('near waves', grids.near), grids.near);
    const [wide] = this.transform.spread(encoder, farPlane, this.filterOf('far'), waves('far waves', grids.far), grids.far);
    this.book.run(encoder, this.passes.through, numbers, [veiled.buffer, this.unused, near, wide, this.filterOf('sums'), out], [veiled.width, veiled.height]);
  }

  private anatomyFor(eye: EyeRecord, now: EyeState, pupilMm: Millimetres, pixelRad: Radians): GPUBuffer {
    const key = [this.keyOfEye(eye), now.squint, now.shut, now.gazeUpDeg, pupilMm, pixelRad].join('|');
    if (key !== this.anatomyKey || !this.plan) {
      this.pieces = lashPieces(eye, now);
      this.plan = packAnatomy(eye, now, pupilMm, [0, 0], pixelRad, this.pieces);
      this.anatomyKey = key;
      this.device.queue.writeBuffer(this.buffer('anatomy', this.plan.words.byteLength), 0, this.plan.words);
    }
    return this.buffer('anatomy', this.plan.words.byteLength);
  }

  private veilOver(encoder: GPUCommandEncoder, eye: EyeRecord, plan: Anatomy, anatomy: GPUBuffer, scene: EyeScene, lights: readonly Lit[]) {
    const { plane, pixelRad } = scene;
    const across = VEIL_ACROSS, down = Math.max(12, Math.round((VEIL_ACROSS * plane.height) / plane.width));
    const buffer = this.buffer('veil', across * down * 32), lit = this.buffer('lit lashes', Math.max(1, plan.lashCount) * 16);
    const lid = eye.lids[0], hair = eye.lids.find(one => one.lashes)?.lashes?.pigment ?? [0, 0];
    const skin = lid ? lidLight(eye.skin, lid.thicknessMm) : { through: NO_LIGHT, lossPerMm: NO_LIGHT, sentBack: NO_LIGHT };
    const numbers = new ArrayBuffer(16 * 27), whole = new Uint32Array(numbers, 0, 4), real = new Float32Array(numbers, 16);
    whole.set([across, down, plan.lashCount, lights.length]);
    const redFirst = (values: readonly number[]) => [values[2]!, values[1]!, values[0]!];
    real.set([
      plane.width * pixelRad, plane.height * pixelRad, 0, 0, ...skin.through, 0, ...skin.sentBack, 0, ...skin.lossPerMm, 0, ...scene.meanRgb, 0, ...glareTerms(eye.ageYears, eye.pigment),
      ...redFirst(DARK), hair[0]!, ...redFirst(RED), hair[1]!,
      ...lights.flatMap(one => [...one.toward, 0, ...one.light, 0, one.inView ? 1 : 0, 0, 0, 0]),
    ]);
    if (plan.lashCount > 0) this.book.run(encoder, this.passes.lashes, numbers, [anatomy, this.unused, lit], [plan.lashCount, 1], 64);
    this.book.run(encoder, this.passes.veil, numbers, [anatomy, lit, buffer], [across, down]);
    return { buffer, across, down };
  }

  private keyOfEye(eye: EyeRecord): string {
    const { pupilMm: _, ...rest } = eye;
    if (this.eyeKey?.eye !== eye) this.eyeKey = { eye, key: JSON.stringify(rest) };
    return this.eyeKey.key;
  }

  private inPixels(pixelRad: Radians, degrees: Degrees = 0): Pixels { return (degrees * Math.PI) / 180 / pixelRad; }

  private seenNumbers(eye: EyeRecord, { plane, pixelRad }: EyeScene, veil: { readonly across: number; readonly down: number }, { step, coarse, far, grids }: Layout, lamps: number): ArrayBuffer {
    const numbers = new ArrayBuffer(80);
    new Uint32Array(numbers, 0, 12).set([plane.width, plane.height, plane.stride, step, ...coarse, ...grids.near, ...far, ...grids.far]);
    new Float32Array(numbers, 48).set([this.inPixels(pixelRad, eye.facets?.apartDeg), grids.farStep, veil.across, veil.down, this.inPixels(pixelRad, eye.facets?.acceptDeg), lamps]);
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
