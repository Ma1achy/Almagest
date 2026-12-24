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
import { MOST_ITEMS, choose, pick } from '../choose';
import type { Fields } from '../fields/index';
import { newFields } from '../fields/stubs';
import { FramesNow, seen, type Seen } from '../items';
import { Jobs, jobKey, type Crew } from '../jobs';
import type { AnyKind } from '../kind';
import { MatterTable } from '../matter/table';
import type { V3 } from '../matter/types';
import { settingsOf, type NearGround } from '../place';
import type { Things } from '../things';
import { around, boxOf, cut, groundOf, headOf, worldOf, type Box } from './frame';
import { HEAD } from './head';
import { Pipes } from './pipes';
import { Planes, type Layer } from './planes';
import { Residents, type MadeAt, type Resident } from './residents';

/** Nearest distance drawn, m. Reversed depth in 32 bits keeps its precision however far. */
const NEAR_M = 0.02;
/** Most that made meshes may bring to the graphics card in one frame, bytes; for builds, ms; for placing on the page's thread, ms. */
const TAKE_BYTES = 2 ** 22, BUILD_MS = 4, PLACE_MS = 3;
/** Pixels of error allowed: the one knob of detail. */
const ERROR_PX = 1;
const PART_BYTES = 256;

export interface HostOptions {
  kinds: readonly AnyKind[];
  crew: () => Crew;
  /** Something has come: the same view must be drawn again. */
  onReady: () => void;
  /** Was the pass left out after an error? Then the spheres' own layer is what is shown. */
  leftOut: () => boolean;
}
interface Draw { seen: Seen; resident: Resident; made: MadeAt | null; corners: number; box: Box }

export class ItemHost {
  /** For the debug panel: things drawn, too small, over the cap, without room, and why nothing is drawn. */
  readonly state = { drawn: 0, small: 0, over: 0, noRoom: 0, waiting: 0, why: '' };
  on = false;
  ready = true;

  private readonly builds = new Builds();
  private readonly table = new MatterTable();
  private jobsMade: Jobs | null = null;
  private residents: Residents | null = null;
  private pipes: Pipes | null = null;
  private planes: Planes | null = null;
  private fields: Fields | null = null; private fieldsOf = ''; private flight: FlightFrames | null = null;
  private view: GPUBuffer | null = null; private air: GPUBuffer | null = null; private airOf = ''; private matter: GPUBuffer | null = null; private matterOf = '';
  private bodies: GPUBuffer[] = [];
  private eyes: GPUBuffer[] = []; private parts: GPUBuffer | null = null;
  private groups: { eye: { see: GPUBindGroup; ground: GPUBindGroup; join: GPUBindGroup }[]; light: GPUBindGroup; part: GPUBindGroup } | null = null; private groupsOf: unknown[] = [];
  private draws: Draw[] = [];
  private lights: { kind: AnyKind; strip: number; box: Box; offset: number }[] = [];
  private readonly noRoom = new Set<string>();

  constructor(private readonly device: GPUDevice, private readonly body: BodyPass, private readonly things: Things, private readonly o: HostOptions) {}

  /** The layer of what is near, for every pass that reads it. */
  get layer(): Layer { return this.on && this.planes ? this.planes.layer : this.body; }

  /** After the spheres are written. True: `layer` is another one, and whoever reads it must bind again. */
  write(camera: CameraState, flight: FlightFrames, bands: Bands, solidAngle: number): boolean {
    const was = this.layer.light;
    this.draws = []; this.lights = [];
    const wants = !this.things.none;
    this.on = wants && this.prepare(camera, flight, bands, solidAngle);
    if (!wants) { this.state.why = ''; this.settled(true); }
    return this.layer.light !== was;
  }

  private settled(ready: boolean): void {
    if (this.ready !== ready) { this.ready = ready; Object.assign(globalThis, { __itemsReady: ready }); }
  }
  private get jobs(): Jobs { return this.jobsMade ??= new Jobs(this.o.crew(), this.o.onReady); }

  private prepare(camera: CameraState, flight: FlightFrames, bands: Bands, solidAngle: number): boolean {
    const scene = this.body.scene, f = this.body.frame;
    const no = (why: string, ready = true) => { this.state.why = why; this.state.drawn = 0; this.settled(ready); return false; };
    // The light of things comes from the spheres' list. A ship between the stars waits for a list of its own (docs/modules.md 2.4).
    if (!scene || !f?.order.length) return no('Things are drawn only near a star system: there is no light for them elsewhere yet.');
    if (this.o.leftOut()) return no('The pass that draws things was left out after an error.');
    const now = new FramesNow(camera, flight), focal = cameraFocalPx(camera);
    this.flight = flight;
    const fields = this.fieldsNow(), moved = this.fill(scene, now, fields);
    const picked = pick(this.around(now), camera, focal);
    Object.assign(this.state, { small: picked.small, over: picked.over });
    if (!picked.items.length) return no('', this.things.placer.idle);
    const pipes = this.pipes ??= new Pipes(this.device, this.o.onReady), R = this.residents ??= new Residents(this.device, MOST_ITEMS, m => this.table.add(m));
    R.next();
    for (const m of this.jobs.take(TAKE_BYTES)) if (!R.take(m.key, m.made) && !this.noRoom.has(m.key)) { this.noRoom.add(m.key); console.error(`No room for ${m.key.slice(0, 80)}; it stays at a coarser level.`); }

    const bandsKey = JSON.stringify(bands), sorts = new Map(this.o.kinds.map((k, i) => [k.id, i]));
    let waiting = 0, noRoom = 0;
    for (const s of picked.items) {
      const { kind, item } = s.entry, box = boxOf(s, camera, focal, NEAR_M);
      if (!box || !pipes.of(kind) || !pipes.shared) continue;
      const data = item.data, need = (l: number) => kind.levels[l]!.needs, jobOf = (l: number) => need(l)?.job ? jobKey(kind, need(l)!.job!, data) : '';
      const dist = Math.max(s.distM, NEAR_M), missing: number[] = [], there = (l: number) => { const n = need(l), j = jobOf(l); return !n || (!j || R.has(j)) && (!n.build || this.builds.ready(`${kind.id}|${n.build}|${jobKey(kind, '', data).slice(kind.id.length + 2)}`)); };
      const level = choose(kind, data, dist, focal, ERROR_PX, l => { const ok = there(l); if (!ok) missing.push(l); return ok; });
      if (level.want !== level.draw) {
        const px = kind.levels[level.draw]!.error(data).lengthM * focal / dist;
        for (const l of missing) {
          const n = need(l)!, j = jobOf(l), hopeless = this.noRoom.has(j) || j !== '' && this.jobs.hopeless(j);
          if (hopeless) continue;
          waiting++;
          if (j && !R.has(j)) this.jobs.ask(kind, n.job!, data, l === level.want ? px : px / 2); else if (n.build) this.builds.ask(kind, n.build, data, px);
        }
      }
      const resident = R.item(s.entry, scene.time, bands, bandsKey);
      if (!resident) { noRoom++; continue; }
      if (!resident.pieces) continue;
      const row = worldOf(s, scene, f), job = jobOf(level.draw), made = job ? R.use(job) : null, at = resident.slot * HEAD.words;
      HEAD.write({ ...headOf(s, row, f, fields, flight), row: resident.rowAt, made: made?.wordsAt ?? 0, level: level.draw, item: item.n, sort: sorts.get(kind.id) ?? 0xffff }, R.pool.words, at, () => 0);
      R.pool.touch(at, HEAD.words);
      this.draws.push({ seen: s, resident, made, corners: kind.levels[level.draw]!.corners ?? 0, box });
    }
    this.jobs.begin();
    Object.assign(this.state, { drawn: this.draws.length, waiting, noRoom, why: '' });
    this.settled(!waiting && this.things.placer.idle && pipes.idle);
    if (moved && !this.things.placer.idle) this.o.onReady();
    if (!this.draws.length) return false;

    if (this.planes?.width !== this.body.light.width || this.planes.height !== this.body.light.height) {
      if (this.planes) retire(this.device, ...this.planes.all());
      this.planes = new Planes(this.device, this.body.light.width, this.body.light.height);
    }
    this.upload(camera, focal, solidAngle, f, bands, bandsKey, sorts);
    return true;
  }

  private *around(now: FramesNow): Iterable<Seen> { for (const e of this.things.index.all()) { const s = seen(e, now); if (s) yield s; } }

  /** Shared fields: the present ground answers for its height until a kind owns it. */
  private fieldsNow(): Fields {
    const on = this.o.kinds.filter(k => this.things.chosen[k.id]), key = on.map(k => k.id).join();
    if (this.fields && this.fieldsOf === key) return this.fields;
    const f = newFields();
    if (!on.some(k => k.fields?.owns?.some(o => o.field === 'land.height')))
      f.own({ id: 'present ground', field: 'land.height', value: p => this.flight?.solid?.find(s => s.ground.id.endsWith(`/${p.body}/ground`))?.height?.([...p.dir]) ?? 0 });
    for (const k of on) { for (const o of k.fields?.owns ?? []) f.own(o); for (const c of k.fields?.changes ?? []) f.change(c); }
    this.fieldsOf = key;
    return this.fields = f.seal();
  }
  private fill(scene: BodyScene, now: FramesNow, fields: Fields): boolean {
    const on = this.o.kinds.filter(k => this.things.chosen[k.id]), most = Math.max(0, ...on.map(k => k.place?.reachM ?? 0));
    const grounds = scene.spheres.flatMap((b): NearGround[] => {
      const frame = groundOf(scene, b.id), at = now.in(frame);
      if (!at || b.albedo === undefined || Math.hypot(...at.eye) * at.metres > b.radiusM + most + 3e4) return [];
      return [{ body: b.id, frame, radiusM: b.radiusM, gravity: b.gravity ?? 0, seed: b.land?.seed ?? 1, eyeM: at.eye.map(x => x * at.metres) as [number, number, number] }];
    });
    return this.things.placer.update(on, grounds, fields, k => settingsOf(k, this.things.chosen[k.id]), PLACE_MS);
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
      for (const x of this.draws) { const b = cut(x.box, s.top, s.rows); if (b) boxes.set(x.seen.entry.kind, around(boxes.get(x.seen.entry.kind), b)); }
      for (const [kind, box] of boxes) this.lights.push({ kind, strip, box, offset: this.lights.length * PART_BYTES });
    });
    const parts = new Uint32Array(Math.max(1, this.lights.length) * PART_BYTES / 4);
    this.lights.forEach(l => parts.set([l.box.x0, l.box.y0, strips[l.strip]!.top, sorts.get(l.kind.id)!, l.box.x1 - l.box.x0, l.box.y1 - l.box.y0], l.offset / 4));
    if (!this.parts || this.parts.size < parts.byteLength) this.parts = fit(this.parts, 'items, parts', 2 * parts.byteLength, usage);
    q.writeBuffer(this.parts, 0, parts);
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
    const d = this.device, P = this.planes!, L = this.pipes!.layout, pool = this.residents!.pool.buffer!, B = this.body;
    const of = [P, pool, this.view, ...this.bodies, this.air, this.matter, this.parts, B.light, B.through, B.dist];
    if (this.groups && of.length === this.groupsOf.length && of.every((x, i) => x === this.groupsOf[i])) return;
    this.groupsOf = of;
    const buffer = (binding: number, b: GPUBuffer, size?: number) => ({ binding, resource: { buffer: b, size } }), texture = (binding: number, t: GPUTexture) => ({ binding, resource: t.createView() });
    this.groups = {
      eye: P.strips.map((_, i) => ({
        see: d.createBindGroup({ layout: L.see, entries: [buffer(0, this.eyes[i]!), buffer(1, pool)] }),
        ground: d.createBindGroup({ layout: L.ground, entries: [buffer(0, this.eyes[i]!), texture(1, B.through), texture(2, B.dist)] }),
        join: d.createBindGroup({ layout: L.join, entries: [buffer(0, this.eyes[i]!), texture(1, B.light), texture(2, B.through), texture(3, B.dist), texture(4, P.what), texture(5, P.depth), texture(6, P.layer.light), texture(7, P.layer.through), texture(8, P.layer.dist), buffer(9, P.light)] }),
      })),
      light: d.createBindGroup({ layout: L.light, entries: [buffer(0, this.view!), ...this.bodies.map((b, i) => buffer(1 + i, b)), buffer(5, pool), buffer(6, this.matter!), buffer(7, P.light), texture(8, B.through), texture(9, B.dist), texture(10, P.what), texture(11, P.form), texture(12, P.depth), buffer(15, this.air!)] }),
      part: d.createBindGroup({ layout: L.part, entries: [buffer(0, this.parts!, 32)] }),
    };
  }

  /** `between`: the caller may send what is recorded so far. */
  encode(enc: GPUCommandEncoder, between?: () => void): void {
    const P = this.planes!, G = this.groups!, pipes = this.pipes!, shared = pipes.shared!, pool = this.residents!.pool.buffer!;
    this.builds.run(enc, BUILD_MS);
    P.strips.forEach((strip, i) => {
      if (i) between?.();
      const mine = this.draws.filter(x => cut(x.box, strip.top, strip.rows));
      const see = enc.beginRenderPass({ label: 'things seen', colorAttachments: [P.what, P.form].map(t => ({ view: t.createView(), loadOp: 'clear', storeOp: 'store', clearValue: [0, 0, 0, 0] })),
        depthStencilAttachment: { view: P.depth.createView(), depthLoadOp: 'clear', depthStoreOp: 'store', depthClearValue: 0 } });
      if (mine.length) {
        see.setViewport(0, 0, P.width, strip.rows, 0, 1);
        see.setScissorRect(0, 0, P.width, strip.rows);
        see.setPipeline(shared.ground); see.setBindGroup(0, G.eye[i]!.ground); see.draw(3);
        see.setBindGroup(0, G.eye[i]!.see);
        for (const kind of new Set(mine.map(x => x.seen.entry.kind))) {
          see.setPipeline(pipes.of(kind)!.see);
          for (const { seen: s, resident: r, made, corners } of mine) {
            if (s.entry.kind !== kind) continue;
            // A piece's place in the pool is a whole number of pieces: that number is its instance.
            const first = r.piecesAt / r.pieceWords;
            if (made) { see.setIndexBuffer(pool, 'uint32', 4 * made.indexAt, 4 * made.index); see.drawIndexed(made.index, r.pieces, 0, 0, first); } else see.draw(corners, r.pieces, 0, first);
          }
        }
      }
      see.end();
      enc.clearBuffer(P.light);
      const light = enc.beginComputePass({ label: 'things lit' });
      for (const l of this.lights) if (l.strip === i) {
        light.setPipeline(pipes.of(l.kind)!.light); light.setBindGroup(0, G.light); light.setBindGroup(1, G.part, [l.offset]);
        light.dispatchWorkgroups(Math.ceil((l.box.x1 - l.box.x0) / 8), Math.ceil((l.box.y1 - l.box.y0) / 8));
      }
      light.setPipeline(shared.join); light.setBindGroup(0, G.eye[i]!.join);
      light.dispatchWorkgroups(Math.ceil(P.width / 8), Math.ceil(strip.rows / 8));
      light.end();
    });
  }

  /** One of the planes could not be made, or memory is short: they come again with the next picture. */
  remake(): void { if (this.planes) retire(this.device, ...this.planes.all()); this.planes = null; this.groups = null; this.on = false; this.builds.forget(); }
  destroy(): void {
    this.jobsMade?.stop(); this.residents?.pool.destroy();
    for (const x of [...this.planes?.all() ?? [], ...this.eyes, ...this.bodies, this.view, this.air, this.matter, this.parts]) x?.destroy();
  }
}
