// source: cloud/motion (core/)
import { madeRecord } from '../../../core/maker-request';
import { wasmCore } from '../../../core/wasm';
export type Vector3 = [number, number, number];
/** Metres and kilograms; x forward, y left, z up. `hip` from the middle of the trunk, `joints` from the hip, last one the sole. */
export interface Leg { side: 1 | -1;   pair: number; hip: Vector3; joints: Vector3[] }
export interface Build { mass: number; legs: Leg[];   half: number; belly: number; wide: number; com?: number; flex?: number; sideBend?: number; slide?: number; gallops?: boolean; neckRoot: Vector3; neck: Vector3[]; head: number; face: number; tailRoot: Vector3; tail: Vector3[]; tailStiff?: [number, number]; fleshHz?: number;   order?: number[] }
export interface Order { speed?: number; yaw?: number; hurry?: number; graze?: number; lie?: boolean; alert?: number }
export interface LegAt { down: boolean; load: number; heel: number; air: number; foot: Vector3; joints: Vector3[] }
export interface Frame { trunk: Vector3; axes: [Vector3, Vector3, Vector3]; arch: number; bend: number; half: number; breath: number; lid: number; ears: [number, number]; short: number; soft: Vector3; head: Vector3; face: [Vector3, Vector3, Vector3]; neck: Vector3[]; tail: Vector3[]; legs: LegAt[] }
export interface Member { p: Vector3; v: Vector3; phase: number; kick: number; alarm: number }
type Raw = Record<string, (...a: number[]) => number> & { memory: WebAssembly.Memory };
let under: (x: number, y: number) => number = () => 0;
const core = wasmCore<Raw>('motion', () => new URL('./core.wasm', import.meta.url), '7537ef3bae68', { env: { land: (x: number, y: number) => under(x, y) } });
export const MOTION = core.version;
export function motion(land: (x: number, y: number) => number) {
  const x = new Proxy({} as Raw, { get: (_, name: string) => core.ask(c => name === 'memory' ? c.memory : (...a: number[]) => { under = land; return core.ask(k => k[name]!(...a)); }) });
  const io = (): Float64Array => { const at = x.io!(); return new Float64Array(x.memory.buffer, at, 1 << 14); }, put = (a: number[]): void => { io().set(a); };
  const reader = () => { const a = io(); let i = 0; const f = () => a[i++]!, v = (): Vector3 => [f(), f(), f()], m = (): [Vector3, Vector3, Vector3] => [v(), v(), v()], vs = (): Vector3[] => Array.from({ length: f() }, v); return { f, v, m, vs }; };
  const v3 = (): Vector3 => { const a = io(); return [a[0]!, a[1]!, a[2]!]; };
  return {
    walker(b: Build, o: { seed?: number; g?: number; x?: number; y?: number; yaw?: number } = {}) {
      const list = (a: Vector3[]): number[] => [a.length, ...a.flat()]; const record = [b.mass, b.half, b.belly, b.wide, b.com ?? 0, b.flex ?? 0.25, b.sideBend ?? 0.12, b.slide ?? 0.05, b.gallops ? 1 : 0, ...b.neckRoot, ...list(b.neck), b.head, b.face, ...b.tailRoot, ...list(b.tail), ...(b.tailStiff ?? [3, 1]), b.fleshHz ?? 3, b.legs.length, ...b.legs.flatMap(l => [l.side, l.pair, ...l.hip, ...list(l.joints)]), b.order?.length ?? 0, ...(b.order ?? [])];
      put(record);
      const k = madeRecord(x.walker_new!(o.seed ?? 1, o.g ?? 9.81, o.x ?? 0, o.y ?? 0, o.yaw ?? 0, record.length), 'walker new');
      return {
        run(t: number, q: Order = {}): void { madeRecord(x.walker_run!(k, t, q.speed ?? 0, q.yaw ?? o.yaw ?? 0, q.hurry ?? 0, q.graze ?? 0, q.lie ? 1 : 0, q.alert ?? 0), 'walker run'); },
        frame(t: number): Frame { madeRecord(x.walker_frame!(k, t), 'walker frame'); const { f, v, m, vs } = reader(); const trunk = v(), axes = m(), arch = f(), bend = f(), half = f(), breath = f(), lid = f(), ears: [number, number] = [f(), f()], short = f(), soft = v(), head = v(), face = m(), neck = vs(), tail = vs(), n = f(); return { trunk, axes, arch, bend, half, breath, lid, ears, short, soft, head, face, neck, tail, legs: Array.from({ length: n }, () => ({ down: f() > 0.5, load: f(), heel: f(), air: f(), foot: v(), joints: vs() })) }; },
        free(): void { madeRecord(x.walker_free!(k), 'walker free'); } };
    },
    /** speed at 10 m, m/s; rough: 0.12 sea, 0.2 grass, 0.35 among trees; tall: height of what stands there, m. */
    wind(o: { speed: number; yaw?: number; rough?: number; tall?: number; seed?: number }) { const k = x.wind_new!(o.speed, o.yaw ?? 0, o.rough ?? 0.25, o.tall ?? 1, o.seed ?? 1); return {
      at: (px: number, y: number, z: number, t: number): Vector3 => (x.wind_at!(k, px, y, z, t), v3()), felt: (px: number, y: number, t: number, hz: number, damp: number): Vector3 => (x.wind_felt!(k, px, y, t, hz, damp), v3()),
      blade: (px: number, y: number, t: number, h: number, stiff = 1, seed = 1): Vector3 => (x.blade!(k, px, y, t, h, stiff, seed), v3()), leaf: (px: number, y: number, t: number, seed: number): [number, number] => { x.leaf!(k, px, y, t, seed); const a = v3(); return [a[0], a[1]]; },
        hang: (px: number, y: number, t: number, L: number, s: number, g = 9.81, soft = 0.0035): Vector3 => (x.hang!(k, px, y, t, L, g, soft, s), v3()) }; },
    group(n: number, mid: Vector3, way: Vector3, r: { len: number; gap?: number; speed: number; fast?: number; turn?: number; flat?: number; fear?: number; seed?: number }) { put([...mid, ...way]); const k = x.group_new!(n, r.len, r.gap ?? 0.88, r.speed, r.fast ?? 4 * r.speed, r.turn ?? 5, r.flat ?? 0.6, r.fear ?? 5 * r.len, r.seed ?? 1); return {
      run(t: number, goal: Vector3, hunter?: { p: Vector3; v: Vector3 }): void { if (hunter) put([...hunter.p, ...hunter.v]); x.group_run!(k, t, ...goal, hunter ? 1 : 0); },
      at(t: number): Member[] { const c = x.group_at!(k, t), { f, v } = reader(); return Array.from({ length: c / 9 }, () => ({ p: v(), v: v(), phase: f(), kick: f(), alarm: f() })); } }; },
  };
}
