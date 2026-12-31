// source: Runions, Lane and Prusinkiewicz 2007, space colonisation; cloud/living-places adea8756b, living-ground/grow.ts
import type { Rand, Vector3 } from './kit';
import { len, noise } from './kit';
import type { Skel } from './grow';

type Metres = number;
interface Growth { reachM: Metres; killM: Metres; stepM: Metres; up: number; crook: number }

const MOST_ROUNDS = 420, MOST_NODES = 60000, MOST_ORDER = 6;
// source: OURS, a shoot that turns by less than this from the one before it on the same node has nothing new to reach
const SAME_WAY = 0.93;

const inverse = (x: number, y: number, z: number) => { const squared = x * x + y * y + z * z; return 1 / ((squared === 0 ? len([x, y, z]) : Math.sqrt(squared)) || 1); };

class Room {
  pulledIn = new Int32Array(0); pull = new Float64Array(0); pulled = new Int32Array(0);
  shot = new Uint8Array(0); last = new Float64Array(0);
  stuck = new Uint8Array(0); nearest = new Int32Array(0);
  near = new Int32Array(0); dist = new Float64Array(0); gone = new Uint8Array(0); at = new Float64Array(0);

  begin(marks: number, nodes: number) {
    if (this.near.length < marks) { this.near = new Int32Array(marks); this.dist = new Float64Array(marks); this.gone = new Uint8Array(marks); this.at = new Float64Array(3 * marks); }
    this.nodes(nodes);
    this.pulledIn.fill(-1);
    this.shot.fill(0);
    this.stuck.fill(0);
  }
  nodes(count: number) {
    if (this.shot.length >= count) return;
    const wide = Math.max(4096, 2 * count), longer = <T extends Int32Array | Uint8Array | Float64Array>(to: T, from: T) => { to.set(from as never); return to; };
    this.pull = longer(new Float64Array(3 * wide), this.pull);
    this.pulled = longer(new Int32Array(wide), this.pulled);
    this.pulledIn = longer(new Int32Array(wide).fill(-1), this.pulledIn);
    this.shot = longer(new Uint8Array(wide), this.shot);
    this.last = longer(new Float64Array(3 * wide), this.last);
    this.stuck = longer(new Uint8Array(wide), this.stuck);
    this.nearest = longer(new Int32Array(wide), this.nearest);
  }
}
const rooms: Room[] = [];

export function* colonising(K: Skel, marks: readonly Vector3[], growth: Growth, R: Rand): Generator<undefined, void> {
  if (!marks.length) return;
  const room = rooms.pop() ?? new Room();
  try { yield* reaching(K, marks, growth, R, room); }
  finally { rooms.push(room); }
}

function* reaching(K: Skel, marks: readonly Vector3[], { reachM, killM, stepM, up, crook }: Growth, R: Rand, room: Room): Generator<undefined, void> {
  const count = marks.length;
  room.begin(count, K.n);
  const { near, dist, gone, at } = room, cellM = Math.max(killM * 1.5, reachM / 6);
  near.fill(-1, 0, count); dist.fill(reachM * reachM, 0, count); gone.fill(0, 0, count);
  const lo: Vector3 = [1e9, 1e9, 1e9], hi: Vector3 = [-1e9, -1e9, -1e9];
  for (let i = 0; i < count; i++) for (let a = 0; a < 3; a++) { const x = at[3 * i + a] = marks[i]![a]!; lo[a] = Math.min(lo[a]!, x); hi[a] = Math.max(hi[a]!, x); }
  const [nx, ny, nz] = [0, 1, 2].map(a => Math.floor((hi[a]! - lo[a]!) / cellM) + 1) as Vector3;
  const cellOf = (i: number) => (Math.floor((at[3 * i + 2]! - lo[2]) / cellM) * ny + Math.floor((at[3 * i + 1]! - lo[1]) / cellM)) * nx + Math.floor((at[3 * i]! - lo[0]) / cellM);
  const first = new Int32Array(nx * ny * nz + 1), list = new Int32Array(count);
  for (let i = 0; i < count; i++) first[cellOf(i) + 1]!++;
  for (let i = 1; i < first.length; i++) first[i]! += first[i - 1]!;
  const fill = first.slice();
  for (let i = 0; i < count; i++) list[fill[cellOf(i)]!++] = i;

  const wide = Math.ceil(reachM / cellM), killed = killM * killM;
  function see(node: number, cells: number) {
    const [px, py, pz] = K.P[node]!, a = Math.floor((px - lo[0]) / cellM), b = Math.floor((py - lo[1]) / cellM), c = Math.floor((pz - lo[2]) / cellM), x0 = Math.max(0, a - cells), x1 = Math.min(nx - 1, a + cells);
    if (x0 > x1) return;
    for (let z = Math.max(0, c - cells); z <= Math.min(nz - 1, c + cells); z++) for (let y = Math.max(0, b - cells); y <= Math.min(ny - 1, b + cells); y++) {
      const row = (z * ny + y) * nx;
      for (let j = first[row + x0]!; j < first[row + x1 + 1]!; j++) {
        const i = list[j]!;
        if (gone[i]) continue;
        const u = at[3 * i]! - px, v = at[3 * i + 1]! - py, w = at[3 * i + 2]! - pz, d = u * u + v * v + w * w;
        if (d < dist[i]!) { dist[i] = d; near[i] = node; }
        if (d < killed) gone[i] = 1;
      }
    }
  }
  for (let i = 0; i < K.n; i++) if (K.ord[i]! > 0 || K.P[i]![2] > 0.5 * K.base) see(i, wide);

  const bent = 0.2 + 0.6 * crook, waveM = stepM * 6;
  let anyStuck = false;
  for (let round = 0; round < MOST_ROUNDS; round++) {
    if (!(round & 3)) yield;
    if (anyStuck) { letGo(room, count, K.n); anyStuck = false; }
    const drawn = drawing(K, room, count, round);
    if (drawn < 0) break;
    const was = K.n;
    room.nodes(was + drawn);
    const { pull, pulled, shot, last, stuck } = room;
    for (let k = 0; k < drawn; k++) {
      const n = pulled[k]!, p = K.P[n]!, u = K.up[n]!;
      let ax = 0, ay = 0, az = 1;
      if (u >= 0) { const q = K.P[u]!; ax = p[0] - q[0]; ay = p[1] - q[1]; az = p[2] - q[2]; const s = inverse(ax, ay, az); ax *= s; ay *= s; az *= s; }
      const s = inverse(pull[3 * n]!, pull[3 * n + 1]!, pull[3 * n + 2]!), q0 = p[0] / waveM, q1 = p[1] / waveM, q2 = p[2] / waveM;
      let dx = pull[3 * n]! * s + 0.45 * ax + 0.12 * (R.u() - 0.5) + bent * noise(q0, q1, q2, 81);
      let dy = pull[3 * n + 1]! * s + 0.45 * ay + 0.12 * (R.u() - 0.5) + bent * noise(q0, q1, q2, 82);
      let dz = pull[3 * n + 2]! * s + 0.45 * az + up + bent * noise(q0, q1, q2, 83);
      const one = inverse(dx, dy, dz);
      dx *= one; dy *= one; dz *= one;
      if (shot[n] && last[3 * n]! * dx + last[3 * n + 1]! * dy + last[3 * n + 2]! * dz > SAME_WAY) { stuck[n] = 1; anyStuck = true; continue; }
      const branches = shot[n] || ax * dx + ay * dy + az * dz < 0.6;
      shot[n] = 1; last[3 * n] = dx; last[3 * n + 1] = dy; last[3 * n + 2] = dz;
      K.node([p[0] + stepM * dx, p[1] + stepM * dy, p[2] + stepM * dz], n, Math.min(K.ord[n]! + (branches ? 1 : 0), MOST_ORDER));
    }
    for (let i = was; i < K.n; i++) see(i, Math.min(wide, round < 4 ? wide : 3));
    if (K.n > MOST_NODES) break;
  }
}

function drawing(K: Skel, { near, gone, at, pull, pulled, pulledIn }: Room, count: number, round: number): number {
  let drawn = 0, live = 0;
  for (let i = 0; i < count; i++) {
    const n = near[i]!;
    if (gone[i] || n < 0) continue;
    live++;
    const p = K.P[n]!, x = at[3 * i]! - p[0], y = at[3 * i + 1]! - p[1], z = at[3 * i + 2]! - p[2], s = inverse(x, y, z);
    if (pulledIn[n] === round) { pull[3 * n]! += x * s; pull[3 * n + 1]! += y * s; pull[3 * n + 2]! += z * s; continue; }
    pulledIn[n] = round; pulled[drawn++] = n;
    pull[3 * n] = x * s; pull[3 * n + 1] = y * s; pull[3 * n + 2] = z * s;
  }
  return live ? drawn : -1;
}

function letGo({ near, dist, gone, stuck, nearest }: Room, count: number, nodes: number) {
  nearest.fill(-1, 0, nodes);
  for (let i = 0; i < count; i++) {
    const n = near[i]!;
    if (gone[i] || n < 0 || !stuck[n]) continue;
    if (nearest[n]! < 0 || dist[i]! < dist[nearest[n]!]!) nearest[n] = i;
  }
  for (let n = 0; n < nodes; n++) { if (nearest[n]! >= 0) gone[nearest[n]!] = 1; stuck[n] = 0; }
}
