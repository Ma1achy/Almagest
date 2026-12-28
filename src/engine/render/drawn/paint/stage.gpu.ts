import { drawings } from './resources';
import { spawn, noteFault } from '../../../../core/workers/spawn';
import { type CameraState } from '../../camera/flight/state';
import type { ProceduralGalaxyParams } from '../../../../makers/cosmos/galaxy/types';
import type { DrawnScene } from '../placement/anchors';
import { standAt } from '../draw';
import { dryFor } from '../marks/dry';
import { Hand } from '../placement/grow';
import { KeyPart, Softener } from '../key/pass.gpu';
import { BALL_FLOATS } from '../../../simulate/worlds/ball-rows';
import { makeMarks } from './pipelines.gpu';
import { uploadArt, uploadStrokes, type Art } from './textures.gpu';
import { PageLayers, pageBuffer } from '../page/layers.gpu';
import { halves, svgJob } from '../page/readback.gpu';
import { GROUPS, penRows, stampRows, type Rows, type Stamp } from '../lines/galaxy/placed';
import { allRibbons, armLine, hatchRows, limbsOf, linesOf, PAGE, ribbonRows, type Limbs } from '../marks/ribbon';
import { PencilPart } from './pencil.gpu';
import { nearBalls } from '../marks/paths';
import { ThingsPart } from '../marks/things.gpu';
import { WashPart, lattice } from './wash.gpu';
import { OilPart } from './oil.gpu';
import { oilRecords, skyRecords } from '../marks/coats';
import type { AnchorRequest } from '../page/anchors.worker';
import type { SvgJob } from '../page/export';
import { type DrawnSettings, DRAWN, NEAR, FLOATS, drawnUniform, lineRows, sideRows, blotRows, halfToFloat } from '../records';

type Laid = Exclude<Stamp['sheet'], 'sparks' | 'pieces'>;
const sheetOf = (s: DrawnSettings) => s.mode === 'graphite' ? 'pencil' as const : s.only ?? 'both';

export class DrawnStage {
  private readonly uniform: GPUBuffer;
  private readonly pages: PageLayers;
  private marks?: ReturnType<typeof makeMarks>;
  private format?: GPUTextureFormat;
  private making = false;
  private readonly linear: GPUSampler;
  private seen?: GPUTexture;
  private ink?: GPUTexture;
  private cells: GPUBuffer[] = [];
  private anchors?: GPUBuffer;
  private lines?: GPUBuffer;
  private blots?: GPUBuffer;
  private art?: Art;
  private groups?: {
    cells: GPUBindGroup[];
    dot: GPUBindGroup;
    line: GPUBindGroup;
    first?: { ribbon: GPUBindGroup; hatch: GPUBindGroup; pen: GPUBindGroup; stamp: Record<Laid, GPUBindGroup> };
    page: GPUBindGroup };
  private oil?: OilPart;
  private wash?: WashPart;
  private pencil?: PencilPart;
  private things?: ThingsPart;
  private lattice?: GPUTexture;
  private softener?: Softener;
  private keyed?: KeyPart;
  private fetching = false;
  private noStrokes = false;
  private laid?: GPUBuffer;
  private laidCount = 0;
  private limbs?: Limbs;
  private params?: ProceduralGalaxyParams;
  private last?: DrawnSettings;
  private armRows = 0;
  private heartRows = 0;
  private pens?: { buffer: GPUBuffer; from: number[] };
  private stamps?: Record<Laid, { buffer: GPUBuffer; from: number[] }>;
  private hatch?: GPUBuffer;
  private hatchCount = 0;
  private heart = 0;
  private bands?: GPUBuffer;
  private bandCount = 0;
  private bandGroup?: GPUBindGroup;
  private scene?: DrawnScene;
  private worker?: Worker;
  private key = '';
  private asked = '';
  private count = 0;
  private segments = 0;
  private rows = 0;
  private gone = false;
  private failed = false;

  constructor(private readonly device: GPUDevice, private readonly base: string) {
    this.uniform = device.createBuffer({ label: 'drawn', size: 4 * FLOATS, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
    this.linear = device.createSampler({ minFilter: 'linear', magFilter: 'linear', mipmapFilter: 'linear' });
    this.pages = new PageLayers(device, this.uniform, this.linear, base, () => this.art!, () => this.marks);
    this.load().catch(e => { this.failed = true; noteFault('The drawings could not be loaded', String(e)); });
  }

  ready(s: DrawnSettings, format: GPUTextureFormat): boolean {
    const d = this.device, art = this.art, scene = this.scene; this.making = false; if (!art || !scene || this.failed) return false;
    if (this.format !== format) {
      this.format = format;
      this.pages.dropSky();
      this.pages.dropPage();
      this.pages.dropBead();
      this.oil?.destroy();
      this.wash?.destroy();
      this.pencil?.destroy();
      this.oil = this.wash = this.pencil = this.marks = undefined;
      this.groups = undefined;
    }
    const soft = this.softener ??= new Softener(d),
      need: { readonly ready: boolean; readonly failed?: unknown }[] = [soft.pipes, (this.keyed ??= new KeyPart(d, soft)).pipes],
      small = () => need.push((this.things ??= new ThingsPart(d, this.uniform)).pipes);
    if (s.mode === 'oil') {
      if (!this.oil) {
        this.oil = new OilPart(d, this.uniform, format);
        this.oil.take(scene.oil ?? oilRecords(scene.anchors));
      }
      need.push(this.oil.pipes);
      small();
    }
    else if (s.mode === 'watercolour') need.push((this.wash ??= new WashPart(d, this.uniform, art.paper, this.cube, soft, format)).pipes);
    else if (s.mode === 'graphite' || s.mode === 'wash') {
      if (!this.pencil) { this.pencil = new PencilPart(d, this.uniform, art.paper, this.cube, soft, format); this.pencil.take(scene.pencil!); }
      need.push(this.pencil.pipes, this.pencil.sheet(sheetOf(s)));
      small();
    }
    else need.push(this.marks ??= makeMarks(this.device, format));
    const scans = linesOf(s.mode, s.lines) === 'scans' && !art.strokes && !this.noStrokes;
    if (scans && !this.fetching) {
      this.fetching = true;
      this.loadStrokes().catch(e => {
        this.noStrokes = true;
        noteFault('Could not load scanned strokes. The grown lines stay.', String(e));
      });
    }
    const ok = need.every(p => p.ready); this.making = (!ok || scans) && !need.some(p => p.failed !== undefined); return ok;
  }

  private dropPlaced() { this.pens?.buffer.destroy(); if (this.stamps) for (const q of Object.values(this.stamps)) q.buffer.destroy(); }
  private async loadStrokes() {
    const loaded = await drawings(this.base + 'drawn/', ['strokes', 'pieces', 'dots', 'knots', 'cores', 'sparks']);
    if (!loaded.ok) { this.noStrokes = true; noteFault(loaded.error.message); return; }
    if (this.gone) return;
    uploadStrokes(this.device, this.art!, loaded.value.images);
    this.groups = undefined;
  }
  private async load() {
    const loaded = await drawings(this.base + 'drawn/', ['dots', 'stars', 'paper'], ['dots', 'stars', 'strokes', 'penlines', 'cores', 'sketches', 'hand']);
    if (!loaded.ok) { this.failed = true; noteFault(loaded.error.message); return; }
    if (this.gone) return;
    const uploaded = uploadArt(this.device, loaded.value);
    if (!uploaded.ok) { this.failed = true; noteFault(uploaded.error.message); return; }
    this.art = uploaded.value;
    const { hand } = this.art;
    const rows = blotRows(hand, this.art.fill);
    this.rows = hand.dots.length;
    this.blots = pageBuffer(this.device, 'drawn hand', rows);
    this.groups = undefined;
  }

  get waiting() { return !this.gone && !this.failed && (!this.art || this.asked !== this.key || this.making || this.pages.busy); }
  prepare(key: string, params: ProceduralGalaxyParams, s: DrawnSettings, format: GPUTextureFormat): boolean { this.params = params;
  this.want(key, params);
  return this.ready(s, format); }
  private want(key: string, params: ProceduralGalaxyParams) {
    if (key === this.asked || !this.art) return;
    this.asked = key;
    this.worker?.terminate();
    const w: Worker = this.worker = spawn('drawn anchors', () => new Worker(new URL('../page/anchors.worker.ts', import.meta.url), { type: 'module' }), () => { this.failed = true;
    w.terminate(); });
    w.onmessage = ({ data }: MessageEvent<{ key: string; scene: DrawnScene }>) => {
      if (data.key !== this.asked || this.gone) return;
      w.terminate();
      this.worker = undefined;
      this.take(data.key, data.scene);
    };
    w.postMessage({ key, params: structuredClone(params), count: DRAWN.anchors, dots: this.art.count[0], stars: this.art.count[1], sheets: this.art.sheets } satisfies AnchorRequest);
  }
  take(key: string, scene: DrawnScene) {
    const a = scene.anchors,
      f = new Float32Array(new ArrayBuffer(32 * Math.max(1, a.n))),
      u = new Uint32Array(f.buffer);
    for (let i = 0; i < a.n; i++) {
      f.set([a.x[i]!, a.y[i]!, a.z[i]!, a.stands?.[i] ? -1 - standAt(a.id[i]!) : a.rank[i]!], 8 * i);
      u.set([a.id[i]!, (a.heat[i]! & 15) | (a.big[i] ? 16 : 0) | (scene.back?.[i] ? 32 : 0) | scene.face[i]! << 8 | scene.star[i]! << 18], 8 * i + 4);
      if (scene.laid) f.set(scene.laid.subarray(2 * i, 2 * i + 2), 8 * i + 6);
    }
    const l = lineRows(scene, new Hand(this.art!.hand), 160);
    this.anchors?.destroy();
    this.lines?.destroy();
    this.anchors = pageBuffer(this.device, 'drawn anchors', f);
    this.lines = pageBuffer(this.device, 'drawn lines', l);
    this.count = a.n;
    this.scene = scene;
    this.oil?.take(scene.oil ?? oilRecords(scene.anchors));
    if (this.pencil && scene.pencil) this.pencil.take(scene.pencil);
    this.segments = l.length / 24;
    this.heart = scene.strands.reduce((n, s) => n + (s.mass ? 0 : s.at.length / 3 - 1), 0);
    this.heartRows = scene.strands.reduce((n, s) => n + (s.heart ? s.at.length / 3 - 1 : 0), 0);
    this.laid?.destroy();
    this.hatch?.destroy();
    this.pages.dropBead();
    const { strokes, penlines } = this.art!.sheets, r = ribbonRows(scene.first ? allRibbons(scene.first) : [], strokes), t = hatchRows(scene.first ? scene.first.hatches : [], penlines);
    this.laid = pageBuffer(this.device, 'drawn ribbons', r);
    this.laidCount = r.length / 24;
    this.limbs = scene.first && limbsOf(allRibbons(scene.first), strokes, r);
    this.armRows = ribbonRows(scene.first?.ribbons.filter(armLine) ?? [], strokes).length / 24;
    this.dropPlaced();
    const P = scene.first?.placed ?? { pens: [], stamps: [] }, up = (label: string, q: Rows) => ({ buffer: pageBuffer(this.device, label, q.rows), from: q.from });
    this.pens = up('drawn pens', penRows(P));
    this.stamps = {
      dots: up('drawn sketch dots', stampRows(P, 'dots', 64, 32, this.art!.fill)),
      knots: up('drawn sketch blobs', stampRows(P, 'knots', 48, 16)),
      cores: up('drawn cores', stampRows(P, 'cores', 128, 9)) };
    this.hatch = pageBuffer(this.device, 'drawn hatches', t);
    this.hatchCount = t.length / 24;
    const b = sideRows(scene.sides);
    this.bands?.destroy();
    this.bands = pageBuffer(this.device, 'drawn sides', b);
    this.bandCount = b.length / 24;
    this.bandGroup = undefined;
    this.key = key;
    this.groups = undefined;
  }

  picture(w: number, h: number, format: GPUTextureFormat): GPUTextureView {
    if (this.seen?.width !== w || this.seen.height !== h || this.seen.format !== format) {
      this.seen?.destroy();
      this.ink?.destroy();
      const make = (label: string, f: GPUTextureFormat) => this.device.createTexture({
        label,
        size: [w, h],
        format: f,
        usage: GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_SRC });
      this.seen = make('drawn picture', format);
      this.ink = make('drawn ink', 'rgba16float');
      this.groups = undefined;
      this.bandGroup = undefined;
    }
    return this.seen!.createView();
  }

  private forPaint(enc: GPUCommandEncoder, between?: () => void) { const key = this.keyed!.encode(enc, this.seen!); between?.(); return key; }
  private small(enc: GPUCommandEncoder, seen: GPUTexture, unitPx: number) { const t = this.things!; return [t.encode(enc, seen, unitPx), t.count] as const; }
  private get cube() { return this.lattice ??= lattice(this.device); }

  private bind(cells: number, seen: GPUTexture) {
    if (this.groups) return;
    const d = this.device,
      a = this.art!,
      b = (binding: number, buffer: GPUBuffer) => ({ binding, resource: { buffer } }),
      t = (binding: number, x: GPUTexture, dimension?: GPUTextureViewDimension) => ({ binding, resource: x.createView(dimension && { dimension }) });
    for (const c of this.cells) c.destroy();
    this.cells = [0, 1, 2].map(i => d.createBuffer({ label: 'drawn cells ' + i, size: 4 * cells, usage: GPUBufferUsage.STORAGE }));
    const g = (p: GPUComputePipeline | GPURenderPipeline, entries: GPUBindGroupEntry[]) => d.createBindGroup({ layout: p.getBindGroupLayout(0), entries }),
      [want, have, cut] = this.cells as [GPUBuffer, GPUBuffer, GPUBuffer],
      u = b(0, this.uniform),
      pipes = this.marks!.all;
    this.groups = {
      cells: [g(pipes.wanted, [u, t(1, seen), b(3, want), b(4, have)]), g(pipes.offered, [u, b(2, this.anchors!), b(4, have)]), g(pipes.cutoff, [u, b(3, want), b(4, have), b(5, cut)])],
      dot: g(pipes.dot, [u, b(1, this.anchors!), b(2, cut), b(3, this.blots!), t(4, a.dots, '2d-array'), t(5, a.stars, '2d-array'), t(8, seen), { binding: 6, resource: this.linear }]),
      line: g(pipes.line, [u, b(2, cut), b(7, this.lines!)]),
      ...(a.strokes && a.pieces && a.stamps
        && { first: {
          ribbon: g(pipes.ribbon, [u, b(7, this.laid!), t(9, a.strokes, '2d-array'), { binding: 6, resource: this.linear }]),
          hatch: g(pipes.hatch, [u, b(7, this.hatch!)]),
          pen: g(pipes.pen, [u, b(7, this.pens!.buffer)]),
          stamp: Object.fromEntries((['dots', 'knots', 'cores'] as const).map(k => [
            k,
            g(pipes.stamp, [u, b(7, this.stamps![k].buffer), t(10, a.stamps![k]), { binding: 6, resource: this.linear }])
          ])) as Record<Laid, GPUBindGroup> } }),
      page: g(pipes.page, [u, t(1, this.ink!), t(2, a.paper)]) };
  }

  encode(enc: GPUCommandEncoder, target: GPUTextureView, camera: CameraState, s: DrawnSettings, more: { balls?: Float32Array; between?: () => void } = {}): void {
    const d = this.device, art = this.art!, w = this.seen!.width, h = this.seen!.height;
    this.last = s;
    const u = drawnUniform(camera, s, w, h, this.count, this.rows, art.paper.width), n = new Uint32Array(u.buffer, 80, 3), nx = n[0]!, ny = n[1]!;
    d.queue.writeBuffer(this.uniform, 0, u);
    const edges = this.limbs?.seen([u[8]!, u[9]!, u[10]!]); if (edges) d.queue.writeBuffer(this.laid!, edges.at, edges.rows);
    if (s.mode === 'oil') {
      this.oil!.encode(
        enc,
        this.forPaint(enc, more.between),
        target,
        nx,
        ny,
        skyRecords([...u.subarray(0, 3), ...u.subarray(4, 7), ...u.subarray(8, 11)], u[15]!, u[3]!, u[7]!, w, h, u[45]!),
        ...this.small(enc, this.keyed!.out!, u[45]!),
        more.between
      );
      return;
    }
    if (s.mode === 'watercolour') { const seen = this.forPaint(enc, more.between); this.wash!.encode(enc, seen, target, more.between); return; }
    if (s.mode === 'graphite' || s.mode === 'wash') {
      const seen = this.forPaint(enc, more.between), [things, squares] = this.small(enc, seen, u[45]!);
      more.between?.();
      this.pencil!.encode(enc, seen, this.keyed!, things, squares, u, u[47]!, target, sheetOf(s), nearBalls(more.balls, BALL_FLOATS, u, h), more.between);
      return;
    }
    const seen = this.forPaint(enc, more.between); this.bind(nx * ny, seen); const stick = !!dryFor(s.mode) && this.bandCount > 0, pipes = this.marks!.all;
    if (stick) this.bandGroup ??= d.createBindGroup({
      layout: pipes.band.getBindGroupLayout(0),
      entries: [{ binding: 0, resource: { buffer: this.uniform } }, { binding: 7, resource: { buffer: this.bands! } }, { binding: 8, resource: seen.createView() }] });
    const g = this.groups!, c = enc.beginComputePass({ label: 'drawn cells' });
    [pipes.wanted, pipes.offered, pipes.cutoff].forEach((p, i) => {
      c.setPipeline(p);
      c.setBindGroup(0, g.cells[i]!);
      if (i === 1) c.dispatchWorkgroups(Math.ceil(this.count / 64)); else c.dispatchWorkgroups(Math.ceil(nx / 8), Math.ceil(ny / 8));
    });
    c.end();
    const m = enc.beginRenderPass({
      label: 'drawn marks',
      colorAttachments: [{ view: this.ink!.createView(), loadOp: 'clear', storeOp: 'store', clearValue: [0, 0, 0, 0] }] });
    const theirs = !!s.page && linesOf(s.mode, s.lines) === 'scans' && !!this.scene!.first && !more.balls?.length && (s.page.P.lensOn > 0 || u[24]! > NEAR),
      alone = theirs && !!art.strokes && !!art.stamps ? this.pages.pageIn(s.page!, u, w, h) : undefined,
      quiet = !!alone || theirs && this.pages.busy;
    if (!theirs) this.pages.dropPage();
    if (stick && !quiet) { m.setPipeline(pipes.band); m.setBindGroup(0, this.bandGroup!); m.draw(4, this.bandCount); }
    const first = linesOf(s.mode, s.lines) === 'scans' && this.scene!.first ? g.first : undefined,
      scans = !!first,
      cored = scans && this.stamps!.cores.from[1]! > 0,
      from = scans ? this.heart + (cored ? this.heartRows : 0) : 0;
    const put = (p: GPURenderPipeline, group: GPUBindGroup, n: number, at = 0) => { if (n > 0) { m.setPipeline(p); m.setBindGroup(0, group); m.draw(4, n, 0, at); } },
      extra = [s.sketch, s.crossing].flatMap(q => q ? [GROUPS.indexOf(q)] : []),
      placed = (p: GPURenderPipeline, group: GPUBindGroup, from: number[]) => { put(p, group, from[1]!);
      for (const e of extra) put(p, group, from[e + 1]! - from[e]!, from[e]!); },
      skip = s.sketch === 'arms' ? this.armRows : 0;
    if (alone) { put(pipes.stamp, ...alone.stamps[0]!);
    put(pipes.quad, ...alone.quads);
    put(pipes.pen, ...alone.pens);
    for (const q of alone.stamps.slice(1)) put(pipes.stamp, ...q); }
    if (!quiet && first) {
      const sky = s.field && !more.balls?.length ? this.pages.skyIn(this.params!, u, w, h, s.field) : undefined;
      if (sky) { put(pipes.pen, ...sky.pens); put(pipes.stamp, ...sky.knots); put(pipes.stamp, ...sky.dots); }
      placed(pipes.stamp, first.stamp.cores, this.stamps!.cores.from);
      placed(pipes.pen, first.pen, this.pens!.from);
      placed(pipes.stamp, first.stamp.knots, this.stamps!.knots.from);
      placed(pipes.stamp, first.stamp.dots, this.stamps!.dots.from);
      put(pipes.hatch, first.hatch, this.hatchCount);
      put(pipes.ribbon, first.ribbon, this.laidCount - skip, skip);
      const b = this.pages.beaded(this.scene!, u[15]! / u[24]! / (560 * u[45]! / PAGE), !skip);
      put(pipes.bead, b.group, b.count);
    }
    if (!quiet && this.segments > from) { m.setPipeline(pipes.line); m.setBindGroup(0, g.line); m.draw(4, this.segments - from, 0, from); }
    if (!quiet) { m.setPipeline(pipes.dot); m.setBindGroup(0, g.dot); m.draw(4, this.count); }
    m.end();
    more.between?.();
    const p = enc.beginRenderPass({
      label: 'drawn page',
      colorAttachments: [{ view: target, loadOp: 'clear', storeOp: 'store', clearValue: [0, 0, 0, 1] }] });
    p.setPipeline(pipes.page);
    p.setBindGroup(0, g.page);
    p.draw(3);
    p.end();
  }
  async inkPixels(): Promise<Uint8ClampedArray> { const half = await halves(this.device, this.ink!); return Uint8ClampedArray.from(half, v => 255 * halfToFloat(v)); }
  async svgJob(params: ProceduralGalaxyParams, camera: CameraState, settings: DrawnSettings): Promise<SvgJob> {
    const texture = this.keyed!.out!;
    const half = await halves(this.device, texture);
    return svgJob(texture, half, this.art!, this.last, params, camera, settings);
  }
  destroy() {
    this.gone = true;
    this.oil?.destroy();
    this.pencil?.destroy();
    this.things?.destroy();
    this.lattice?.destroy();
    this.wash?.destroy();
    this.keyed?.destroy();
    this.bands?.destroy();
    this.laid?.destroy();
    this.hatch?.destroy();
    this.pages.dropBead();
    this.dropPlaced();
    this.pages.dropSky();
    this.pages.dropPage();
    this.worker?.terminate();
    for (const r of [
      this.uniform,
      this.seen,
      this.ink,
      this.anchors,
      this.lines,
      this.blots,
      this.art?.dots,
      this.art?.stars,
      this.art?.paper,
      this.art?.strokes,
      this.art?.pieces,
      ...Object.values(this.art?.stamps ?? {}),
      ...this.cells
    ]) r?.destroy();
  }
}
