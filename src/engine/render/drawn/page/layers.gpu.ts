import type { DrawnScene } from '../placement/anchors';
import { allRibbons, beadKey, beadRows, beads } from '../marks/ribbon';
import { spawn } from '../../../../core/workers/spawn';
import type { ProceduralGalaxyParams } from '../../../../makers/cosmos/galaxy/types';
import { penRows, stampRows, type Rows } from '../lines/galaxy/placed';
import { FirstSky } from '../lines/galaxy/scene';
import { eyeOf, moved, type Eye } from '../lines/sky/marks';
import { CAM } from '../lines/camera';
import type { PageAsk } from '../lines/page/index';
import { skyChartCamera } from '../lines/page/camera';
import type { PageRows, PageSetup, PageView } from './paint.worker';
import type { Art } from '../paint/textures.gpu';
import type { makeMarks } from '../paint/pipelines.gpu';

interface Hung {
  key: string;
  worker: Worker;
  seen?: string;
  busy: boolean;
  next?: PageView & { key: string };
  made?: { buffers: GPUBuffer[]; pens: [GPUBindGroup, number]; quads: [GPUBindGroup, number]; stamps: [GPUBindGroup, number][] } }

export class PageLayers {
  private bead?: { buffer: GPUBuffer; group: GPUBindGroup; count: number; key: string };
  private sky?: FirstSky;
  private hung?: Hung;
  private behind?: {
    key: string;
    eye: Eye;
    far: boolean;
    from: string;
    buffers: GPUBuffer[];
    pens: [GPUBindGroup, number];
    dots: [GPUBindGroup, number];
    knots: [GPUBindGroup, number] };

  constructor(
    private readonly device: GPUDevice,
    private readonly uniform: GPUBuffer,
    private readonly linear: GPUSampler,
    private readonly base: string,
    private readonly art: () => Art,
    private readonly marks: () => ReturnType<typeof makeMarks> | undefined,
  ) {}

  get busy() { return !!this.hung?.busy; }

  beaded(scene: DrawnScene, unitOnPage: number, arms: boolean) {
    const { strokes } = this.art().sheets,
      list = allRibbons(scene.first!, arms),
      key = arms + beadKey(list, strokes, unitOnPage);
    if (this.bead?.key === key) return this.bead;
    const rows = beadRows(beads(list, strokes, unitOnPage)), buffer = pageBuffer(this.device, 'drawn beads', rows), p = this.marks()!.all.bead;
    this.bead?.buffer.destroy();
    return this.bead = {
      key,
      buffer,
      count: rows.length / 24,
      group: this.device.createBindGroup({
        layout: p.getBindGroupLayout(0),
        entries: [
          { binding: 0, resource: { buffer: this.uniform } },
          { binding: 6, resource: this.linear },
          { binding: 7, resource: { buffer } },
          { binding: 10, resource: this.art().pieces!.createView() }
        ] }) };
  }

  dropBead() {
    this.bead?.buffer.destroy();
    this.bead = undefined;
  }

  skyIn(p: ProceduralGalaxyParams, u: Float32Array, w: number, h: number, field: number) {
    const a = this.art();
    if (this.sky?.key !== FirstSky.keyOf(p, field)) this.sky = new FirstSky(p, field, a.sheets, a.fill);
    const key = [this.sky.key, w, h].join(), eye = eyeOf(u.slice(), w, h, u[24]!);
    if (this.behind?.key === key && (u[24]! > CAM && this.behind.far ? moved(eye, this.behind.eye) < .5 : this.behind.from === u.subarray(0, 16).join())) return this.behind;
    const seen = this.sky.view(eye),
      all = this.marks()!.all,
      buffers: GPUBuffer[] = [],
      group = (p: GPURenderPipeline, label: string, q: Rows, sheet?: GPUTexture): [GPUBindGroup, number] => {
        const b = pageBuffer(this.device, label, q.rows);
        buffers.push(b);
        return this.rowGroup(p, b, q.rows.length / 24, sheet);
      };
    this.dropSky();
    return this.behind = {
      key,
      eye,
      far: u[24]! > CAM,
      from: u.subarray(0, 16).join(),
      buffers,
      pens: group(all.pen, 'drawn sky pens', penRows(seen)),
      dots: group(all.stamp, 'drawn sky dots', stampRows(seen, 'dots', 64, 32, a.fill), a.stamps!.dots),
      knots: group(all.stamp, 'drawn sky blobs', stampRows(seen, 'knots', 48, 16), a.stamps!.knots) };
  }
  pageIn(ask: PageAsk, u: Float32Array, w: number, h: number) {
    const a = this.art(),
      time = ask.P.mTime,
      key = JSON.stringify({ ...ask, P: { ...ask.P, mTime: 0 } }),
      far = u[24]!,
      { cam, spare } = skyChartCamera(u, w, h, far),
      seen = [cam.incl.toFixed(1), cam.az.toFixed(1), cam.pa.toFixed(1), Math.round(50 * Math.log(cam.zoom)), time.toFixed(3), ...spare.map(Math.round)].join(),
      view = { cam, spare, far, time };
    const go = (layer: Hung, setup?: PageSetup) => {
      layer.busy = true;
      const { key: at, ...request } = layer.next!;
      layer.worker.postMessage({ setup, ...request });
      layer.seen = at;
      layer.next = undefined;
    };
    if (this.hung?.key !== key) {
      this.dropPage();
      const layer: Hung = this.hung = {
        key,
        busy: true,
        next: { key: seen, ...view },
        worker: spawn('drawn page', () => new Worker(new URL('./paint.worker.ts', import.meta.url), { type: 'module' }), () => {
          layer.busy = false;
          layer.next = undefined;
          layer.worker.terminate();
        }),
      };
      layer.worker.onmessage = ({ data }: MessageEvent<PageRows>) => {
        if (this.hung !== layer) return;
        layer.busy = false;
        for (const buffer of layer.made?.buffers ?? []) buffer.destroy();
        const all = this.marks()?.all, stamps = this.art().stamps, strokes = this.art().strokes;
        if (!all || !stamps || !strokes) {
          layer.made = undefined;
          layer.seen = undefined;
          return;
        }
        const buffers: GPUBuffer[] = [];
        const group = (pipeline: GPURenderPipeline, label: string, rows: Float32Array<ArrayBuffer>, sheet?: GPUTexture, at = 10) => {
          const buffer = pageBuffer(this.device, label, rows);
          buffers.push(buffer);
          return this.rowGroup(pipeline, buffer, rows.length / 24, sheet, at);
        };
        const sheets = { ...stamps, pieces: this.art().pieces! };
        layer.made = {
          buffers,
          pens: group(all.pen, 'drawn page pens', data.pens),
          quads: group(all.quad, 'drawn page strokes', data.quads, strokes, 9),
          stamps: (['cores', 'pieces', 'dots', 'knots', 'sparks'] as const).map(k => group(all.stamp, 'drawn page ' + k, data.stamps[k], sheets[k])),
        };
        if (layer.next) go(layer);
      };
      go(layer, { ask, sheets: a.sheets, fill: a.fill, base: typeof location === 'undefined' ? this.base : new URL(this.base, location.href).href });
    } else if (this.hung.seen !== seen) {
      this.hung.next = { key: seen, ...view };
      if (!this.hung.busy) go(this.hung);
    }
    return this.hung!.made;
  }
  private rowGroup(p: GPURenderPipeline, b: GPUBuffer, n: number, sheet?: GPUTexture, at = 10): [GPUBindGroup, number] {
    return [
      this.device.createBindGroup({
        layout: p.getBindGroupLayout(0),
        entries: [
          { binding: 0, resource: { buffer: this.uniform } },
          { binding: 7, resource: { buffer: b } },
          ...(sheet ? [{ binding: at, resource: sheet.createView(at === 9 ? { dimension: '2d-array' } : {}) }, { binding: 6, resource: this.linear }] : [])
        ] }),
      n
    ];
  }
  dropPage() { this.hung?.worker.terminate(); for (const b of this.hung?.made?.buffers ?? []) b.destroy(); this.hung = undefined; }
  dropSky() { for (const b of this.behind?.buffers ?? []) b.destroy(); this.behind = undefined; }
}

export function pageBuffer(device: GPUDevice, label: string, data: Float32Array<ArrayBuffer>) {
  const b = device.createBuffer({ label, size: Math.max(96, data.byteLength), usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST });
  device.queue.writeBuffer(b, 0, data);
  return b;
}
