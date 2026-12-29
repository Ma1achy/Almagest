/**
 * The sky through bent or moving space, as the last part of the body trace: a layer as large as the picture, made by engine/light/lens/shaders/view.wgsl along the one ray of its kind, behind all balls that are drawn straight. What the old
 * studies drew and the engine's still hole with its disc (body/hole/) does not: several holes, holes that spin, a companion star behind a hole, clusters, falling in, fast flight, a warp bubble, invented space-times.
 * Nothing is made before the first scene that has it. When nothing moved, nothing is drawn again.
 */
import { Table } from '../../table';
import { computePipeline } from '../../gpu/pipelines';
import { retire } from '../../gpu/retired';
import { resolveWgslModule } from '../../gpu/wgsl-modules';
import { seconds } from '../../../universe/clock';
import viewWgsl from './shaders/view.wgsl?raw';
import lookWgsl from './shaders/look.wgsl?raw';
import noiseWgsl from './shaders/noise.wgsl?raw';
import kerrWgsl from './shaders/kerr.wgsl?raw';
import pathWgsl from './shaders/path.wgsl?raw';
import clusterWgsl from './shaders/cluster.wgsl?raw';
import observerWgsl from './shaders/observer.wgsl?raw';
import roundWgsl from './shaders/round.wgsl?raw';
import stationWgsl from './shaders/station.wgsl?raw';
import fallWgsl from './shaders/fall.wgsl?raw';
import type { Bands, BodyFrame } from '../../body/frame';
import type { PartLayer, TracePart } from '../../body/parts';
import type { BodyScene } from '../../body/scene';
import { planckRows, type SkyReader } from '../../../kinds/black-hole/layer';
import { SR_PER_ARCSEC2 } from './units';
import { ARCSEC, clusterRows } from './cluster';
import { Fall, fallRows, fallStart, hovering, rMinus } from './fall';
import { ALL, observerRows, warpTable } from './flight';
import { pathGroup, pathHole, unit, type V3 } from './path';
import { SpaceMap } from './space-map';
import type { StarSky } from './points';
import type { Slide } from './slide';
import { SUN_KM, secondsOf, type Bent } from './scene';

type Kind = Bent['kind'];
/** Struct BentView. */
export const BentViewRows = new Table('BENT_VIEW', { right: ['x', 'y', 'z', 'width'], up: ['x', 'y', 'z', 'height'], fwd: ['x', 'y', 'z', 'pixel'], x: ['x', 'y', 'z', 'colour'], y: ['x', 'y', 'z', 'beaming'], z: ['x', 'y', 'z', 'first'], eye: ['x', 'y', 'z', 'g'], white: ['r', 'g', 'b', 'side'] } as const);
/** Struct BentLook; from `axis` on, struct Observer. */
export const BentLookRows = new Table('BENT_LOOK', { head: ['on', 'hide:u32', 'moves', 'kelvin'], um: ['r', 'g', 'b'], axis: ['x', 'y', 'z', 'w'], boost: ['x', 'y', 'z', 'w'], shown: ['x', 'y', 'z', 'w'], own: ['x', 'y', 'z', 'w'] } as const);
const xyz = (v: ArrayLike<number>) => ({ x: v[0]!, y: v[1]!, z: v[2]! }), rgb = (v: ArrayLike<number>) => ({ r: v[0]!, g: v[1]!, b: v[2]! });
/** First binding of what a kind of ray reads, and that of the far sky (SkyReader). */
const OWN = 6, SKY = 14;
const bind = (n: number, what: string) => `@group(0) @binding(${OWN + n}) var${what};`;
/** The ray of each kind. */
const RAYS: Record<Kind, string> = {
  path: `// #import ./path.wgsl
// #import ./noise.wgsl
${bind(0, '<storage, read> path_mass: array<PathMass>')}
${bind(1, '<storage, read> path_ball: array<PathBall>')}
${bind(2, '<uniform> path_count: vec4u')}
fn bent_ray(p: vec2f, d: vec3f) -> BentRay {
  let e = path_end(view.eye.xyz, d);
  if (e.state == PATH_DARK) { return BentRay(d, 0.0, vec3f(0.0), BENT_DARK); }
  if (e.state == PATH_SKY) { return BentRay(e.d, view.eye.w, vec3f(0.0), BENT_SKY); }
  // a star behind the hole: darker toward its edge, with broad patches (shade of the study's scene.py)
  let b = path_ball[e.ball]; let n = (e.hit - b.at) / b.radius; let mu = max(-dot(n, e.d), 0.0);
  return BentRay(e.d, 1.0, heat(b.glow.x * view.eye.w) * (1.0 - b.limb * (1.0 - mu)) * (1.0 + 0.30 * old_fbm(n * 3.0, 3.0, 0.0, i32(b.glow.y), 5)), BENT_OWN);
}`,
  cluster: `// #import ./cluster.wgsl
${bind(0, '<storage, read> cluster_mass: array<ClusterMass>')}
${bind(1, '<storage, read> cluster_term: array<vec2f>')}
${bind(2, '<storage, read> cluster_light: array<ClusterLight>')}
${bind(3, '<uniform> cluster: ClusterHead')}
fn bent_ray(p: vec2f, d: vec3f) -> BentRay { return BentRay(d, 1.0, cluster_seen(p * ${(1 / ARCSEC).toFixed(4)} + view.eye.xy) * view.white.xyz, BENT_OWN); }`,
  flight: `// #import ./observer.wgsl
// #import ./station.wgsl
${bind(0, '<uniform> bent_eye: Observer')}
${bind(1, '<uniform> bent_station: Station')}
fn bent_ray(p: vec2f, d: vec3f) -> BentRay {
  let s = boost_view(d, bent_eye); let g = select(own_g(s.dir, bent_eye), s.g, bent_eye.on.x == 1.0);
  if (bent_station.right.w > 0.5) {
    let S = bent_station; let w = s.dir.x * S.right.xyz + s.dir.y * S.up.xyz + s.dir.z * S.back.xyz; let gc = pow(g, view.x.w); let l = station_light(S, S.eye, w, view.fwd.w * 0.6, gc);
    if (l.w > 0.5) { return BentRay(s.dir, g, l.xyz * pow(g, 4.0 * view.y.w) / gc, BENT_OWN); }
  }
  return BentRay(s.dir, g, vec3f(0.0), BENT_SKY);
}`,
  warp: `// #import ./round.wgsl
${bind(0, '<storage, read> round_tab: array<vec2f>')}
${bind(1, '<uniform> round_map: Round')}
fn bent_ray(p: vec2f, d: vec3f) -> BentRay { let s = round_view(d, round_map); if (s.w <= 0.0) { return BentRay(d, 0.0, vec3f(0.0), BENT_DARK); } return BentRay(s.xyz, s.w, vec3f(0.0), BENT_SKY); }`,
  fall: `// #import ./fall.wgsl
${bind(0, '<uniform> bent_hole: Hole')}
fn bent_ray(p: vec2f, d: vec3f) -> BentRay { let s = hole_view(d, bent_hole); if (s.w <= 0.0) { return BentRay(d, 0.0, vec3f(0.0), BENT_DARK); } return BentRay(s.xyz, 1.0 / s.w, vec3f(0.0), BENT_SKY); }`,
  // Traced by the core, a ray a pixel, in workers: (way, frequency ratio) and (state, heat of the disc met first, its share at its rim). Coarser places of the net are shown until the finer come.
  space: `struct SpaceNet { width: u32, height: u32, step: u32, pad: u32 }
${bind(0, '<storage, read> space_ray: array<vec4f>')}
${bind(1, '<uniform> space_net: SpaceNet')}
fn bent_ray(p: vec2f, d: vec3f) -> BentRay {
  let at = vec2u(clamp(vec2f(p.x / view.fwd.w + 0.5 * view.right.w, 0.5 * view.up.w - p.y / view.fwd.w), vec2f(0.0), vec2f(view.right.w, view.up.w) - 0.5)) / space_net.step; let i = 2u * (min(at.y, space_net.height - 1u) * space_net.width + min(at.x, space_net.width - 1u));
  let a = space_ray[i]; let b = space_ray[i + 1u];
  if (b.y > 0.0) { return BentRay(d, 1.0, glow(b.y, 1.0) * b.z * view.white.xyz, BENT_OWN); }
  if (b.x == 0.0 || b.x == 2.0) { return BentRay(select(a.xyz, vec3f(-a.x, a.y, -a.z), b.x == 2.0), a.w, vec3f(0.0), BENT_SKY); }   // another sky, beyond a wormhole: this one, turned half round
  return BentRay(d, 0.0, vec3f(0.0), BENT_DARK);
}`,
};
const files = { 'engine/light/lens/shaders/noise.wgsl': noiseWgsl, 'engine/light/lens/shaders/kerr.wgsl': kerrWgsl, 'engine/light/lens/shaders/path.wgsl': pathWgsl, 'engine/light/lens/shaders/cluster.wgsl': clusterWgsl, 'engine/light/lens/shaders/observer.wgsl': observerWgsl, 'engine/light/lens/shaders/round.wgsl': roundWgsl, 'engine/light/lens/shaders/station.wgsl': stationWgsl, 'engine/light/lens/shaders/fall.wgsl': fallWgsl };
/** The layer's shader for one kind; `sky`: the text of the far sky with its bindings, for the kinds that read it. */
export const viewCode = (kind: Kind, sky = '') => resolveWgslModule('engine/light/lens/shaders/whole.wgsl', { ...files, 'engine/light/lens/shaders/whole.wgsl': `${kind === 'cluster' ? viewWgsl.replace(/^\s*\/\/ #sky .*\n/gm, '') : viewWgsl.replace(/^(\s*)\/\/ #sky /gm, '$1')}\n${RAYS[kind]}\n${kind === 'cluster' ? '' : sky}` });

export const bentPart: TracePart = { id: 'bent', module: `${observerWgsl}\n${lookWgsl}`, at: {
  way: `bent_g = 1.0;
if (bent.moves > 0.5) {
  let s = boost_view(vec3f(d.x, -d.y, d.z), bent.eye); d = vec3f(s.dir.x, -s.dir.y, s.dir.z); bent_g = select(own_g(s.dir, bent.eye), s.g, bent.eye.on.x == 1.0); pixel *= s.g;
  ahead = d.z < -0.05; if (ahead) { p = d.xy / -d.z; len = length(vec3f(p, -1.0)); }
}`,
  ball: 'if (bent.on > 0.5 && ((bent.hide >> b.id) & 1u) == 1u) { continue; }',
  end: `if (bent.moves > 0.5) { let gc = pow(bent_g, bent.eye.on.y); light *= bent_glow(gc) / (gc * gc * gc) * pow(bent_g, 4.0 * bent.eye.on.z) / gc; }
if (bent.on > 0.5) { light += through * bitcast<vec3f>(textureLoad(hole_seen, id.xy, 0).rgb); through = vec3f(0.0); }`,
} };

type Bound = GPUBuffer | GPUBindingResource;
/** What the renderer gives a layer that reads the sky: every star round the eye, and how light slides. `key`: changes with either. */
export interface SkyStars { key: string; stars: () => StarSky; slide: () => Slide }
const ROWS_AT_ONCE = 64;
/** Kinds whose ray may end on something with a heat: a pipeline with a layout of its own takes no binding that its text does not use. */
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
    this.head = device.createBuffer({ label: 'bent space', size: 16 * BentLookRows.rows, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST }); this.eye = device.createBuffer({ label: 'moving eye', size: 64, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
    this.seen = this.layer(1, 1); this.map = new SpaceMap(() => this.ready());
  }
  static wanted(s: BodyScene) { return !!s.bent; }
  wanted(s: BodyScene) { return BentLayer.wanted(s); }
  get waits() { return this.making > 0 || this.map.busy; }
  private layer(w: number, h: number) { return this.device.createTexture({ label: 'bent sky', format: 'rgba32uint', size: [w, h], usage: GPUTextureUsage.STORAGE_BINDING | GPUTextureUsage.TEXTURE_BINDING }); }
  entries(): GPUBindGroupEntry[] { return [{ binding: 28, resource: { buffer: this.head } }, { binding: 21, resource: this.seen.createView() }]; }
  /** A buffer by name, written when its key changes, made again when its size does. */
  private keep(name: string, key: string, make: () => Float32Array<ArrayBuffer> | Uint32Array<ArrayBuffer>, uniform = false): GPUBuffer {
    const had = this.held.get(name); if (had?.key === key) return had.buffer;
    const data = make(), size = Math.max(16, Math.ceil(data.byteLength / 16) * 16); let buffer = had?.buffer;
    if (!buffer || buffer.size !== size) { if (buffer) retire(this.device, buffer); buffer = this.device.createBuffer({ label: `bent ${name}`, size, usage: GPUBufferUsage.COPY_DST | (uniform ? GPUBufferUsage.UNIFORM : GPUBufferUsage.STORAGE) }); }
    this.device.queue.writeBuffer(buffer, 0, data); this.held.set(name, { key, buffer }); return buffer;
  }
  private pipe(kind: Kind): GPUComputePipeline | null {
    const sky = kind === 'cluster' ? '' : this.sky?.code; if (sky === undefined) return null;
    const key = `${kind}|${sky.length}`, had = this.pipes.get(key); if (had !== undefined) return had;
    this.pipes.set(key, null); this.making++; const label = `bent sky, ${kind}`;
    void computePipeline(this.device, label, { label, layout: 'auto', compute: { module: this.device.createShaderModule({ label, code: viewCode(kind, sky) }), entryPoint: 'bent_main' } })
      .then(p => { this.pipes.set(key, p); }, (e: unknown) => console.error(`The sky through bent space cannot be drawn: ${kind}.`, e)).finally(() => { this.making--; this.ready(); });
    return null;
  }

  write(f: BodyFrame, bands: Bands, scene: BodyScene): boolean {
    const b = scene.bent!, q = this.device.queue, off = () => { this.job = null; q.writeBuffer(this.head, 0, new Float32Array(4 * BentLookRows.rows)); if (this.asking) { this.asking = false; this.sky?.ask('bent', [], 0); } return false; };
    this.job = null;
    if (!b) return off();
    const bandKey = JSON.stringify(bands), grown = this.seen.width !== f.width || this.seen.height !== f.height; if (grown) { retire(this.device, this.seen); this.seen = this.layer(f.width, f.height); this.shown = ''; }
    const sun = f.order.reduce((a, s) => s.albedo === undefined && !s.hole ? Math.max(a, s.temperatureK) : a, 0) || 5800, um = [0, 1, 2].map(c => { const l = bands.channels[c]!, all = l.reduce((a, [, w]) => a + w, 0) || 1; return l.reduce((a, [x, w]) => a + x * w, 0) / all / (1 + bands.z); });
    const s = b.kind === 'flight' ? { ...ALL, ...b.on } : ALL, moving = b.kind === 'flight' ? Float32Array.from(observerRows(up(f.view(b.beta)), s, b.left)) : null; if (moving) q.writeBuffer(this.eye, 0, moving);
    const hide = b.kind === 'cluster' || b.kind === 'fall' || b.kind === 'space' ? 0xffffffff : b.kind === 'path' ? f.order.reduce((a, x, i) => b.balls.includes(x.id) || b.holes.some(h => h.ball === x.id) ? a | 1 << i : a, 0) : 0, pipe = this.pipe(b.kind), have = pipe && (b.kind === 'cluster' || this.stars) ? this.rays(b, f, scene, bandKey, um) : null;
    const look = new Float32Array(4 * BentLookRows.rows); BentLookRows.writeSome({ head: { on: Number(!!have), hide: hide >>> 0, moves: Number(b.kind === 'flight'), kelvin: sun }, um: rgb(um) }, look); if (moving) look.set(moving, BentLookRows.float('axis')); q.writeBuffer(this.head, 0, look);
    if (!pipe || !have) { if (this.asking && b.kind === 'cluster') { this.asking = false; this.sky?.ask('bent', [], 0); } return grown; }
    if (bandKey !== this.bandsOf) { this.bandsOf = bandKey; this.keep('heats', bandKey, () => planckRows(bands)); }
    const skyful = b.kind !== 'cluster', bound: Record<number, Bound> = { 1: this.seen.createView(), ...have.bound }, stars = this.stars!;
    if (HEATED.has(b.kind)) bound[2] = this.held.get('heats')!.buffer;
    if (skyful) { Object.assign(bound, { 3: this.keep('slide', stars.key, () => stars.slide().rows), ...Object.fromEntries(this.sky!.bindings().map((r, i) => [SKY + i, r])) }); const sky = this.held.get('cells')?.key === stars.key ? null : stars.stars(); bound[4] = this.keep('cells', stars.key, () => sky!.cells); bound[5] = this.keep('stars', stars.key, () => sky!.stars); }
    // White of brightness 1: 10 nMgy a square arcsecond in the middle band, 20 mag, for what has no light in the engine's own units: the study's galaxies far off, and discs of invented holes, which in truth would drown any sky.
    const heats = planckRowAt(bands, 5800), white = heats.map(v => 10 / SR_PER_ARCSEC2 * v / heats[1]!), scale = have.scene ?? viewToScene(f, scene);
    const view = BentViewRows.patch({ right: { ...xyz(have.right), width: f.width }, up: { ...xyz(have.up), height: f.height }, fwd: { ...xyz(have.fwd), pixel: 1 / f.focal }, x: { ...xyz(scale[0]!), colour: s.colour }, y: { ...xyz(scale[1]!), beaming: s.beaming }, z: { ...xyz(scale[2]!), first: 0 },
      eye: { ...xyz(have.eye), g: have.g }, white: { ...rgb(white), side: 2 } }).data;
    if (skyful) this.askFor(have.ways, f);
    const now = `${b.kind} ${view.join()} ${have.key} ${bandKey} ${skyful ? `${stars.key} ${this.sky!.stamp()}` : ''}`;
    // Drawn only counts once it has been sent: a picture may be written twice and sent once.
    if (now !== this.shown) this.job = { key: now, pipe, bound, view, width: f.width, height: f.height };
    return grown;
  }
  /** Says which directions the picture will read, by the rays of a coarse net worked out here. */
  private askFor(ways: ((x: number, y: number) => readonly number[] | null) | undefined, f: BodyFrame): void {
    const out: V3[] = [], near: number[] = [];
    for (let j = 0; j <= 9; j++) { let was: readonly number[] | null = null; for (let i = 0; i <= 16; i++) { const w = ways?.((i / 16 - .5) * f.width, (.5 - j / 9) * f.height) ?? null; if (w) { out.push([w[0]!, w[1]!, w[2]!]); if (was) near.push(Math.hypot(w[0]! - was[0]!, w[1]! - was[1]!, w[2]! - was[2]!) / (f.width / 16)); } was = w; } }
    near.sort((a, b) => a - b); this.sky!.ask('bent', out, near.length ? near[near.length >> 2]! : 1 / f.focal); this.asking = true;
  }

  /** What the ray of this kind needs: its axes of the picture, its buffers, and a twin for the coarse net. Null: not yet. */
  private rays(b: Bent, f: BodyFrame, scene: BodyScene, bandKey: string, um: number[]): { right: V3; up: V3; fwd: V3; eye: V3; g: number; bound: Record<number, Bound>; key: string; scene?: V3[]; ways?: (x: number, y: number) => readonly number[] | null } | null {
    const plain = { right: [1, 0, 0] as V3, up: [0, 1, 0] as V3, fwd: [0, 0, -1] as V3, eye: [0, 0, 0] as V3, g: 1 }, to = viewToScene(f, scene), out = (v: readonly number[]) => [0, 1, 2].map(k => v[0]! * to[0]![k]! + v[1]! * to[1]![k]! + v[2]! * to[2]![k]!), ray = (x: number, y: number) => { const l = Math.hypot(x, y, f.focal); return [x / l, y / l, -f.focal / l]; };
    switch (b.kind) {
      case 'path': {
        const at = (id: string) => { const i = f.order.findIndex(s => s.id === id); return i < 0 ? null : { s: f.order[i]!, km: up(f.eyeKm[i]!) }; }, holes = b.holes.flatMap(h => { const p = at(h.ball); return p ? [{ ...h, km: p.km }] : []; }); if (holes.length !== b.holes.length) return null;
        // Lengths in GM/c^2 of all holes together.
        const all = holes.reduce((a, h) => a + h.suns, 0), rg = all * SUN_KM, made = holes.map(h => pathHole(h.km.map(x => x / rg) as V3, h.suns / all, h.spin && up(f.view(h.spin)).map(x => x * Math.hypot(...h.spin!) / (Math.hypot(...f.view(h.spin!)) || 1)) as V3)), L = b.group ? pathGroup(made, b.group, 1) : made;
        const mass = L.flatMap(h => [...h.at, b.off ? 0 : h.m, ...h.spin ?? [0, 0, 0], h.sphere, ...h.group?.centre ?? [0, 0, 0], h.group?.radius ?? 0, h.near, h.group ? 1 : 0, 1, 0]);
        const balls = b.balls.flatMap(id => { const p = at(id); return p ? [[...p.km.map(x => x / rg), p.s.radiusM / 1e3 / rg, p.s.temperatureK, 3, 0, .62]] : []; }), S = b.off ? 0 : L.reduce((a, h) => a + h.m / (2 * Math.hypot(...h.at)), 0), key = JSON.stringify([mass, balls]);
        if (S >= 1) return null;
        return { ...plain, g: (1 + S) / (1 - S), key, ways: (x, y) => out(ray(x, y)), bound: { [OWN]: this.keep('masses', key, () => Float32Array.from(mass)), [OWN + 1]: this.keep('balls', key, () => Float32Array.from(balls.length ? balls.flat() : new Array<number>(8).fill(0))), [OWN + 2]: this.keep('count', key, () => Uint32Array.of(b.off ? 0 : L.length, balls.length, 0, 0), true) } };
      }
      case 'cluster': {
        const key = `${b.id} ${b.mass}`; let made: ReturnType<typeof clusterRows> | undefined; const rows = () => made ??= clusterRows(b.id, b.mass), mid = f.order[0] ? up(f.eyeKm[0]!) : [0, 0, -1], near = 1 / Math.max(-mid[2]!, 1e-9);
        return { ...plain, eye: [-mid[0]! * near / ARCSEC, -mid[1]! * near / ARCSEC, 0], key, bound: { [OWN]: this.keep('cluster masses', key, () => rows().mass), [OWN + 1]: this.keep('cluster terms', key, () => rows().term), [OWN + 2]: this.keep('cluster lights', key, () => rows().light), [OWN + 3]: this.keep('cluster', key, () => rows().head, true) } };
      }
      case 'flight': {
        // The station's x is the way of flight, its z up as the system has it, whose axes are left-handed as one sees them.
        const st = new Float32Array(24), t = b.station; st.set([...um, 0], 20);
        if (t) { const X = unit(b.beta), Y = unit(cross(X, [0, 0, 1])), Z = cross(Y, X), on = (v: V3) => { const s = fromView(f, v); return [X, Y, Z].map(a => a[0] * s[0] + a[1] * s[1] + a[2] * s[2]); }; st.set([...t.eye, 3e-7, ...on([1, 0, 0]), 1, ...on([0, 1, 0]), 0, ...on([0, 0, 1]), 0, ...unit(t.sun), 0]); }
        const key = `${JSON.stringify(b)} ${st.join()}`; return { ...plain, key, bound: { [OWN]: this.eye, [OWN + 1]: this.keep('station', key, () => st, true) }, ways: (x, y) => out(ray(x, y)) };
      }
      case 'warp': {
        const axis = up(f.view(b.way)), l = Math.hypot(...axis);
        return { ...plain, key: `${b.speed}`, ways: (x, y) => out(ray(x, y)), bound: { [OWN]: this.keep('bubble', `${b.speed}`, () => warpTable(b.speed)), [OWN + 1]: this.keep('bubble way', axis.join(), () => Float32Array.of(axis[0] / l, axis[1] / l, axis[2] / l, -1), true) } };
      }
      case 'fall': {
        const key = `${b.spin} ${b.above}`; if (this.fall?.key !== key) this.fall = { key, path: new Fall(fallStart(60, b.above * Math.PI / 180, b.spin), b.spin, b.spin ? rMinus(b.spin) + .0025 : .016) };
        const p = this.fall.path, last = p.t[p.t.length - 1]!, t = Math.min(p.timeOf(b.r) + (b.at ? seconds(scene.time - BigInt(b.at)) / secondsOf(b.suns) : 0), last), state = p.at(t), rows = fallRows(b.still ? hovering(state, b.spin) : state, b.spin, 28);
        // The eye's axes are outward, southward, round with the spin; the system's x, minus z and minus y.
        const on = (v: V3): V3 => { const s = fromView(f, v); return [s[0], -s[2], -s[1]]; };
        return { right: on([1, 0, 0]), up: on([0, 1, 0]), fwd: on([0, 0, -1]), eye: [0, 0, 0], g: 1, key: rows.join(), scene: [[1, 0, 0], [0, -1, 0], [0, 0, 1]].map(v => systemToScene(scene, v as V3)), ways: (x, y) => out(ray(x, y)), bound: { [OWN]: this.keep('fall', rows.join(), () => Float32Array.from(rows), true) } };
      }
      case 'space': {
        const on = (v: V3): V3 => { const s = fromView(f, v); return [s[0], -s[2], -s[1]]; }, net = this.map.at(b, { right: on([1, 0, 0]), up: on([0, 1, 0]), fwd: on([0, 0, -1]), width: f.width, height: f.height, pixel: 1 / f.focal }); if (!net) return null;
        return { ...plain, key: `${net.key} ${bandKey}`, scene: [[1, 0, 0], [0, -1, 0], [0, 0, 1]].map(v => systemToScene(scene, v as V3)), ways: (x, y) => out(ray(x, y)), bound: { [OWN]: this.keep('space', net.key, () => net.rays), [OWN + 1]: this.keep('space net', net.key, () => Uint32Array.of(net.width, net.height, net.step, 0), true) } };
      }
    }
  }
  encode(enc: GPUCommandEncoder, between?: () => void): void {
    const j = this.job; if (!j) return;
    const d = this.device; this.job = null; this.shown = j.key;
    for (let y = 0, k = 0; y < j.height; y += ROWS_AT_ONCE, k++) {
      const strip = this.strips[k] ??= d.createBuffer({ label: 'bent strip', size: j.view.byteLength, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST }), v = j.view.slice(); v[BentViewRows.float('z', 'first')] = y; d.queue.writeBuffer(strip, 0, v);
      const c = enc.beginComputePass({ label: 'bent sky' }); c.setPipeline(j.pipe); c.setBindGroup(0, d.createBindGroup({ layout: j.pipe.getBindGroupLayout(0), entries: Object.entries({ ...j.bound, 0: strip }).map(([b, r]) => ({ binding: Number(b), resource: r instanceof GPUBuffer ? { buffer: r } : r })) }));
      c.dispatchWorkgroups(Math.ceil(j.width / 8), Math.ceil(Math.min(ROWS_AT_ONCE, j.height - y) / 4)); c.end(); between?.();
    }
  }
  destroy(): void { this.map.destroy(); this.seen.destroy(); for (const b of [this.head, this.eye, ...this.strips, ...[...this.held.values()].map(h => h.buffer)]) b.destroy(); }
}
const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
/** The view's axes are right, down, back; the ray's are right, up, back. */
const up = (v: readonly number[]): V3 => [v[0]!, -v[1]!, v[2]!];
/** A vector on the ray's axes of the picture, on the system's. */
function fromView(f: BodyFrame, v: V3): V3 { const X = up(f.view([1, 0, 0])), Y = up(f.view([0, 1, 0])), Z = up(f.view([0, 0, 1])), dot = (a: V3) => a[0] * v[0] + a[1] * v[1] + a[2] * v[2], l = Math.hypot(...X) || 1; return [dot(X) / l, dot(Y) / l, dot(Z) / l]; }
/** A direction of the system on the scene's axes: the frame's own turn, where it has one. */
function systemToScene(scene: BodyScene, v: V3): V3 { const r = scene.frame.rotation; if (!r) return v; return [0, 1, 2].map(k => r[k]! * v[0] + r[3 + k]! * v[1] + r[6 + k]! * v[2]) as V3; }
/** The ray's axes on the scene's, a row each. */
function viewToScene(f: BodyFrame, scene: BodyScene): V3[] { return ([[1, 0, 0], [0, 1, 0], [0, 0, 1]] as V3[]).map(v => systemToScene(scene, fromView(f, v))); }
function planckRowAt(bands: Bands, T: number): number[] { const rows = planckRows(bands), x = Math.log(T / 300) / Math.log(1e6) * 2047, i = Math.floor(x); return [0, 1, 2].map(c => Math.exp(rows[4 * i + c]! * (1 - x + i) + rows[4 * i + 4 + c]! * (x - i))); }
