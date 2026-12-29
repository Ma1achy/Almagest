/** The light of an aurora in the trace, as an optional part, and on the ground (src/kinds/aurora explains where it comes from; aurora.wgsl how a ray gathers it). */
import auroraWgsl from './shaders/aurora.wgsl?raw';
import { auroraHere, auroraSource, auroraTables, axesAt, CURTAINS, LAMP, LAMP_WAYS, NET, nines, ROWS, SORTS, type AuroraMap, type Curtains, type CurtainsOver, BEAMS, globeNamed, globeTables, type OwnGlobe, type Globe, type GlobeMap, type GlobeName } from '../../kinds/aurora/index';
import type { Jobs } from '../jobs';
import { jobKey } from '../jobs';
import { inFrame, standing } from '../stand';
import { cameraPlace, type CameraState, type FlightFrames } from '../../core/camera';
import { convert, PC_PER_KM } from '../../core/frames';
import type { SkyNow } from './air-buffer';
import { AIR_FLOATS, AirRows, MOST_LAMPS, WATER_AT } from './air';
import { viewAxes, type Bands, type BodyFrame } from './frame';
import { direction } from '../../core/cube';
import type { V3 } from '../../core/sunlight';
import type { AirNow, PartLayer, TracePart } from './parts';
import type { BodyScene, Sphere } from './scene';

/** Words before the maps (aurora.wgsl). */
export const HEAD = 64;
const LOW_KM = 78, LAMPS = AirRows.float('lamps') - AIR_FLOATS, FAR_M = 40000;
/** An eye under the light sees it through the air, one over it between itself and the ball. */
export const auroraPart: TracePart = { id: 'aurora', module: auroraWgsl, at: {
  ball: 'if (view.aurora > 0u && b.id == aurora_w(11) && aurora_w(19) < 2u) { light += through * aurora_below(d, pixel); if (aurora_w(19) == 1u) { light += through * aurora_on(d, pixel); } }',
  end: 'if (view.aurora > 0u && aurora_w(19) == 0u && any(through > vec3f(0.0))) { light += through * aurora_on(d, pixel); }',
} };
const dot = (a: readonly number[], b: readonly number[]) => a[0]! * b[0]! + a[1]! * b[1]! + a[2]! * b[2]!;
/** The map's axes on those of the ball's ground. */
export function mapAxes(a: NonNullable<Sphere['aurora']>): V3[] {
  if ('globe' in a) return [[1, 0, 0], [0, 1, 0], [0, 0, 1]];
  const turn = standing(direction(...a.place), a.east), M = axesAt(CURTAINS[a.show].at), here = ([[1, 0, 0], [0, 1, 0], [0, 0, 1]] as V3[]).map(v => inFrame(turn, v));
  return M.map(m => [0, 1, 2].map(k => m[0]! * here[0]![k]! + m[1]! * here[1]![k]! + m[2]! * here[2]![k]!) as unknown as V3);
}
/** All words of a picture's aurora but those of its head that change with the eye. */
export function auroraWords(maps: readonly [fine: AuroraMap, coarse: AuroraMap, soft: AuroraMap], tables: { rows: Float32Array; sums: Float32Array }, cloudKm = 0): Uint32Array<ArrayBuffer> {
  const sizes = maps.map(m => m.words.length - 5), at = [HEAD, HEAD + sizes[0]!, HEAD + sizes[0]! + sizes[1]!], tablesAt = at[2]! + sizes[2]!, netAt = tablesAt + SORTS * ROWS, net = maps[1].below.length ? NET.nx * NET.ny : 0, out = new Uint32Array(netAt + net), f = new Float32Array(out.buffer);
  const unit = tables.rows.reduce((a, b) => Math.max(a, b), 1e-30) / 1000; f[16] = unit; out[17] = at[2]!; out[18] = tablesAt;
  maps.forEach((m, i) => { const o = [32, 40, 24][i]!, w = m.words; out.set(w.subarray(0, 5), o); out[o + 5] = at[i]!; out[o + 6] = at[i]! + w[0]! * w[1]!; out.set(w.subarray(5), at[i]!); });
  if (net) { out[20] = netAt; f[21] = cloudKm; for (let i = 0; i < net; i++) { const c = [0, 0, 0]; for (const m of maps.slice(1)) for (let q = 0; q < SORTS; q++) { const v = m.below[i * SORTS + q]! / unit; if (v) for (let k = 0; k < 3; k++) c[k]! += v * tables.sums[3 * q + k]!; } out[netAt + i] = nines(c[0]!, c[1]!, c[2]!); } }
  for (let i = 0; i < SORTS * ROWS; i++) out[tablesAt + i] = nines(tables.rows[3 * i]! / unit, tables.rows[3 * i + 1]! / unit, tables.rows[3 * i + 2]! / unit);
  return out;
}
/** The same for a whole ball. */
export function globeWords(g: Globe, m: GlobeMap, rows: Float32Array): Uint32Array<ArrayBuffer> {
  const n = rows.length / 3, wide = m.wide.length, out = new Uint32Array(HEAD + n + wide + m.words.length), f = new Float32Array(out.buffer), unit = rows.reduce((a, b) => Math.max(a, b), 1e-30) / 1000, per = rows.length / 3 / (BEAMS + 1), dz = (g.z[1] - g.z[0]) / (per - 1), all = [0, 0, 0];
  f[16] = unit; out[18] = HEAD; out[20] = HEAD + n; f[21] = g.back; out[22] = 1; f[23] = g.thick; const nx = Math.round(Math.sqrt(2 * m.words.length)); out[24] = nx; out[25] = nx / 2; f[26] = g.z[0]; f[27] = g.z[1]; out[29] = HEAD + n + wide; f.set(m.ax, 48); f[51] = g.radiusKm < 7000 ? 110 : g.z[0] + 0.3 * (g.z[1] - g.z[0]); f.set(m.off, 52);
  for (let i = 0; i < n; i++) out[HEAD + i] = nines(rows[3 * i]! / unit, rows[3 * i + 1]! / unit, rows[3 * i + 2]! / unit);
  // Half of what shines goes down: that of 4 keV, over the ways of half a sky.
  for (let i = 12 * per; i < 13 * per; i++) for (let c = 0; c < 3; c++) all[c]! += rows[3 * i + c]! * dz / unit * (g.thick > 0 ? 1 : 0.5);
  for (let i = 0; i < wide; i++) out[HEAD + n + i] = nines(m.wide[i]! * all[0]!, m.wide[i]! * all[1]!, m.wide[i]! * all[2]!);
  out.set(m.words, HEAD + n + wide); return out;
}
/** No two are ever of one number, whichever layer laid them. */
let laidEver = 0;
export class AuroraLayer implements PartLayer {
  get count() { return Number(!!this.laid); }
  readonly part = auroraPart; readonly cutInto = 48; waits = false;
  jobs: (() => Jobs) | null = null;
  /** What stands in the air's store, and which it is; null until its first maps have come. */ now: SkyNow | null = null;
  private readonly made = new Map<string, AuroraMap>(); private laid = ''; private stop?: () => void; private lamps: { way: V3; light: V3 }[] = []; private axes: V3[] = [];
  constructor(private readonly ready: () => void) {}
  static wanted(scene: BodyScene) { return scene.spheres.some(s => s.aurora); }
  wanted(scene: BodyScene) { return AuroraLayer.wanted(scene); }
  entries(): GPUBindGroupEntry[] { return []; }
  /** Its maps; null while the crew is at them. */
  private maps(show: CurtainsOver['show']): readonly [AuroraMap, AuroraMap, AuroraMap] | null {
    const jobs = this.jobs?.(), asks = ([0, 1, 2] as const).map(map => ({ show, map })), keys = asks.map(a => jobKey(auroraSource, 'map', a));
    if (jobs) { this.stop ??= jobs.onDone(this.ready); for (const d of jobs.take<AuroraMap>(auroraSource, 1e8)) this.made.set(d.key, d.made); asks.forEach((a, i) => { if (!this.made.has(keys[i]!)) jobs.ask(auroraSource, 'map', a, 30); }); jobs.begin(auroraSource); }
    const all = keys.map(k => this.made.get(k)); this.waits = all.some((m, i) => !m && !jobs?.hopeless(keys[i]!)); return all.every(m => m) ? all as unknown as [AuroraMap, AuroraMap, AuroraMap] : null;
  }
  private globe(globe: GlobeName | OwnGlobe): GlobeMap | null {
    const jobs = this.jobs?.(), ask = { globe }, key = jobKey(auroraSource, 'globe', ask);
    if (jobs) { this.stop ??= jobs.onDone(this.ready); for (const d of jobs.take<GlobeMap>(auroraSource, 1e8)) this.globes.set(d.key, d.made); if (!this.globes.has(key)) jobs.ask(auroraSource, 'globe', ask, 30); jobs.begin(auroraSource); }
    const m = this.globes.get(key); this.waits = !m && !jobs?.hopeless(key); return m ?? null;
  }
  private of = '';
  private making = false;
  get holding() { return this.making && !this.laid; }
  private readonly globes = new Map<string, GlobeMap>();
  private lay(words: Uint32Array<ArrayBuffer>, key: string): void { this.now = { words, version: ++laidEver }; this.laid = key; this.waits = false; this.lamps = []; this.head.fill(0); this.head.set(words.subarray(0, HEAD)); this.made.clear(); this.globes.clear(); }
  write(f: BodyFrame, bands: Bands, scene: BodyScene, { camera, frames }: { camera: CameraState; frames: FlightFrames }): boolean {
    const s = scene.spheres.find(x => x.aurora)!, a = s.aurora!, key = JSON.stringify([a, bands]); let other = false; this.making = false;
    const host = scene.frame.id + '/' + s.id;
    if (key !== this.laid && 'globe' in a) {
      const here = auroraHere(this.ready), m = this.globe(a.globe); this.making = this.waits; this.waits ||= !here;
      if (m && here) { this.of = host; this.lay(globeWords(globeNamed(a.globe), m, globeTables(globeNamed(a.globe), bands)), key); other = true; }
      // The oval of an hour ago stays until the next has come; another world's does not.
      else if (this.laid && this.of !== host) { this.laid = ''; this.lamps = []; }
    } else if (key !== this.laid && 'show' in a) {
      const here = auroraHere(this.ready), maps = this.maps(a.show); this.making = this.waits; this.waits ||= !here;
      if (maps && here) {
        const tables = auroraTables(bands), words = auroraWords(maps, tables, (CURTAINS[a.show] as Curtains).below); this.lay(words, key); other = true;
        this.lamps = Array.from({ length: LAMP_WAYS }, (_, w) => { const at = LAMP * w, sum: V3 = [0, 0, 0], way: [number, number, number] = [0, 0, 0]; for (const m of maps.slice(1)) { const all = m.lamps.subarray(at + 3, at + LAMP); let much = 0; for (let q = 0; q < SORTS; q++) for (let c = 0; c < 3; c++) { const l = all[q]! * tables.sums[3 * q + c]!; (sum as [number, number, number])[c]! += l; much += l; } for (let c = 0; c < 3; c++) way[c]! += much * m.lamps[at + c]!; } const l = Math.hypot(...way) || 1; return { way: way.map(x => x / l) as unknown as V3, light: sum }; }).filter(l => l.light.some(x => x > 0));
      } else if (this.laid) { this.laid = ''; this.lamps = []; }
    }
    const grounded = frames.solid!.find(x => x.frame.id === `${scene.frame.id}/${s.id}`)!.ground, k = grounded.unitPc / PC_PER_KM, eye = convert(cameraPlace(camera, frames), grounded).offset.map(x => x * k), on = viewAxes(camera, frames, grounded), axes = this.axes = mapAxes(a), h = new Float32Array(this.head.buffer);
    h.set(axes.map(v => dot(v, eye)), 0); h[3] = s.radiusM / 1e3; axes.forEach((v, i) => h.set(on.map(o => dot(o, v)), 4 + 4 * i)); if ('show' in a) h[7] = 0.21; this.head[11] = f.order.indexOf(s); if ('show' in a) h[15] = CURTAINS[a.show].t;
    // Until its maps have come nobody looks into them.
    this.head[19] = !this.laid ? 2 : Math.hypot(...eye) - s.radiusM / 1e3 > LOW_KM ? 1 : 0; this.seen = on; return other;
  }
  /** New in every picture: the eye, its axes, and whether anybody may look yet. */ readonly head = new Uint32Array(HEAD); private seen: V3[] = [];
  /** Its light on ground and things, as lamps high over the eye among the others of the air (mist.wgsl, lamp_at): what the air between takes of a lamp there is put back, and what it takes of light from the sky on its slant is taken. */
  lit(rows: Float32Array<ArrayBuffer> | null, scene: BodyScene, { tables }: Pick<AirNow, 'tables'>): Float32Array<ArrayBuffer> | null {
    const over = scene.spheres.find(s => s.aurora)?.aurora; if (!this.lamps.length || !over || !('show' in over)) return rows; const out = rows ?? new Float32Array(WATER_AT - AIR_FLOATS), g = AirRows.float('gas'), t = AirRows.float('taken'), high = tables[AirRows.float('head') + 2] ?? 8, M = axesAt(CURTAINS[over.show].at), loss = [0, 1, 2].map(c => (tables[g + c] ?? 0) + (tables[t + c] ?? 0));
    for (const { way, light } of this.lamps) {
      const n = out[2]!; if (n >= MOST_LAMPS) break; out[2] = n + 1;
      // On the map's axes, the ground's, the view's.
      const map = M.map(m => dot(m, way)), ground = [0, 1, 2].map(k => this.axes[0]![k]! * map[0]! + this.axes[1]![k]! * map[1]! + this.axes[2]![k]! * map[2]!), up = Math.max(way[2]!, 0.05);
      out.set([...this.seen.map(o => FAR_M * dot(o, ground)), 1, ...light.map((l, c) => l * FAR_M ** 2 * Math.exp(loss[c]! * (FAR_M / 1e3 - high / up))), 0], LAMPS + 8 * n);
    }
    return out;
  }
  destroy(): void { this.stop?.(); }
}
