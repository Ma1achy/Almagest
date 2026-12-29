/**
 * The host of things with a surface (docs/modules.md 2): each picture it chooses levels, keeps rows and meshes in the pool, sees, lights, and joins the outcome
 * with the layer of the spheres. The passes after it read `layer` and cannot tell. Without a thing in the picture there are no planes, shaders or passes,
 * and `layer` is the spheres' own.
 */
import { cameraFocalPx, type CameraState, type FlightFrames } from '../../core/camera';
import { MOST_LAMPS } from '../../photometric/body/air';
import { AirBuffer } from '../../photometric/body/air-buffer';
import type { FumeNow } from '../../photometric/body/fume';
import { fumesNow } from './fume';
import { type Group, lampRows, lampsOf, viewed } from './lamps';
import { type Torch, carriedLamps } from '../light/carried-lamps';
import { LAMP_BACK_BYTES, LAMP_VIEWS, inLamp, lampTexel, type LampView } from '../light/lamp-view';
import { mistRows, mistsOf } from './mist';
import { rayRows, rayThings } from './rays';
import type { Bands, BodyFrame } from '../../photometric/body/frame';
import { airFor, type BodyPass } from '../../photometric/body/pass';
import type { BodyScene } from '../../photometric/body/scene';
import { mapNote, waitsForMap } from '../../photometric/body/living/relief';
import { retire } from '../../photometric/gpu/retired';
import { Builds } from '../builds';
import { MOST_ITEMS, inPixels, outOfRange, pick } from '../choose';
import type { Fields } from '../fields/index';
import { GROUND_MAP, LEVEL_GROUND, fieldsWith } from '../fields/near';
import { FramesNow, seen, type Seen } from '../items';
import type { JobSource, Jobs } from '../jobs';
import type { AnyKind, Made } from '../kind';
import { MatterTable } from '../matter/table';
import { cellLevel, placing, settingsOf, type NearGround } from '../place';
import type { Things } from '../things';
import { carriedWords } from '../light/carried';
import { LampTint, layerOf } from '../light/lamp-tint';
import { BACKS_AT, inLight, sunNow, SunView, type SunNow } from '../light/sun';
import { SQUARES, TEXELS, inSquare, reaches } from '../light/view';
import { SECOND } from '../../universe/clock';
import { Closing, soon } from '../ahead';
import { Chooser, Detail, NEAR_M, PART_CORNERS, Refused, cornersOf, each, levelKey, sizeOf, within, type Draw } from './draws';
import { around, boxOf, cut, groundOf, headOf, worldOf, type Box, type SoilAt } from './frame';
import { HEAD } from './head';
import { POOL_MOST_WORDS } from './pool';
import { LEVEL_ROWS, Pipes } from './pipes';
import { Planes, type Layer } from './planes';
import { Points, asPoint, farOnes, whiteOf, type Far } from './points';
import { Residents, type Resident } from './residents';

/** Most that made meshes may bring to the graphics card in one frame, bytes; for builds, ms. */
const TAKE_BYTES = 2 ** 22, BUILD_MS = 4;
/** Pixels of error allowed: the one knob of detail. */
const ERROR_PX = 1;
const PART_BYTES = 256;
const ARRIVE_S = 0.8;
/** Of a part that is in a square of the sun view; where in it nobody asks. */
const HERE: Box = { x0: 0, y0: 0, x1: 1, y1: 1 };
export interface HostOptions {
  kinds: readonly AnyKind[];
  /** The engine's one queue; asked for when the first thing needs work. */
  jobs: () => Jobs;
  /** Something has come: the same view must be drawn again. */
  onReady: () => void;
  /** Was a pass left out after an error? Without 'items' the spheres' own layer is what is shown; without 'sun-view' nothing casts a shadow. */
  leftOut: (pass: 'items' | 'sun-view') => boolean;
}

export class ItemHost {
  /** For the debug panel: things drawn, too small, over the cap, without room, pixels of error allowed, and why nothing is drawn. */
  readonly state = { drawn: 0, points: 0, casting: 0, small: 0, over: 0, noRoom: 0, waiting: 0, cut: 0, errorPx: ERROR_PX, why: '' };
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
  private view: GPUBuffer | null = null; private air: AirBuffer | null = null; private airOf = ''; private matter: GPUBuffer | null = null; private matterOf = '';
  private bodies: GPUBuffer[] = [];
  private eyes: GPUBuffer[] = []; private parts: GPUBuffer | null = null; private levelBuffer: GPUBuffer | null = null; private toldBuffer: GPUBuffer | null = null; private readonly levels = new Map<string, number>();
  private groups: { eye: { see: GPUBindGroup; ground: GPUBindGroup; join: GPUBindGroup }[]; light: GPUBindGroup; part: GPUBindGroup; suns: GPUBindGroup; shade: GPUBindGroup; squares: GPUBindGroup[]; drawn: GPUBindGroup; lands: GPUBindGroup | null; tint: GPUBindGroup | null } | null = null; private groupsOf: unknown[] = [];
  /** What stands in the way of the strongest sun. It is there from the start, one texel large, for the shaders of the ground to bind. */
  readonly sun: SunView; private sunLast: SunNow | null = null;
  /** The camera's own lamps in this picture (light/carried-lamps.ts); `flashS`: with the flash, how long the shutter is open, s. */
  carriedLight: { torch?: Torch; flashS?: number } | null = null;
  private lampViews: LampView[] = [];
  /** What is so far that it is a point of light. */
  private readonly points: Points; private white = 0;
  private draws: Draw[] = []; /** For each square of the sun view. */ private casters: Draw[][] = [[], [], []];
  private lights: { kind: AnyKind; strip: number; box: Box; offset: number }[] = [];
  private readonly noRoom = new Refused(() => this.residents?.pool.freeWords ?? 0);
  /** What the last picture asked for, by name, and how large it was there. */
  private asked: ReadonlyMap<string, number> = new Map();
  private readonly detail = new Detail();
  /** Seconds of pictures shown; what is put on the ground late comes in over ARRIVE_S. */
  private clock = 0;

  constructor(private readonly device: GPUDevice, private readonly body: BodyPass, private readonly things: Things, private readonly o: HostOptions) { this.sun = new SunView(device); body.sun = this.sun; body.thingsIn = scene => things.wantedIn(o.kinds, scene); this.places = placing(o.kinds); this.points = new Points(device); }

  /** The layer of what is near, for every pass that reads it. */
  get layer(): Layer { return !this.on || !this.planes ? this.body : this.mirrors && this.planes.mirrored || this.planes.layer; }
  /** Things and land stand in the water's mirror in this picture (mirror.wgsl). */
  private mirrors = false; private rayList: GPUBuffer | null = null; private stills: GPUBuffer[] = []; private still: { lit: GPUBindGroup; strips: GPUBindGroup[]; noted: GPUBindGroup[] } | null = null; private stillOf: unknown[] = [];

  /** After the spheres are written. True: `layer` is another one, and whoever reads it must bind again. */
  write(camera: CameraState, flight: FlightFrames, bands: Bands, solidAngle: number, seconds = Infinity): boolean {
    // After a pause or a jump nothing has been seen in between: what comes then still comes in slowly.
    this.clock += Math.min(Math.max(seconds, 0), 0.05);
    const was = this.layer.light;
    this.draws = []; this.casters = [[], [], []]; this.lights = [];
    this.things.follow(this.o.kinds, this.body.scene);
    const wants = !this.things.none;
    // The spheres' trace notes what its water mirrors, from the next picture on.
    if (this.body.life) this.body.life.mirrors = wants;
    this.mirrors = false;
    this.on = wants && this.prepare(camera, flight, bands, solidAngle);
    if (!this.on) { this.sun.off(); this.sun.carry(null); }
    this.body.shade();
    if (!wants) { this.lampViews = []; this.layLamps(camera, flight, bands); this.body.fume(null); this.state.why = ''; this.settled(true); }
    return this.layer.light !== was;
  }

  private settled(ready: boolean): void {
    if (this.ready !== ready) { this.ready = ready; Object.assign(globalThis, { __itemsReady: ready }); }
  }
  private readonly closing = new Closing();
  private get jobs(): Jobs {
    if (!this.jobsMade) { this.jobsMade = this.o.jobs(); this.deaf = this.jobsMade.onDone(this.o.onReady); }
    return this.jobsMade;
  }

  private prepare(camera: CameraState, flight: FlightFrames, bands: Bands, solidAngle: number): boolean {
    const scene = this.body.scene, f = this.body.frame;
    const no = (why: string, ready = true) => { this.state.why = why; this.state.drawn = this.state.points = 0; this.settled(ready); return false; };
    // The light of things comes from the spheres' list. A ship between the stars waits for a list of its own (docs/modules.md 2.4).
    if (!scene || !f?.order.length) return no('Things are drawn only near a star system: there is no light for them elsewhere yet.');
    if (this.o.leftOut('items')) return no('The pass that draws things was left out after an error.');
    const now = new FramesNow(camera, flight, scene.time), focal = cameraFocalPx(camera);
    const fields = this.fieldsNow();
    const near = this.fill(scene, now, flight);
    const all = [...this.around(now)];
    this.layMist(scene, all, f, bands, this.carriedNow(camera));
    const picked = pick(all, camera, focal), far = farOnes(all, camera, focal), sun = this.sunLast = sunNow(scene, f, now, this.sunLast);
    // What stands beside the picture or behind the eye may still throw its shadow into it.
    const inPicture = new Set(picked.items), lamps = this.o.leftOut('sun-view') ? [] : this.lampViews, beside = sun || lamps.length ? all.filter(s => !inPicture.has(s) && !outOfRange(s) && (sun && SQUARES.some((w, k) => inSquare(inLight(s, sun, k), s.entry.reachM, w)) || lamps.some(l => inLamp(l, s.at, s.entry.reachM)))).slice(0, MOST_ITEMS - picked.items.length) : [];
    Object.assign(this.state, { small: picked.small, over: picked.over });
    if (!picked.items.length && !beside.length && !far.length && !this.body.loose) return no('', this.things.placer.idle);
    const pipes = (this.pipes ??= new Pipes(this.device, this.o.onReady)).with(!!this.fume), R = this.residents ??= new Residents(this.device, MOST_ITEMS, m => this.table.add(m)), S = this.sun;
    R.next();
    R.pool.allow(this.roomOf(scene));
    // Until its shaders are here a thing stays a mesh as long as that is large enough.
    const points = far.length && pipes.points && pipes.shared ? far : [], fade = new Map(points.map(x => [x.of, 1 - asPoint(x.of, focal)]));
    this.points.loose.count = this.body.loose && pipes.points && pipes.shared && pipes.loose ? this.body.loose : 0;
    this.takeWork(R, [...picked.items, ...beside]);

    const soilAt: SoilAt = (id, way) => this.body.land.colourAt(id, [way[0], way[1], way[2]], bands);
    const bandsKey = JSON.stringify(bands), sorts = new Map(this.o.kinds.map((k, i) => [k.id, i])), row = (s: Seen) => worldOf(s, scene, f);
    this.waiting = this.lacking = this.state.cut = 0;
    const there = (s: Seen) => Math.min(1, (this.clock - s.entry.came) / ARRIVE_S);
    const serve = (s: Seen): Resident | null => {
      const { kind, item } = s.entry;
      if (!pipes.of(kind) || !pipes.shared) return null;
      const resident = R.item(s.entry, scene.time, bands, bandsKey, sizeOf(s));
      if (!resident) { this.lacking++; return null; }
      if (!resident.pieces) return null;
      const at = resident.slot * HEAD.words;
      HEAD.write({ ...headOf(s, row(s), f, fields, flight, soilAt), row: resident.rowAt, made: 0, level: 0, mesh: 0, item: item.n, sort: sorts.get(kind.id) ?? 0xffff, pieces: resident.piecesAt, joints: resident.jointsAt, shown: fade.get(s) ?? 1, there: there(s), pixel: 1 / focal }, R.pool.words, at, () => 0);
      R.pool.touch(at, HEAD.words);
      return resident;
    };
    const chooser = new Chooser(R, () => this.jobs, this.builds, this.noRoom), served = new Map<Seen, Resident>(), cutOne = () => { this.state.cut++; };
    for (const s of [...picked.items, ...beside]) { const r = serve(s); if (r) served.set(s, r); }
    this.draws = within(this.detail.of(e => picked.items.flatMap(s => { const r = served.get(s); return r ? chooser.of(s, r, d => inPixels(d, focal, ERROR_PX * e), p => boxOf(p, camera, focal, NEAR_M)) : []; }).filter(d => d.box)), cutOne);
    this.state.errorPx = ERROR_PX * this.detail.allowed;
    for (const s of served.keys()) { const { kind, item: { data } } = s.entry; for (const j of soon(kind, data, Math.max(s.distM, NEAR_M), this.closing.of(s.entry, s.distM, this.clock), d => inPixels(d, focal, this.state.errorPx))) chooser.early(kind, data, j); }
    // Of a thing only the groups that reach the square: a crown over the eye is not drawn whole for the 32 m about it.
    // In the sun view a thing need be no better than a texel shows, however near it is.
    this.casters = SQUARES.map((w, k) => sun && !this.o.leftOut('sun-view') ? within([...served].flatMap(([s, r]) => inSquare(inLight(s, sun, k), s.entry.reachM, w) ? chooser.of(s, r, () => ({ lengthM: w / TEXELS, light: 1 }), p => reaches(inLight(p, sun, k), p.entry.reachM, w) ? HERE : null) : []).filter(d => d.box), cutOne) : []);
    // A lamp's picture is finer near it: a part need be no better than a texel shows at its own distance.
    for (const l of lamps) this.casters.push(within([...served].flatMap(([s, r]) => inLamp(l, s.at, s.entry.reachM) ? chooser.of(s, r, () => ({ lengthM: lampTexel(l, Math.max(Math.hypot(...s.at.map((x, i) => x - l.at[i]!)) - s.entry.reachM, 0.5)), light: 1 }), p => inLamp(l, p.at, p.entry.reachM) ? HERE : null) : []).filter(d => d.box), cutOne));
    this.pointsOf(points, s => headOf(s, row(s), f, fields, flight, soilAt), new Map(this.draws.map(x => [x.seen, x.resident.slot + 1])), there, f, solidAngle);
    this.waiting = chooser.waiting; this.asked = chooser.asked;
    this.jobsMade?.begin(...this.o.kinds);
    Object.assign(this.state, { drawn: this.draws.length, points: points.length, casting: new Set(this.casters.flat().map(d => d.seen)).size, waiting: this.waiting, noRoom: this.lacking, why: '' });
    const arriving = [...served.keys(), ...points.map(x => x.of)].some(s => this.clock - s.entry.came < ARRIVE_S);
    this.settled(!this.waiting && !arriving && this.things.placer.idle && pipes.idle);
    if (arriving) this.o.onReady();
    if (!points.length && !this.points.loose.count && !this.draws.length && this.casters.every(c => !c.length)) { S.off(); return false; }
    // Until the trace with that part is there (body/thingsun.ts), the join darkens the ground; it can do that only without air, and where light is sent back (join.wgsl).
    const ground = sun && f.order[sun.world]!, bare = !this.body.shaded && !!ground?.land && !ground.air && Math.max(...bands.channels.flat().map(([um]) => um / (1 + bands.z))) < 3.5;
    const stamp = (d: Draw) => (d.resident.serial * 16 + d.level) * 65537 + d.first + 7919 * Math.min(255, Math.max(0, Math.floor(255 * (this.clock - d.seen.entry.came) / ARRIVE_S)));
    if (sun || lamps.length) S.write(sun, this.casters.map(list => list.map(d => ({ stamp: stamp(d) }))), this.casters.some(list => list.some(d => d.seen.entry.kind.time || d.seen.entry.kind.joints || d.seen.entry.item.place.way)) ? String(scene.time) : '', bare, lamps);

    this.touching = !!sun && this.casters.some(c => c.length) ? pipes.touch : null;
    const panes = this.draws.some(x => x.seen.entry.kind.gpu.panes || x.seen.entry.kind.gpu.gloss);
    if (this.planes?.width !== this.body.light.width || this.planes.height !== this.body.light.height || panes && !this.planes.panes) {
      if (this.planes) retire(this.device, ...this.planes.all());
      this.planes = new Planes(this.device, this.body.light.width, this.body.light.height, panes);
    }
    const rays = this.mirrored(pipes, panes) ? rayThings(all) : null, rows = rays && rayRows(rays, row, there, m => this.table.add(m));
    this.upload(camera, focal, solidAngle, f, bands, bandsKey, sorts);
    if (rows) this.lay(rows, rays.length);
    this.sun.carry(this.carried(near));
    return true;
  }

  private pointsOf(far: readonly Far[], head: (s: Seen) => Record<string, unknown>, meshes: ReadonlyMap<Seen, number>, there: (s: Seen) => number, f: BodyFrame, solidAngle: number): void {
    this.points.write(far, head, s => meshes.get(s) ?? 0, there, m => this.table.add(m));
    // Loose things have the light of the eye's own place.
    this.white = far.length || this.points.loose.count ? whiteOf([...far, ...this.points.loose.count ? [{ seen: { at: [0, 0, 0] as [number, number, number] } }] : []], f, solidAngle) : 0;
  }

  /** Finished work goes into the pool, a capped amount a kind. */
  private takeWork(R: Residents, wanted: readonly Seen[]): void {
    for (const k of new Set(wanted.map(x => x.entry.kind))) if (k.jobs) for (const m of this.jobs.take<Made>(k, TAKE_BYTES)) {
      const size = this.asked.get(m.key) ?? 0; if (R.take(m.key, m.made, size)) continue;
      this.noRoom.add(m.key, size, m.made.words.length + m.made.index.length); if (!this.told.has(m.key)) { this.told.add(m.key); console.error(`No room for ${m.key.slice(0, 80)}; it stays at a coarser level while it is small.`); }
    }
  }
  private waiting = 0; private lacking = 0; private readonly told = new Set<string>();

  private *around(now: FramesNow): Iterable<Seen> { for (const e of this.things.index.all()) { const s = seen(e, now); if (s) yield s; } }

  /** The shared fields as the page itself asks them, for the head of a thing. */
  private fieldsNow(): Fields {
    const on = this.o.kinds.filter(k => this.things.chosen[k.with ?? k.id]), key = on.map(k => k.id).join();
    if (this.fields && this.fieldsOf === key) return this.fields;
    this.fieldsOf = key;
    return this.fields = fieldsWith(on, LEVEL_GROUND);
  }
  /** Words the pool may have: more only for a scene whose record says that it needs them, and never over what the device lets a shader read as one. */
  private roomOf(scene: BodyScene): number {
    const asked = Math.max(0, ...scene.laid?.map(l => l.poolWords ?? 0) ?? []);
    return asked <= POOL_MOST_WORDS ? POOL_MOST_WORDS : Math.max(POOL_MOST_WORDS, Math.min(asked, Math.floor(this.device.limits.maxStorageBufferBindingSize / 4)));
  }
  private fill(scene: BodyScene, now: FramesNow, flight: FlightFrames): NearGround | null {
    const on = this.o.kinds.filter(k => this.things.chosen[k.with ?? k.id]), most = Math.max(0, ...on.flatMap(k => k.place?.layers.map(l => l.reachM) ?? []));
    const grounds = scene.spheres.flatMap((b): NearGround[] => {
      const frame = groundOf(scene, b.id), at = now.in(frame);
      if (!at || b.albedo === undefined || Math.hypot(...at.eye) * at.metres > b.radiusM + most + 3e4) return [];
      if (b.land?.planet) {
        // Nothing is placed on ground that is not known; its map goes to the workers once.
        if (waitsForMap(b.land, b.radiusM)) return [];
        const note = mapNote(b.land, b.radiusM); if (note) this.jobs.know(GROUND_MAP, note.map, note);
      }
      // What stands within a few metres is asked for by the eye's height over the ground, not over the sphere: a place may lie 200 m up. In whole metres, so that a walk does not ask for all anew.
      const l = Math.hypot(...at.eye), solid = flight.solid?.find(x => x.ground.id === frame), highM = solid?.height && l > 0 ? Math.round(solid.height(at.eye.map(x => x / l) as [number, number, number]) * at.metres) : 0;
      return [{ body: b.id, frame, radiusM: b.radiusM, gravity: b.gravity ?? 0, seed: b.land?.seed ?? 1, land: b.land, eyeM: at.eye.map(x => x * at.metres) as [number, number, number], highM }];
    });
    this.things.placer.update(on, grounds, k => settingsOf(k, this.things.chosen[k.with ?? k.id]), () => this.jobs, this.places, this.clock);
    // The lowest over its ground: the world whose surface may have to carry what is not there yet.
    const over = (g: NearGround) => Math.hypot(...g.eyeM) - g.radiusM;
    return grounds.reduce<NearGround | null>((a, g) => !a || over(g) < over(a) ? g : a, null);
  }
  /** For the ground's shader: the cells that need nothing from it any more. */
  private carried(g: NearGround | null): Uint32Array<ArrayBuffer> | null {
    const layers = g ? this.o.kinds.flatMap(k => this.things.chosen[k.with ?? k.id] ? (k.place?.layers ?? []).flatMap((l, i) => l.carried ? [{ level: cellLevel(g.radiusM, l.cellM), cells: this.things.placer.filled(k, i, g.frame) }] : []) : []) : [];
    return g && layers.length ? carriedWords(layers, g.eyeM) : null;
  }

  private upload(camera: CameraState, focal: number, solidAngle: number, f: BodyFrame, bands: Bands, bandsKey: string, sorts: Map<string, number>): void {
    const d = this.device, q = d.queue, planes = this.planes!, R = this.residents!, usage = GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST, data = GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST;
    const fit = (old: GPUBuffer | null | undefined, label: string, size: number, use: number) => { if (old && old.size === size) return old; retire(d, old); return d.createBuffer({ label, size, usage: use }); };
    R.pool.send(old => retire(d, old));
    const sea = this.body.life?.seaTakes ?? [0, 0, 0];
    const view = new Float32Array([camera.width, camera.height, focal, solidAngle, 0, 0, NEAR_M, 0, ...sea, 0]);
    new Uint32Array(view.buffer).set([f.order.length, f.sourceRow.length], 4);
    this.view = fit(this.view, 'items, view', 48, usage); q.writeBuffer(this.view, 0, view);
    this.bodies = [f.balls, f.sources, f.pairs, f.cover].map((x, i) => { const b = fit(this.bodies[i], 'items, spheres', x.byteLength, data); q.writeBuffer(b, 0, x.buffer as ArrayBuffer); return b; });
    this.writeAir(f, bands, bandsKey);
    const matterKey = `${bandsKey}${this.table.version}`;
    if (matterKey !== this.matterOf || !this.matter) { const w = this.table.words(bands); this.matter = fit(this.matter, 'matter', w.byteLength, data); q.writeBuffer(this.matter, 0, w); this.matterOf = matterKey; }

    const strips = planes.strips;
    strips.forEach((s, i) => { const eye = this.eyes[i] ??= d.createBuffer({ label: 'items, strip', size: 48, usage }); q.writeBuffer(eye, 0, new Float32Array([camera.width, camera.height, focal, NEAR_M, s.top, s.rows, this.white, planes.width * planes.rows, ...sea, 0])); });
    strips.forEach((s, strip) => {
      const boxes = new Map<AnyKind, Box>();
      for (const x of this.draws) { const b = x.box && cut(x.box, s.top, s.rows); if (b) boxes.set(x.seen.entry.kind, around(boxes.get(x.seen.entry.kind), b)); }
      for (const [kind, box] of boxes) this.lights.push({ kind, strip, box, offset: this.lights.length * PART_BYTES });
    });
    const parts = new Uint32Array(Math.max(1, this.lights.length) * PART_BYTES / 4);
    this.lights.forEach(l => parts.set([l.box.x0, l.box.y0, strips[l.strip]!.top, sorts.get(l.kind.id)!, l.box.x1 - l.box.x0, l.box.y1 - l.box.y0, planes.width * planes.rows], l.offset / 4));
    if (!this.parts || this.parts.size < parts.byteLength) this.parts = fit(this.parts, 'items, parts', 2 * parts.byteLength, usage);
    q.writeBuffer(this.parts, 0, parts);
    // One entry for each level of each thing made, however many draws share it.
    this.levels.clear();
    for (const x of [...this.draws, ...this.casters.flat()]) if (!this.levels.has(levelKey(x))) this.levels.set(levelKey(x), this.levels.size * PART_BYTES);
    const levels = new Uint32Array(Math.max(1, this.levels.size) * PART_BYTES / 4);
    // The same list, close together, for the light pass: the draws come first in it.
    const told = new Uint32Array(4 * LEVEL_ROWS);
    for (const x of [...this.draws, ...this.casters.flat()]) {
      const at = this.levels.get(levelKey(x))!, row = at / PART_BYTES;
      levels.set([x.level, x.made?.wordsAt ?? 0, x.mesh, row], at / 4);
      if (row < 2 * LEVEL_ROWS) told.set([x.level | x.mesh << 8, x.made?.wordsAt ?? 0], 2 * row);
    }
    this.toldBuffer = fit(this.toldBuffer, 'items, levels lit', 16 * LEVEL_ROWS, usage);
    q.writeBuffer(this.toldBuffer, 0, told, 0, Math.min(told.length, 4 * Math.ceil(this.levels.size / 2)));
    if (!this.levelBuffer || this.levelBuffer.size < levels.byteLength) this.levelBuffer = fit(this.levelBuffer, 'items, levels', 2 * levels.byteLength, usage);
    q.writeBuffer(this.levelBuffer, 0, levels);
    this.bind();
    this.points.upload(this.pipes!, { eyes: this.eyes, view: this.view, bodies: this.bodies, matter: this.matter, air: this.air!.buffer, pool: R.pool.buffer!, sun: this.sun, light: this.body.light, through: this.body.through, dist: this.body.dist, water: this.water(planes), planes, joined: this.joined, join: (more, i) => d.createBindGroup({ layout: this.pipes!.layout.joinPoints, entries: [...this.joinEntries(i), ...more] }) });
  }

  /** Falling water, cloud and small lamps of things go into the air of the world they are on, for the spheres' march and for the light of things alike. */
  /** `pose`: the place and way of the camera, which its lamps go with. */
  private carriedNow(camera: CameraState): Group[] { const c = this.carriedLight; return c && (c.torch || c.flashS) ? carriedLamps(c.torch, c.flashS ?? null, JSON.stringify([camera.flyPos, camera.flyQuat, camera.place])) : []; }
  /** The camera's lamps where nothing stands that is drawn here: on bare ground, in mist, in water. */
  private layLamps(camera: CameraState, _flight: FlightFrames, bands: Bands): void {
    const lamps = this.carriedNow(camera); if (!lamps.length || !this.body.scene) { this.body.mist(null); return; }
    const rows = mistRows([], () => 1, 0); lampRows(rows, lamps, bands); this.body.mist(rows);
  }
  private layMist(scene: BodyScene, all: readonly Seen[], f: BodyFrame, bands: Bands, carried: readonly Group[]): void {
    const air = this.body.airy(f, bands).row, there = (s: Seen) => Math.min(1, (this.clock - s.entry.came) / ARRIVE_S), list = air < 0 ? [] : mistsOf(all.filter(s => s.entry.kind.mist && worldOf(s, scene, f) === air));
    const first = viewed([...carried, ...lampsOf(all.filter(s => s.entry.kind.lamps && (air < 0 || worldOf(s, scene, f) === air)), MOST_LAMPS - carried.length)], this.lampViews.map(v => v.key)), lamps = first.list; this.lampViews = first.views;
    this.mist = list.length || lamps.length ? mistRows(list, there, Number(scene.time % (3600n * SECOND)) / Number(SECOND)) : null;
    if (lamps.length) lampRows(this.mist!, lamps, bands);
    this.fume = air < 0 ? null : fumesNow(all.filter(s => s.entry.kind.fume && worldOf(s, scene, f) === air), there, bands);
    // After the mist: a larger buffer must have it too.
    this.body.fume(this.fume); this.mist = this.body.mist(this.mist);
  }
  private fume: FumeNow | null = null; private mist: Float32Array<ArrayBuffer> | null = null;
  /** The air's tables as the spheres have them (body/pass.ts): that buffer is not lent out. */
  private writeAir(f: BodyFrame, bands: Bands, bandsKey: string): void {
    const { row, s, ground } = this.body.airy(f, bands), key = s ? JSON.stringify([s.air, s.radiusM, s.gravity, ground]) + bandsKey : 'none', air = this.air ??= new AirBuffer(this.device, 'items, air');
    if (air.lay(this.body.gas, this.fume)) { this.airOf = ''; this.waterIn = null; }
    if (key !== this.airOf) {
      // The spheres were written before, in the same picture: their tables are there. If ever not, the last ones stay until they are.
      const tables = s ? airFor(s, bands, [...ground], this.o.onReady) : new Float32Array(4);
      if (tables) { this.airOf = key; air.tables(tables); }
    }
    air.row(Math.max(row, 0)); air.mist(this.mist);
    if (this.body.water && this.body.water !== this.waterIn) { this.waterIn = this.body.water; air.water(this.waterIn); }
  }

  /** The numbers of the water that the air's buffer has. */
  private waterIn: Float32Array<ArrayBuffer> | null = null;
  private bind(): void {
    const d = this.device, P = this.planes!, L = this.pipes!.layout, pool = this.residents!.pool.buffer!, B = this.body, S = this.sun;
    const tint = this.tint ??= this.lampViews.length ? new LampTint(d) : null;
    const water = this.water(P), of = [P, water, pool, this.view, ...this.bodies, this.air?.buffer, this.matter, this.parts, this.levelBuffer, this.toldBuffer, B.light, B.through, B.dist, S.depth, this.joined, tint];
    if (this.groups && of.length === this.groupsOf.length && of.every((x, i) => x === this.groupsOf[i])) return;
    this.groupsOf = of;
    const buffer = (binding: number, b: GPUBuffer, size?: number) => ({ binding, resource: { buffer: b, size } }), texture = (binding: number, t: GPUTexture) => ({ binding, resource: t.createView() }), depth = (binding: number) => ({ binding, resource: S.depth.createView({ dimension: '2d-array' }) });
    this.groups = {
      eye: P.strips.map((_, i) => ({
        see: d.createBindGroup({ layout: L.see, entries: [buffer(0, this.eyes[i]!), buffer(1, pool)] }),
        ground: d.createBindGroup({ layout: L.ground, entries: [buffer(0, this.eyes[i]!), texture(1, B.through), texture(2, B.dist), texture(3, water)] }),
        join: d.createBindGroup({ layout: L.join, entries: this.joinEntries(i) }),
      })),
      light: d.createBindGroup({ layout: L.light, entries: [buffer(0, this.view!), ...this.bodies.map((b, i) => buffer(1 + i, b)), buffer(5, pool), buffer(6, this.matter!), buffer(7, P.light), texture(8, B.through), texture(9, B.dist), texture(10, P.what), texture(11, P.form), texture(12, P.depth), texture(17, water), buffer(15, this.air!.buffer), buffer(13, S.uniform), depth(14), { binding: 16, resource: S.sampler }] }),
      suns: d.createBindGroup({ layout: L.suns, entries: [...this.bodies.map((b, i) => buffer(1 + i, b)), buffer(0, S.uniform), depth(5), { binding: 6, resource: S.sampler }] }),
      shade: d.createBindGroup({ layout: L.shade, entries: [buffer(0, S.uniform), buffer(1, pool)] }),
      lands: tint && d.createBindGroup({ layout: L.lands, entries: [buffer(0, tint.backs), buffer(13, S.uniform), depth(14), buffer(15, this.air!.buffer), { binding: 17, resource: tint.colour.createView({ dimension: '2d-array' }) }] }),
      tint: tint && d.createBindGroup({ layout: L.tint, entries: [buffer(0, S.uniform), buffer(1, pool), buffer(2, this.matter!)] }),
      drawn: d.createBindGroup({ layout: L.drawn, entries: [buffer(0, this.levelBuffer!, 16)] }),
      squares: S.squares.map(b => d.createBindGroup({ layout: L.square, entries: [buffer(0, b)] })),
      part: d.createBindGroup({ layout: L.part, entries: [buffer(0, this.parts!, 32), buffer(1, this.toldBuffer!)] }),
    };
    this.bindTouch();
  }

  private bindTouch(): void {
    if (!this.touching) { this.touched = null; return; }
    const d = this.device, P = this.planes!, L = this.pipes!.layout, S = this.sun, buffer = (binding: number, b: GPUBuffer) => ({ binding, resource: { buffer: b } }), texture = (binding: number, t: GPUTexture) => ({ binding, resource: t.createView() });
    const more = [buffer(12, this.view!), ...this.bodies.map((b, i) => buffer(1 + i, b)), buffer(15, this.air!.buffer), buffer(13, S.uniform), { binding: 14, resource: S.depth.createView({ dimension: '2d-array' }) }, { binding: 16, resource: S.sampler }];
    this.touched = { lit: d.createBindGroup({ layout: L.touch, entries: [texture(0, this.joined), texture(1, P.layer.through), texture(2, P.layer.dist), texture(3, P.layer.light), texture(4, P.sunlit())] }),
      seen: P.strips.map((_, i) => d.createBindGroup({ layout: L.touchLit, entries: [buffer(0, this.eyes[i]!), ...more] })) };
  }
  /** The trace's notes on the water in this picture; where it wrote none, one empty texel. */
  private water(P: Planes): GPUTexture { const m = this.body.life?.mirror; return m && m.width === P.width && m.height === P.height ? m : P.dry; }
  /** Is there a pane, or water whose mirror this picture's trace wrote down, and a shader to fill it? */
  private mirrored(pipes: Pipes, panes: boolean): boolean {
    const water = this.body.life?.mirror, wet = !!water && water.width === this.body.light.width && water.height === this.body.light.height;
    this.glazed = panes; return (panes || wet) && !!pipes.mirror(panes);
  }
  private glazed = false;
  /** Contact shadows (touch.wgsl): their shader, once it is there and something stands in the sun. The join then writes beside the layer, and that pass into it. */
  private touching: GPUComputePipeline | null = null; private touched: { lit: GPUBindGroup; seen: GPUBindGroup[]; } | null = null;
  private get joined(): GPUTexture { return this.touching ? this.planes!.untouched() : this.planes!.layer.light; }
  private lay(rows: Uint32Array<ArrayBuffer>, count: number): void {
    const d = this.device, P = this.planes!, L = this.pipes!.layout, S = this.sun, usage = GPUBufferUsage.COPY_DST, was = P.mirrored, out = P.withMirror(), water = this.water(P), rays = this.glazed ? P.noted() : water;
    this.rayList ??= d.createBuffer({ label: 'items, rays', size: rows.byteLength, usage: usage | GPUBufferUsage.STORAGE });
    d.queue.writeBuffer(this.rayList, 0, rows);
    P.strips.forEach((s, i) => { d.queue.writeBuffer(this.stills[i] ??= d.createBuffer({ label: 'items, mirror', size: 16, usage: usage | GPUBufferUsage.UNIFORM }), 0, new Uint32Array([count, s.top, s.rows, 0])); });
    this.mirrors = true;
    const of = [P, was ?? out, rays, water, this.body.dist, this.view, ...this.bodies, this.air?.buffer, this.matter, S.depth];
    if (this.still && of.length === this.stillOf.length && of.every((x, i) => x === this.stillOf[i])) return;
    this.stillOf = [P, out, ...of.slice(2)];
    const buffer = (binding: number, b: GPUBuffer) => ({ binding, resource: { buffer: b } }), texture = (binding: number, t: GPUTexture) => ({ binding, resource: t.createView() });
    this.still = {
      noted: this.glazed ? P.strips.map((_, i) => d.createBindGroup({ layout: L.panes, entries: [buffer(0, this.eyes[i]!), buffer(1, P.light), texture(2, water), texture(3, rays), texture(4, P.tinted())] })) : [],
      lit: d.createBindGroup({ layout: L.mirrorLit, entries: [buffer(0, this.view!), ...this.bodies.map((b, i) => buffer(1 + i, b)), buffer(5, this.rayList), buffer(6, this.matter!), buffer(15, this.air!.buffer), buffer(13, S.uniform), { binding: 14, resource: S.depth.createView({ dimension: '2d-array' }) }, { binding: 16, resource: S.sampler }] }),
      strips: P.strips.map((_, i) => d.createBindGroup({ layout: L.mirror, entries: [buffer(0, this.stills[i]!), texture(1, P.layer.light), texture(2, P.layer.dist), texture(3, rays), texture(4, out.light), texture(5, this.body.dist), texture(6, this.glazed ? P.tinted() : P.dry)] })),
    };
  }
  private joinEntries(strip: number): GPUBindGroupEntry[] {
    const P = this.planes!, B = this.body, buffer = (binding: number, b: GPUBuffer) => ({ binding, resource: { buffer: b } }), texture = (binding: number, t: GPUTexture) => ({ binding, resource: t.createView() });
    return [buffer(0, this.eyes[strip]!), texture(1, B.light), texture(2, B.through), texture(3, B.dist), texture(4, P.what), texture(5, P.depth), texture(6, this.joined), texture(7, P.layer.through), texture(8, P.layer.dist), buffer(9, P.light), texture(13, this.water(P)), texture(14, this.touching ? P.sunlit() : P.unlit)];
  }

  private record(pass: GPURenderPassEncoder, x: Draw): void {
    const { resident: r, made, corners } = x;
    // More different meshes in one picture than the light pass can be told of: the last are left out.
    if (this.levels.get(levelKey(x))! / PART_BYTES >= 2 * LEVEL_ROWS) return;
    // A piece's place in the pool is a whole number of pieces: that number is its instance.
    const first = r.piecesAt / r.pieceWords + x.first;
    pass.setBindGroup(1, this.groups!.drawn, [this.levels.get(levelKey(x))!]);
    if (made?.index) { pass.setIndexBuffer(this.residents!.pool.buffer!, 'uint32', 4 * made.indexAt, 4 * made.index); pass.drawIndexed(each(x), x.count, 0, 0, first); } else pass.draw(made?.corners || corners, x.count, 0, first);
  }

  /** Is there a square of the sun view to draw anew? */
  get shades(): boolean { return this.on && !!this.sun.stale.length; }
  /** Before anything that lights ground or things. */
  encodeSun(enc: GPUCommandEncoder, between?: () => void): void {
    const S = this.sun, G = this.groups!;
    let first = true;
    for (const stale of S.stale) {
      const view = S.depth.createView({ dimension: '2d', baseArrayLayer: stale.square, arrayLayerCount: 1 });
      S.parts(stale.square, this.lampViews).forEach((part, i) => this.inParts(this.casters[stale.square]!, 'shade', again => {
        if (!first) between?.();
        first = false;
        const pass = enc.beginRenderPass({ label: 'sun view', colorAttachments: [], depthStencilAttachment: { view, depthLoadOp: again || i ? 'load' : 'clear', depthStoreOp: 'store', depthClearValue: 0 } });
        pass.setBindGroup(0, G.shade); pass.setBindGroup(2, G.squares[part.square]!);
        if (part.size < S.depth.width) { pass.setViewport(part.x, part.y, part.size, part.size, 0, 1); pass.setScissorRect(part.x, part.y, part.size, part.size); }
        return pass;
      }));
      S.took(stale);
    }
  }
  /** Draws a list, a kind at a time, in passes of no more than PART_CORNERS each; `begin(again)` opens the next one. The first is opened even for an empty list. */
  private inParts(list: readonly Draw[], pipe: 'see' | 'shade' | 'tint', begin: (again: boolean) => GPURenderPassEncoder): void {
    let pass = begin(false), inPass = 0;
    for (const kind of new Set(list.map(x => x.seen.entry.kind))) {
      const p = pipe === 'tint' ? this.pipes!.tint(kind)! : this.pipes!.of(kind)![pipe];
      pass.setPipeline(p);
      for (const x of list) {
        if (x.seen.entry.kind !== kind) continue;
        const n = cornersOf(x);
        if (inPass && inPass + n > PART_CORNERS) { pass.end(); pass = begin(true); pass.setPipeline(p); inPass = 0; }
        this.record(pass, x); inPass += n;
      }
    }
    pass.end();
  }

  /** Made when a lamp first has a view. */
  private tint: LampTint | null = null;
  /** The colours that the lamps see, where they are not as they were: kinds whose shader is still being made are left out, and the picture is drawn again when it is there. */
  private encodeTint(enc: GPUCommandEncoder): void {
    const T = this.tint!, S = this.sun, G = this.groups!, pipes = this.pipes!, lists = this.lampViews.map((_, i) => (this.casters[layerOf(i)] ?? []).filter(x => pipes.tint(x.seen.entry.kind)));
    const keys = lists.map((l, i) => `${S.drawnAs(layerOf(i))}|${[...new Set(l.map(x => x.seen.entry.kind.id))].join()}|${this.matterOf}`);
    for (const i of T.stale(keys)) S.parts(layerOf(i), this.lampViews).forEach((part, k) => {
      const p = LampTint.part(part), view = T.colour.createView({ dimension: '2d', baseArrayLayer: i, arrayLayerCount: 1 });
      this.inParts(lists[i]!, 'tint', again => {
        const pass = enc.beginRenderPass({ label: 'lamps, colours', colorAttachments: [{ view, loadOp: again || k ? 'load' : 'clear', storeOp: 'store', clearValue: [0, 0, 0, 0] }], depthStencilAttachment: { view: T.depth.createView(), depthLoadOp: again ? 'load' : 'clear', depthStoreOp: 'store', depthClearValue: 0 } });
        pass.setBindGroup(0, G.tint!); pass.setBindGroup(2, G.squares[part.square]!); pass.setViewport(p.x, p.y, p.size, p.size, 0, 1); pass.setScissorRect(...p.box);
        return pass;
      });
    });
  }

  /** `between`: the caller may send what is recorded so far. */
  encode(enc: GPUCommandEncoder, between?: () => void): void {
    const P = this.planes!, G = this.groups!, pipes = this.pipes!, shared = pipes.shared!;
    const far = this.points.any ? pipes.points : null, loose = this.points.loose.count ? pipes.loose : null, still = this.mirrors ? pipes.mirror(this.glazed) : null;
    this.builds.run(enc, BUILD_MS);
    const lands = this.lampViews.length && this.tint ? pipes.lands : null;
    if (lands) {
      this.encodeTint(enc);
      const S = this.sun, pass = enc.beginComputePass({ label: 'light of lamps, landed' });
      pass.setPipeline(lands); pass.setBindGroup(0, G.lands!); pass.dispatchWorkgroups(LAMP_VIEWS); pass.end();
      enc.copyBufferToBuffer(this.tint!.backs, 0, S.uniform, BACKS_AT, LAMP_BACK_BYTES);
    }
    if (far) this.points.encodeLit(enc, far, loose);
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
      if (far) this.points.encodeStrip(enc, far, loose, i, P.width, strip.rows);
      enc.clearBuffer(P.light);
      const light = enc.beginComputePass({ label: 'things lit' });
      for (const l of this.lights) if (l.strip === i) {
        light.setPipeline(pipes.of(l.kind)!.light); light.setBindGroup(0, G.light); light.setBindGroup(1, G.part, [l.offset]);
        light.dispatchWorkgroups(Math.ceil((l.box.x1 - l.box.x0) / 8), Math.ceil((l.box.y1 - l.box.y0) / 8));
      }
      light.setPipeline(far ? far.join : shared.join); light.setBindGroup(0, G.suns); light.setBindGroup(1, far ? this.points.joinGroup(i) : G.eye[i]!.join);
      light.dispatchWorkgroups(Math.ceil(P.width / 8), Math.ceil(strip.rows / 8));
      if (still?.panes) { light.setPipeline(still.panes); light.setBindGroup(0, this.still!.noted[i]!); light.dispatchWorkgroups(Math.ceil(P.width / 8), Math.ceil(strip.rows / 8)); }
      light.end();
    });
    // Only when the whole picture is joined: a ray goes from strip to strip.
    if (this.touching) P.strips.forEach((strip, i) => {
      const pass = enc.beginComputePass({ label: 'contact shadows' });
      pass.setPipeline(this.touching!); pass.setBindGroup(0, this.touched!.seen[i]!); pass.setBindGroup(1, this.touched!.lit);
      pass.dispatchWorkgroups(Math.ceil(P.width / 8), Math.ceil(strip.rows / 8));
      pass.end();
    });
    if (still) P.strips.forEach((strip, i) => {
      between?.();
      const pass = enc.beginComputePass({ label: 'water mirror' });
      pass.setPipeline(still.mirror); pass.setBindGroup(0, this.still!.lit); pass.setBindGroup(1, this.still!.strips[i]!);
      pass.dispatchWorkgroups(Math.ceil(P.width / 8), Math.ceil(strip.rows / 8));
      pass.end();
    });
  }

  /** One of the planes could not be made, or memory is short: they come again with the next picture. */
  remake(): void { if (this.planes) retire(this.device, ...this.planes.all()); this.planes = null; this.groups = null; this.still = null; this.mirrors = false; this.points.forget(); this.on = false; this.forget(); }
  /** A frame was refused: what it was to leave behind on the graphics card is made again. */
  forget(): void { this.builds.forget(); this.sun.forget(); this.tint?.forget(); }
  destroy(): void {
    this.deaf?.(); this.sun.destroy(); this.tint?.destroy(); this.points.destroy(); this.residents?.pool.destroy();
    for (const x of [...this.planes?.all() ?? [], ...this.eyes, ...this.bodies, this.view, this.air, this.matter, this.parts, this.levelBuffer, this.toldBuffer, this.rayList, ...this.stills]) x?.destroy();
  }
}
