/**
 * What hangs in the sky of old places and gives light, as things far off in the laid scene: the thin ring of a star behind its giant (umbra), a hot flat ring about a star (rowel), and a whole sky that
 * shines, with a black round in it (rimesun). The old tracer had them as pictures at no distance (living-ground/draw more.rs `Heaven`, makers/alien/old/studio-worlds/sky.ts).
 */
import { Mesh, type Scene, UNIT, type V3, cross, unit } from './old/living-ground/kit.ts';
import { dome, paint } from './old/studio-worlds/sky.ts';
import type { Stage } from './old/studio-worlds/stage.ts';

const RAD = Math.PI / 180;
/** Over the air that matters, and far from everything on the land, m. */
const FAR = 60000;
const way = (az: number, el: number): V3 => [Math.cos(az * RAD) * Math.cos(el * RAD), Math.sin(az * RAD) * Math.cos(el * RAD), Math.sin(el * RAD)];
type Light = (d: V3) => readonly [number, number, number];
/** A ring or cap about `mid`, from `lo` to `hi` radians off it, seen from `eye`. */
function sheet(sc: Scene, name: string, eye: V3, mid: V3, lo: number, hi: number, rows: number, cols: number, light: Light, by = 1): void {
  const right = unit(cross(mid, [0, 0, 1])), up = cross(right, mid), M = new Mesh(), all: (readonly [number, number, number])[] = []; let most = 1e-12;
  const at = (i: number, j: number): V3 => { const r = lo + (hi - lo) * (i / rows) ** by, a = 2 * Math.PI * j / cols, s = Math.sin(r), c = Math.cos(r); return unit([0, 1, 2].map(k => mid[k]! * c + s * (right[k]! * Math.cos(a) + up[k]! * Math.sin(a))) as V3); };
  for (let i = 0; i <= rows; i++) for (let j = 0; j <= cols; j++) { const l = light(at(i, j)); all.push(l); most = Math.max(most, ...l); }
  const mat = sc.material(name, () => ({ kind: 0, refl: [0, 0, 0], rough: 1, f0: 0, emit: [most, most, most] }));
  for (let i = 0, n = 0; i <= rows; i++) for (let j = 0; j <= cols; j++, n++) { const d = at(i, j), l = all[n]!; M.vert([eye[0] + FAR * d[0], eye[1] + FAR * d[1], eye[2] + FAR * d[2]], [-d[0], -d[1], -d[2]], 0, 0, [l[0] / most, l[1] / most, l[2] / most]); }
  for (let i = 0; i < rows; i++) for (let j = 0; j < cols; j++) { const a = i * (cols + 1) + j; M.tri(a, a + 1, a + cols + 2, mat); M.tri(a, a + cols + 2, a + cols + 1, mat); }
  sc.put(sc.single(M), UNIT);
}
/** Light of a star behind a body, bent round its rim by the air there: reddened, brightest where the star stands nearest. `orb`, `star`, `sun`: words of the old view. */
export function rim(sc: Scene, { eye, orb, star, sun }: { eye: V3; orb: readonly number[]; star: readonly number[]; sun: readonly number[] }): void {
  const C = way(orb[0]!, orb[1]!), S = way(sun[0]!, sun[1]!), r = orb[2]! * RAD, dot = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  if (dot(C, S) <= Math.cos(r)) return;
  const to = unit(S.map((x, i) => x - C[i]! * dot(C, S)) as V3), lum = 0.2126 * star[0]! + 0.7152 * star[1]! + 0.0722 * star[2]!;
  sheet(sc, 'rim of light', eye, C, 0.955 * r, r, 24, 720, d => {
    const near = dot(unit(d.map((x, i) => x - C[i]!) as V3), to), t = Math.min(1, Math.max(0, (near + 0.6) / 1.6)), k = t * t * (3 - 2 * t), q = Math.sin(Math.acos(Math.min(1, dot(d, C)))) / Math.sin(r), g = lum * (0.12 + k * k) * 70 * Math.exp(-(1 - Math.min(q, 1)) / 0.006);
    return [1.25 * g, 0.62 * g, 0.27 * g];
  }, 0.4);
}
/** What shines in the sky of a place of studio-worlds. */
export function shine(sc: Scene, s: Stage, eye: V3): void {
  for (const t of s.sky ?? []) if (t.of === 'hoop') {
    const P = paint(t, s), C = way((t.az as number | undefined) ?? s.suns[0]!.az, (t.el as number | undefined) ?? s.suns[0]!.el);
    // Its near edge is `open` of the way across: beyond it the painter gives nothing.
    sheet(sc, 'hoop', eye, C, (t.in as number) * Math.sin((t.open as number) * RAD) * RAD * 0.98, (t.out as number) * RAD, 200, 720, d => { const [r, g, b, a] = P(d); return a > 0.02 ? [r, g, b] : [0, 0, 0]; });
  }
  if (s.dome) {
    const L = dome(s.dome, s.seed);
    sheet(sc, 'dome', eye, unit([1e-4, 0, 1]), 0, 96 * RAD, 240, 720, d => L(d));
    // Its light on the land: as many lamps as fit, each for an equal piece of the half round over it.
    const N = 220, D = 900;
    for (let i = 0; i < N; i++) { const z = (i + 0.5) / N, a = i * 2.39996, q = Math.sqrt(1 - z * z), d: V3 = [q * Math.cos(a), q * Math.sin(a), z], l = L(d); sc.lamps.push({ p: [eye[0] + D * d[0], eye[1] + D * d[1], eye[2] + D * d[2]], r: 0, i: l.map(v => v * 2 * Math.PI / N * D * D) as V3 }); }
  }
}
