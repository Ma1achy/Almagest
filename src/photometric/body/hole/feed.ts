/**
 * What falls into a disc: the bound half of a torn star, coming back as a stream on a near-parabola, the bulge and spray where it lands, and the shocks it drives. From cloud/disc-volume-3 (disc-volume/feed.py, `debris`, `shape`, `stream`); the
 * shader reads it in disc.wgsl. Lengths in GM/c^2.
 */
export interface Debris { /** nearest to the hole */ near: number; /** how far out the stream is drawn */ reach: number; bulge: number; spray: number; depth: number; /** half width over the reach */ width: number; /** K far out, near the disc, where it lands */ far: number; end: number; spot: number; shock: number }
/** The study's (jobs/others.json, D-tde). */
export const TORN_STAR: Debris = { near: 47, reach: 700, bulge: .8, spray: 3, depth: 6, width: .014, far: 16000, end: 30000, spot: 60000, shock: .5 };
/** Points of the path, as many as the study's: the noise in the stream goes by its time of flight, so a coarser one moves it. */
export const PATH = 420, FEED_HEAD = 4, FEED_ROWS = FEED_HEAD + 2 * PATH;
/** Head rows, then two a point of the path: place and speed, then time and width, all over the reach. */
export function feedRows(e: Debris, rout: number): Float32Array<ArrayBuffer> {
  const out = new Float32Array(4 * FEED_ROWS), A = e.reach, rd = rout / A, p = e.near / A, from = Math.acos(Math.max(2 * p - 1, -1)), n = PATH, at: { x: number; y: number; vx: number; vy: number; t: number; w: number; r: number }[] = [], c = Math.cos(from), s = Math.sin(from); let t = 0;
  for (let i = 0; i < n; i++) {
    const th = -(from + (.02 - from) * i / (n - 1)), r = 2 * p / (1 + Math.cos(th)), v = Math.sqrt(2 / r), slope = 2 * p * Math.sin(th) / (1 + Math.cos(th)) ** 2, l = Math.hypot(slope, r), x = r * Math.cos(th), y = r * Math.sin(th), vx = (slope * Math.cos(th) - y) / l * v, vy = (slope * Math.sin(th) + x) / l * v;
    const q = { x: x * c - y * s, y: x * s + y * c, vx: vx * c - vy * s, vy: vx * s + vy * c }, last = at[i - 1]; if (last) t += Math.hypot(q.x - last.x, q.y - last.y) / v; at.push({ ...q, t, w: Math.min(1.1, Math.max(.25, 1.1 * r ** .6)), r });
  }
  const hit = at.find(q => q.r < rd) ?? at[n - 1]!;
  out.set([A, rout, Math.atan2(hit.y, hit.x), .97, e.shock, e.bulge, e.spray, e.spot, e.width, e.depth, e.far, e.end, 0, 0, 0, 0]);
  for (let k = 0; k < PATH; k++) { const q = at[k]!; out.set([q.x, q.y, q.vx, q.vy, q.t, q.w, 0, 0], 4 * (FEED_HEAD + 2 * k)); }
  return out;
}
/** The stream's own clock, its unit the time a body takes round at its reach over 2 pi; over after 1024, where the noise has moved on by whole steps. `seconds` since the clock's zero, `unitS`: of GM/c^3. */
export const feedTime = (e: Debris, seconds: number, unitS: number) => (seconds / unitS * e.reach ** -1.5) % 1024;
