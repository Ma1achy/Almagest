import { attempt, failed, succeeded, unhandled, type Result } from '../../../core/result';
import { scale, sub, type Vector3 } from '../../../core/math/vec';
import type { Answer, AnswerFault, PlaceAsked } from '../../../universe/address/faces';
import { sayFault } from '../../../universe/address/faces';
import { daylightIn, strongestNear, withNearLamps, type DaylightIn } from '../light/near-lamps';
import { groundPlaces, litPlace, nearRows, readyFrames } from './grounds';
import { seconds } from '../../../universe/time/clock';
import { DAYLIGHT_LASTS, Readings } from '../../../universe/address/readings';
import { cameraFocalPx } from '../camera/flight/state';
import { attachCrowdReader } from '../crowds/inspect';
import { packPlaced, type PackedCrowd } from '../crowds/pack';
import { openCrowdPipeline, type CrowdPipeline } from '../crowds/pipeline.gpu';
import { ALL_CROWD_SWITCHES, INDIRECT_WORDS, NO_PARENT_CELL, type CrowdFault, type CrowdPlan } from '../crowds/types';
import { NEAR_M } from '../debug-picture/view';
import type { FlatFrame, Host, HostState, LayingNote } from '../frame/hosts';
import { retire } from '../gpu/memory/retired.gpu';
import type { Lease } from '../gpu/context.gpu';
import type { lightAtBody } from '../matter/surface/answers';
import { BODY_WORDS, packSunlight } from '../matter/surface/sunlight';
import { attachMemoryReader, detachMemoryReader } from '../memory/inspect';
import type { StoreFault } from '../memory/types';
import { Comings } from '../../run/level/comings';
import { GivingWay } from '../../run/level/gives-way';
import { easedErrorPx } from '../../run/level/passing';
import { PASSING, ProgramPipes, SAMPLES, type DrawnCode, type Seeing } from './pipes.gpu';
import { copiesOf, drawParts, formsThatPass, stepThings, takersReady } from './parts';
import { makeShade, shadeDepth, type StandingShade } from './shade/binding.gpu';
import { HALF_M, LAMP_FACES, LAMP_FOCAL_PX, SHADE_FLOATS, SQUARE_NEAR_M, TEXELS, innerM, lampView, texelM, shadeWords, squareFocalPx, squareView, sunSquares, type ShadeLamp, type SunSquares } from './shade';
import { ThingHits } from './hits/pass.gpu';
import { MistPass, type MistSeen } from './mist/pass.gpu';
import { mistRows } from './mist/rows';
import { leafSent } from './shade/leaves';
import { breeze, windWords, WIND_FLOATS } from './wind/rows';
import type { WindWaveField } from '../../simulate/motion/plant';
import { rayStartWords } from '../picture/grain/ray-start';
import type { SurfaceHitEncodeStep } from '../picture/screen.gpu';
import type { SolidItem, SolidScene } from './scene';
import { lackingOf, type Seen } from './state';
import { ThingStore, type LaidForms } from './store.gpu';
import { laterHost } from '../frame/later';

type Fault = StoreFault | CrowdFault | AnswerFault;
const SWITCHES = { ...ALL_CROWD_SWITCHES, occlusionCull: false, parentGrowth: false };
const SHADE_LEAST_PX = 0.75;
const STRIDE = 256;
// source: OURS, a laying that a device refuses for good is not asked for without end
const MOST_MISSES = 8;
const NO_ROOM = 'things, no room for ';

function say(fault: Fault): string {
  switch (fault.kind) {
    case 'budget-exceeded': return `No room for ${fault.requestedBytes} bytes of ${fault.key.slice(0, 60)}. Its coarser form stands`;
    case 'invalid-request': case 'invalid-crowd': return fault.says;
    case 'device-limit': case 'crowd-limit': return `Fit placed things in ${fault.limitBytes} bytes`;
    case 'device-fault': case 'crowd-device': return `${fault.label}. ${String(fault.cause)}`;
    case 'not-found': return `The store has lost ${fault.key.slice(0, 60)}`;
    case 'circle': case 'not-in-yet': case 'not-loaded': case 'nothing-there': case 'off': case 'outside-law': case 'part-not-in-yet': return sayFault(fault);
    default: return unhandled(fault);
  }
}

const ballsOf = ({ reading }: FlatFrame) => new Map(reading!.soil?.batches.map(({ address, toBall }) => [address, toBall]));

export type LightAt = (asked: PlaceAsked) => ReturnType<typeof lightAtBody>;

type Lit = Extract<Awaited<ReturnType<LightAt>>, { ok: true }>['value'];

interface Prepared {
  readonly forms: LaidForms;
  readonly crowds: readonly PackedCrowd[];
  readonly parts: readonly ReturnType<typeof drawParts>[];
  readonly shade: boolean;
  readonly bands: NonNullable<FlatFrame['points']>['light']['bands'];
  readonly groups: readonly GPUBindGroup[];
  readonly mist?: MistSeen;
}

export async function openThings(lease: Lease, lightAt: LightAt, codeOf: DrawnCode): Promise<Host<FlatFrame>> {
  const { device } = lease;
  const store = ThingStore.open(device);
  const opened = store.ok ? await openCrowdPipeline(device, navigator.gpu.getPreferredCanvasFormat(), { store: store.value.store }) : store;
  return new ThingHost(device, lightAt, codeOf, await ThingHits.open(device), await MistPass.open(device), opened.ok && store.ok ? succeeded({ store: store.value, crowd: opened.value }) : failed(opened.ok ? { kind: 'invalid-crowd', says: 'Open the store before the crowd' } : opened.error));
}

export const thingsLater = (...given: Parameters<typeof openThings>): Host<FlatFrame> => laterHost({
  name: 'solid', needs: ['scene', 'reading', 'camera', 'points', 'material', 'views', 'pass'], laysHits: true, asks: ({ scene }) => scene.solids.items.size > 0, open: () => openThings(...given),
});

const COUNTED_KEPT = 24;

class ThingHost implements Host<FlatFrame> {
  readonly name = 'solid';
  readonly needs = ['scene', 'reading', 'camera', 'points', 'material', 'views', 'pass'] as const;
  readonly chipMs = null;
  drawnRows = 0;
  private readonly pipes: ProgramPipes;
  private readonly eyes: CrowdPipeline[] = [];
  private readonly lights: Readings<Lit>;
  private readonly lightAt = new Map<string, number>();
  private readonly told = new Set<string>();
  private uniform?: GPUBuffer;
  private sunlight?: GPUBuffer;
  private wind?: GPUBuffer;
  private readonly winds = new Map<string, WindWaveField>();
  private readonly standing: StandingShade;
  private shadeLayers = 0;
  private readonly noDepth: GPUTexture;
  private readonly ranks: GPUBuffer;
  private readonly look: GPUBuffer;
  private looks = 0;
  private seen?: { readonly many: GPUTexture; readonly depth: GPUTexture; readonly one: GPUTexture };
  private prepared?: Prepared;
  private frame = 0;
  surfaceRevision = '';
  private lightWaiting = false;
  draws = 0;
  private litFrames: readonly string[] = [];
  private stood?: Seen;
  private hitsLaid?: { readonly laid: string; readonly laidFrame: number };
  private drawsWaiting = false;
  private unready = '';
  private hitsSay = '';
  private readonly counted: { readonly turn: number; readonly note: LayingNote }[] = [];
  private missed = false;
  private misses = 0;
  private allowed?: { readonly errorPx: number; readonly atS?: number };
  private shadersWanted = 0;
  private readonly comings = new Comings<SolidItem>();
  private readonly givingWay = new GivingWay();
  private lit = false;

  constructor(private readonly device: GPUDevice, daylightOf: LightAt, codeOf: DrawnCode, private readonly hits: ThingHits, private readonly mist: MistPass, private readonly ready: Result<{ store: ThingStore; crowd: CrowdPipeline }, StoreFault | CrowdFault>) {
    this.lights = new Readings<Lit>({ face: 'light', lasts: DAYLIGHT_LASTS, wake() {}, read: daylightOf });
    this.pipes = new ProgramPipes(device, navigator.gpu.getPreferredCanvasFormat(), codeOf);
    this.standing = makeShade(device, 1);
    this.noDepth = this.standing.depth;
    const ranks = rayStartWords(), usage = GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST;
    this.ranks = device.createBuffer({ label: 'Things ranks', size: ranks.byteLength, usage });
    this.look = device.createBuffer({ label: 'Things look', size: 16, usage });
    device.queue.writeBuffer(this.ranks, 0, ranks);
    if (!ready.ok) return;
    const { crowd, store } = ready.value;
    this.eyes.push(crowd);
    crowd.onCounts = (turn, { sentInstances, drawnInstances, culledNotReady, culledFrustum, culledSmall, culledByCell, culledOccluded }) => { for (const one of this.counted) if (one.turn === turn) one.note.counts = { sentInstances, drawnInstances, culledNotReady, culledFrustum, culledSmall, culledByCell, culledOccluded }; };
    attachCrowdReader({ counts: () => crowd.latestCounts, switches: () => SWITCHES });
    attachMemoryReader(store.store);
  }

  private get crowdDue() { const nowS = this.passing?.nowS; return nowS !== undefined && this.eyes.some(eye => eye.due(nowS)); }
  private passing?: FlatFrame['passing'];
  get waiting(): boolean { return this.crowdDue || this.lightWaiting || this.lights.late.length > 0 || this.drawsWaiting || this.misses > 0 && this.misses < MOST_MISSES || this.shadersWanted > 0 || !this.lit && !this.pipes.join || this.ready.ok && (this.ready.value.store.waiting || this.ready.value.store.without.length > 0); }
  get reusable(): boolean { return !this.waiting; }
  get bytes(): number {
    let bytes = (this.uniform?.size ?? 0) + (this.sunlight?.size ?? 0) + this.standing.uniform.size + this.ranks.size + this.look.size + 4 * (HALF_M.length + TEXELS * TEXELS * this.shadeLayers);
    if (this.ready.ok) bytes += this.ready.value.store.store.allocatedGpuBytes;
    for (const eye of this.eyes) bytes += eye.bytes;
    return bytes + this.hits.bytes + this.mist.bytes + (this.seen ? (8 * SAMPLES + 4) * this.seen.one.width * this.seen.one.height : 0);
  }

  private picture(width: number, height: number) {
    if (this.seen?.one.width === width && this.seen.one.height === height) return this.seen;
    for (const old of Object.values(this.seen ?? {})) old.destroy();
    const format = this.pipes.seenFormat, usage = GPUTextureUsage.RENDER_ATTACHMENT, size = [width, height];
    return this.seen = {
      many: this.device.createTexture({ label: 'Things seen', format, size, usage, sampleCount: SAMPLES }),
      depth: this.device.createTexture({ label: 'Things depth', format: 'depth32float', size, usage: usage | GPUTextureUsage.TEXTURE_BINDING, sampleCount: SAMPLES }),
      one: this.device.createTexture({ label: 'Things resolved', format, size, usage: usage | GPUTextureUsage.TEXTURE_BINDING }),
    };
  }

  private tell(frame: FlatFrame, fault: Fault | string): false {
    const text = this.unready = 'Things. ' + (typeof fault === 'string' ? fault : say(fault)), faults = frame.reading?.faults;
    if (faults && !faults.includes(text)) { faults.push(text); this.told.add(text); }
    return false;
  }

  prepare(frame: FlatFrame): boolean {
    this.surfaceRevision = '';
    this.prepared = undefined;
    this.passing = frame.passing;
    this.drawnRows = 0;
    this.lightWaiting = this.drawsWaiting = false;
    const { scene, reading, points, material, camera } = frame, solids = Object.assign(Object.create(scene.solids) as SolidScene, { items: this.comings.drawn(scene.solids.items) });
    if (reading) for (const text of this.told) { const at = reading.faults.indexOf(text); if (at >= 0) reading.faults.splice(at, 1); }
    this.told.clear();
    if (reading) reading.late = reading.late.filter(what => !what.startsWith(NO_ROOM));
    this.stood = { items: solids.items };
    const missing = Object.entries({ things: solids.items.size, reading, points, material }).filter(([, there]) => !there).map(([name]) => name);
    this.unready = missing.length ? `the frame brought no ${missing.join(', no ')}` : '';
    this.lit ||= !!frame.forLight;
    this.shadersWanted = 0;
    const passes = solids.programs.map(program => this.pipes.passes(program, this.lit ? 'hit' : 'see'));
    if (!solids.items.size) {
      this.give(0);
      if (this.ready.ok) {
        if (frame.passing) this.ready.value.crowd.rest(frame.passing.nowS);
        const fault = this.ready.value.store.empty(++this.frame, frame.passing, frame.copies);
        if (fault) this.tell(frame, fault);
      }
      return false;
    }
    if (!reading || !points || !material) return false;
    if (!this.ready.ok) return this.tell(frame, this.ready.error);
    const { store } = this.ready.value;
    const fault = store.update(solids, material, ++this.frame, frame.passing, frame.copies);
    if (fault) this.tell(frame, fault);
    if (!store.tablesReady) return false;
    reading.late.push(...store.without.map(key => NO_ROOM + key));
    for (const program of solids.programs) {
      for (const { message } of this.pipes.faultsOf(program)) this.tell(frame, message);
    }
    const { passing } = frame, errorPx = easedErrorPx(passing, this.allowed?.errorPx, solids.view.errorPx, this.allowed?.atS);
    this.allowed = { errorPx, atS: passing?.nowS };
    const forms = store.forms(solids, passing), crowd = store.crowd(solids, id => this.lightOf(id));
    this.stood = { items: solids.items, ready: crowd.items, spaces: scene.spaces };
    if (!crowd.count) { this.unready = `none of ${solids.items.size} things has a row on the chip`; return false; }

    const spaces = nearRows(scene.spaces);
    const sky = this.skies(frame, solids.items);
    this.stood = { ...this.stood, sky };
    const ready = readyFrames(crowd.items, spaces, sky);
    this.shadersWanted = passes.filter((pass, n) => pass === 'coming' && forms.buckets.some(({ form, corners }) => form.program === n && corners)).length;
    const levelsPass = passes.every((pass, n) => pass || !forms.buckets.some(({ form, corners }) => form.program === n && corners));
    const takes = takersReady(solids.programs, passes, solids.awaiting);
    stepThings(this.comings, crowd.items.filter(item => ready.has(item.frame)), formsThatPass(solids.forms, forms.archetypes, passes), levelsPass, passing, item => takes(item, 'near') && takes(item, 'far'));
    this.givingWay.step(crowd.items, takes, passing, ({ key }) => scene.solids.items.has(key));
    const cells = crowd.items.map(({ key, frame: id, at, radiusM }) => {
      const frameIndex = spaces.get(id) ?? 0;
      return { key, owner: 'things', frameIndex, center: [at[0], at[1], at[2]] as Vector3, radiusM, parentIndex: NO_PARENT_CELL, ready: ready.has(id), replaced: false, keepPoint: true, shows: this.comings.shows(key), gives: this.givingWay.of(key), bornS: 0, growS: 0, coarseLowerM: 0, minPixelSize: 0 };
    });
    const switches = { ...SWITCHES, levelsPass };
    const limit = Math.min(this.device.limits.maxBufferSize, this.device.limits.maxStorageBufferBindingSize);
    const seen: CrowdPlan = { width: camera.width, height: camera.height, nearM: NEAR_M, targetErrorPx: errorPx, minSizePx: solids.view.leastPx, logDepthSpan: 32, switches, archetypes: forms.archetypes, cells };
    const focalPx = cameraFocalPx(camera), sun = this.sunOf(frame, crowd.items.map(item => item.frame), spaces, sky);
    const levelsBy = { rows: points.view.rows.floats, nearM: NEAR_M, targetErrorPx: errorPx };
    const plans = [packPlaced(seen, crowd, points.view, focalPx, limit)];
    if (sun) for (let i = 0; i < this.layersFor(sun); i++) {
      const { squares, row, metres, lamp } = sun, { count } = points.view.rows, face = i - HALF_M.length, [floats, nearM, focal] = lamp && face >= 0
        ? [lampView(squares, lamp, face, count, row, metres), lamp.wideM, LAMP_FOCAL_PX] : [squareView(squares, i, count, row, metres), SQUARE_NEAR_M, squareFocalPx(i)];
      const rows = Object.assign(Object.create(points.view.rows) as typeof points.view.rows, { floats });
      const square = face < 0 && { levelsBy: { ...levelsBy, errorM: texelM(i) }, innerM: innerM(i) };
      plans.push(packPlaced({ ...seen, width: TEXELS, height: TEXELS, nearM, levelsBy, minSizePx: SHADE_LEAST_PX, ...square }, crowd, { rows }, focal, limit));
    }
    while (this.eyes.length < plans.length) this.eyes.push(this.ready.value.crowd.beside());

    const crowds: PackedCrowd[] = [];
    for (const [i, plan] of plans.entries()) {
      if (!plan.ok) return this.tell(frame, plan.error);
      const sent = this.eyes[i]!.prepare(plan.value, undefined, passing?.nowS);
      if (!sent.ok) return this.tell(frame, sent.error);
      crowds.push(plan.value);
    }
    const laid = attempt(() => this.lay(frame, forms, crowds, sky, sun, store, solids.view.leastPx), (cause): CrowdFault => ({ kind: 'crowd-device', label: 'Things', cause }));
    if (!laid.ok) return this.tell(frame, laid.error);
    this.litFrames = [...ready];
    const copies = copiesOf(crowd);
    this.prepared = { forms, crowds, parts: crowds.map((_, eye) => drawParts(forms.buckets, copies, this.eyes[eye]!.drawnCopies)), shade: !!sun, bands: points.light.bands, groups: laid.value, mist: sun && this.mistOf(frame, crowd.items, sun) };
    const resident = forms.archetypes.flatMap(form => form.lods.map(level => level.ripe)).join();
    this.surfaceRevision = [solids.version, errorPx, switches.levelsPass, reading.eye.time, crowd.count, resident, ...this.comings.moving || this.givingWay.moving ? cells.map(cell => [...cell.shows, ...cell.gives].join('-')) : [], this.shadersWanted, ...ready].join('/');
    this.drawnRows = crowd.count;
    if (sun) frame.standing = this.standing;
    return true;
  }

  laying(ready: boolean): LayingNote {
    const { prepared, draws, hitsSay } = this;
    if (!ready || !prepared) return { laid: false, says: `the part of the things was not prepared: ${this.unready || 'no reason was told'}` };
    if (hitsSay) return { laid: false, says: hitsSay, draws };
    const note: LayingNote = { laid: true, says: `${draws} draws of ${this.drawnRows} things${this.drawsWaiting ? ', some of them left out while their shaders are on their way' : ''}`, draws };
    this.counted.push({ turn: this.eyes[0]!.encoded, note });
    if (this.counted.length > COUNTED_KEPT) this.counted.shift();
    return note;
  }

  state(): HostState {
    const { prepared } = this, counts = this.eyes[0]?.latestCounts, store = this.ready.ok ? this.ready.value.store : undefined;
    return { laid: prepared ? this.litFrames : [], hits: { prepared: this.surfaceRevision, ...this.hitsLaid }, lacking: this.stood ? lackingOf(this.stood) : [],
      forms: prepared?.forms.archetypes.flatMap((form, at) => form.lods.some(level => level.resident) ? [at] : []) ?? [], coming: store?.without ?? [], refused: [...this.told], shaders: this.pipes.states,
      counts: { frame: this.frame, prepared: Number(!!prepared), placed: this.drawnRows, draws: this.draws, shade: Number(!!prepared?.shade), formsHere: prepared?.forms.archetypes.filter(form => form.lods.some(level => level.resident)).length ?? 0,
        forms: prepared?.forms.archetypes.length ?? 0, ...counts && Object.fromEntries(Object.entries(counts).filter(([, n]) => typeof n === 'number')) } };
  }

  private layersFor({ lamp }: { readonly lamp?: ShadeLamp }): number { return HALF_M.length + (lamp ? LAMP_FACES : 0); }
  private give(layers: number): void {
    for (const eye of this.eyes.splice(1 + layers)) eye.destroy();
    if (this.shadeLayers === layers) return;
    const depth = layers ? shadeDepth(this.device, TEXELS, layers) : this.noDepth;
    if (this.shadeLayers) retire(this.device, this.standing.depth);
    this.shadeLayers = layers;
    this.standing.depth = depth;
  }

  private lightOf(id: string): number {
    let at = this.lightAt.get(id);
    if (at === undefined) this.lightAt.set(id, at = this.lightAt.size);
    return at;
  }

  private skies(frame: FlatFrame, items: SolidScene['items']): Map<string, DaylightIn> {
    this.lights.begin();
    const { scene, reading, points } = frame, places = groundPlaces(scene, reading!, why => this.tell(frame, why));
    const out = new Map<string, DaylightIn>(), moment = reading!.eye.time, known = new Map(scene.spaces.flatMap(({ frame, cell }) => cell.some(Boolean) ? [] : [[frame.id, frame] as const]));
    // source: OURS, what is only passing out may have lost its space already
    const asked = new Set([...scene.solids.items.values()].map(item => item.frame));
    const balls = ballsOf(frame);
    for (const id of new Set([...items.values()].map(item => item.frame))) {
      const place = litPlace(id, known, places);
      if (!place.ok) { if (asked.has(id)) this.tell(frame, place.error.message); continue; }
      const { own, ground, address } = place.value;
      const lit = this.lights.at({ address, moment });
      if (!lit) { this.lightWaiting = true; continue; }
      if (!lit.ok) { this.tell(frame, lit.error); continue; }
      const day = lit.value.daylight?.(points!.light.bands);
      if (!day) this.tell(frame, { kind: 'part-not-in-yet', what: 'daylight at ' + address });
      else if (day.ok) out.set(id, withNearLamps(daylightIn(day.value, ground, own, balls.get(address)), own, scene.spaces)); else this.tell(frame, day.error);
    }
    return out;
  }

  private sunOf({ points }: FlatFrame, frames: readonly string[], spaces: ReadonlyMap<string, number>, sky: ReadonlyMap<string, DaylightIn>) {
    const counts = new Map<string, number>();
    for (const id of frames) if (sky.get(id)?.lamps.length && spaces.has(id)) counts.set(id, (counts.get(id) ?? 0) + 1);
    const [id] = [...counts].sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : 1))[0] ?? [];
    if (id === undefined) return;
    const row = spaces.get(id)!, { view } = points!, metres = view.rows.floats[row * view.rows.stride + 15]!, eyeM = scale(view.eye(row) as Vector3, metres);
    return { id, squares: sunSquares(eyeM, sub(sky.get(id)!.lamps[0]!.disc.positionM as Vector3, eyeM)), row, metres, lamp: strongestNear(sky.get(id)!, eyeM) };
  }

  private blew?: { readonly id: string; readonly atS: number };
  private windOf(id: string): WindWaveField {
    let wind = this.winds.get(id);
    if (!wind) this.winds.set(id, wind = breeze([...id].reduce((sum, c) => (31 * sum + c.charCodeAt(0)) % 9973, 7)));
    return wind;
  }

  private mistOf({ points }: FlatFrame, items: readonly SolidItem[], { id, row, metres, squares }: NonNullable<ReturnType<ThingHost['sunOf']>>): MistSeen | undefined {
    const bodies = items.flatMap(({ frame, at, mist }) => mist && frame === id ? [{ at, mist }] : []);
    if (!bodies.length) return;
    const { view } = points!, { floats, stride } = view.rows;
    return { rows: mistRows(bodies, view.eye(row) as Vector3, metres), view: floats.subarray(row * stride, (row + 1) * stride), frame: row, body: this.lightOf(id), eyeM: squares.eyeM, shade: this.standing, sunlight: this.sunlight! };
  }

  private buffer(old: GPUBuffer | undefined, label: string, size: number, usage: GPUBufferUsageFlags): GPUBuffer {
    if (old && old.size >= size) return old;
    old?.destroy();
    return this.device.createBuffer({ label, size: Math.ceil(size / 256) * 512, usage: usage | GPUBufferUsage.COPY_DST });
  }

  private lay(frame: FlatFrame, forms: LaidForms, crowds: readonly PackedCrowd[], sky: ReadonlyMap<string, DaylightIn>, sun: { readonly id: string; readonly squares: SunSquares; readonly row: number; readonly lamp?: ShadeLamp } | undefined, store: ThingStore, leastPx: number): GPUBindGroup[] {
    this.give(sun ? this.layersFor(sun) : 0);
    const { queue } = this.device, { light } = frame.points!;
    let exposure = light.exposure;
    const own = { get exposure() { return exposure; }, meter: (most: number) => { if (most > 0) exposure = light.gain * Math.PI / most; } };
    const groups = [...sky].map(([id, day]) => ({ batch: { address: id, names: [], ranges: [], firstPage: 0, pages: 0, vertices: 0, frame: 0 }, index: this.lightOf(id), rows: [], age: 0, sky: day }));
    const lit = packSunlight(groups, this.lightAt.size, frame.surface ?? own, frame.material!);
    for (const [id, { centreM }] of sky) lit.set(centreM, BODY_WORDS * this.lightOf(id) + 8);
    this.sunlight = this.buffer(this.sunlight, 'Things sunlight', Math.max(4 * BODY_WORDS, lit.byteLength), GPUBufferUsage.STORAGE);
    queue.writeBuffer(this.sunlight, 0, lit);
    queue.writeBuffer(this.standing.uniform, 0, sun ? shadeWords(sun.squares, sun.row, leafSent(light.bands), sun.lamp) : new Float32Array(SHADE_FLOATS));

    this.wind = this.buffer(this.wind, 'Things wind', 4 * WIND_FLOATS, GPUBufferUsage.UNIFORM);
    const atS = seconds(frame.reading!.eye.time), blows = sun && sky.get(sun.id)!.angles ? sun.id : undefined, sinceS = blows !== undefined && this.blew?.id === blows ? atS - this.blew.atS : 0;
    this.blew = blows === undefined ? undefined : { id: blows, atS };
    queue.writeBuffer(this.wind, 0, blows !== undefined ? windWords(this.windOf(blows), sun!.squares.eyeM, atS, sinceS) : new Float32Array(WIND_FLOATS));

    const laid = [...forms.buckets, ...forms.buckets], table = new Uint32Array(crowds.length * Math.max(1, laid.length) * STRIDE / 4), floats = new Float32Array(table.buffer);
    crowds.forEach((crowd, eye) => laid.forEach(({ form, level, made }, i) => {
      const at = (eye * laid.length + i) * STRIDE / 4;
      table.set([i, crowd.firstsOffset, this.eyes[eye]!.hasIndirectFirstInstance ? 1 : 0, level, made, form.slot, Math.max(0, eye - 1), store.materials], at);
      floats.set([NEAR_M, leastPx], at + 8);
    }));
    this.uniform = this.buffer(this.uniform, 'Things buckets', table.byteLength, GPUBufferUsage.UNIFORM);
    queue.writeBuffer(this.uniform, 0, table);
    return crowds.map((_, eye) => {
      const rows = this.eyes[eye]!.rows!, buffer = (binding: number, buffer: GPUBuffer, size?: number) => ({ binding, resource: { buffer, size } });
      const depth = !eye && sun ? this.standing.depth : this.noDepth;
      return this.device.createBindGroup({ label: 'Things placed', layout: this.pipes.layouts.placed, entries: [
        buffer(0, this.uniform!, 48), buffer(1, frame.views ?? this.eyes[0]!.rows!.views), buffer(2, rows.cells), buffer(3, rows.instances), buffer(4, rows.visible), buffer(5, rows.counters),
        buffer(6, store.store.meshVertices), buffer(7, this.wind!, 4 * WIND_FLOATS), buffer(8, this.standing.uniform), buffer(9, this.sunlight!),
        { binding: 10, resource: depth.createView({ dimension: '2d-array' }) }, { binding: 11, resource: this.standing.sampler }, buffer(12, this.ranks), buffer(13, this.look),
      ] });
    });
  }

  private cullAndShade(encoder: GPUCommandEncoder, frame: FlatFrame, seen: Seeing): void {
    const { prepared } = this;
    if (!prepared) return;
    for (const [i, crowd] of prepared.crowds.entries()) {
      const sent = this.eyes[i]!.encodeCompute(encoder, crowd);
      if (!sent.ok) this.tell(frame, sent.error);
    }
    if (prepared.shade) prepared.crowds.slice(1).forEach((_, i) => {
      const view = this.standing.depth.createView({ dimension: '2d', baseArrayLayer: i, arrayLayerCount: 1 });
      prepared.parts[i + 1]!.forEach((part, n) => {
        const pass = encoder.beginRenderPass({ label: 'Things shade', colorAttachments: [], depthStencilAttachment: { view, depthClearValue: 0, depthLoadOp: n ? 'load' : 'clear', depthStoreOp: 'store' } });
        this.paint(pass, frame, i + 1, 'shade', seen, part);
        pass.end();
      });
    });
  }

  prepareSurfaceHits(frame: FlatFrame, step: SurfaceHitEncodeStep): Answer<void> {
    if (!this.prepared) return succeeded(undefined);
    // source: MEASURED on an oak (tests/unit/engine/render/things/crossing), a pixel of leaves differs by half of its light between two levels: while the eye moves the shares stand still, so that a pixel changes hands once, and they go on only for further looks at one view
    this.looks = 0;
    if (!frame.matterFor || frame.camera.width !== step.target.width || frame.camera.height !== step.target.height)
      return failed({ kind: 'outside-law', law: 'solid hits', says: 'Bind matter and match solid hits to the camera size.' });
    return attempt(() => this.cullAndShade(step.encoder, frame, 'hit'),
      (cause): AnswerFault => ({ kind: 'outside-law', law: 'solid shade', says: String(cause) }));
  }

  holdsHits({ scene }: FlatFrame): boolean { return scene.solids.items.size > 0; }

  private get lacks(): readonly string[] {
    return [...this.missed ? ['the table of matter'] : [], ...this.drawsWaiting ? [`${this.pipes.waiting} shaders that are on their way`] : [], ...this.lightWaiting ? ['the daylight of a frame'] : []];
  }

  encodeSurfaceHits(frame: FlatFrame, step: SurfaceHitEncodeStep, preserve = false): Answer<readonly string[]> {
    this.hitsSay = '';
    if (!this.prepared) return succeeded([]);
    this.lit = true;
    this.device.queue.writeBuffer(this.look, 0, Uint32Array.of(this.looks++, 0, 0, 0));
    this.draws = 0;
    this.missed = false;
    if (!this.paintable(frame)) { this.hitsSay = `no program has a shader for the light ready, ${this.pipes.waiting} are on their way`; return succeeded([this.hitsSay]); }
    const { bands, mist, parts: [parts] } = this.prepared, count = parts!.length;
    const sent = this.hits.encode(step, preserve, bands, (pass, [foremost], part) => {
      pass.setBindGroup(2, this.device.createBindGroup({ label: 'Things foremost', layout: this.pipes.layouts.foremost, entries: [{ binding: 0, resource: foremost! }] }));
      const draws = this.paint(pass, frame, 0, 'hit', 'hit', parts![part]!);
      this.draws += draws;
      return draws;
    }, 'things', undefined, undefined, (pass, part) => this.paint(pass, frame, 0, 'depth', 'hit', parts![part]!), { geometry: count, hits: count });
    this.misses = this.missed || !sent.ok ? this.misses + 1 : 0;
    if (!sent.ok) this.hitsSay = `the pass was refused: ${say(sent.error)}`;
    else if (!this.draws) this.hitsSay = `the pass was begun and painted nothing, ${this.missed ? 'its table of matter was not bound' : `${this.pipes.waiting} shaders are on their way`}`;
    if (sent.ok && this.draws && (step.target.kind ?? 'whole') === 'whole') this.hitsLaid = { laid: this.surfaceRevision, laidFrame: this.frame };
    if (!sent.ok) return sent;
    const misty = mist && (preserve || this.draws) ? this.mist.encode(step, bands, mist) : succeeded(undefined);
    return misty.ok ? succeeded(this.lacks) : misty;
  }

  beforePass(encoder: GPUCommandEncoder, frame: FlatFrame): void {
    if (!this.prepared) return;
    this.lit = false;
    this.cullAndShade(encoder, frame, 'see');
    const { many, depth, one } = this.picture(frame.camera.width, frame.camera.height);
    const pass = encoder.beginRenderPass({ label: 'Things',
      colorAttachments: [{ view: many.createView(), resolveTarget: one.createView(), clearValue: [0, 0, 0, 0], loadOp: 'clear', storeOp: 'discard' }],
      depthStencilAttachment: { view: depth.createView(), depthClearValue: 0, depthLoadOp: 'clear', depthStoreOp: 'store' } });
    this.draws = this.prepared.parts[0]!.reduce((draws, part) => draws + this.paint(pass, frame, 0, 'see', 'see', part), 0);
    pass.end();
  }

  draw(frame: FlatFrame): boolean {
    const { pass } = frame, { join } = this.pipes;
    if (!this.prepared || !pass || !this.seen || !this.draws || !join) return false;
    if (!join.ok) return this.tell(frame, join.error.message);
    pass.setPipeline(join.value);
    pass.setBindGroup(0, this.device.createBindGroup({ layout: join.value.getBindGroupLayout(0), entries: [{ binding: 0, resource: this.seen.one.createView() }, { binding: 1, resource: this.seen.depth.createView() }] }));
    pass.draw(3);
    return true;
  }

  private paintable(frame: FlatFrame): boolean {
    const { buckets } = this.prepared!.forms;
    let any = false;
    for (const [n, program] of frame.scene.solids.programs.entries()) {
      if (!buckets.some(({ form, corners }) => form.program === n && corners)) continue;
      const whole = this.pipes.whole(program, 'hit');
      if (whole === 'coming') this.drawsWaiting = true;
      else any ||= whole;
    }
    return any;
  }

  private paint(pass: GPURenderPassEncoder, frame: FlatFrame, eye: number, stage: keyof typeof PASSING, seen: Seeing, part: readonly number[]): number {
    const { forms, crowds, groups, bands } = this.prepared!, { store } = (this.ready as Extract<typeof this.ready, { ok: true }>).value, { indirect } = this.eyes[eye]!.rows!;
    const { programs } = frame.scene.solids;
    pass.setIndexBuffer(store.store.meshIndices, 'uint32');
    const lit = stage === 'see' || stage === 'hit', bind = lit ? frame.matterFor!(pass) : undefined;
    let draws = 0;
    for (const [n, program] of programs.entries()) {
      const mine = part.filter(i => forms.buckets[i]!.form.program === n);
      if (!mine.length) continue;
      const whole = this.pipes.whole(program, seen), plain = this.pipes.of(program, stage);
      if (whole === 'coming' || plain === 'coming') { this.drawsWaiting = true; continue; }
      if (!whole || !plain.ok) continue;
      const { length } = forms.buckets, below = this.pipes.coversBelow(program), covers = (i: number) => forms.buckets[i]!.level < below;
      const paint = (pipe: GPURenderPipeline, first: number, some: readonly number[]) => {
        if (!some.length) return;
        pass.setPipeline(pipe);
        if (lit) {
          const bound = bind!(pipe, 1, bands);
          if (!bound.ok) { this.missed = true; this.tell(frame, 'The table of matter is not bound. ' + bound.error.kind); return; }
        }
        for (const i of some) {
          pass.setBindGroup(0, groups[eye]!, [(2 * eye * length + first + i) * STRIDE]);
          pass.drawIndexedIndirect(indirect, (first + i) * INDIRECT_WORDS * 4);
          draws++;
        }
      };
      paint(plain.value, 0, mine.filter(i => !covers(i)));
      const passing = this.pipes.of(program, PASSING[stage]);
      if (passing === 'coming' || !passing.ok) continue;
      paint(passing.value, 0, mine.filter(covers));
      if (crowds[eye]!.bucketCount !== length) paint(passing.value, length, mine);
    }
    return draws;
  }

  submitted(): void { for (const eye of this.eyes) eye.submitted(); }

  destroy(): void {
    attachCrowdReader(undefined);
    if (this.ready.ok) detachMemoryReader(this.ready.value.store.store.ledger);
    for (const eye of this.eyes) eye.destroy();
    if (this.ready.ok) this.ready.value.store.destroy();
    this.uniform?.destroy();
    this.sunlight?.destroy();
    this.wind?.destroy();
    this.standing.uniform.destroy();
    if (this.shadeLayers) this.standing.depth.destroy();
    for (const old of Object.values(this.seen ?? {})) old.destroy();
    this.hits.destroy();
    this.mist.destroy();
    this.noDepth.destroy();
    this.ranks.destroy();
    this.look.destroy();
  }
}
