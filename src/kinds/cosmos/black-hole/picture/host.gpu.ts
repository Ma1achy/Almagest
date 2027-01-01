import { len, scale, sub, type Vector3 } from '../../../../core/math/vec';
import { Table } from '../../../../core/memory/table';
import { attempt, succeeded, type Result } from '../../../../core/result';
import { heard } from '../../../../core/workers/spawn';
import { worldShare } from '../../../../engine/render/camera/meter/share';
import { viewOf } from '../../../../engine/render/camera/meter/world-fills';
import { cameraFocalPx } from '../../../../engine/render/camera/flight/state';
import type { FlatFrame, Host } from '../../../../engine/render/frame/hosts';
import type { Lease } from '../../../../engine/render/gpu/lease.gpu';
import { compiled, computePipeline, type PipelineFault } from '../../../../engine/render/gpu/pipelines.gpu';
import { BandClock, cellsOf, columnsOf, PARTS, workOn, type Round } from '../../../../engine/render/light/band-clock.gpu';
import { CarriedHits, KEPT_BYTES } from '../../../../engine/render/light/carried/pass.gpu';
import { bodyIn, placeThen, sameView, type CarriedView } from '../../../../engine/render/light/carried/view';
import { HEATS, planckRows } from '../../../../engine/render/light/lens/sky/planck-rows';
import { bandRadiance } from '../../../../engine/render/light/planck-table';
import { channelsOf, type Channels } from '../../../../engine/render/picture/bands';
import type { LightScene, PackedFramePointBatch } from '../../../../engine/render/picture/contract';
import { frameSight, sight, type Sight } from '../../../../engine/render/picture/projection';
import type { SurfaceHitEncodeStep } from '../../../../engine/render/picture/screen.gpu';
import { catchAngle, skyBend, type SkyBend } from '../../../../core/physics/light/lens/sweep';
import { paths } from '../../../../core/physics/light/lens/bent-paths';
import { strongestAhead, type MassAhead } from '../../../../engine/render/light/lens/ahead';
import type { Lens } from '../../../../engine/simulate/light/lens/gives';
import { sayFault, type Answer, type Take } from '../../../../universe/address/faces';
import { readFace, Readings } from '../../../../universe/address/readings';
import { SECOND, seconds, steps } from '../../../../universe/time/clock';
import type { DiscTables } from '../core';
import { tableDistance, turned } from '../disc/distance';
import { FEED_ROWS, feedRows, feedTime, TORN_STAR } from '../disc/feed';
import { HEAD, hottest, ROW } from '../disc/rows';
import { gravityM, makeTables, reachRg, type HoleDisc } from '../index';
import { hitsCode, marchCode } from './code';
import { GasReading } from './gas.gpu';
import type { HoleSpace, SeenHole } from './level';
import { laidIn, throughGas, whiteOf } from './sky-exposure';
import { starsBehind } from './stars-behind';
import { eyeOf, windowOf } from './window';

const HoleRows = new Table('HOLE', { unit: ['r', 'g', 'b', 'ball'], place: ['x', 'y', 'texel', 'km'], used: ['width', 'height', 'ready'] } as const);
const ViewRows = new Table('HOLE_VIEW', {
  eye: ['x', 'y', 'z', 'width'], right: ['x', 'y', 'z', 'height'], up: ['x', 'y', 'z', 'pixel'], fwd: ['x', 'y', 'z', 'reach'], step: ['step', 'depth', 'row:u32', 'first:u32'], unit: ['r', 'g', 'b', 'rays'],
  frame: ['frame:u32', 'finest', 'x', 'y'],
} as const);
const HitRows = new Table('HOLE_HITS', { size: ['width:u32', 'height:u32', 'slot:u32', 'round:u32'], wm2: ['r', 'g', 'b'] } as const);

const PATHS = 256;
// source: bent-host.wgsl, the rows of a workgroup
const BAND_ROWS = 4;
// source: ../bent-host.wgsl, twelve rays a pixel on the ring of light against four beside it at most, and gas that they go round in: a guess on the dear side
const RING_WIDE = 1.15, RING_DEARER = 5;
// source: OURS, each march sends its rays through other places of a pixel and begins its steps elsewhere, so that the grain of thin gas averages out
const ROUNDS = 6;
// source: Roberts (2018), the R2 sequence, from the middle of the pixel
const placeIn = (round: number, share: number) => (.5 + round * share) % 1 - .5;
// source: e0d9805e3 src/kinds/black-hole/layer.ts, the widest layer
const WIDEST = 1536;
// source: e0d9805e3 src/engine/body/apparent.ts, a smaller disc is a point
const LEAST_DISC_PX = 1.5;
// source: a half float ends at 2^16, so gas coming at the eye may outshine the hottest at rest sixteen times
const HEADROOM_STOPS = 12;
const HORIZON_RG = 2;
// source: Bardeen, Press & Teukolsky (1972), the gas at 6 rg goes round in 92 light times of one rg: in half of one it turns by two degrees
const STILL = .5;
// source: OURS, a star at 30 km/s moves 300 km in ten seconds, a quarter of a pixel at a million kilometres
const BENDING_LASTS = 10n * SECOND;
const xyz = ([x, y, z]: Vector3) => ({ x, y, z });
const rgb = ([r, g, b]: Vector3) => ({ r, g, b });

interface Pipes { readonly march: GPUComputePipeline; readonly hits: GPUComputePipeline }
interface Made { readonly key: string; readonly tables: DiscTables; readonly rows: GPUBuffer }
interface Chosen { readonly hole: SeenHole; readonly sight: Sight; readonly centreM: Vector3 }
interface Job { readonly key: string; readonly basis: string; readonly view: CarriedView; readonly strip: Float32Array; readonly wide: number; readonly high: number; readonly body: Round; readonly paths: Readonly<Record<number, Bound>>; readonly hits: Readonly<Record<number, Bound>>; cell: number; round: number }
type Bound = GPUBindingResource;
interface BentFrom { readonly width: number; readonly height: number; readonly focalPx: number; readonly ways: readonly number[]; readonly distancesM: readonly number[] }
const whole = (buffer: GPUBuffer): GPUBufferBinding => ({ buffer });

export const openHoles = ({ device }: Lease, take: Take): Promise<Host<FlatFrame>> => Promise.resolve(new HolePicture(device, take));

class HolePicture implements Host<FlatFrame> {
  readonly name = 'body';
  readonly needs = ['scene', 'points', 'views', 'reading'] as const;
  readonly reusable = true;
  readonly chipMs = null;
  drawnRows = 0;
  private readonly held = new Map<string, GPUBuffer>();
  private readonly pipes = new Map<boolean, Result<Pipes, PipelineFault> | undefined>();
  private readonly unread: { readonly gas: GPUTextureView; readonly sampler: GPUSampler };
  private readonly gas: GPUTexture;
  private seen?: GPUTexture;
  private made?: Made;
  private compiling = '';
  private tableFault = '';
  private pathsOf = 0;
  private heatsOf?: number;
  private readonly carried: CarriedHits;
  private readonly gasRead: GasReading;
  private standing?: CarriedView;
  private shownBasis = '';
  private job?: Job;
  private ahead?: MassAhead & { readonly sight: BentFrom };
  private readonly lenses: Readings<Lens>;
  private shown = 0;
  private bend?: { readonly r: number; readonly sky: SkyBend };
  private bent?: { readonly key: string; readonly batches: readonly PackedFramePointBatch[] };
  private readonly clock: BandClock;
  private computed?: { readonly key: string; readonly view: CarriedView };
  private gone = false;
  private wake?: () => void;

  constructor(private readonly device: GPUDevice, take: Take) {
    this.lenses = new Readings<Lens>({ face: 'lens', lasts: BENDING_LASTS, wake: () => this.wake?.(), read: (asked, watch) => readFace(take('lens'), asked, watch) });
    this.clock = new BandClock(device);
    this.carried = new CarriedHits(device, () => this.wake?.());
    this.gasRead = new GasReading(device, () => this.wake?.());
    // source: disc.wgsl hd_disc_at, the whole pattern is read at every step and the stored gas stays unread, but its bindings stand
    this.gas = device.createTexture({ label: 'Hole gas unread', dimension: '3d', format: 'rg16float', size: [1, 1, 1], usage: GPUTextureUsage.TEXTURE_BINDING });
    this.unread = { gas: this.gas.createView(), sampler: device.createSampler({ label: 'Hole gas' }) };
  }

  get waiting(): boolean { return this.lenses.late.length > 0 || !!this.compiling || !!this.job || this.carried.waiting || this.gasRead.waiting || [...this.pipes.values()].includes(undefined); }
  get surfaceRevision(): string { return this.carried.revision; }
  get bytes(): number {
    const seen = this.seen ? 16 * this.seen.width * this.seen.height : 0;
    return [...this.held.values()].reduce((sum, { size }) => sum + size, seen + this.carried.bytes + this.gasRead.bytes);
  }

  private fault(frame: FlatFrame, says: string): false {
    const faults = frame.reading?.faults;
    if (faults && !faults.includes(says)) faults.push(says);
    return false;
  }

  private buffer(label: string, size: number, usage: GPUBufferUsageFlags): GPUBuffer {
    const had = this.held.get(label);
    if (had && had.size >= size) return had;
    had?.destroy();
    const made = this.device.createBuffer({ label, size: Math.max(16, Math.ceil(size / 16) * 16), usage: usage | GPUBufferUsage.COPY_DST });
    this.held.set(label, made);
    return made;
  }

  private filled(label: string, data: Float32Array<ArrayBuffer>, usage: GPUBufferUsageFlags): GPUBuffer {
    const made = this.buffer(label, data.byteLength, usage);
    this.device.queue.writeBuffer(made, 0, data);
    return made;
  }

  private pipesFor(fed: boolean): Result<Pipes, PipelineFault> | undefined {
    if (this.pipes.has(fed)) return this.pipes.get(fed);
    this.pipes.set(fed, undefined);
    const pipe = (label: string, code: string, entryPoint: string) =>
      computePipeline(this.device, label, { label, layout: 'auto', compute: { module: this.device.createShaderModule({ label, code }), entryPoint } });
    heard(compiled([pipe('Hole march', marchCode(fed), 'bent'), pipe('Hole hits', hitsCode(), 'holeHits')]).then(made => {
      this.pipes.set(fed, made.ok ? succeeded({ march: made.value[0], hits: made.value[1] }) : made);
      this.wake?.();
    }), 'The passes of a black hole could not be made');
    return undefined;
  }

  private tablesFor(disc: HoleDisc): Made | undefined {
    const key = JSON.stringify(disc);
    if (this.made?.key === key) return this.made;
    if (this.compiling === key || this.tableFault.startsWith(key)) return undefined;
    this.compiling = key;
    heard(makeTables(disc).then(made => {
      if (this.compiling !== key || this.gone) { if (made.ok) made.value.free(); return; }
      this.compiling = '';
      if (!made.ok) this.tableFault = key + ' ' + made.error.message;
      else {
        const rows = this.buffer('Hole rows', 16 * (ROW.all + FEED_ROWS), GPUBufferUsage.STORAGE), { queue } = this.device, head = made.value.rows();
        head[HEAD.indexOf('contrast')] = 1;
        queue.writeBuffer(rows, 0, head as Float32Array<ArrayBuffer>);
        queue.writeBuffer(rows, 16 * ROW.law, made.value.law() as Float32Array<ArrayBuffer>);
        if (disc.state === 'torn') queue.writeBuffer(rows, 16 * ROW.all, feedRows(TORN_STAR, disc.outerRg));
        this.made?.tables.free();
        this.made = { key, tables: made.value, rows };
      }
      this.wake?.();
    }), 'The numbers of a black hole could not be made');
    return undefined;
  }

  private nearest({ scene, points }: FlatFrame): Chosen | undefined {
    if (!points) return undefined;
    let nearest: Chosen | undefined;
    scene.spaces.forEach((space, i) => {
      for (const hole of (space as HoleSpace).holes ?? []) {
        const seenFrom = sight(points.view, i), [x, y, z] = seenFrom.camera(sub(hole.positionM as Vector3, seenFrom.eye)), centreM: Vector3 = [x, y, -z];
        if (!nearest || len(centreM) < len(nearest.centreM)) nearest = { hole, sight: seenFrom, centreM };
      }
    });
    return nearest;
  }

  private bendingAhead(frame: FlatFrame): void {
    const { camera, points, scene } = frame, { width, height } = camera, focalPx = cameraFocalPx(camera);
    this.lenses.begin();
    this.ahead = undefined;
    if (!points) return;
    scene.spaces.forEach((space, i) => {
      const { bending } = space as HoleSpace;
      const lens = bending && this.lenses.at({ address: bending.system, moment: bending.moment });
      if (!bending || !lens?.ok) return;
      const seenFrom = sight(points.view, i), found = strongestAhead(lens.value, bending.frame, seenFrom, focalPx);
      if (!found.ok) { this.fault(frame, 'Bent starlight: ' + sayFault(found.error)); return; }
      if (!found.value || this.ahead && this.ahead.einsteinRad >= found.value.einsteinRad) return;
      const axes = [[1, 0, 0], [0, 1, 0], [0, 0, 1]].flatMap(axis => seenFrom.camera(axis as Vector3));
      this.ahead = { ...found.value, sight: { width, height, focalPx, ways: [...found.value.wayInCamera, ...axes], distancesM: [found.value.distanceM] } };
    });
    for (const [address, why] of this.lenses.faults) this.fault(frame, `Bent starlight at ${address}: ${sayFault(why)}`);
  }

  prepare(frame: FlatFrame): boolean {
    this.drawnRows = 0;
    this.standing = undefined;
    if (frame.surface?.wake) this.wake = () => frame.surface!.wake();
    this.bendingAhead(frame);
    const { camera, points } = frame, chosen = this.nearest(frame);
    if (!points || !chosen) return false;
    const { hole, centreM, sight: seenFrom } = chosen, { disc } = hole, { width, height } = camera, focalPx = cameraFocalPx(camera), unitM = gravityM(disc.massSun);
    const r = len(centreM) / unitM, window = windowOf(centreM, reachRg(disc) * unitM, focalPx, width, height);
    if (r < 3 || !window || reachRg(disc) / r * focalPx < LEAST_DISC_PX) return false;
    const axes = [0, 1, 2].map(k => seenFrom.camera(hole.axes.slice(3 * k, 3 * k + 3) as Vector3)), away = len(centreM), { address } = hole;
    const now: CarriedView = { width, height, focalPx, bodies: [{ slot: 1, address, way: [centreM[0] / away, centreM[1] / away, -centreM[2] / away], distanceM: away, axes, solidM: HORIZON_RG * unitM, glowWm2Sr: [0, 0, 0] }] };
    this.standing = now;
    this.carried.open();
    const { half, high } = viewOf(camera);
    this.shown = worldShare([{ eyeKm: [centreM[0], centreM[1], centreM[2]], radiusKm: reachRg(disc) * unitM }], half, high);
    this.renew(frame, points.light, chosen, window, now, { r, unitM });
    for (const says of [this.carried.fault, this.gasRead.fault]) if (says) this.fault(frame, says);
    const { kept } = this.carried;
    if (kept) this.gasRead.ask(kept);
    this.drawnRows = Number(this.carried.holds(address));
    return this.drawnRows > 0;
  }

  private renew(frame: FlatFrame, light: NonNullable<FlatFrame['points']>['light'], chosen: Chosen, window: NonNullable<ReturnType<typeof windowOf>>, view: CarriedView, { r, unitM }: { readonly r: number; readonly unitM: number }): void {
    const { hole } = chosen, { disc } = hole, { width, height, focalPx } = view, channels = channelsOf(light.bands), fed = disc.state === 'torn', pipes = this.pipesFor(fed), made = this.tablesFor(disc);
    if (!channels.ok) { this.fault(frame, 'The channels of a black hole are invalid.'); return; }
    if (this.tableFault) { this.fault(frame, 'The numbers of a black hole could not be made. ' + this.tableFault); return; }
    if (!pipes || !made) return;
    if (!pipes.ok) { this.fault(frame, pipes.error.message); return; }
    const basis = [made.key, hole.address, light.revision].join('/'), still = steps(STILL * made.tables.unitS) || 1n, key = basis + '/' + hole.moment / still, { job } = this;
    if (this.computed?.key === key && sameView(this.computed.view, view)) { this.job = undefined; return; }
    if (!this.clock.free) return;
    const ran = attempt(() => {
      // source: OURS, an eye in motion would begin every picture anew and never see one: the first round of each is drawn to its end, and carried to where the hole is by then
      if (!job || job.basis !== basis || job.round > 0 && !sameView(job.view, view)) {
        this.clock.begin();
        this.job = { key, basis, view, cell: 0, round: 0, ...this.lay(made, chosen, window, channels.value, { width, height, focalPx, r, unitM, fed, lightOf: light.revision }) };
      }
      this.advance(this.job!, pipes.value);
    }, cause => ({ kind: 'gpu', cause } as const));
    if (!ran.ok) { this.job = undefined; this.fault(frame, 'A black hole could not be drawn. ' + String(ran.error.cause)); }
  }

  private lay(made: Made, { hole, sight: seenFrom, centreM }: Chosen, window: NonNullable<ReturnType<typeof windowOf>>, channels: Channels,
    { width, height, focalPx, r, unitM, fed, lightOf }: { width: number; height: number; focalPx: number; r: number; unitM: number; fed: boolean; lightOf: number }) {
    const { device } = this, { UNIFORM, STORAGE } = GPUBufferUsage, { bands } = channels;
    const r0 = tableDistance(r), k = r0 / r;
    const table = this.buffer('Hole paths', 16 * PATHS * PATHS, STORAGE), swept = this.buffer('Hole path lengths', 4 * PATHS, STORAGE);
    if (r0 !== this.pathsOf) {
      this.pathsOf = r0;
      const bent = paths(r0, PATHS, PATHS / 2);
      device.queue.writeBuffer(table, 0, bent.table as Float32Array<ArrayBuffer>);
      device.queue.writeBuffer(swept, 0, bent.all as Float32Array<ArrayBuffer>);
    }
    if (this.heatsOf !== lightOf) {
      this.filled('Hole heats', planckRows(bands).subarray(0, 4 * HEATS) as Float32Array<ArrayBuffer>, STORAGE);
      this.heatsOf = lightOf;
    }
    const heats = this.buffer('Hole heats', 16 * HEATS, STORAGE);
    device.queue.writeBuffer(made.rows, 16 * ROW.clocks, made.tables.clocks(hole.moment) as Float32Array<ArrayBuffer>);
    if (fed) device.queue.writeBuffer(made.rows, 16 * (ROW.all + 3), Float32Array.of(feedTime(TORN_STAR, seconds(hole.moment), made.tables.unitS)));

    const texel = Math.max(1, window.w / WIDEST, window.h / WIDEST), wide = Math.ceil(window.w / texel), high = Math.ceil(window.h / texel);
    if (!this.seen || this.seen.width !== wide || this.seen.height !== high) {
      this.seen?.destroy();
      this.seen = device.createTexture({ label: 'Hole light', format: 'rgba32uint', size: [wide, high], usage: GPUTextureUsage.STORAGE_BINDING | GPUTextureUsage.TEXTURE_BINDING });
    }
    const eye = eyeOf(centreM, [0, 1, 2].map(i => { const [x, y, z] = seenFrom.camera(hole.axes.slice(3 * i, 3 * i + 3) as Vector3); return [x, y, -z] as Vector3; }), unitM);
    // source: e0d9805e3 src/kinds/black-hole/layer.ts, a power of two over the hottest light it can send
    const units = [0, 1, 2].map(c => 2 ** (Math.ceil(Math.log2(Math.max(bandRadiance(bands, c, hottest(made.tables.rows())), 1e-30))) - HEADROOM_STOPS)) as Vector3;
    const view = ViewRows.write({
      eye: { ...xyz(scale(eye.eye, k)), width: wide }, right: { ...xyz(eye.right), height: high }, up: { ...xyz(eye.up), pixel: texel / focalPx / k }, fwd: { ...xyz(turned(eye.fwd, eye.eye, k)), reach: reachRg(hole.disc) },
      step: { step: .35, depth: .15, row: 0, first: 0 }, unit: { ...rgb(units), rays: 0 },
      frame: { frame: 0, finest: .25, x: (window.x + wide * texel / 2 - width / 2) / texel, y: -(window.y + high * texel / 2 - height / 2) / texel } });
    const ages = this.filled('Hole slice ages', new Float32Array(1), STORAGE);
    const place = this.filled('Hole place', HoleRows.write({ unit: { ...rgb(units), ball: 0 }, place: { x: window.x, y: window.y, texel, km: unitM / k }, used: { width: wide, height: high, ready: 1 } }), UNIFORM);
    const size = this.filled('Hole hit size', HitRows.write({ size: { width, height, slot: 1, round: 0 }, wm2: rgb(channels.wm2PerNmgy as Vector3) }), UNIFORM);
    const hits = this.buffer('Hole hits', width * height * KEPT_BYTES, STORAGE | GPUBufferUsage.COPY_SRC);
    return { strip: view, wide, high, body: { columnPx: (width / 2 + centreM[0] / -centreM[2] * focalPx - window.x) / texel, rowPx: (height / 2 - centreM[1] / -centreM[2] * focalPx - window.y) / texel, reachPx: reachRg(hole.disc) / r * focalPx / texel,
      core: { reachPx: RING_WIDE * Math.tan(catchAngle(r)) * focalPx / texel, times: RING_DEARER } }, hits: { 0: whole(size), 1: whole(hits), 20: whole(place), 21: this.seen.createView() },
      paths: { 0: whole(made.rows), 1: this.unread.gas, 2: this.unread.gas, 3: this.unread.sampler, 4: whole(table), 5: whole(swept), 6: whole(this.buffer('Hole strip', view.byteLength, UNIFORM)), 7: this.seen.createView(), 10: whole(heats), 11: whole(ages) } };
  }

  private advance(job: Job, pipes: Pipes): void {
    const { device, clock } = this, { width, height } = job.view, all = Math.ceil(job.high / BAND_ROWS), piece = clock.next(job.cell, all, workOn([job.body], job.wide, BAND_ROWS)), columns = columnsOf(piece, Math.ceil(job.wide / 8)), next = job.cell + cellsOf(piece), ends = next >= all * PARTS;
    const strip = job.strip.slice(), words = new Uint32Array(strip.buffer), place = ViewRows.float('frame', 'x'), last = job.round + 1 === ROUNDS, stands = this.shownBasis === job.basis && !!this.carried.kept && sameView(this.carried.kept.view, job.view), shows = ends && (last || !job.round && !clock.atOnce && !stands);
    words[ViewRows.float('step', 'first')] = piece.band * BAND_ROWS | columns.first * 8 << 16;
    words[ViewRows.float('frame', 'frame')] = job.round;
    strip[place] = strip[place]! + placeIn(job.round, .7548776662);
    strip[place + 1] = strip[place + 1]! + placeIn(job.round, .569840291);
    device.queue.writeBuffer(this.held.get('Hole strip')!, 0, strip as Float32Array<ArrayBuffer>);
    device.queue.writeBuffer(this.held.get('Hole hit size')!, 12, Uint32Array.of(job.round));
    clock.send('Black hole', piece.work, (encoder, stamps) => {
      this.run(encoder, pipes.march, 'Hole march', job.paths, [columns.count, piece.bands, 1], stamps);
      if (ends) this.run(encoder, pipes.hits, 'Hole hits', job.hits, [Math.ceil(width / 8), Math.ceil(height / 8), 1]);
      if (shows) this.carried.keep(encoder, this.held.get('Hole hits')!, job.view);
    }, () => this.wake?.());
    job.cell = ends ? 0 : next;
    if (ends) job.round++;
    if (shows) this.shownBasis = job.basis;
    if (ends && last) {
      this.job = undefined;
      this.computed = { key: job.key, view: job.view };
    } else if (clock.atOnce) this.advance(job, pipes);
  }

  private run(encoder: GPUCommandEncoder, pipe: GPUComputePipeline, label: string, bound: Readonly<Record<number, Bound>>, groups: readonly [number, number, number], stamps?: GPUComputePassTimestampWrites): void {
    const pass = encoder.beginComputePass({ label, ...stamps && { timestampWrites: stamps } });
    pass.setPipeline(pipe);
    pass.setBindGroup(0, this.device.createBindGroup({ layout: pipe.getBindGroupLayout(0),
      entries: Object.entries(bound).map(([binding, resource]) => ({ binding: Number(binding), resource })) }));
    pass.dispatchWorkgroups(...groups);
    pass.end();
  }

  giveLight({ points }: FlatFrame, scene: LightScene): Answer<void> {
    const { standing, ahead } = this, address = standing?.bodies[0]?.address, stands = address !== undefined && this.carried.holds(address) ? standing : undefined;
    if (stands) {
      const emitter = scene.emitterId(address!);
      scene.hitEmitters.add(emitter);
      this.carried.give(new Map([[address!, emitter]]));
    }
    if (points && ahead && (stands || !standing)) this.bendStars(scene, ahead, stands, frameSight(points.view), points.light.revision);
    return succeeded(undefined);
  }

  lightStands(): void { this.carried.lightStands(); }

  encodeSurfaceHits(_: FlatFrame, step: SurfaceHitEncodeStep, preserve = false): Answer<void> {
    return this.standing ? this.carried.encode(step, preserve, this.standing) : succeeded(undefined);
  }

  private bendStars(scene: LightScene, ahead: NonNullable<HolePicture['ahead']>, disc: CarriedView | undefined, sightOf: (frame: number) => Sight, light: string | number): void {
    if (this.bend?.r !== ahead.distanceRg) this.bend = { r: ahead.distanceRg, sky: skyBend(ahead.distanceRg) };
    const address = disc?.bodies[0]!.address, { last } = this.gasRead, read = last && address !== undefined && bodyIn(last.view, address) ? last : undefined;
    const { sky } = this.bend, own = [JSON.stringify([ahead.address, light, ahead.sight]), ...disc ? [read?.key, JSON.stringify(disc), this.shown] : [], ...scene.framePointBatches.map(({ count }) => count)].join('/');
    if (this.bent?.key !== own) {
      // source: far from the ring a star moves by the square of the ring's angle over its own, here less than a quarter of a pixel
      const reachRad = 4 * ahead.einsteinRad ** 2 * scene.view.focalPx;
      const bent = scene.framePointBatches.map(batch => starsBehind(batch, ahead, sightOf, sky, reachRad)), placeOf = read && disc && placeThen(read.view, disc, address!);
      const laid = read ? laidIn(bent, scene.view, whiteOf(read.gas), this.shown, ahead.distanceM, sightOf) : bent;
      this.bent = { key: own, batches: read && placeOf ? throughGas(laid, read.gas, placeOf, ahead.distanceM, sightOf) : laid };
    }
    scene.framePointBatches.splice(0, Infinity, ...this.bent.batches);
  }

  draw(): boolean { return false; }

  destroy(): void {
    this.gone = true;
    this.lenses.clear();
    this.clock.destroy();
    this.carried.destroy();
    this.gasRead.destroy();
    this.compiling = '';
    this.made?.tables.free();
    for (const held of [...this.held.values(), this.gas, ...this.seen ? [this.seen] : []]) held.destroy();
    this.held.clear();
  }
}
