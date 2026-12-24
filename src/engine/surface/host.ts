/**
 * The host of things with a surface (docs/modules.md 2): each picture it chooses levels, keeps rows and meshes in the pool, sees, lights, and joins the outcome
 * with the layer of the spheres. The passes after it read `layer` and cannot tell. Without a thing in the picture there are no planes, shaders or passes,
 * and `layer` is the spheres' own.
 */
import { cameraFocalPx, type CameraState, type FlightFrames } from '../../core/camera';
import { AIR_FLOATS, airTables } from '../../photometric/body/air';
import type { Bands, BodyFrame } from '../../photometric/body/frame';
import type { BodyPass } from '../../photometric/body/pass';
import type { BodyScene } from '../../photometric/body/scene';
import { retire } from '../../photometric/gpu/retired';
import { Builds } from '../builds';
import { MOST_ITEMS, choose, pick, wanted } from '../choose';
import type { Fields } from '../fields/index';
import { LEVEL_GROUND, fieldsWith } from '../fields/near';
import { FramesNow, seen, type Seen } from '../items';
import { jobKey, type JobSource, type Jobs } from '../jobs';
import type { AnyKind, Made } from '../kind';
import { MatterTable } from '../matter/table';
import type { V3 } from '../matter/types';
import { placing, settingsOf, type NearGround } from '../place';
import type { Things } from '../things';
import { inLight, sunNow, SunView, type SunNow } from '../light/sun';
import { SQUARES, inSquare } from '../light/view';
import { around, boxOf, cut, groundOf, headOf, worldOf, type Box } from './frame';
import { HEAD } from './head';
import { Pipes } from './pipes';
import { Planes, type Layer } from './planes';
import { Residents, type MadeAt, type Resident } from './residents';

/** Nearest distance drawn, m. Reversed depth in 32 bits keeps its precision however far. */
const NEAR_M = 0.02;
/** Most that made meshes may bring to the graphics card in one frame, bytes; for builds, ms. */
const TAKE_BYTES = 2 ** 22, BUILD_MS = 4;
/** Pixels of error allowed: the one knob of detail. */
const ERROR_PX = 1;
const PART_BYTES = 256;
const ARRIVE_S = 0.8;
/** Corners in one submission, and in one picture for each of the two passes that draw them: nearer things first, the rest is left out and counted. */
const PART_CORNERS = 2e6, MOST_CORNERS = 2.4e7;

const cornersOf = (x: Draw): number => (x.made?.index ?? x.corners) * x.count;
const levelKey = (x: Draw): string => `${x.level} ${x.made?.wordsAt ?? 0}`;

export interface HostOptions {
  kinds: readonly AnyKind[];
  /** The engine's one queue; asked for when the first thing needs work. */
  jobs: () => Jobs;
  /** Something has come: the same view must be drawn again. */
  onReady: () => void;
  /** Was a pass left out after an error? Without 'items' the spheres' own layer is what is shown; without 'sun-view' nothing casts a shadow. */
  leftOut: (pass: 'items' | 'sun-view') => boolean;
}
interface Draw { seen: Seen; resident: Resident; made: MadeAt | null; level: number; corners: number; box: Box | null; /** Its run of pieces. */ first: number; count: number }
/** A thing, or a run of its pieces, as if it were one. */
interface Part extends Seen { first: number; count: number }

export class ItemHost {
  /** For the debug panel: things drawn, too small, over the cap, without room, and why nothing is drawn. */
  readonly state = { drawn: 0, casting: 0, small: 0, over: 0, noRoom: 0, waiting: 0, cut: 0, why: '' };
  on = false;
  ready = true;

  private readonly builds = new Builds();
  private readonly table = new MatterTable();
  private readonly places: JobSource;
  private jobsMade: Jobs | null = null; private deaf?: () => void;
  private residents: Residents | null = null;
  private pipes: Pipes | null = null;
  private planes: Planes | null = null;
  private fields: Fields | null = null; private fieldsOf = '';
  private view: GPUBuffer | null = null; private air: GPUBuffer | null = null; private airOf = ''; private matter: GPUBuffer | null = null; private matterOf = '';
  private bodies: GPUBuffer[] = [];
  private eyes: GPUBuffer[] = []; private parts: GPUBuffer | null = null; private levelBuffer: GPUBuffer | null = null; private readonly levels = new Map<string, number>();
  private groups: { eye: { see: GPUBindGroup; ground: GPUBindGroup; join: GPUBindGroup }[]; light: GPUBindGroup; part: GPUBindGroup; suns: GPUBindGroup; shade: GPUBindGroup; squares: GPUBindGroup[]; drawn: GPUBindGroup } | null = null; private groupsOf: unknown[] = [];
  /** What stands in the way of the strongest sun. It is there from the start, one texel large, for the shaders of the ground to bind. */
  readonly sun: SunView; private sunLast: SunNow | null = null;
  private draws: Draw[] = []; private casters: Draw[] = [];
  private lights: { kind: AnyKind; strip: number; box: Box; offset: number }[] = [];
  private readonly noRoom = new Set<string>();
  /** Seconds of pictures shown; what is put on the ground late comes in over ARRIVE_S. */
  private clock = 0;

  constructor(private readonly device: GPUDevice, private readonly body: BodyPass, private readonly things: Things, private readonly o: HostOptions) { this.sun = new SunView(device); this.places = placing(o.kinds); }

  /** The layer of what is near, for every pass that reads it. */
  get layer(): Layer { return this.on && this.planes ? this.planes.layer : this.body; }

  /** After the spheres are written. True: `layer` is another one, and whoever reads it must bind again. */
  write(camera: CameraState, flight: FlightFrames, bands: Bands, solidAngle: number, seconds = Infinity): boolean {
    // After a pause or a jump nothing has been seen in between: what comes then still comes in slowly.
    this.clock += Math.min(Math.max(seconds, 0), 0.05);
    const was = this.layer.light;
    this.draws = []; this.casters = []; this.lights = [];
    const wants = !this.things.none;
    this.on = wants && this.prepare(camera, flight, bands, solidAngle);
    if (!this.on) this.sun.off();
    if (!wants) { this.state.why = ''; this.settled(true); }
    return this.layer.light !== was;
  }

  private settled(ready: boolean): void {
    if (this.ready !== ready) { this.ready = ready; Object.assign(globalThis, { __itemsReady: ready }); }
  }
  private get jobs(): Jobs {
    if (!this.jobsMade) { this.jobsMade = this.o.jobs(); this.deaf = this.jobsMade.onDone(this.o.onReady); }
    return this.jobsMade;
  }

  private prepare(camera: CameraState, flight: FlightFrames, bands: Bands, solidAngle: number): boolean {
    const scene = this.body.scene, f = this.body.frame;
    const no = (why: string, ready = true) => { this.state.why = why; this.state.drawn = 0; this.settled(ready); return false; };
    // The light of things comes from the spheres' list. A ship between the stars waits for a list of its own (docs/modules.md 2.4).
    if (!scene || !f?.order.length) return no('Things are drawn only near a star system: there is no light for them elsewhere yet.');
    if (this.o.leftOut('items')) return no('The pass that draws things was left out after an error.');
    const now = new FramesNow(camera, flight), focal = cameraFocalPx(camera);
    const fields = this.fieldsNow();
    this.fill(scene, now);
    const all = [...this.around(now)], picked = pick(all, camera, focal), sun = this.sunLast = sunNow(scene, f, now, this.sunLast);
    // What stands beside the picture or behind the eye may still throw its shadow into it.
    const inPicture = new Set(picked.items), beside = sun ? all.filter(s => !inPicture.has(s) && SQUARES.some((w, k) => inSquare(inLight(s, sun, k), s.entry.reachM, w))).slice(0, MOST_ITEMS - picked.items.length) : [];
    Object.assign(this.state, { small: picked.small, over: picked.over });
    if (!picked.items.length && !beside.length) return no('', this.things.placer.idle);
    const pipes = this.pipes ??= new Pipes(this.device, this.o.onReady), R = this.residents ??= new Residents(this.device, MOST_ITEMS, m => this.table.add(m)), S = this.sun;
    R.next();
    this.takeWork(R, [...picked.items, ...beside]);

    const bandsKey = JSON.stringify(bands), sorts = new Map(this.o.kinds.map((k, i) => [k.id, i])), row = (s: Seen) => worldOf(s, scene, f);
    this.waiting = this.lacking = this.state.cut = 0;
    const serve = (s: Seen): Draw[] => {
      const { kind, item } = s.entry;
      if (!pipes.of(kind) || !pipes.shared) return [];
      const resident = R.item(s.entry, scene.time, bands, bandsKey);
      if (!resident) { this.lacking++; return []; }
      if (!resident.pieces) return [];
      const at = resident.slot * HEAD.words;
      HEAD.write({ ...headOf(s, row(s), f, fields, flight), row: resident.rowAt, made: 0, level: 0, item: item.n, sort: sorts.get(kind.id) ?? 0xffff, pieces: resident.piecesAt, there: Math.min(1, (this.clock - s.entry.came) / ARRIVE_S) }, R.pool.words, at, () => 0);
      R.pool.touch(at, HEAD.words);
      const draws: Draw[] = [];
      for (const g of this.runsOf(s, focal)) {
        const level = this.levelOf(g, focal), last = draws[draws.length - 1], box = boxOf(g, camera, focal, NEAR_M);
        // Neighbours of one level go in one draw, as long as it stays well under a submission.
        if (last?.level === level && !!last.box === !!box && cornersOf(last) / last.count * (last.count + g.count) < PART_CORNERS / 4) { last.count += g.count; if (box) last.box = around(last.box!, box); continue; }
        const job = kind.levels[level]!.needs?.job;
        draws.push({ seen: s, resident, made: job ? R.use(this.nameOf(kind, job, item.data)) : null, level, corners: kind.levels[level]!.corners ?? 0, box, first: g.first, count: g.count });
      }
      return draws;
    };
    const served = [...picked.items, ...beside].flatMap(serve);
    this.draws = this.within(served.filter(d => d.box && inPicture.has(d.seen)));
    this.casters = sun && !this.o.leftOut('sun-view') ? this.within(served.filter(d => SQUARES.some((w, k) => inSquare(inLight(d.seen, sun, k), d.seen.entry.reachM, w)))) : [];
    this.jobsMade?.begin(...this.o.kinds);
    Object.assign(this.state, { drawn: this.draws.length, casting: this.casters.length, waiting: this.waiting, noRoom: this.lacking, why: '' });
    const arriving = served.some(d => this.clock - d.seen.entry.came < ARRIVE_S);
    this.settled(!this.waiting && !arriving && this.things.placer.idle && pipes.idle);
    if (arriving) this.o.onReady();
    if (!this.draws.length && !this.casters.length) { S.off(); return false; }
    // Until the ground's own shader asks the sun view, the join darkens it; it can do that only without air, and where light is sent back (join.wgsl).
    const ground = sun && f.order[sun.world]!, bare = !!ground?.land && !ground.air && Math.max(...bands.channels.flat().map(([um]) => um / (1 + bands.z))) < 3.5;
    if (sun) S.write(sun, this.casters.map(d => ({ seen: d.seen, stamp: (d.resident.serial * 16 + d.level) * 65537 + d.first + 7919 * Math.min(255, Math.max(0, Math.floor(255 * (this.clock - d.seen.entry.came) / ARRIVE_S))) })), this.casters.some(d => d.seen.entry.kind.time) ? String(scene.time) : '', bare);

    if (this.planes?.width !== this.body.light.width || this.planes.height !== this.body.light.height) {
      if (this.planes) retire(this.device, ...this.planes.all());
      this.planes = new Planes(this.device, this.body.light.width, this.body.light.height);
    }
    this.upload(camera, focal, solidAngle, f, bands, bandsKey, sorts);
    return true;
  }

  /** Finished work goes into the pool, a capped amount a kind. */
  private takeWork(R: Residents, wanted: readonly Seen[]): void {
    for (const k of new Set(wanted.map(x => x.entry.kind))) if (k.jobs) for (const m of this.jobs.take<Made>(k, TAKE_BYTES)) {
      if (R.take(m.key, m.made) || this.noRoom.has(m.key)) continue;
      this.noRoom.add(m.key); console.error(`No room for ${m.key.slice(0, 80)}; it stays at a coarser level.`);
    }
  }
  /** As many as the corners of one picture allow. One thing alone may never have more than a submission's worth. */
  private within(list: readonly Draw[]): Draw[] {
    let sum = 0;
    return list.filter(x => { const n = cornersOf(x), ok = n <= PART_CORNERS && sum + n <= MOST_CORNERS; if (ok) sum += n; else this.state.cut++; return ok; });
  }
  private waiting = 0; private lacking = 0;
  /** Its groups, each with its own place and size; the whole thing where it has none or the nearest of them would be drawn at level 0 anyway. */
  private runsOf(s: Seen, focal: number): Part[] {
    const { item, kind } = s.entry, all = item.pieces?.length ?? 1;
    if (!item.groups || wanted(kind.levels, item.data, Math.max(s.distM, NEAR_M), focal, ERROR_PX) === 0) return [{ ...s, first: 0, count: all }];
    let first = 0;
    return item.groups.map(g => {
      const at = s.at.map((x, i) => x + s.axes[0][i]! * g.at[0] + s.axes[1][i]! * g.at[1] + s.axes[2][i]! * g.at[2]) as unknown as V3, originM = Math.hypot(...at);
      const part = { ...s, entry: { ...s.entry, reachM: g.reachM }, at, originM, distM: Math.max(0, originM - g.reachM), first, count: g.count };
      first += g.count;
      return part;
    });
  }
  private inputOf(kind: AnyKind, job: string, data: unknown): unknown { return kind.jobs![job]!.of?.(data) ?? data; }
  private nameOf(kind: AnyKind, job: string, data: unknown): string { return jobKey(kind, job, this.inputOf(kind, job, data)); }
  /** The level to draw now. What a better one needs is asked for. */
  private levelOf(s: Seen, focal: number): number {
    const { kind, item: { data } } = s.entry, R = this.residents!, dist = Math.max(s.distM, NEAR_M), missing: number[] = [], need = (l: number) => kind.levels[l]!.needs;
    const jobOf = (l: number) => { const job = need(l)?.job; return job ? this.nameOf(kind, job, data) : ''; }, buildOf = (l: number) => { const b = need(l)?.build; return b ? jobKey(kind, b, data) : ''; };
    const level = choose(kind, data, dist, focal, ERROR_PX, l => { const j = jobOf(l), b = buildOf(l), ok = (!j || R.has(j)) && (!b || this.builds.ready(b)); if (!ok) missing.push(l); return ok; });
    const px = kind.levels[level.draw]!.error(data).lengthM * focal / dist;
    for (const l of missing) {
      const j = jobOf(l), first = l === level.want ? px : px / 2;
      if (j && (this.noRoom.has(j) || this.jobs.hopeless(j))) continue;
      this.waiting++;
      if (j && !R.has(j)) this.jobs.ask(kind, need(l)!.job!, this.inputOf(kind, need(l)!.job!, data), first); else this.builds.ask(kind, need(l)!.build!, data, first);
    }
    return level.draw;
  }

  private *around(now: FramesNow): Iterable<Seen> { for (const e of this.things.index.all()) { const s = seen(e, now); if (s) yield s; } }

  /** The shared fields as the page itself asks them, for the head of a thing. */
  private fieldsNow(): Fields {
    const on = this.o.kinds.filter(k => this.things.chosen[k.id]), key = on.map(k => k.id).join();
    if (this.fields && this.fieldsOf === key) return this.fields;
    this.fieldsOf = key;
    return this.fields = fieldsWith(on, LEVEL_GROUND);
  }
  private fill(scene: BodyScene, now: FramesNow): void {
    const on = this.o.kinds.filter(k => this.things.chosen[k.id]), most = Math.max(0, ...on.flatMap(k => k.place?.layers.map(l => l.reachM) ?? []));
    const grounds = scene.spheres.flatMap((b): NearGround[] => {
      const frame = groundOf(scene, b.id), at = now.in(frame);
      if (!at || b.albedo === undefined || Math.hypot(...at.eye) * at.metres > b.radiusM + most + 3e4) return [];
      return [{ body: b.id, frame, radiusM: b.radiusM, gravity: b.gravity ?? 0, seed: b.land?.seed ?? 1, land: b.land, eyeM: at.eye.map(x => x * at.metres) as [number, number, number] }];
    });
    this.things.placer.update(on, grounds, k => settingsOf(k, this.things.chosen[k.id]), () => this.jobs, this.places, this.clock);
  }

  private upload(camera: CameraState, focal: number, solidAngle: number, f: BodyFrame, bands: Bands, bandsKey: string, sorts: Map<string, number>): void {
    const d = this.device, q = d.queue, planes = this.planes!, R = this.residents!, usage = GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST, data = GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST;
    const fit = (old: GPUBuffer | null | undefined, label: string, size: number, use: number) => { if (old && old.size === size) return old; retire(d, old); return d.createBuffer({ label, size, usage: use }); };
    R.pool.send(old => retire(d, old));
    const view = new Float32Array([camera.width, camera.height, focal, solidAngle, 0, 0, NEAR_M, 0]);
    new Uint32Array(view.buffer).set([f.order.length, f.sourceRow.length], 4);
    this.view = fit(this.view, 'items, view', 32, usage); q.writeBuffer(this.view, 0, view);
    this.bodies = [f.balls, f.sources, f.pairs, f.cover].map((x, i) => { const b = fit(this.bodies[i], 'items, spheres', x.byteLength, data); q.writeBuffer(b, 0, x.buffer as ArrayBuffer); return b; });
    this.writeAir(f, bands, bandsKey);
    const matterKey = `${bandsKey}${this.table.version}`;
    if (matterKey !== this.matterOf || !this.matter) { const w = this.table.words(bands); this.matter = fit(this.matter, 'matter', w.byteLength, data); q.writeBuffer(this.matter, 0, w); this.matterOf = matterKey; }

    const strips = planes.strips;
    strips.forEach((s, i) => { const eye = this.eyes[i] ??= d.createBuffer({ label: 'items, strip', size: 32, usage }); q.writeBuffer(eye, 0, new Float32Array([camera.width, camera.height, focal, NEAR_M, s.top, s.rows, 0, 0])); });
    strips.forEach((s, strip) => {
      const boxes = new Map<AnyKind, Box>();
      for (const x of this.draws) { const b = x.box && cut(x.box, s.top, s.rows); if (b) boxes.set(x.seen.entry.kind, around(boxes.get(x.seen.entry.kind), b)); }
      for (const [kind, box] of boxes) this.lights.push({ kind, strip, box, offset: this.lights.length * PART_BYTES });
    });
    const parts = new Uint32Array(Math.max(1, this.lights.length) * PART_BYTES / 4);
    this.lights.forEach(l => parts.set([l.box.x0, l.box.y0, strips[l.strip]!.top, sorts.get(l.kind.id)!, l.box.x1 - l.box.x0, l.box.y1 - l.box.y0], l.offset / 4));
    if (!this.parts || this.parts.size < parts.byteLength) this.parts = fit(this.parts, 'items, parts', 2 * parts.byteLength, usage);
    q.writeBuffer(this.parts, 0, parts);
    // One entry for each level of each thing made, however many draws share it.
    this.levels.clear();
    for (const x of [...this.draws, ...this.casters]) if (!this.levels.has(levelKey(x))) this.levels.set(levelKey(x), this.levels.size * PART_BYTES);
    const levels = new Uint32Array(this.levels.size * PART_BYTES / 4);
    for (const x of [...this.draws, ...this.casters]) levels.set([x.level, x.made?.wordsAt ?? 0], this.levels.get(levelKey(x))! / 4);
    if (!this.levelBuffer || this.levelBuffer.size < levels.byteLength) this.levelBuffer = fit(this.levelBuffer, 'items, levels', 2 * levels.byteLength, usage);
    q.writeBuffer(this.levelBuffer, 0, levels);
    this.bind();
  }

  /** The air's tables again, as the spheres have them (body/pass.ts writeAir): that buffer is not lent out. */
  private writeAir(f: BodyFrame, bands: Bands, bandsKey: string): void {
    const d = this.device, row = f.order.findIndex(s => s.air), s = f.order[row], mean = s && this.body.land.mean(s.id, bands);
    const ground = (mean ?? [0, 1, 2].map(() => s?.albedo ?? 0)).map(x => Math.round(x * 50) / 50) as unknown as V3, key = s ? JSON.stringify([s.air, s.radiusM, s.gravity, ground]) + bandsKey : 'none';
    this.air ??= d.createBuffer({ label: 'items, air', size: AIR_FLOATS * 4, usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST });
    if (key !== this.airOf) { this.airOf = key; d.queue.writeBuffer(this.air, 0, s ? airTables(s.air!, s.radiusM, s.gravity!, bands, [...ground]) as Float32Array<ArrayBuffer> : new Float32Array(4)); }
    d.queue.writeBuffer(this.air, 0, new Uint32Array([Math.max(row, 0)]));
  }

  private bind(): void {
    const d = this.device, P = this.planes!, L = this.pipes!.layout, pool = this.residents!.pool.buffer!, B = this.body, S = this.sun;
    const of = [P, pool, this.view, ...this.bodies, this.air, this.matter, this.parts, this.levelBuffer, B.light, B.through, B.dist, S.depth];
    if (this.groups && of.length === this.groupsOf.length && of.every((x, i) => x === this.groupsOf[i])) return;
    this.groupsOf = of;
    const buffer = (binding: number, b: GPUBuffer, size?: number) => ({ binding, resource: { buffer: b, size } }), texture = (binding: number, t: GPUTexture) => ({ binding, resource: t.createView() }), depth = (binding: number) => ({ binding, resource: S.depth.createView({ dimension: '2d-array' }) });
    this.groups = {
      eye: P.strips.map((_, i) => ({
        see: d.createBindGroup({ layout: L.see, entries: [buffer(0, this.eyes[i]!), buffer(1, pool)] }),
        ground: d.createBindGroup({ layout: L.ground, entries: [buffer(0, this.eyes[i]!), texture(1, B.through), texture(2, B.dist)] }),
        join: d.createBindGroup({ layout: L.join, entries: [buffer(0, this.eyes[i]!), texture(1, B.light), texture(2, B.through), texture(3, B.dist), texture(4, P.what), texture(5, P.depth), texture(6, P.layer.light), texture(7, P.layer.through), texture(8, P.layer.dist), buffer(9, P.light)] }),
      })),
      light: d.createBindGroup({ layout: L.light, entries: [buffer(0, this.view!), ...this.bodies.map((b, i) => buffer(1 + i, b)), buffer(5, pool), buffer(6, this.matter!), buffer(7, P.light), texture(8, B.through), texture(9, B.dist), texture(10, P.what), texture(11, P.form), texture(12, P.depth), buffer(15, this.air!), buffer(13, S.uniform), depth(14), { binding: 16, resource: S.sampler }] }),
      suns: d.createBindGroup({ layout: L.suns, entries: [...this.bodies.map((b, i) => buffer(1 + i, b)), buffer(0, S.uniform), depth(5), { binding: 6, resource: S.sampler }] }),
      shade: d.createBindGroup({ layout: L.shade, entries: [buffer(0, S.uniform), buffer(1, pool)] }),
      drawn: d.createBindGroup({ layout: L.drawn, entries: [buffer(0, this.levelBuffer!, 16)] }),
      squares: S.squares.map(b => d.createBindGroup({ layout: L.square, entries: [buffer(0, b)] })),
      part: d.createBindGroup({ layout: L.part, entries: [buffer(0, this.parts!, 32)] }),
    };
  }

  private draw(pass: GPURenderPassEncoder, x: Draw): void {
    const { resident: r, made, corners } = x;
    // A piece's place in the pool is a whole number of pieces: that number is its instance.
    const first = r.piecesAt / r.pieceWords + x.first;
    pass.setBindGroup(1, this.groups!.drawn, [this.levels.get(levelKey(x))!]);
    if (made) { pass.setIndexBuffer(this.residents!.pool.buffer!, 'uint32', 4 * made.indexAt, 4 * made.index); pass.drawIndexed(made.index, x.count, 0, 0, first); } else pass.draw(corners, x.count, 0, first);
  }

  /** Is there a square of the sun view to draw anew? */
  get shades(): boolean { return this.on && !!this.sun.stale.length; }
  /** Before anything that lights ground or things. */
  encodeSun(enc: GPUCommandEncoder, between?: () => void): void {
    const S = this.sun, G = this.groups!;
    let first = true;
    for (const stale of S.stale) {
      const view = S.depth.createView({ dimension: '2d', baseArrayLayer: stale.square, arrayLayerCount: 1 });
      this.inParts(stale.casters.map(c => this.casters[c]!), 'shade', again => {
        if (!first) between?.();
        first = false;
        const pass = enc.beginRenderPass({ label: 'sun view', colorAttachments: [], depthStencilAttachment: { view, depthLoadOp: again ? 'load' : 'clear', depthStoreOp: 'store', depthClearValue: 0 } });
        pass.setBindGroup(0, G.shade); pass.setBindGroup(2, G.squares[stale.square]!);
        return pass;
      });
      S.took(stale);
    }
  }
  /** Draws a list, a kind at a time, in passes of no more than PART_CORNERS each; `begin(again)` opens the next one. The first is opened even for an empty list. */
  private inParts(list: readonly Draw[], pipe: 'see' | 'shade', begin: (again: boolean) => GPURenderPassEncoder): void {
    let pass = begin(false), inPass = 0;
    for (const kind of new Set(list.map(x => x.seen.entry.kind))) {
      const p = this.pipes!.of(kind)![pipe];
      pass.setPipeline(p);
      for (const x of list) {
        if (x.seen.entry.kind !== kind) continue;
        const n = cornersOf(x);
        if (inPass && inPass + n > PART_CORNERS) { pass.end(); pass = begin(true); pass.setPipeline(p); inPass = 0; }
        this.draw(pass, x); inPass += n;
      }
    }
    pass.end();
  }

  /** `between`: the caller may send what is recorded so far. */
  encode(enc: GPUCommandEncoder, between?: () => void): void {
    const P = this.planes!, G = this.groups!, pipes = this.pipes!, shared = pipes.shared!;
    this.builds.run(enc, BUILD_MS);
    P.strips.forEach((strip, i) => {
      if (i) between?.();
      const mine = this.draws.filter(x => x.box && cut(x.box, strip.top, strip.rows));
      const views = { what: P.what.createView(), form: P.form.createView(), depth: P.depth.createView() };
      this.inParts(mine, 'see', again => {
        if (again) between?.();
        const op = again ? 'load' : 'clear', see = enc.beginRenderPass({ label: 'things seen', colorAttachments: [views.what, views.form].map(view => ({ view, loadOp: op, storeOp: 'store', clearValue: [0, 0, 0, 0] })),
          depthStencilAttachment: { view: views.depth, depthLoadOp: op, depthStoreOp: 'store', depthClearValue: 0 } });
        see.setViewport(0, 0, P.width, strip.rows, 0, 1); see.setScissorRect(0, 0, P.width, strip.rows);
        if (!again && mine.length) { see.setPipeline(shared.ground); see.setBindGroup(0, G.eye[i]!.ground); see.draw(3); }
        see.setBindGroup(0, G.eye[i]!.see);
        return see;
      });
      enc.clearBuffer(P.light);
      const light = enc.beginComputePass({ label: 'things lit' });
      for (const l of this.lights) if (l.strip === i) {
        light.setPipeline(pipes.of(l.kind)!.light); light.setBindGroup(0, G.light); light.setBindGroup(1, G.part, [l.offset]);
        light.dispatchWorkgroups(Math.ceil((l.box.x1 - l.box.x0) / 8), Math.ceil((l.box.y1 - l.box.y0) / 8));
      }
      light.setPipeline(shared.join); light.setBindGroup(0, G.suns); light.setBindGroup(1, G.eye[i]!.join);
      light.dispatchWorkgroups(Math.ceil(P.width / 8), Math.ceil(strip.rows / 8));
      light.end();
    });
  }

  /** One of the planes could not be made, or memory is short: they come again with the next picture. */
  remake(): void { if (this.planes) retire(this.device, ...this.planes.all()); this.planes = null; this.groups = null; this.on = false; this.forget(); }
  /** A frame was refused: what it was to leave behind on the graphics card is made again. */
  forget(): void { this.builds.forget(); this.sun.forget(); }
  destroy(): void {
    this.deaf?.(); this.sun.destroy(); this.residents?.pool.destroy();
    for (const x of [...this.planes?.all() ?? [], ...this.eyes, ...this.bodies, this.view, this.air, this.matter, this.parts, this.levelBuffer]) x?.destroy();
  }
}
