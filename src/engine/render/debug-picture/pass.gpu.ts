import { AsideViews } from './aside.gpu';
import { FirstHolds, holdsOf, HoldsWatch } from '../picture/shown/holds';
import type { MarkOverlay, MarkView } from '../../../core/plugs/views';
import type { OverlayRows } from './marks';
import type { openMarks } from './marks/pass.gpu';
import type { GpuSurfaceHitTarget, LightWatch } from '../picture/screen.gpu';
import type { BandObservation } from '../../../makers/cosmos/galaxy/spectrum/observation-key';
import type { ChosenInstrument, SeenFrom } from '../camera/chosen.gpu';
import { FrameLight } from './light';
import { heard, noteFault } from '../../../core/workers/spawn';
import { attemptAsync, attempt, failed, type Result } from '../../../core/result';
import { profileMs } from '../../../core/tape/profile';
import { isUnderWay, Passing } from '../../run/level/passing';
import { cameraRotationMatrix, cameraViewKey, type CameraState } from '../camera/flight/state';
import type { FlightFrames } from '../../../core/physics/frames/flight';
import { Hosts, type FlatFrame, type HitsLack, type Host } from '../frame/hosts';
import { CopyBudget } from '../memory/room';
import { freeRetired } from '../gpu/memory/retired.gpu';
import { compiled } from '../gpu/pipelines.gpu';
import { drawsNothing } from '../gpu/processor';
import { WebMarks } from '../web/marks.gpu';
import type { PictureMatter } from '../matter/surface/binding.gpu';
import { rayReading, type LightMode } from '../picture/mode';
import type { GpuCameraChain, LightScreen } from '../picture/screen.gpu';
import type { ShownWatch } from '../picture/shown/watch.gpu';
import { LOOKS } from '../picture/within-pixel/looks';
import type { tellLost } from '../picture/work-bounds';
import { FlatPasses } from './passes.gpu';
import { FlatTargets } from './targets.gpu';
import type { SkyWork } from '../picture/sky-work.gpu';
import { FlatTime } from './time.gpu';
import { FlatView } from './view';
import { prepareRowTables, RowTable, type FlatRows } from './rows/upload.gpu';
import type { FlatScene } from './scene';
import { surfacePass } from './surface/pass.gpu';
import { keepsShown, lostSince, type ShownLaying } from './kept-laying';
import { BareLayers, type BareLayer, type Draw, kinds } from './draws';

export { FlatScene } from './scene';
export interface FlatLook {
  encode(encoder: GPUCommandEncoder, colour: GPUTextureView, scene: FlatScene, width: number, height: number, camera: CameraState, frames: FlightFrames, whole: boolean): void;
  submitted(): void;
}

class Storage {
  table?: RowTable;
  group?: GPUBindGroup;
  again = 0;
  private held = 0;
  private bound = 0;
  get buffer() { return this.table?.buffer; }
  upload(device: GPUDevice, rows: FlatRows, name: string) {
    const table = this.table ??= new RowTable(device, name), first = !table.buffer;
    if (first && !rows.count) return 0;
    const bytes = table.send(rows);
    if (table.made !== this.bound) { this.group = undefined; this.bound = table.made; }
    this.again = first ? 0 : Math.max(0, bytes - Math.max(0, rows.bytes - this.held));
    this.held = Math.max(this.held, rows.bytes);
    return bytes;
  }
}

// source: OURS, solids that a laying had to leave out are asked for in the next frames, and then now and then, so that a refusal for good does not lay them without end
const MOST_MISSES = 8, RETRY_MS = 250;

export class FlatHost implements Host<FlatFrame> {
  readonly name = 'flat';
  readonly picture = new Hosts<FlatFrame>();
  matter?: PictureMatter;
  readonly light = new FrameLight();
  onPicture?: () => void;
  readonly passing = new Passing();
  private passed = false;
  private prepared?: FlatFrame;
  private revision = -1;
  private refresh = false;
  private screen?: LightScreen;
  private skyQueue?: SkyWork;
  private openingSky?: Promise<SkyWork>;
  // source: OURS, only a page whose skies the chip lays loads what lays them
  skyWork(): Promise<SkyWork> {
    return this.openingSky ??= import('../picture/sky-work.gpu').then(({ SkyWork }) => {
      const work = this.skyQueue = new SkyWork(this.device);
      if (this.destroyed) work.destroy();
      return work;
    });
  }
  releaseSky(id: number) { this.skyQueue?.release(id); }
  private tellLost?: typeof tellLost;
  private screenMode?: LightMode;
  private screenExact = false;
  private screenMarched = false;
  private openingScreen = false;
  private screenFault?: string;
  private destroyed = false;
  private applyCameraChain?: (screen: LightScreen) => void;
  private readonly wake = () => { this.refresh = true; this.redraw(); this.onPicture?.(); };
  private readonly visible = new BareLayers();
  markOverlays?: readonly MarkOverlay[];
  markView?: MarkView;
  axes = false;
  private marks?: Extract<Awaited<ReturnType<typeof openMarks>>, { ok: true }>['value'];
  private marksOpening = false;
  private marksFault?: string;
  private frameMarks?: readonly OverlayRows[];
  private marksKey?: string;
  private occluders?: GpuSurfaceHitTarget;
  private laid?: { readonly by: LightScreen; readonly key: string; readonly target: GpuSurfaceHitTarget; readonly lack: readonly HitsLack[]; readonly misses: number; readonly atMs: number } & ShownLaying & { readonly tried?: string; readonly keptFromMs?: number };
  private heldFrame = false;
  private drawsFault?: string;
  private drawsHold = false;
  // source: OURS, a bare picture that stands still for its draws says so, on a slow line as well as when they never come
  get drawsWaiting() { return this.screenMode || !this.drawsHold ? undefined : this.drawsFault ?? 'Waiting for the draws of this view'; }

  get catalogueMarks() {
    return this.screenMode ? !!this.markOverlays?.some(({ marks }) => marks.catalogue) : !this.markView || !!this.markView.catalogue;
  }

  private requestedMarks(frame: FlatFrame) {
    const rows = frame.reading?.markOverlays;
    if (!rows?.length) return;
    if (!this.screenMode) return this.markView ? rows.filter(({ marks }) => JSON.stringify(marks) === JSON.stringify(this.markView)) : undefined;
    return rows.flatMap(row => {
      if (!row.id) return this.axes && row.marks.axes ? [row] : [];
      const chosen = this.markOverlays?.find(({ id }) => row.id === id);
      return chosen ? [{ ...row, strength: chosen.strength, through: chosen.through }] : [];
    });
  }

  private openMarks() {
    if (this.marks || this.marksOpening || this.marksFault) return;
    this.marksOpening = true;
    const loaded = attemptAsync(() => import('./marks/pass.gpu').then(({ openMarks }) => openMarks(this.device, this.format)),
      cause => ({ kind: 'overlay module', message: 'Could not load the overlays. ' + String(cause) }));
    heard(loaded.then(opened => {
      this.marksOpening = false;
      const result = opened.ok ? opened.value : opened;
      if (!result.ok) this.marksFault = result.error.message;
      else if (this.destroyed) result.value.destroy();
      else this.marks = result.value;
      if (!this.destroyed) this.wake();
    }), 'The overlay pipelines could not open');
  }
  set layers(choice: readonly BareLayer[] | undefined) { this.visible.layers = choice; }
  get volumeBytes() { return Math.min(this.device.limits.maxBufferSize, this.device.limits.maxStorageBufferBindingSize); }
  get lightMode() { return this.screenMode; }
  // source: FlatScene.take, the places of the tables that the picture shown now brings to the chip: in light the corners, the soil, the two of the water and the relief, else the plain rows
  get laidTables(): readonly number[] { return this.screenMode ? [0, 5, 6, 7, 8] : [0, 1, 2, 3]; }
  set lightMode(mode: LightMode | undefined) {
    if (this.screenMode === mode) return;
    this.screenMode = mode;
    this.redraw();
  }
  get lightExact() { return this.screenExact; }
  set lightExact(on: boolean) {
    if (this.screenExact === on) return;
    this.screenExact = on;
    if (this.screen) this.screen.exact = on;
    this.redraw();
  }
  set lightMarched(on: boolean) {
    if (this.screenMarched === on) return;
    this.screenMarched = on;
    if (this.screen) this.screen.marched = on;
    this.redraw();
  }
  get adapting() { return !!this.screenMode && !this.silent && !!this.instrument?.reading.look?.following; }
  get lightTables() { return this.screen?.tablesHeld ?? []; }
  get lightBatches() { return this.screen?.batchesTold ?? []; }
  get undrawn() { return this.screenMode && this.screen?.undrawn || []; }
  private get laysAgain(): boolean { return this.hitsLack.length > 0 && (this.laid!.misses < MOST_MISSES || profileMs() - this.laid!.atMs >= RETRY_MS); }
  holds(byPart = false): readonly string[] {
    return holdsOf({ parts: byPart ? this.picture.volumeShaderParts() : undefined, light: this.screen?.drawnScene, flat: this.prepared?.scene, laidRows: part => this.picture.laidRows(part), carried: this.picture.surfacesThere });
  }
  private watch?: HoldsWatch;
  private firsts?: FirstHolds;
  private stampedMs = 0;
  private readonly stamped = () => { this.stampedMs += this.time?.ms ?? 0; this.onTime?.(); };
  watchFirsts(starts: boolean) {
    const { camera } = this.prepared ?? {};
    if (starts && camera) this.firsts = new FirstHolds({ holds: this.holds(true), view: cameraViewKey(camera), ms: profileMs(), chipMs: this.chipSoFarMs });
    return this.firsts?.told;
  }
  private get chipSoFarMs() { return this.stampedMs + (this.screen?.stats.lightRayMs ?? 0); }
  watchHolds(starts: boolean) {
    if (starts && this.prepared) this.watch = new HoldsWatch(this.holds(), cameraRotationMatrix(this.prepared.camera));
    return this.watch?.told;
  }
  get hitsLack() { return this.screenMode ? this.laid?.lack ?? [] : []; }
  get lightOlder() { return !!this.screenMode && !!this.screen?.showsOlder; }
  get lightWaiting() { return isUnderWay(this.passing) || this.marksOpening || this.heldFrame || this.hitsLack.length > 0 || !!this.screenMode && !this.silent && (this.openingScreen || !!this.screen?.waiting || !!this.instrument?.opening); }
  get lightGathers() { return !!this.screenMode && !!this.screen?.gathers; }
  get lightTableComes() { return !!this.screenMode && !!this.screen?.tableComes; }
  get lightShown() { return !!this.screenMode && !!this.screen?.ready; }
  lightAt(x: number, y: number) { return this.screenMode ? this.screen?.lightAt(x, y) : undefined; }
  // source: OURS, the first question at a pixel begins its trace, and the next one there reads it
  async traceHits(x: number, y: number) {
    const { picture } = this;
    if (picture.trace?.isAt(x, y)) return picture.trace.read();
    const { HitTrace } = await import('../things/hits/trace.gpu');
    picture.trace?.destroy();
    picture.trace = new HitTrace(this.device, [x, y]);
    return [];
  }
  probeWater(x: number, y: number, part: number) { return this.camera.buffer && this.picture.probe('water', this.camera.buffer, [x, y], part); }
  capturedLight() { return this.screenMode ? this.screen?.captured() : undefined; }
  get lightWatch() { return this.screen?.watch; }
  set lightWatch(watch: LightWatch | undefined) { if (this.screen) this.screen.watch = watch; }
  watchShown(by?: Pick<ShownWatch, 'encode'>) { if (this.screen) this.screen.watching = by; }
  scanLight() { return this.screenMode ? this.screen?.scan() : undefined; }
  get lightStats() { return this.screen?.stats; }
  instrument?: ChosenInstrument;
  private asked?: Parameters<ChosenInstrument['see']>;
  private readonly stir = () => { this.redraw(); this.onStir?.(); };
  onStir?: () => void;
  see(...asked: [obs: BandObservation | undefined, chosen: string | undefined, from: SeenFrom]): boolean {
    this.asked = asked;
    return this.light.observe(this.instrument ? this.instrument.see(...asked) : asked[0]);
  }
  readonly view = new FlatView();
  private givenChain = false;
  setCameraChain<Optical, Signal, Developed>(chain?: GpuCameraChain<Optical, Signal, Developed>) {
    this.givenChain = true;
    this.fitChain(chain);
  }
  private fitChain<Optical, Signal, Developed>(chain?: GpuCameraChain<Optical, Signal, Developed>) {
    this.applyCameraChain = screen => screen.setCameraChain(chain);
    this.screen?.setCameraChain(chain);
    this.redraw();
  }
  readonly needs = ['scene', 'camera', 'frames', 'force'] as const;
  readonly webMarks: WebMarks;
  get chipMs() { return this.time?.ms ?? null; }
  get bytes() {
    let bytes = (this.camera.table?.bytes ?? 0) + this.webMarks.bytes + (this.matter?.bytes ?? 0) + (this.screen?.bytes ?? 0) + (this.instrument?.bytes ?? 0);
    for (const host of this.picture.readings) bytes += host.bytes;
    for (const group of this.groups) bytes += group.table?.bytes ?? 0;
    // source: depth32float, the flat colour targets and the two timestamp buffers
    if (this.depth) bytes += this.depth.width * this.depth.height * 4;
    return bytes + (this.time?.bytes ?? 0) + (this.targets?.bytes ?? 0);
  }
  look?: FlatLook;
  private seen?: Pick<FlatFrame, 'camera' | 'frames'>;
  readonly writtenBy = new Float64Array(kinds.length + 1);
  readonly againBy = new Float64Array(kinds.length + 1);
  readonly stats = { frame: 0, bytes: 0, written: 0, marks: 0, lines: 0, triangles: 0, letters: 0, viewMs: 0, uploadMs: 0, submitMs: 0,
    picturePasses: 0, markRows: 0, markPasses: 0, markWrittenBytes: 0, matterBytes: 0, matterWrittenBytes: 0 };
  readonly time?: FlatTime;
  private readonly camera = new Storage();
  private readonly groups = kinds.map(() => new Storage());
  private readonly context: GPUCanvasContext;
  private depth?: GPUTexture;
  private readonly passes: FlatPasses;
  private readonly commands = new Array<GPUCommandBuffer>(1);
  private readonly silent: boolean;
  private constructor(private readonly device: GPUDevice, private readonly canvas: HTMLCanvasElement,
    context: GPUCanvasContext, private readonly format: GPUTextureFormat, private readonly pipes: (GPURenderPipeline | undefined)[], overlay: boolean, timing: boolean) {
    this.silent = drawsNothing(device.adapterInfo);
    this.webMarks = new WebMarks(device);
    this.aside = new AsideViews(device);
    this.context = context;
    context.configure({ device, format, usage: GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.COPY_DST, alphaMode: overlay ? 'premultiplied' : 'opaque' });
    this.passes = new FlatPasses(overlay);
    this.light.onBands = this.wake;
    this.picture.joined = this.wake;
    if (timing && device.features.has('timestamp-query')) this.time = new FlatTime(device);
  }

  // source: OURS, `drawsLater` opens without the draws of the bare view, which a picture in light has none of; a bare picture waits for those that it has rows for
  static async create(device: GPUDevice, canvas: HTMLCanvasElement, overlay = false, timing = true, drawsLater = false):
    Promise<Result<FlatHost, { kind: 'canvas' | 'setup'; message: string; cause?: unknown }>> {
    const opened = attempt(() => canvas.getContext('webgpu'),
      cause => ({ kind: 'canvas', message: 'WebGPU canvas unavailable', cause } as const));
    if (!opened.ok) return opened;
    const context = opened.value;
    if (!context) return failed({ kind: 'canvas', message: 'WebGPU canvas unavailable' });
    const setup = (cause: unknown) => ({ kind: 'setup', message: 'Could not prepare the picture. ' + String(cause), cause } as const);
    const format = attempt(() => navigator.gpu.getPreferredCanvasFormat(), setup);
    if (!format.ok) return format;
    const draws = attemptAsync(() => import('./bare-draws.gpu').then(({ flatPipelines }) => flatPipelines(device, format.value)), setup);
    const asked = drawsLater ? undefined : await draws;
    if (asked && !asked.ok) return asked;
    const all = asked && await compiled(asked.value.slice());
    if (all && !all.ok) return failed({ kind: 'setup', message: all.error.message, cause: all.error.cause });
    const pipes: (GPURenderPipeline | undefined)[] = all ? all.value : kinds.map(() => undefined);
    const host = attempt(() => new FlatHost(device, canvas, context, format.value, pipes, overlay, timing), setup);
    if (host.ok && !all) heard(draws.then(later => {
      if (!later.ok) {
        host.value.drawsFault = 'The draws of this view did not come. Reload the page to ask for them again';
        noteFault(later.error.message);
        return;
      }
      later.value.forEach((one, i) => heard(one.then(made => {
        if (!made.ok) { host.value.drawsFault = made.error.message; noteFault(made.error.message); return; }
        pipes[i] = made.value;
        if (host.value.destroyed) return;
        host.value.wake();
      }), 'The marks could not start'));
    }), 'The marks could not start');
    return host;
  }

  private targets?: FlatTargets;
  get latest() { return this.targets?.latest; }
  get offscreen() { return !!this.targets; }
  set offscreen(on: boolean) {
    if (on === this.offscreen) return;
    this.targets?.destroy();
    this.targets = on ? new FlatTargets(this.device, this.format) : undefined;
    this.redirected = true;
  }
  private redirected = false;
  redraw() { this.redirected = true; }
  tablesMoved() { this.refresh = true; this.redraw(); }
  present() { this.targets?.present(this.context); }
  private openLight() {
    if (this.screen || this.openingScreen || this.screenFault) return;
    this.openingScreen = true;
    const loaded = attemptAsync(() => Promise.all([import('../picture/screen.gpu').then(({ openScreen }) => openScreen(this.device, this.format)),
      import('../camera/chosen.gpu'), import('../picture/work-bounds')]),
      cause => ({ kind: 'light modules', message: 'Could not load the light picture. ' + String(cause) }));
    heard(loaded.then(result => {
      this.openingScreen = false;
      if (!result.ok) this.screenFault = result.error.message;
      else {
        const [opened, { ChosenInstrument }, bounds] = result.value;
        if (!opened.ok) this.screenFault = opened.error.message;
        else if (this.destroyed) opened.value.destroy();
        else {
          this.screen = opened.value;
          this.screen.skyWork = () => this.skyQueue;
          this.tellLost = bounds.tellLost;
          this.screen.exact = this.screenExact;
          this.screen.marched = this.screenMarched;
          this.instrument = new ChosenInstrument(this.device, this.wake, this.stir, this.view, chain => { if (!this.givenChain) this.fitChain(chain); });
          if (this.asked) this.see(...this.asked);
          this.applyCameraChain?.(opened.value);
        }
      }
      if (!this.destroyed && this.screenMode) this.wake();
    }), 'Could not open the light picture');
  }
  onTime?: () => void;
  externalTiming = false;
  private seenWebRevision = 0;
  private saidBefore: ReadonlySet<string> = new Set();
  // source: OURS, a new answer of the worker about the same picture leaves its passes as they are, and with them all that they lack
  private tellAgain({ reading }: FlatFrame) {
    const { prepared } = this;
    if (!reading || !prepared?.reading || prepared.reading === reading) return;
    for (const text of prepared.reading.faults) if (!this.saidBefore.has(text) && !reading.faults.includes(text)) reading.faults.push(text);
  }
  // source: OURS, the one place that asks for frames while something passes, whoever it is; the frame after the last lets go of what has passed out
  prepare(frame: FlatFrame) {
    const { passing } = this, moves = isUnderWay(passing), goesOn = moves || this.passed;
    this.passed = moves;
    passing.frame(profileMs() / 1000, cameraViewKey(frame.camera));
    if (moves) this.view.nowS = passing.nowS;
    const copies = frame.copies ?? new CopyBudget();
    if (!frame.copies) {
      const ready = prepareRowTables(frame.scene.tables, [], copies, passing.nowS);
      if (ready.changed) this.tablesMoved();
      if (ready.waiting) { this.wake(); return false; }
    }
    const draws = this.lay({ ...frame, passing, copies }, goesOn);
    if (moves || isUnderWay(passing)) this.onStir?.();
    return draws;
  }

  private lay(frame: FlatFrame, goesOn: boolean) {
    const { scene, camera, frames, force } = frame;
    const start = profileMs(), stats = this.stats, { device, canvas } = this;
    const { width, height } = camera;
    const resize = this.depth?.width !== width || this.depth.height !== height || canvas.width !== width || canvas.height !== height;
    this.view.update(camera, frames, scene.spaces);
    if (this.look) this.seen = { camera, frames };
    const views = this.view.rows, previous = this.camera.buffer;
    const ready = prepareRowTables([views], [], frame.copies!, this.passing.nowS);
    if (ready.changed) this.tablesMoved();
    if (ready.waiting) { this.wake(); return false; }
    const marks = this.requestedMarks(frame);
    const marksKey = JSON.stringify(marks?.map(({ id, strength, through }) => [id, strength, through]));
    if (this.marksKey !== marksKey) { this.marksKey = marksKey; this.redraw(); }
    this.frameMarks = marks;
    if (this.frameMarks?.length) {
      this.openMarks();
      if (this.marksFault && frame.reading && !frame.reading.faults.includes(this.marksFault)) frame.reading.faults.push(this.marksFault);
    }
    const rowsForPicture = (group: number) => !this.screenMode && !this.markView || !!this.screenMode && (group === 0 || !!this.look)
      || !!this.frameMarks?.some(({ spans }) => spans.some(span => span.group === group));
    const catalogueCount = this.catalogueMarks ? this.webMarks.count : 0;
    const catalogueChanged = this.webMarks.revision !== this.seenWebRevision;
    const overlay = this.visible.update(frame.reading) || catalogueChanged || catalogueCount + (rowsForPicture(2) ? scene.marks.count : 0) !== stats.marks
      || force || resize || this.redirected;
    let changed = views.changed || this.refresh || goesOn;
    for (let i = 0; i < scene.groups.length; i++) changed ||= rowsForPicture(i) && scene.groups[i]!.changed;
    changed ||= scene.spectra.changed || scene.water.changed || scene.waves.changed;
    const guests = this.picture.readings.length > 0;
    const previousReading = this.prepared?.reading;
    const sameSelection = previousReading === frame.reading || (frame.reading?.selectionId !== undefined &&
      this.prepared?.scene === scene && previousReading?.selectionId === frame.reading.selectionId);
    if (guests && (this.laysAgain || frame.surface || !sameSelection || !this.picture.reusable || this.revision !== this.light.revision)) changed = true;
    const lit = this.screenMode;
    const screenNeedsWork = !!lit && (!this.screen || this.screen.waiting || changed || overlay || this.revision !== this.light.revision);
    if (!guests || !changed) this.tellAgain(frame);
    if (!changed && !overlay && !screenNeedsWork) { stats.written = stats.markWrittenBytes = stats.matterWrittenBytes = 0; this.writtenBy.fill(0); this.againBy.fill(0); return false; }
    this.drawsHold = !lit && kinds.some((_, i) => !this.pipes[i] && rowsForPicture(i) && (scene.groups[i]!.count || i === 2 && catalogueCount));
    if (this.drawsHold) { this.redraw(); return false; }
    const limit = device.limits.maxStorageBufferBindingSize;
    if (views.bytes > limit) { noteFault('Reduce the number of Flat view rows to fit this device'); return false; }
    for (let i = 0; i < kinds.length; i++) if (rowsForPicture(i) && scene.groups[i]!.bytes > limit) {
      noteFault('Reduce the number of ' + kinds[i]![0] + ' to fit this device');
      return false;
    }
    const upload = profileMs();
    stats.viewMs = upload - start;
    if (resize) {
      canvas.width = width; canvas.height = height;
      this.depth?.destroy();
      this.depth = device.createTexture({ label: 'Flat depth', size: [width, height], format: 'depth32float', usage: GPUTextureUsage.RENDER_ATTACHMENT });
      this.passes.depthView = this.depth.createView();
    }
    stats.written = this.note(kinds.length, this.camera, this.camera.upload(device, views, 'Flat view'));
    stats.bytes = views.bytes;
    for (let i = 0; i < kinds.length; i++) {
      const group = this.groups[i]!, rows = scene.groups[i]!, kind = kinds[i]!;
      if (previous !== this.camera.buffer) group.group = undefined;
      if (!rowsForPicture(i)) { this.writtenBy[i] = this.againBy[i] = 0; continue; }
      stats.bytes += rows.bytes;
      stats.written += this.note(i, group, group.upload(device, rows, kind[0]));
      const pipe = this.pipes[i];
      if (pipe && rows.count && !group.group) group.group = device.createBindGroup({
        layout: pipe.getBindGroupLayout(0), entries: [
          { binding: 0, resource: { buffer: this.camera.buffer! } },
          { binding: kind[3], resource: { buffer: group.buffer! } },
        ],
      });
    }
    this.refresh = false;
    if (guests && changed) {
      this.revision = this.light.revision;
      const lightOnly = !!lit;
      const vertices = this.groups[0]!.buffer;
      const surface = frame.surface ?? ((!lightOnly || this.picture.hasSurfaceLight) && scene.patches.count && vertices && this.picture.needs('surface')
        ? surfacePass(this.light, vertices, this.wake, ranges => { this.visible.covered = ranges; }, this.view, lightOnly) : undefined);
      const points = { view: this.view, light: this.light, covered: (ranges: typeof this.visible.points) => { this.visible.points = ranges; } };
      frame = { ...frame, forLight: lightOnly, surface, points, views: this.camera.buffer, material: this.matter?.begin() };
      this.saidBefore = new Set(frame.reading === previousReading ? this.saidBefore : frame.reading?.faults);
      if (lightOnly) this.picture.prepareForLight(frame);
      else this.picture.prepare(frame);
      if (this.picture.firstWaits || lightOnly && this.waitsForSolids(frame)) {
        this.refresh = true;
        this.redraw();
        return false;
      }
      this.prepared = frame;
    }
    if (lit) {
      this.revision = this.light.revision;
      this.openLight();
      if (this.screenFault) {
        const faults = frame.reading?.faults;
        if (faults && !faults.includes(this.screenFault)) faults.push(this.screenFault);
        else if (!faults) noteFault(this.screenFault);
      }
      if (this.screen) {
        const prepared = this.screen.prepare(frame, this.view, this.picture, this.light, lit, this.wake);
        if (!prepared.ok) {
          const faults = frame.reading?.faults;
          if (faults && !faults.includes(prepared.error.message)) faults.push(prepared.error.message);
          else if (!faults) noteFault(prepared.error.message);
        }
        if (frame.reading) this.tellLost!(frame.reading.faults, this.screen.lost);
      }
    }
    scene.spectra.clean();
    this.seenWebRevision = this.webMarks.revision;
    stats.markWrittenBytes = (catalogueChanged ? this.webMarks.lastUploadBytes : 0) + this.writtenBy[1]! + this.writtenBy[2]! + this.writtenBy[3]!;
    stats.marks = catalogueCount + (rowsForPicture(2) ? scene.marks.count : 0);
    stats.lines = rowsForPicture(1) ? scene.lines.count / 2 : 0;
    stats.triangles = scene.patches.count / 3; stats.letters = scene.letters.count;
    stats.uploadMs = profileMs() - upload;
    return true;
  }

  private note(i: number, { again }: Storage, bytes: number) {
    this.writtenBy[i] = bytes;
    this.againBy[i] = again;
    return bytes;
  }

  // source: OURS, an eye that moves cannot keep the solids of its last view; one frame is held where a part that stood in it is not ready, and never two, which would be seen as a halt
  private waitsForSolids(frame: FlatFrame): boolean {
    const { laid } = this, unready = laid && laid.by === this.screen && this.lightShown && laid.view !== cameraViewKey(frame.camera) ? lostSince(laid.short, this.picture.hitsUnready(frame)) : [];
    return this.heldFrame = !this.heldFrame && unready.length > 0;
  }

  draw(frame: FlatFrame): boolean;
  draw(scene: FlatScene, camera: CameraState, frames: FlightFrames, force?: boolean): boolean;
  draw(input: FlatScene | FlatFrame, camera?: CameraState, frames?: FlightFrames, force = false) {
    if ('groups' in input && !this.prepare({ scene: input, camera: camera!, frames: frames!, force })) return false;
    const scene = 'groups' in input ? input : input.scene;
    const { device, stats, canvas: { width, height } } = this;
    const submit = profileMs();
    let encoder = device.createCommandEncoder();
    const colour = this.passes.colourView = this.targets ? this.targets.next(width, height) : this.context.getCurrentTexture().createView();
    this.redirected = false;
    const time = !this.externalTiming && this.time?.available ? this.time : undefined;
    const keepsHits = this.screenMode && this.screen?.takesHits === false;
    if (!keepsHits) this.occluders = undefined;
    if (this.screenMode && this.screen) {
      const key = `${width}/${height}/${this.screen.surfacesKey}`, laid = this.laid?.by === this.screen ? this.laid : undefined, view = cameraViewKey('groups' in input ? camera! : input.camera);
      const stands = !!laid && (laid.key === key || laid.tried === key);
      if (stands && !this.laysAgain) {
        this.occluders = laid.target;
        if (this.screen.asksLook && this.prepared && !this.layLook(encoder, this.screen, laid, width, height, input)) encoder = device.createCommandEncoder();
      }
      else if (this.picture.hasSurfaceHitEncoders && this.prepared && !keepsHits) {
        const target = this.screen.beginSurfaceHits(width, height, !!laid, this.prepared.reading?.eye.time);
        if (target.ok) {
          const hitSent = this.aside.through(encoder, this.camera.buffer!, this.view.rows, target.value.turn!,
            () => this.picture.encodeSurfaceHits(this.framed(), { target: target.value, encoder, volumes: this.screen!.volumeRows }));
          const { hitsLack: lack } = this.picture, misses = lack.length ? 1 + (stands ? laid.misses : 0) : 0, keptFromMs = laid?.keptFromMs ?? submit;
          if (laid && !target.value.hasPriorHits && keepsShown(laid, view, lack, submit - keptFromMs)) {
            // source: OURS, the commands hold nothing but this laying: thrown away, the solids before it stand as they are. Hits of the processor are in the buffer already, so those are never kept
            encoder = device.createCommandEncoder();
            this.picture.layingAside();
            this.laid = { ...laid, tried: key, lack, misses, atMs: submit, keptFromMs };
          } else {
            target.value.take?.();
            this.laid = { by: this.screen, key, target: target.value, lack, short: [...lack, ...this.picture.unlaid], view, misses, atMs: submit };
          }
          this.occluders = this.laid.target;
          if (!hitSent.ok) {
            const faults = ('reading' in input ? input.reading : this.prepared?.reading)?.faults;
            const msg = JSON.stringify(hitSent.error);
            if (faults && !faults.includes(msg)) faults.push(msg);
            else if (!faults) noteFault(msg);
          }
        } else {
          const faults = ('reading' in input ? input.reading : this.prepared?.reading)?.faults;
          if (faults && !faults.includes(target.error.message)) faults.push(target.error.message);
          else if (!faults) noteFault(target.error.message);
        }
      }
      const ran = this.screen.encodeCompute(encoder, () => {
        device.queue.submit([encoder.finish()]);
        return encoder = device.createCommandEncoder();
      });
      this.picture.trace?.end(encoder, this.screen.hits, width);
      if (!ran.ok) {
        const faults = ('reading' in input ? input.reading : this.prepared?.reading)?.faults;
        if (faults && !faults.includes(ran.error.message)) faults.push(ran.error.message);
        else if (!faults) noteFault(ran.error.message);
      }
    }
    if (this.screenMode && this.screen?.watching) this.screen.watchShown(encoder);
    if (this.prepared && !this.screenMode) this.picture.beforePass(encoder, this.framed());
    stats.markRows = stats.markPasses = 0;
    this.encode(encoder, this.passes, scene, Infinity, time);
    this.encodeMarks(encoder, colour, width, height);
    stats.picturePasses = 0;
    if (!this.screenMode) for (const host of this.picture.readings) if (host.drawn) stats.picturePasses++;
    if (this.screenMode && this.screen?.ready) stats.picturePasses++;
    stats.matterBytes = this.matter?.bytes ?? 0;
    stats.matterWrittenBytes = this.matter?.writtenBytes ?? 0;
    time?.resolve(encoder);
    this.look?.encode(encoder, colour, scene, width, height, this.seen!.camera, this.seen!.frames, true);
    this.commands[0] = encoder.finish();
    device.queue.submit(this.commands);
    freeRetired(device);
    if (this.screenMode && this.screen) {
      this.screen.submitted();
      this.skyQueue?.pictureSubmitted();
      if (this.screen.waiting && this.screen.stats.lightSettled && this.screen.stats.lightLooks > 0 && this.screen.stats.lightLooks < LOOKS) this.stir();
    }
    this.picture.submitted();
    this.look?.submitted();
    stats.frame++;
    if (this.watch && this.prepared) this.watch.see(this.holds(), this.hitsLack.map(({ part, says }) => `${part}: ${says}`), cameraRotationMatrix(this.prepared.camera));
    if (this.firsts && this.prepared) this.firsts.see({ holds: this.holds(true), undrawn: [...this.undrawn, ...this.hitsLack.map(({ part, says }) => `${part}: ${says}`)], view: cameraViewKey(this.prepared.camera), shows: this.lightShown || !this.screenMode, ms: profileMs(), chipMs: this.chipSoFarMs });
    time?.measure(stats.frame, this.stamped);
    stats.submitMs = profileMs() - submit;
    return true;
  }

  private readonly aside: AsideViews;
  private looksAside = 0;
  // source: OURS, a look that has lost what the shown laying holds does not go to the chip, and is asked for again
  private layLook(encoder: GPUCommandEncoder, screen: LightScreen, { short }: ShownLaying, width: number, height: number, input: FlatScene | FlatFrame): boolean {
    const target = screen.beginLook(width, height);
    const turn = screen.nextLook(), sent = target.ok ? this.aside.through(encoder, this.camera.buffer!, this.view.rows, turn,
      () => this.picture.encodeSurfaceHits(this.framed(), { target: { ...target.value, turn }, encoder }, true)) : target;
    if (target.ok && this.looksAside < MOST_MISSES && lostSince(short, this.picture.lookLack).length) {
      this.looksAside++;
      this.picture.layingAside(true);
      return false;
    }
    this.looksAside = 0;
    if (target.ok) target.value.take?.();
    screen.endLook();
    if (sent.ok) return true;
    const faults = ('reading' in input ? input.reading : this.prepared?.reading)?.faults, message = 'message' in sent.error ? sent.error.message : JSON.stringify(sent.error);
    if (!faults) noteFault(message);
    else if (!faults.includes(message)) faults.push(message);
    return true;
  }

  private framed(): FlatFrame {
    const { matter } = this;
    return { ...this.prepared!, views: this.camera.buffer, ...matter && { matterFor: pass => matter.forPass(pass) } };
  }

  private encode(encoder: GPUCommandEncoder, attach: FlatPasses, scene: FlatScene, upTo: number, time?: FlatTime, told?: (draw: Draw) => void) {
    const litShown = !!(this.screenMode && this.screen?.ready);
    const passes = !this.screenMode && !this.markView && this.visible.catalogue ? Math.max(1, this.webMarks.passCount) : 1;
    time?.begin(passes);
    let pass = attach.begin(encoder, 0, passes, time), n = 0;
    this.visible.covered = [];
    this.visible.points = [];
    if (litShown && n < upTo && this.screen!.draw(pass)) {
      n++;
      told?.({ name: rayReading(this.screenMode ?? 'light') ? 'Ray ' + this.screenMode : 'Light', rows: this.screen!.stats.lightTiles });
    }
    if (!this.screenMode && !this.markView && this.picture.readings.length) {
      this.picture.draw({ ...this.framed(), pass, bindMatter: this.matter?.forPass(pass) }, upTo, host => {
        n++;
        told?.({ name: host.name, rows: host.drawnRows });
      });
    }
    for (let i = 0; i < kinds.length; i++) {
      if (this.screenMode || this.markView) break;
      if (!litShown && this.visible.catalogue && kinds[i]![0] === 'Marks') for (let p = 0; p < this.webMarks.passCount && n < upTo; p++) {
        if (p) {
          pass.end();
          pass = attach.begin(encoder, p, passes, time);
        }
        const rows = this.webMarks.draw(pass, this.pipes[i]!, this.camera.buffer!, p);
        if (rows) { this.stats.markRows += rows; this.stats.markPasses = Math.max(this.stats.markPasses, p + 1); }
        n++;
        told?.({ name: 'Catalogue marks ' + p, rows });
      }
      if (n >= upTo) continue;
      const rows = this.visible.uncovered(i, scene.groups[i]!.count, (count, first) => {
        pass.setPipeline(this.pipes[i]!);
        pass.setBindGroup(0, this.groups[i]!.group!);
        if (kinds[i]![1] === 'triangle-strip') {
          if (first) pass.draw(4, count, 0, first);
          else pass.draw(4, count);
        } else if (first) pass.draw(count, 1, first);
        else pass.draw(count);
      });
      if (rows) { this.stats.markRows += rows; this.stats.markPasses = Math.max(this.stats.markPasses, passes); n++; told?.({ name: kinds[i]![0], rows }); }
    }
    pass.end();
  }

  private encodeMarks(encoder: GPUCommandEncoder, colour: GPUTextureView, width: number, height: number, replay?: Draw[]) {
    if (!this.marks || !this.frameMarks?.length || !this.camera.buffer || this.screenMode && !this.screen?.ready) return;
    const encoded = this.marks.encode(encoder, colour, this.camera.buffer, this.groups.map(group => group.buffer),
      this.webMarks, this.frameMarks, width, height, this.occluders);
    if (!encoded.ok) {
      const faults = this.prepared?.reading?.faults;
      if (!faults) noteFault(encoded.error.message);
      else if (!faults.includes(encoded.error.message)) faults.push(encoded.error.message);
      return;
    }
    if (replay) replay.push(...encoded.value.draws);
    else { this.stats.markRows += encoded.value.rows; this.stats.markPasses += encoded.value.draws.length; }
  }

  replay(scene: FlatScene, colour: GPUTextureView, depth: GPUTextureView, upTo = Infinity) {
    const attach = new FlatPasses(false, true);
    attach.colourView = colour;
    attach.depthView = depth;
    const encoder = this.device.createCommandEncoder(), draws: Draw[] = [];
    this.encode(encoder, attach, scene, upTo, undefined, draw => draws.push(draw));
    const all = this.picture.readings.filter(row => row.drawn).length + (this.visible.catalogue ? this.webMarks.passCount : 0)
      + scene.groups.filter((rows, i) => this.visible.uncovered(i, rows.count, () => undefined) > 0).length;
    if (upTo >= all) this.encodeMarks(encoder, colour, this.canvas.width, this.canvas.height, draws);
    if (upTo >= all && this.seen) this.look?.encode(encoder, colour, scene, this.canvas.width, this.canvas.height, this.seen.camera, this.seen.frames, false);
    this.device.queue.submit([encoder.finish()]);
    return draws;
  }

  get rows() { return { camera: this.camera.buffer, buffers: this.groups.map(group => group.buffer), web: this.webMarks }; }

  *held() {
    yield { name: 'Flat view', binding: 0, rows: this.view.rows, bytes: this.camera.table?.bytes ?? 0 };
    for (let i = 0; i < kinds.length; i++) yield { name: kinds[i]![0], binding: kinds[i]![3], bytes: this.groups[i]!.buffer?.size ?? 0 };
  }

  destroy() {
    this.destroyed = true;
    this.marks?.destroy();
    this.screen?.destroy();
    this.skyQueue?.destroy();
    this.aside.destroy();
    this.instrument?.destroy();
    this.screen = undefined;
    this.picture.destroy();
    this.matter?.destroy();
    this.prepared = undefined;
    this.look = undefined;
    this.webMarks.destroy();
    this.targets?.destroy();
    this.context.unconfigure();
    this.depth?.destroy();
    this.time?.destroy();
    this.camera.table?.destroy();
    for (const group of this.groups) group.table?.destroy();
  }
}
