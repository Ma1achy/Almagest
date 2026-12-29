// How long each tile and depth segment of a galaxy's page stays good, from the camera path alone: no drawing.
//   npx --no-install esbuild tools/galaxy-pages/tile-life.mts --bundle --platform=node --format=esm --outfile=X.mjs && node X.mjs
// A segment is shown at one depth, so what lies before or behind that depth slides against it as the eye goes round. A tile is spent
// when the slide of its dust and young stars, times the share of the pixel's light they carry, passes WEAR texels. WEAR comes from the views whose
// pages pass by eye today: 10 units out, 35 degrees up, at the end of a page's present life (printed first).
// The galaxy is a plain model: exponential discs of dust, young and old stars. MAP=milky_way takes a preset's own gas instead, with its arms,
// bar and clumps (gas-field.ts) and the turbulence of its dust; its young stars follow the molecular gas.
// GAP=1: were each tile marched from an eye of its own, how far into a neighbour's ground its content would lie, in texels: with the tiles laid
// out on a plane through the middle of each segment's content, and on the image.
// RULE=1: the joins of the planner (volume/layers.ts). SIM=1, with it: the planner itself, run along the whole path, with what a marched tile holds taken from
// the model: how much is marched and moved a frame, and how much is late. PER= frames it looks ahead at most.
// BEST=1: the joins that wear least for each number of segments, the same ones for the whole page.
import { cameraFocalPx, cameraFrame, defaultCamera, mat3ToQuat, type CameraState } from '../../src/rosse-core/camera';
import { cameraRow, CLOSURE_DEFAULTS, closureAge, pageJoins, usable, type Disc } from '../../src/photometric/volume/closure';
import { aim, lasts, layerJoins, LAYER_DEFAULTS, renew, texels, viewOf, wear, type Cell as Held } from '../../src/photometric/volume/layers';
import { origin } from '../../tests/motion-paths';
import { PRESETS } from '../../src/photometric/generated/config';
import { buildGalaxyStructureContext } from '../../src/photometric/subsystems/galaxy-field';
import { galaxyInput } from '../../src/photometric/physics/galaxy-model';
import { GalaxyPotential } from '../../src/photometric/physics/potential';
import { MILKY_WAY_FREE, MILKY_WAY_STRUCTURE } from '../../src/photometric/milky-way';
import { AnalyticDiscGas } from '../../src/photometric/physics/gas/gas-field';
import { defaultDustFieldParams, dustField } from '../../src/photometric/physics/dust/field';

const W = 3024, H = 1890, w = W / 2, h = H / 2, TILE = 32, O = CLOSURE_DEFAULTS, LONG = 240, SPEED = +(process.env.SPEED ?? 1), REACH = +(process.env.REACH ?? 2.5);
const DUST = { r: +(process.env.DUST_R ?? 1), z: +(process.env.DUST_Z ?? 0.025), tau: 1.6 }, YOUNG = { r: 0.75, z: 0.02, e: 0.35 }, OLD = { r: 0.55, z: 0.07, e: 1 }; // scale lengths and heights, units; face-on depth at the middle; light
type Matter = (p: number[], R: number, z: number, fp: number) => [number, number]; // dust and young light per unit of length
const plain: Matter = (_, R, z) => [DUST.tau * Math.exp(-R / DUST.r - z / DUST.z) / 2 / DUST.z, YOUNG.e * Math.exp(-R / YOUNG.r - z / YOUNG.z) / 2 / YOUNG.z];
const matter: Matter = !process.env.MAP ? plain : (() => {
  const params = process.env.MAP === 'milky_way' ? { ...PRESETS.spiral, ...MILKY_WAY_STRUCTURE, ...MILKY_WAY_FREE } : PRESETS[process.env.MAP as keyof typeof PRESETS], model = new GalaxyPotential(galaxyInput(params, true)), ctx = buildGalaxyStructureContext(params), gas = new AnalyticDiscGas(model, model.profiles!, ctx), clumps = { ...defaultDustFieldParams(gas.tables.kpcPerUnit, ctx.winding), shear: 2.4 };
  // In depth and in light a unit of length: columns down through the disc, all round, against the field's own depth and the plain model's light.
  let dust = 0, depth = 0, mol = 0, light = 0; for (let r = .2; r < 3; r += .2) for (let k = 0; k < 24; k++) { const a = k * Math.PI / 12, x = r * Math.cos(a), y = r * Math.sin(a); depth += r * gas.tauFaceOn(r, a); light += r * YOUNG.e * Math.exp(-r / YOUNG.r); for (let z = -.6; z < .6; z += .005) { dust += r * .005 * gas.dustRho(x, y, z); mol += r * .005 * gas.rho('H2', x, y, z); } }
  console.log(process.env.MAP, 'face-on depth at 0.5, 1 and 2 units:', [.5, 1, 2].map(r => (Array.from({ length: 24 }, (_, k) => gas.tauFaceOn(r, k * Math.PI / 12)).reduce((a, b) => a + b, 0) / 24).toFixed(2)).join(', '));
  return (p, R, z, fp) => { const rho = gas.dustRho(p[0]!, p[1]!, p[2]!); return [rho > 0 ? rho * depth / dust * dustField(clumps, null, p as [number, number, number], fp) : 0, gas.rho('H2', p[0]!, p[1]!, p[2]!) * light / mol]; };
})();
const I = [1, 0, 0, 0, 1, 0, 0, 0, 1];
type View = { name: string; discs: Disc[]; at: (n: number) => CameraState };
const q = (a: number[], f: number) => a.sort((x, y) => x - y)[Math.floor(f * (a.length - 1))]!;
const disc = (centre = [0, 0, 0], scale = 1): Disc => ({ rotation: I, scale, centre, half: [8, 1.2] });
const orbit = (name: string, discs = [disc()]): View => ({ name, discs, at: n => { const c = Object.assign(defaultCamera(W, H), origin(name, {} as never)) as CameraState; c.width = W; c.height = H; c.azDeg += n / 6 * SPEED; c.zoom *= 1 + n * SPEED * .16 / 60; return c; } });
const fly = (D: number, deg: number, way: 'sideways' | 'inwards'): View => ({ name: `${way} ${D}, ${deg} deg`, discs: [disc()], at: n => {
  const t = deg * Math.PI / 180, back = [Math.cos(t), 0, Math.sin(t)], right = [0, 1, 0], up = [-Math.sin(t), 0, Math.cos(t)], c = { ...defaultCamera(W, H), mode: 'fly', width: W, height: H, fovYDeg: 40, nearClip: .3 * D, flyBankRad: 0 } as CameraState;
  for (const k of ['focalLength_mm', 'sensorShortMm', 'orbitDistance'] as const) delete c[k];
  c.flyQuat = mat3ToQuat(Float64Array.from([...right, ...up, ...back])) as never; const s = .003 * D * n * SPEED;
  c.flyPos = back.map((x, i) => x * (D - (way === 'inwards' ? s : 0)) + right[i]! * (way === 'sideways' ? s : 0)) as never; return c; } });
const project = (c: CameraState) => { const r = cameraRow(c, [0, 0, 0], [0, 0]); return (p: readonly number[]) => { const q = p.map((x, i) => x - r[12 + i]!), d = (k: number) => q[0]! * r[k]! + q[1]! * r[k + 1]! + q[2]! * r[k + 2]!, z = r[15]! - d(8); return [(r[3]! + r[11]! * d(0) / z) / 2 - .5, (r[7]! + r[11]! * d(4) / z) / 2 - .5]; }; };

interface Cell { all: number; k: number; load: number; spread: number; mid: number[]; end: number[]; share: number; t: number; sd: number }
/** The planner's own rule for the joins, with as many layers as COUNTS says. TURN: kept from a heading that many degrees away. */
const TURN = +(process.env.TURN ?? 0), ruled = +(process.env.COUNTS ?? 8);
function rule(c: CameraState, discs: Disc[]): { plane: number[]; cuts: number[] } {
  const turned = TURN ? { ...c, azDeg: c.azDeg + +process.env.TURN! } : c, { plane, cuts } = layerJoins(turned, discs, { ...LAYER_DEFAULTS, most: ruled, span: 1e-9 }), at = plane.reduce((a, x, i) => a + x * cameraFrame(c).origin[i]!, 0);
  return { plane, cuts: cuts.map(x => x - at) }; // from the camera's own origin
}
/** S segments instead of 4: joins, front first, that part an exponential disc's dust evenly, across the view or along the disc. */
function joins(plane: readonly number[], cuts: readonly number[], S: number): number[] { if (S === cuts.length + 1) return [...cuts]; const mid = cuts[1]!, reach = Math.abs(plane[2]!) > .9 ? REACH * DUST.z : REACH * DUST.r, half = S / 2, side = Array.from({ length: half - 1 }, (_, i) => -reach * Math.log(1 - (i + 1) / half)); return [...side.map(q => mid + q).reverse(), mid, ...side.map(q => mid - q)]; }
/** A tile's middle ray: what lies on it (place, length, dust, young, old), and where it meets the joins. */
interface Ray { ev: [number, number, number, number, number][]; fp: number; cuts: (at: readonly number[]) => number[]; point: (t: number) => number[]; across: (t: number) => number; len: number; plane: readonly number[]; joins: readonly number[] }
function ray(v: View, c: CameraState, x: number, y: number): Ray {
  const f = cameraFrame(c), r = cameraRow(c, f.origin, [0, 0]), a = [(2 * x + 1 - r[3]!) / r[11]!, (2 * y + 1 - r[7]!) / r[11]!], s = [0, 1, 2].map(j => r[j]! * a[0]! + r[4 + j]! * a[1]!), d = s.map((q, j) => q - r[8 + j]!), o = s.map((q, j) => q * r[15]!), len = Math.hypot(...d);
  const { plane, cuts } = process.env.RULE ? rule(c, v.discs) : pageJoins(c, v.discs, O, Math.max(...v.discs.map(q => q.scale))), dot = (u: readonly number[], q: readonly number[]) => u[0]! * q[0]! + u[1]! * q[1]! + u[2]! * q[2]!, meet = (at: readonly number[]) => at.map(q => (q - dot(plane, o)) / dot(plane, d));
  const ev: [number, number, number, number, number][] = [], fp = 2 * f.axial / r[11]!; // place, length, dust, young, old
  for (const g of v.discs) { const O1 = o.map((q, j) => (q + f.origin[j]! - g.centre[j]!) / g.scale), t0 = -O1[2]! / (Math.abs(d[2]!) < 1e-9 ? 1e-9 : d[2]!) * g.scale;
    // The ray's way through the slab |z| < .3 and radius 8, in even pieces fine enough for the thin layer.
    const zr = Math.min(8, .3 / Math.max(Math.abs(d[2]!) / len, 1e-9)) * g.scale / len, near = -dot(O1, d) / dot(d, d) * g.scale, mid = Math.abs(d[2]!) / len > .04 ? t0 : near, lo = mid - Math.min(zr, 8 * g.scale / len), n = 400, dt = 2 * (mid - lo) / n;
    for (let i = 0; i < n; i++) { const t = lo + (i + .5) * dt, p = O1.map((q, j) => q + d[j]! * t / g.scale), R = Math.hypot(p[0]!, p[1]!), z = Math.abs(p[2]!); if (R > 8 || t < .02 - r[15]!) continue; // nor what lies behind the eye
     
      const l = dt * len / g.scale, [dust, young] = matter(p, R, z, fp / g.scale); ev.push([t, dt * len, dust * l, young * l, OLD.e * Math.exp(-R / OLD.r - z / OLD.z) / 2 / OLD.z * l]); } }
  ev.sort((p, q) => p[0] - q[0]);
  return { ev, fp, cuts: meet, across: t => dot(plane, o.map((q, j) => q + d[j]! * t)), point: t => o.map((q, j) => q + d[j]! * t + f.origin[j]!), len, plane, joins: cuts };
}
/** What each segment of it holds. */
function cells({ ev, fp, cuts, point: at, len, plane, joins: today }: Ray, S: number, places = joins(plane, today, S)): Cell[] {
  const cut = cuts(places), seg = (t: number) => { let k = 0; while (k < S - 1 && t >= cut[k]!) k++; return k; }, out = Array.from({ length: S }, () => ({ tau: 0, young: 0, light: 0, w: 0, wt: 0, wtt: 0, load: 0, T0: 1 }));
  let T = 1, all = 0, was = -1; for (const [t, dl, tau, young, old] of ev) { const k = seg(t), q = out[k]!; if (k !== was) { q.T0 = T; was = k; } const e = T * (young + old); all += e; q.light += e; q.tau += tau; q.young += T * young; const m = tau + young; q.w += m; q.wt += m * t; q.wtt += m * t * t; T *= Math.exp(-tau); if (tau / dl > 2e-4) q.load += dl / (1.4 * Math.max(fp, .02)); }
  if (all < 1e-5) return [];
  let behind = all; const res: Cell[] = [];
  out.forEach((q, k) => { behind -= q.light; if (!(q.load > 0)) return; const m = q.wt / q.w, sd = Math.sqrt(Math.max(0, q.wtt / q.w - m * m)); res.push({ all, k, load: q.load, spread: sd * len, mid: at(m), end: at(m + sd), t: m, sd, share: Math.min(1, ((1 - Math.exp(-q.tau)) * (behind / Math.max(Math.exp(-q.tau), 1e-9) + q.light / 2) + q.young) / all) }); });
  return res;
}
const slide = (c: Cell, p: (q: readonly number[]) => number[]) => { const a = p(c.mid), b = p(c.end); return Math.hypot(a[0]! - b[0]!, a[1]! - b[1]!); };
const rays = (v: View, c: CameraState) => { const out: { x: number; y: number; ray: Ray }[] = []; for (let y = TILE / 2; y < h; y += TILE) for (let x = TILE / 2; x < w; x += TILE) out.push({ x, y, ray: ray(v, c, x, y) }); return out; };
const tiles = (held: ReturnType<typeof rays>, S = 4, places?: number[]) => { const out: { x: number; y: number; cells: Cell[]; ray: Ray }[] = []; for (const { x, y, ray } of held) out.push({ x, y, cells: cells(ray, S, places), ray });
  // In levels of the picture: a share of faint light is fewer of them. Light goes as its .45th power there, from the brightest hundredth.
  const top = q(out.flatMap(t => t.cells.slice(0, 1).map(x => x.all)), .99); for (const t of out) for (const x of t.cells) x.share *= Math.min(1, (x.all / top) ** .45); return out; };
const age = (v: View, a: CameraState, b: CameraState) => closureAge(a, b, O, v.discs.map(d => d.rotation.slice(6, 9)), Math.max(...v.discs.map(d => d.scale)));
/** Frames either way for which a page is read today. */
const today = (v: View) => { let n = 1; while (n < 32 && age(v, v.at(0), v.at(n + 1)) <= .5) n++; return n; };

const pass = fly(10, 35, 'sideways');
const end = Math.round(today(pass) * SPEED) / SPEED, used = tiles(rays(pass, pass.at(0))).flatMap(t => t.cells.map(c => c.share * slide(c, project(pass.at(end))))), WEAR = +(process.env.WEAR ?? q(used, .95).toFixed(3));
console.log(`wear of a tile at the end of today's page life, ${pass.name} (${end} frames either way): median ${q(used, .5).toFixed(3)}, 95 % ${q(used, .95).toFixed(3)}, most ${q(used, 1).toFixed(3)} texels; used here: ${WEAR}`);

const triple = [-1, 0, 1].map(x => disc([x, 0, 0], .4)), views = [orbit('edge'), orbit('close'), orbit('face'), orbit('triple', triple)]; for (const way of ['sideways', 'inwards'] as const) for (const D of [2.5, 10, 35]) views.push(fly(D, 35, way)); views.push(fly(2.5, 8, 'sideways'), fly(10, 8, 'sideways'));
const pad = (x: unknown, n: number) => String(x).padStart(n), COUNTS = (process.env.COUNTS ?? '4,8,12,16').split(',').map(Number);
// A whole page of one point: steps (million, counted or put together from counts) and ms on an M3 Pro (24.5 and 51 ms a frame at a twelfth of a page, by the steps left since).
const WHOLE: Record<string, [number, number]> = { edge: [98, 137], close: [286, 418] };
console.log('\nview, segments'.padEnd(27), 'today, % of a page a frame | worn each frame, % of the load: all | by segment, front first | frames a tile lasts: middle, soonest tenth');
/** Joins for S segments that wear least over the page: tried between evenly loaded places, by the cost of every stretch between two of them. */
function best(held: ReturnType<typeof rays>, P: ReturnType<typeof project>[], most: number, counts: number[]): Map<number, number[]> {
  const first = held[0]!.ray, along: number[] = [], K = 32; for (const { ray } of held) { let n = 0; for (const e of ray.ev) if (e[2]! + e[3]! > 1e-4 && n++ % 7 === 0) along.push(ray.across(e[0]!)); }
  if (!along.length || !first) return new Map(); along.sort((x, y) => y - x); const at = Array.from({ length: K - 1 }, (_, i) => along[Math.floor((i + 1) / K * (along.length - 1))]!);
  // Cost of each stretch i..j: cut every ray there, and nowhere else but at the ends.
  const cost = Array.from({ length: K }, () => Array<number>(K + 1).fill(Infinity));
  const top = q(held.map(({ ray }) => { let T = 1, s = 0; for (const e of ray.ev) { s += T * (e[3]! + e[4]!); T *= Math.exp(-e[2]!); } return s; }), .99);
  for (let i = 0; i < K; i++) for (let j = i + 1; j <= K; j++) { let sum = 0; const places = [...(i ? [at[i - 1]!] : []), ...(j < K ? [at[j - 1]!] : [])], which = i ? 1 : 0;
    for (const { ray } of held) for (const x of cells(ray, places.length + 1, places)) if (x.k === which) { const pace = x.share * Math.min(1, (x.all / top) ** .45) * slide(x, P[4]!) / 4; sum += x.load / Math.min(2 * most, 2 * Math.max(WEAR / Math.max(pace, 1e-9), .5)); }
    cost[i]![j] = sum; }
  const out = new Map<number, number[]>(); let low = cost.map((_, j) => cost[0]![j + 1]!), from: number[][] = [Array<number>(K).fill(0)];
  for (let S = 2; S <= Math.max(...counts); S++) { const next = Array<number>(K).fill(Infinity), was = Array<number>(K).fill(0); for (let j = S - 1; j < K; j++) for (let i = S - 2; i < j; i++) { const c = low[i]! + cost[i + 1]![j + 1]!; if (c < next[j]!) { next[j] = c; was[j] = i; } } low = next; from.push(was);
    if (counts.includes(S)) { const cuts: number[] = []; let j = K - 1; for (let k = S - 1; k > 0; k--) { j = from[k]![j]!; cuts.unshift(at[j]!); } out.set(S, cuts); } }
  return out;
}
for (const v of views.filter(v => !process.env.VIEWS || new RegExp(process.env.VIEWS).test(v.name))) { const held = rays(v, v.at(0)); let placed: Map<number, number[]> | undefined;
 for (const S of COUNTS) { if (process.env.RULE && S !== ruled) throw Error('RULE takes COUNTS=' + ruled); const c = v.at(0), P = Array.from({ length: LONG / 2 + 1 }, (_, n) => project(v.at(n))), zoom = (n: number) => { const f = (k: CameraState) => Math.log(cameraFocalPx(k) / Math.hypot(...cameraFrame(k).eye)); return Math.abs(f(v.at(n)) - f(c)); };
  let far = 1; while (far < LONG / 2 && zoom(far + 1) < O.maxZoom) far++;
  if (process.env.BEST) placed ??= best(held, P, far, COUNTS); const places = placed?.get(S), T = tiles(held, S, places);
  const load = Array<number>(S).fill(0), rate = Array<number>(S).fill(0), lives: number[] = [], own: [Cell, Ray, number][] = [], where: [number, number][] = [];
  for (const t of T) for (const x of t.cells) { let n = 1; while (n < far && x.share * slide(x, P[n + 1]!) <= WEAR) n++; if (n === 1) { const first = x.share * slide(x, P[1]!); if (first > WEAR) n = WEAR / first; } load[x.k]! += x.load; rate[x.k]! += x.load / (2 * n); lives.push(2 * n); own.push([x, t.ray, n]); where.push([t.x, t.y]); }
  const all = load.reduce((a, b) => a + b, 0), sum = rate.reduce((a, b) => a + b, 0) / all, whole = WHOLE[v.name];
  console.log(`${v.name}, ${S}`.padEnd(26), pad(S === 4 ? usable(c, O) ? (50 / today(v)).toFixed(1) : 'live' : '', 6), '|', pad((100 * sum).toFixed(2), 6), whole ? `= ${(whole[0] * sum).toFixed(1)} M steps, ${(whole[1] * sum).toFixed(1)} ms` : '', '|', rate.map(x => (100 * x / all).toFixed(1)).join(' '), '|', q(lives, .5).toFixed(0), q(lives, .1).toFixed(1), places ? '| joins ' + places.map(x => x.toFixed(2)).join(' ') : '');
  if (process.env.FILL) {
    // Tiles and layers that hold anything: over a tenth of a level of light, or dust that takes that much of what lies behind it. And the rectangle of tiles about them, layer by layer.
    const all = held.map(({ x, y, ray }) => { const cut = ray.cuts(rule(c, v.discs).cuts), L = Array<number>(S).fill(0), D = Array<number>(S).fill(0); let T = 1, sum = 0; for (const e of ray.ev) { let k = 0; while (k < S - 1 && e[0]! >= cut[k]!) k++; const l = T * (e[3]! + e[4]!); L[k]! += l; D[k]! += e[2]!; sum += l; T *= Math.exp(-e[2]!); } return { x, y, L, D, sum }; });
    const top = q(all.map(t => t.sum), .99), full = Array<number>(S).fill(0), box = Array.from({ length: S }, () => [1e9, 1e9, -1e9, -1e9]);
    for (const t of all) { let behind = t.sum; const level = 240 * Math.min(1, t.sum / top) ** .45; for (let k = 0; k < S; k++) { behind -= t.L[k]!; if (.45 * level * (t.L[k]! + (1 - Math.exp(-t.D[k]!)) * behind) / Math.max(t.sum, 1e-12) < .1) continue; full[k]!++; const b = box[k]!; b[0] = Math.min(b[0]!, t.x); b[1] = Math.min(b[1]!, t.y); b[2] = Math.max(b[2]!, t.x); b[3] = Math.max(b[3]!, t.y); } }
    const area = box.map(b => b[2]! < 0 ? 0 : ((b[2]! - b[0]!) / TILE + 1) * ((b[3]! - b[1]!) / TILE + 1) / all.length), mean = (a: number[]) => (100 * a.reduce((p, q) => p + q, 0) / S).toFixed(0);
    console.log(`    tiles that hold anything, % by layer: ${full.map(n => (100 * n / all.length).toFixed(0)).join(' ')}, all ${mean(full.map(n => n / all.length))} | their rectangles ${area.map(a => (100 * a).toFixed(0)).join(' ')}, all ${mean(area)}`);
  }
  if (process.env.SIM) {
    const o = { ...LAYER_DEFAULTS, wear: WEAR }, grid = [Math.ceil(w / TILE), Math.ceil(h / TILE)] as const, { plane, cuts } = layerJoins(c, v.discs, { ...o, most: S, span: 1e-9 }), PER = +(process.env.PER ?? 64);
    const eyeAt = (n: number) => viewOf(v.at(n)).eye;
    // What tiles hold for this camera, by the joins that stay fixed in space.
    const look = (n: number) => { const c = v.at(n), f = cameraFrame(c), at = plane.reduce((a, x, i) => a + x * f.origin[i]!, 0), out = new Map<string, Held>(), T: { x: number; y: number; cells: Cell[] }[] = [];
      for (let y = 0; y < grid[1]; y++) for (let x = 0; x < grid[0]; x++) { const R = ray(v, c, x * TILE + TILE / 2, y * TILE + TILE / 2), own = { ...R, cuts: (p: readonly number[]) => p.map(q => (q - at - plane.reduce((a, m, i) => a + m * (R.point(0)[i]! - f.origin[i]!), 0)) / plane.reduce((a, m, i) => a + m * (R.point(1)[i]! - R.point(0)[i]!), 0)) }; T.push({ x, y, cells: cells(own, S, cuts) }); }
      const top = q(T.flatMap(t => t.cells.slice(0, 1).map(x => x.all)), .99); for (const t of T) for (const z of t.cells) out.set([z.k, t.x, t.y].join(), { p: z.mid, spread: z.spread * z.share * Math.min(1, (z.all / top) ** .45), from: eyeAt(n), moves: 0, loss: 0, cost: z.load });
      return out; };
    const spans = (n: number): [number, number][] => { const view = viewOf(v.at(n)), g = v.discs[0]!.centre, D = plane.reduce((a, x, i) => a + x * g[i]!, 0), ends = [D + 4.5, ...cuts, D - 4.5].map(e => view.along(g.map((x, i) => x + plane[i]! * (e - D)))); return Array.from({ length: S }, (_, k) => [ends[k]!, ends[k + 1]!]); };
    let holds = look(0), view = viewOf(v.at(0)), layers = renew(null, view, grid, spans(0), [view.eye], (k, x, y) => holds.get([k, x, y].join()) ?? null, { move: 0 }, o).layers, clock = 0; const all = [...holds.values()].reduce((a, c) => a + c.cost, 0), log: number[][] = [];
    for (let i = 0; i < 12 && clock < 240; i++) { const list = layers.flatMap(l => l.cells.filter((c): c is Held => !!c)), ahead = (n: number) => eyeAt(clock + n), life = Math.max(1, lasts(list, ahead, PER, o)), to = aim(list, ahead, life, PER, o), next = viewOf(v.at(clock + to)); holds = look(clock + to);
      const was = view, r = renew({ layers, view: was, held: (x, y) => x >= 2 && y >= 2 && x <= w - 3 && y <= h - 3 }, next, grid, spans(clock + to), [ahead(life), ahead(2 * to - life)], (k, x, y) => holds.get([k, x, y].join()) ?? null, { move: 1 }, o), ops = r.rows.flatMap(x => x.moves).length;
      const late = r.layers.flatMap(l => l.cells).filter((c): c is Held => !!c && wear(c, ahead(2 * to - life), o) > 1.001).length;
      if (process.env.WHY) { const n = [0, 0, 0, 0, 0], old = new Map<string, Held>(); layers.forEach((l, k) => l.cells.forEach((c, j) => { if (c) old.set([k, l.x + j % l.w, l.y + Math.floor(j / l.w)].join(), c); }));
        for (const m of r.rows.flatMap(x => x.marches)) for (const k of m.layers) { const key = [k, m.x, m.y].join(), t = holds.get(key); if (!t) { n[0]!++; continue; } const p = was.texel(t.p), c = old.get([k, Math.floor(p[0]! / TILE), Math.floor(p[1]! / TILE)].join()); if (!c) n[1]! += t.cost; else if (c.moves >= 3) n[2]! += t.cost; else if (Math.max(wear(c, ahead(life), o), wear(c, ahead(2 * to - life), o)) > 1) n[3]! += t.cost; else n[4]! += t.cost; }
        console.log('      marched: empty after all', n[0], 'tiles; % of a page: nothing known there', ...n.slice(1).map((x, i) => (100 * x / all).toFixed(1) + ['', ' third move,', ' worn,', ' for a neighbour'][i + 0]!), '| eye', life, to); }
      const truth = r.rows.flatMap(x => x.marches).reduce((a, m) => a + texels(m.sides) / TILE ** 2 * m.layers.reduce((b, k) => b + (holds.get([k, m.x, m.y].join())?.cost ?? 0), 0), 0), bare = r.rows.flatMap(x => x.marches).reduce((a, m) => a + m.layers.reduce((b, k) => b + (holds.get([k, m.x, m.y].join())?.cost ?? 0), 0), 0);
      log.push([life, 100 * truth / all / life, ops / life / grid[0] / grid[1], late, 100 * bare / all / life]); clock += life; view = next;
      layers = r.layers.map((l, k) => ({ ...l, cells: l.cells.map((c, j) => { const t = c && holds.get([k, l.x + j % l.w, l.y + Math.floor(j / l.w)].join()); return t ? (c.moves ? { ...c, cost: t.cost, spread: t.spread, p: t.p } : t) : null; }) })); }
    const tail = log.slice(3), T = tail.reduce((a, x) => a + x[0]!, 0), mean = (j: number) => tail.reduce((a, x) => a + x[j]! * x[0]!, 0) / T;
    console.log(`    planner: a new eye every ${(T / tail.length).toFixed(1)} frames, ${mean(1).toFixed(2)} % of a page marched a frame (${mean(4).toFixed(2)} without strips), ${mean(2).toFixed(2)} pages of texels put a frame, overdue at the end ${mean(3).toFixed(0)} tiles | frames each: ${log.map(x => x[0]).join(' ')} | % a frame: ${log.map(x => x[1]!.toFixed(1)).join(' ')}`);
  }
  if (process.env.GAP) {
    // One eye a page, renewed every F frames. A tile is moved over by its depths while it is good, MOVES times at most, or marched, EDGE texels past
    // every side where the neighbour stays. Tiles that last less than F are overdue by the end. And the plainest: a segment is marched whole when a twentieth of it is spent.
    const EDGE = +(process.env.EDGE ?? 8), whole = (f: number) => Array.from({ length: S }, (_, k) => { const c = own.filter(([x]) => x.k === k).sort((a, b) => a[2] - b[2]), l = c.reduce((a, [x]) => a + x.load, 0); let n = 0; const at = c.find(([x]) => (n += x.load) >= f * l); return at ? l / (2 * at[2]) : 0; }).reduce((a, b) => a + b, 0) / all;
    console.log(`    segments marched whole at a twentieth spent: ${(100 * whole(.05)).toFixed(2)} % a frame`);
    for (const F of (process.env.EYES ?? "6,12,24,48").split(",").map(Number)) { const cols = [3, 7].map(MOVES => { let sum = 0, tiles = 0, late = 0;
      for (let k = 0; k < S; k++) { const turn = new Map<string, number>(); own.forEach(([x, , n], i) => { if (x.k === k) turn.set(where[i]!.join(), 2 ** Math.floor(Math.log2(Math.max(1, Math.min(MOVES + 1, 2 * n / F))))); });
        own.forEach(([x, , n], i) => { if (x.k !== k) return; const [a, b] = where[i]!, mine = turn.get(where[i]!.join())!; let out = 0; if (2 * n < F) late += x.load; tiles += x.load / mine;
          for (const [u, v] of [[TILE, 0], [-TILE, 0], [0, TILE], [0, -TILE]] as const) { const next = turn.get([a + u, b + v].join()); if (next && next > mine) out += EDGE / TILE * (1 / mine - 1 / next); } sum += x.load * (1 / mine + out); }); }
      return `at most ${MOVES} moves: ${(100 * sum / all / F).toFixed(2)} % a frame (${(100 * tiles / all / F).toFixed(2)} without the strips), overdue ${(100 * late / all).toFixed(1)} %`; }); console.log(`    new eye every ${pad(F, 2)} frames,`, cols.join(' | ')); }
    const at = Array.from({ length: S }, (_, k) => { const c = own.filter(([x]) => x.k === k), w = c.reduce((a, [x]) => a + x.share * x.load, 0); return c.reduce((a, [x, y]) => a + x.share * x.load * y.across(x.t), 0) / w; });
    // Two eyes as far apart as a tile lives: what the content moves by between them, beside the plane's own point or on the image.
    const rows = own.map(([x, y, n]) => { const to = P[Math.min(LONG / 2, Math.max(1, Math.round(2 * n)))]!, from = P[0]!, own = y.cuts([at[x.k]!])[0]!, move = (t: number) => { const a = from(y.point(t)), b = to(y.point(t)); return [b[0]! - a[0]!, b[1]! - a[1]!]; }, still = move(own), ends = [x.t - 2 * x.sd, x.t + 2 * x.sd].map(move);
      return { load: x.load, share: x.share, plane: Math.max(...ends.map(e => Math.hypot(e[0]! - still[0]!, e[1]! - still[1]!))), image: Math.max(...ends.map(e => Math.hypot(e[0]!, e[1]!))) }; });
    const say = (what: string, set: typeof rows, key: 'plane' | 'image') => { const l = [...set].sort((a, b) => a[key] - b[key]), all = l.reduce((a, x) => a + x.load, 0); console.log('   ', what.padEnd(34), [.5, .9, .99].map(f => { let n = 0; return l.find(x => (n += x.load) >= f * all)![key].toFixed(2); }).join(' / '), 'texels: middle, 90 %, 99 % of the load'); };
    const seen = rows.filter(x => x.share > .05); for (const key of ['plane', 'image'] as const) { say(`gap, tiles on the ${key}`, rows, key); if (seen.length) say(`  of what is over 5 % of the light`, seen, key); }
  } } }
