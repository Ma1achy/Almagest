import { radiationUmK } from '../../../../../core/physics/light/planck';
import { heard, noteFault } from '../../../../../core/workers/spawn';
import { computePipeline } from '../../../gpu/pipelines.gpu';
import { retire } from '../../../gpu/memory/retired.gpu';
import { seconds } from '../../../../../universe/time/clock';
import type { Bands } from '../../../../../core/physics/light/emission/bands';
import type { LensFrame } from '../../../../simulate/worlds/frame';
import type { PartLayer } from '../../../worlds/trace-part.gpu';
import type { BodyScene } from '../../../../simulate/worlds/scene';
import { HEATS, HEAT_FROM, HEAT_SPAN, planckRows } from '../sky/planck-rows';
import type { SkyReader } from '../sky/reader';
import { SR_PER_ARCSEC2 } from '../../../../simulate/light/lens/units';
import { ARCSEC, clusterRows } from '../../../../simulate/light/lens/mass/cluster';
import { Fall, fallRows, fallStart, hovering, rMinus } from '../../../../simulate/light/lens/observer/fall';
import { ALL, observerRows, warpTable } from '../../../../simulate/light/lens/observer/flight';
import { unit, type Vector3 } from '../../../../simulate/light/lens/path';
import { pathMasses, flipY } from '../../../../simulate/light/lens/path/masses';
import { SpaceMap } from '../sky/space-map';
import { secondsOf, type Bent } from '../../../../simulate/light/lens/scene';
import { type Kind, BentViewRows, BentLookRows, OWN, SKY, viewCode, bentPart, type SkyStars } from '../view-rows';

const xyz = (v: ArrayLike<number>) => ({ x: v[0]!, y: v[1]!, z: v[2]! }), rgb = (v: ArrayLike<number>) => ({ r: v[0]!, g: v[1]!, b: v[2]! });

type Bound = GPUBuffer | GPUBindingResource;
const ROWS_AT_ONCE = 64;
const HEATED = new Set<Kind>(['path', 'cluster', 'flight', 'space']);
export class BentLayer implements PartLayer {
  readonly part = bentPart;
  sky: SkyReader | null = null; stars: SkyStars | null = null;
  private readonly head: GPUBuffer; private readonly eye: GPUBuffer; private seen: GPUTexture;
  private readonly pipes = new Map<string, GPUComputePipeline | null>(); private making = 0;
  private readonly held = new Map<string, { key: string; buffer: GPUBuffer }>();
  private strips: GPUBuffer[] = []; private shown = ''; private asking = false; private bandsOf = '';
  private job: { key: string; pipe: GPUComputePipeline; bound: Record<number, Bound>; view: Float32Array<ArrayBuffer>; width: number; height: number } | null = null;
  private fall: { key: string; path: Fall } | null = null; private readonly map: SpaceMap;
  constructor(private readonly device: GPUDevice, private readonly ready: () => void) {
    this.head = device.createBuffer({
      label: 'bent space',
      size: 16 * BentLookRows.rows,
      usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
    this.eye = device.createBuffer({ label: 'moving eye', size: 64, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
    this.seen = this.layer(1, 1); this.map = new SpaceMap(() => this.ready());
  }
  static wanted(s: BodyScene) { return !!s.bent; }
  wanted(s: BodyScene) { return BentLayer.wanted(s); }
  get waits() { return this.making > 0 || this.map.busy; }
  private layer(w: number, h: number) {
    return this.device.createTexture({ label: 'bent sky', format: 'rgba32uint', size: [w, h], usage: GPUTextureUsage.STORAGE_BINDING | GPUTextureUsage.TEXTURE_BINDING });
  }
  entries(): GPUBindGroupEntry[] { return [{ binding: 28, resource: { buffer: this.head } }, { binding: 21, resource: this.seen.createView() }]; }
  private keep(name: string, key: string, make: () => Float32Array<ArrayBuffer> | Uint32Array<ArrayBuffer>, uniform = false): GPUBuffer {
    const had = this.held.get(name); if (had?.key === key) return had.buffer;
    const data = make(), size = Math.max(16, Math.ceil(data.byteLength / 16) * 16); let buffer = had?.buffer;
    if (!buffer || buffer.size !== size) {
      if (buffer) retire(this.device, buffer);
      buffer = this.device.createBuffer({ label: `bent ${name}`, size, usage: GPUBufferUsage.COPY_DST | (uniform ? GPUBufferUsage.UNIFORM : GPUBufferUsage.STORAGE) });
    }
    this.device.queue.writeBuffer(buffer, 0, data); this.held.set(name, { key, buffer }); return buffer;
  }
  private pipe(kind: Kind): GPUComputePipeline | null {
    const sky = kind === 'cluster' ? '' : this.sky?.code; if (sky === undefined) return null;
    const key = `${kind}|${sky.length}`, had = this.pipes.get(key); if (had !== undefined) return had;
    this.pipes.set(key, null); this.making++; const label = `bent sky, ${kind}`;
    heard(computePipeline(this.device, label, { label, layout: 'auto', compute: { module: this.device.createShaderModule({ label, code: viewCode(kind, sky) }), entryPoint: 'bent_main' } })
      .then(result => {
        if (result.ok) this.pipes.set(key, result.value);
        else noteFault('The sky through bent space cannot be drawn', result.error.message);
      }).finally(() => { this.making--; this.ready(); }), 'The sky through bent space cannot be drawn');
    return null;
  }

  write(f: LensFrame, bands: Bands, scene: BodyScene): boolean {
    const b = scene.bent!,
      q = this.device.queue,
      off = () => { this.job = null;
      q.writeBuffer(this.head, 0, new Float32Array(4 * BentLookRows.rows));
      if (this.asking) { this.asking = false;
      this.sky?.ask('bent', [], 0); }
      return false; };
    this.job = null;
    if (!b) return off();
    const bandKey = JSON.stringify(bands),
      grown = this.seen.width !== f.width || this.seen.height !== f.height;
    if (grown) { retire(this.device, this.seen); this.seen = this.layer(f.width, f.height); this.shown = ''; }
    const sun = f.order.reduce((a, s) => s.albedo === undefined && !s.hole ? Math.max(a, s.temperatureK) : a, 0) || 5800,
      um = [0, 1, 2].map(c => { const l = bands.channels[c]!, all = l.reduce((a, [, w]) => a + w, 0) || 1;
      return l.reduce((a, [x, w]) => a + x * w, 0) / all / (1 + bands.z); });
    const s = b.kind === 'flight' ? { ...ALL, ...b.on } : ALL,
      moving = b.kind === 'flight' ? Float32Array.from(observerRows(flipY(f.view(b.beta)), s, b.left)) : null;
    if (moving) q.writeBuffer(this.eye, 0, moving);
    const hide = b.kind === 'cluster' || b.kind === 'fall' || b.kind === 'space' ? 0xffffffff : b.kind === 'path' ? f.order.reduce(
      (a, x, i) => b.balls.includes(x.id) || b.holes.some(h => h.ball === x.id) ? a | 1 << i : a,
      0
    ) : 0,
      pipe = this.pipe(b.kind),
      have = pipe && (b.kind === 'cluster' || this.stars) ? this.rays(b, f, scene, bandKey, um) : null;
    const look = new Float32Array(4 * BentLookRows.rows);
    BentLookRows.writeSome({ head: { on: Number(!!have), hide: hide >>> 0, moves: Number(b.kind === 'flight'), kelvin: sun }, exponent: rgb(um.map(u => radiationUmK / (u * sun))) }, look);
    if (moving) look.set(moving, BentLookRows.float('axis'));
    q.writeBuffer(this.head, 0, look);
    if (!pipe || !have) { if (this.asking && b.kind === 'cluster') { this.asking = false; this.sky?.ask('bent', [], 0); } return grown; }
    if (bandKey !== this.bandsOf) { this.bandsOf = bandKey; this.keep('heats', bandKey, () => planckRows(bands)); }
    const skyful = b.kind !== 'cluster', bound: Record<number, Bound> = { 1: this.seen.createView(), ...have.bound }, stars = this.stars!;
    if (HEATED.has(b.kind)) bound[2] = this.held.get('heats')!.buffer;
    if (skyful) {
      Object.assign(bound, { 3: this.keep('slide', stars.key, () => stars.slide().rows), ...Object.fromEntries(this.sky!.bindings().map((r, i) => [SKY + i, r])) });
      const sky = this.held.get('cells')?.key === stars.key ? null : stars.stars();
      bound[4] = this.keep('cells', stars.key, () => sky!.cells);
      bound[5] = this.keep('stars', stars.key, () => sky!.stars);
    }
    // source: ESTIMATE, brightness 1 = 10 nMgy/arcsec^2 (20 mag)
    const heats = planckRowAt(bands, 5800), white = heats.map(v => 10 / SR_PER_ARCSEC2 * v / heats[1]!), scale = have.scene ?? viewToScene(f, scene);
    const view = BentViewRows.patch({ right: { ...xyz(have.right), width: f.width }, up: { ...xyz(have.up),
      height: f.height }, fwd: { ...xyz(have.fwd), pixel: 1 / f.focal }, x: { ...xyz(scale[0]!), colour: s.colour }, y: { ...xyz(scale[1]!), beaming: s.beaming }, z: { ...xyz(scale[2]!), first: 0 },
      eye: { ...xyz(have.eye), g: have.g }, white: { ...rgb(white), side: 2 } }).data;
    if (skyful) this.askFor(have.ways, f);
    const now = `${b.kind} ${view.join()} ${have.key} ${bandKey} ${skyful ? `${stars.key} ${this.sky!.stamp()}` : ''}`;
    if (now !== this.shown) this.job = { key: now, pipe, bound, view, width: f.width, height: f.height };
    return grown;
  }
  private askFor(ways: ((x: number, y: number) => readonly number[] | null) | undefined, f: LensFrame): void {
    const out: Vector3[] = [], near: number[] = [];
    for (let j = 0; j <= 9; j++) {
      let was: readonly number[] | null = null;
      for (let i = 0; i <= 16; i++) {
        const w = ways?.((i / 16 - .5) * f.width, (.5 - j / 9) * f.height) ?? null;
        if (w) { out.push([w[0]!, w[1]!, w[2]!]); if (was) near.push(Math.hypot(w[0]! - was[0]!, w[1]! - was[1]!, w[2]! - was[2]!) / (f.width / 16)); }
        was = w;
      }
    }
    near.sort((a, b) => a - b); this.sky!.ask('bent', out, near.length ? near[near.length >> 2]! : 1 / f.focal); this.asking = true;
  }

  private rays(b: Bent, f: LensFrame, scene: BodyScene, bandKey: string, um: number[]): {
    right: Vector3;
    up: Vector3;
    fwd: Vector3;
    eye: Vector3;
    g: number;
    bound: Record<number, Bound>;
    key: string;
    scene?: Vector3[];
    ways?: (x: number, y: number) => readonly number[] | null } | null {
    const plain = { right: [1, 0, 0] as Vector3, up: [0, 1, 0] as Vector3, fwd: [0, 0, -1] as Vector3, eye: [0, 0, 0] as Vector3, g: 1 },
      to = viewToScene(f, scene),
      out = (v: readonly number[]) => [0, 1, 2].map(k => v[0]! * to[0]![k]! + v[1]! * to[1]![k]! + v[2]! * to[2]![k]!),
      ray = (x: number, y: number) => { const l = Math.hypot(x, y, f.focal); return [x / l, y / l, -f.focal / l]; };
    switch (b.kind) {
      case 'path': {
        const masses = pathMasses(b,f);
        if (!masses) return null;
        const {at, radiusKm:rg, holes:L} = masses;
        const mass = L.flatMap(h => [...h.at, b.off ? 0 : h.m, ...h.spin ?? [0, 0, 0], h.sphere, ...h.group?.centre ?? [0, 0, 0], h.group?.radius ?? 0, h.near, h.group ? 1 : 0, 1, 0]);
        const balls = b.balls.flatMap(id => { const p = at(id); return p ? [[...p.km.map(x => x / rg), p.s.radiusM / 1e3 / rg, p.s.temperatureK, 3, 0, .62]] : []; }),
          S = b.off ? 0 : L.reduce((a, h) => a + h.m / (2 * Math.hypot(...h.at)), 0),
          key = JSON.stringify([mass, balls]);
        if (S >= 1) return null;
        return {
          ...plain,
          g: (1 + S) / (1 - S),
          key,
          ways: (x, y) => out(ray(x, y)),
          bound: {
            [OWN]: this.keep('masses', key, () => Float32Array.from(mass)),
            [OWN + 1]: this.keep('balls', key, () => Float32Array.from(balls.length ? balls.flat() : new Array<number>(8).fill(0))),
            [OWN + 2]: this.keep('count', key, () => Uint32Array.of(b.off ? 0 : L.length, balls.length, 0, 0), true) } };
      }
      case 'cluster': {
        const key = `${b.id} ${b.mass}`;
        let made: ReturnType<typeof clusterRows> | undefined;
        const rows = () => made ??= clusterRows(b.id, b.mass), mid = f.order[0] ? flipY(f.eyeKm[0]!) : [0, 0, -1], near = 1 / Math.max(-mid[2]!, 1e-9);
        return {
          ...plain,
          eye: [-mid[0]! * near / ARCSEC, -mid[1]! * near / ARCSEC, 0],
          key,
          bound: {
            [OWN]: this.keep('cluster masses', key, () => rows().mass),
            [OWN + 1]: this.keep('cluster terms', key, () => rows().term),
            [OWN + 2]: this.keep('cluster lights', key, () => rows().light),
            [OWN + 3]: this.keep('cluster', key, () => rows().head, true) } };
      }
      case 'flight': {
        const st = new Float32Array(24), t = b.station; st.set([...um, 0], 20);
        if (t) {
          const X = unit(b.beta),
            Y = unit(cross(X, [0, 0, 1])),
            Z = cross(Y, X),
            on = (v: Vector3) => { const s = fromView(f, v); return [X, Y, Z].map(a => a[0] * s[0] + a[1] * s[1] + a[2] * s[2]); };
          st.set([...t.eye, 3e-7, ...on([1, 0, 0]), 1, ...on([0, 1, 0]), 0, ...on([0, 0, 1]), 0, ...unit(t.sun), 0]);
        }
        const key = `${JSON.stringify(b)} ${st.join()}`;
        return { ...plain, key, bound: { [OWN]: this.eye, [OWN + 1]: this.keep('station', key, () => st, true) }, ways: (x, y) => out(ray(x, y)) };
      }
      case 'warp': {
        const axis = flipY(f.view(b.way)), l = Math.hypot(...axis);
        return {
          ...plain,
          key: `${b.speed}`,
          ways: (x, y) => out(ray(x, y)),
          bound: {
            [OWN]: this.keep('bubble', `${b.speed}`, () => warpTable(b.speed)),
            [OWN + 1]: this.keep('bubble way', axis.join(), () => Float32Array.of(axis[0] / l, axis[1] / l, axis[2] / l, -1), true) } };
      }
      case 'fall': {
        const key = `${b.spin} ${b.above}`;
        if (this.fall?.key !== key) this.fall = { key, path: new Fall(fallStart(60, b.above * Math.PI / 180, b.spin), b.spin, b.spin ? rMinus(b.spin) + .0025 : .016) };
        const p = this.fall.path,
          last = p.t[p.t.length - 1]!,
          t = Math.min(p.timeOf(b.r) + (b.at ? seconds(scene.time - BigInt(b.at)) / secondsOf(b.suns) : 0), last),
          state = p.at(t),
          rows = fallRows(b.still ? hovering(state, b.spin) : state, b.spin, 28);
        const on = (v: Vector3): Vector3 => { const s = fromView(f, v); return [s[0], -s[2], -s[1]]; };
        return {
          right: on([1, 0, 0]),
          up: on([0, 1, 0]),
          fwd: on([0, 0, -1]),
          eye: [0, 0, 0],
          g: 1,
          key: rows.join(),
          scene: [[1, 0, 0], [0, -1, 0], [0, 0, 1]].map(v => systemToScene(scene, v as Vector3)),
          ways: (x, y) => out(ray(x, y)),
          bound: { [OWN]: this.keep('fall', rows.join(), () => Float32Array.from(rows), true) } };
      }
      case 'space': {
        const on = (v: Vector3): Vector3 => { const s = fromView(f, v); return [s[0], -s[2], -s[1]]; },
          net = this.map.at(b, { right: on([1, 0, 0]), up: on([0, 1, 0]), fwd: on([0, 0, -1]), width: f.width, height: f.height, pixel: 1 / f.focal });
        if (!net) return null;
        return {
          ...plain,
          key: `${net.key} ${bandKey}`,
          scene: [[1, 0, 0], [0, -1, 0], [0, 0, 1]].map(v => systemToScene(scene, v as Vector3)),
          ways: (x, y) => out(ray(x, y)),
          bound: { [OWN]: this.keep('space', net.key, () => net.rays), [OWN + 1]: this.keep('space net', net.key, () => Uint32Array.of(net.width, net.height, net.step, 0), true) } };
      }
    }
  }
  encode(enc: GPUCommandEncoder, between?: () => void): void {
    const j = this.job; if (!j) return;
    const d = this.device; this.job = null; this.shown = j.key;
    for (let y = 0, k = 0; y < j.height; y += ROWS_AT_ONCE, k++) {
      const strip = this.strips[k] ??= d.createBuffer({ label: 'bent strip', size: j.view.byteLength, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST }),
        v = j.view.slice();
      v[BentViewRows.float('z', 'first')] = y;
      d.queue.writeBuffer(strip, 0, v);
      const c = enc.beginComputePass({ label: 'bent sky' });
      c.setPipeline(j.pipe);
      c.setBindGroup(
        0,
        d.createBindGroup({
          layout: j.pipe.getBindGroupLayout(0),
          entries: Object.entries({ ...j.bound, 0: strip }).map(([b, r]) => ({ binding: Number(b), resource: r instanceof GPUBuffer ? { buffer: r } : r })) })
      );
      c.dispatchWorkgroups(Math.ceil(j.width / 8), Math.ceil(Math.min(ROWS_AT_ONCE, j.height - y) / 4)); c.end(); between?.();
    }
  }
  destroy(): void { this.map.destroy();
  this.seen.destroy();
  for (const b of [this.head, this.eye, ...this.strips, ...[...this.held.values()].map(h => h.buffer)]) b.destroy(); }
}
const cross = (a: Vector3, b: Vector3): Vector3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
function fromView(f: LensFrame, v: Vector3): Vector3 {
  const X = flipY(f.view([1, 0, 0])), Y = flipY(f.view([0, 1, 0])), Z = flipY(f.view([0, 0, 1])), dot = (a: Vector3) => a[0] * v[0] + a[1] * v[1] + a[2] * v[2], l = Math.hypot(...X) || 1;
  return [dot(X) / l, dot(Y) / l, dot(Z) / l];
}
function systemToScene(scene: BodyScene, v: Vector3): Vector3 {
  const r = scene.frame.rotation;
  if (!r) return v;
  return [0, 1, 2].map(k => r[k]! * v[0] + r[3 + k]! * v[1] + r[6 + k]! * v[2]) as Vector3;
}
function viewToScene(f: LensFrame, scene: BodyScene): Vector3[] { return ([[1, 0, 0], [0, 1, 0], [0, 0, 1]] as Vector3[]).map(v => systemToScene(scene, fromView(f, v))); }
function planckRowAt(bands: Bands, T: number): number[] {
  const rows = planckRows(bands), x = Math.log(T / HEAT_FROM) / Math.log(HEAT_SPAN) * (HEATS - 1), i = Math.floor(x);
  return [0, 1, 2].map(c => Math.exp(rows[4 * i + c]! * (1 - x + i) + rows[4 * i + 4 + c]! * (x - i)));
}
