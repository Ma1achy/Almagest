import { latticeMaterial } from '../../../core/random/lattice.twin';

export const lawsWgsl = /* wgsl */`
fn mh(x: i32, y: i32, z: i32, s: u32) -> u32 {
  return lattice_material(u32(x), u32(y), u32(z), s);
}
// Number nth of a thing with this hash, 0 to 1.
fn mr(what: u32, nth: i32) -> f32 { return f32(mh(i32(what), nth, 0, 77u)) / 16777216.0; }
// 1: as large as three pixels or more, drawn; 0: under one, gone into its mean.
fn shows(size: f32, fp: f32) -> f32 { return smoothstep(1.0, 3.0, size / max(fp, 1e-9)); }
// Share of a pixel past a border, d its distance in metres.
fn past_line(d: f32, fp: f32) -> f32 { return clamp(d / max(fp, 1e-6) + 0.5, 0.0, 1.0); }
fn lose(rough: f32, slope2: f32) -> f32 { return min(sqrt(rough * rough + slope2), 1.0); }
// Two surfaces side by side: the spread adds as squares.
fn mix_rough(a: f32, b: f32, t: f32) -> f32 { return sqrt(mix(a * a, b * b, t)); }
// The normal of a surface whose height rises by g for each metre.
fn bend(n: vec3f, g: vec3f) -> vec3f { return normalize(n - (g - n * dot(g, n))); }

// The grid of all noise stands askew: a floor or a wall that lay along it would cut it at one height and get more, or less, than its share.
fn askew(p: vec3f) -> vec3f { return vec3f(0.8 * p.y + 0.6 * p.z, -0.8 * p.x + 0.36 * p.y - 0.48 * p.z, -0.6 * p.x - 0.48 * p.y + 0.64 * p.z); }
fn upright(q: vec3f) -> vec3f { return vec3f(-0.8 * q.y - 0.6 * q.z, 0.8 * q.x + 0.36 * q.y - 0.48 * q.z, 0.6 * q.x - 0.48 * q.y + 0.64 * q.z); }
fn mh_four(words: vec4u) -> vec4u {
  let first = (words ^ ((words >> vec4u(15u)) & vec4u(0x1ffffu))) * 0x2C1B3C6Du;
  return (((first ^ ((first >> vec4u(12u)) & vec4u(0xfffffu))) * 0x297A2D39u) >> vec4u(8u)) & vec4u(0xffffffu);
}
// Smooth noise: slope for each cell (xyz) and value (w), -1 to 1.
fn wave3(at: vec3f, s: u32) -> vec4f {
  let p = askew(at);
  let i = floor(p);
  let f = p - i;
  let u = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
  let d = 30.0 * f * f * (f - 1.0) * (f - 1.0);
  let c = vec3u(vec3i(i));
  // source: the lattice sum is linear in each coordinate, so the four corners of a face differ by constants; a loop here multiplies the cost of every loop around it
  let face = vec4u(lattice_sum(c.x, c.y, c.z) + lattice_mul((s & 0xffffffu), 0x165667b1u)) + vec4u(0u, 0x8da6b343u, 0xd8163841u, 0x65bceb84u);
  let a = vec4f(mh_four(face)) / 8388608.0 - 1.0;
  let b = vec4f(mh_four(face + 0xcb1ab31fu)) / 8388608.0 - 1.0;
  let x0 = mix(a.x, a.y, u.x);
  let x1 = mix(a.z, a.w, u.x);
  let x2 = mix(b.x, b.y, u.x);
  let x3 = mix(b.z, b.w, u.x);
  let y0 = mix(x0, x1, u.y);
  let y1 = mix(x2, x3, u.y);
  let gx = mix(mix(a.y - a.x, a.w - a.z, u.y), mix(b.y - b.x, b.w - b.z, u.y), u.z);
  let gy = mix(x1 - x0, x3 - x2, u.z);
  return vec4f(upright(vec3f(gx, gy, y1 - y0) * d), mix(y0, y1, u.z));
}

// A broken or worn face: slope (xyz) and the spread of slope too fine to see (w). high: height of its bumps on a metre, falling as length to the
// 0.8 as on broken rock; big: its longest bump. Five lengths, each 0.3 of the last; one under a pixel costs no reads.
fn bumps(p: vec3f, high: f32, big: f32, fp: f32, s: u32) -> vec4f {
  var sum = vec4f(0.0);
  var l = max(big, 1e-4);
  for (var i = 0u; i < 5u; i++) {
    let steep = high * pow(l, -0.2);
    let f = shows(l, fp);
    if (f > 0.0 && high > 0.0) {
      let wave = wave3(p / l + vec3f(f32(i) * 17.3), s + i);
      heightM += wave.w * l * steep * f;
      sum += vec4f(wave.xyz * (steep * f), 0.0);
    }
    sum.w += (1.0 - f * f) * steep * steep * 1.18;
    l *= 0.3;
  }
  return sum;
}

fn ripplePhase(r: MaterialRow, q: vec2f) -> f32 {
  return 6.2831853 * (q.x / r.own[4] + 0.9 * wave3(vec3f(q / (5.0 * r.own[4]), 0.0), r.seed + 20u).w + 0.35 * wave3(vec3f(q / (1.7 * r.own[4]), 0.0), r.seed + 21u).w);
}

struct Cell { id: u32, edge: f32, to: vec3f, id2: u32, to2: vec3f }
fn cells2(p: vec2f, s: u32) -> Cell { return spacedCells(p, s, vec2f(0.0)); }
fn spacedCells(p: vec2f, s: u32, alignment: vec2f) -> Cell {
  let i = floor(p);
  var a = vec3f(9.0);
  var b = vec3f(9.0);
  var da = 99.0;
  var db = 99.0;
  var id = 0u;
  var other = 0u;
  for (var k = 0; k < 9; k++) {
    let x = k % 3 - 1;
    let y = k / 3 - 1;
    let h = mh(i32(i.x) + x, i32(i.y) + y, 0, s);
    let corner = i + vec2f(f32(x), f32(y));
    let centre = corner + 0.1 + 0.8 * vec2f(f32(h & 4095u), f32((h >> 12u) & 4095u)) / 4096.0;
    let to = vec3f(mix(centre, corner + 0.5, alignment) - p, 0.0);
    let d = dot(to, to);
    let first = d < da;
    let second = d < db;
    b = select(select(b, to, second), a, first);
    other = select(select(other, h, second), id, first);
    db = select(select(db, d, second), da, first);
    a = select(a, to, first);
    id = select(id, h, first);
    da = select(da, d, first);
  }
  return Cell(id, 0.5 * (db - da) / max(length(b - a), 1e-4), a, other, b);
}
// Eight middles, each within 0.3 of the centre of its cell.
fn cells3(at: vec3f, s: u32) -> Cell {
  let p = askew(at);
  let i = floor(p - 0.5);
  var a = vec3f(9.0);
  var b = vec3f(9.0);
  var da = 99.0;
  var db = 99.0;
  var id = 0u;
  var other = 0u;
  for (var k = 0; k < 8; k++) {
    let o = vec3f(f32(k & 1), f32((k >> 1u) & 1), f32((k >> 2u) & 1));
    let h = mh(i32(i.x + o.x), i32(i.y + o.y), i32(i.z + o.z), s);
    let to = i + o + 0.2 + 0.6 * vec3f(f32(h & 255u), f32((h >> 8u) & 255u), f32((h >> 16u) & 255u)) / 255.0 - p;
    let d = dot(to, to);
    let first = d < da;
    let second = d < db;
    b = select(select(b, to, second), a, first);
    other = select(select(other, h, second), id, first);
    db = select(select(db, d, second), da, first);
    a = select(a, to, first);
    id = select(id, h, first);
    da = select(da, d, first);
  }
  return Cell(id, 0.5 * (db - da) / max(length(b - a), 1e-4), a, other, b);
}

// Patches that cover \`share\` of a thing, about \`size\` across, with ragged borders; how much of this pixel they cover.
fn patches(p: vec3f, size: f32, share: f32, fp: f32, s: u32) -> f32 { return patches_of(p, size, share, 0.03, fp, s).w; }
// soft: how wide their border is, 0.03 for a broken edge, 0.3 for a cloud. xyz: the way in at the border, as long as 1 on it and 0 elsewhere.
fn patches_of(p: vec3f, size: f32, share: f32, soft: f32, fp: f32, s: u32) -> vec4f {
  let q = clamp(share, 0.0, 1.0);
  let f = shows(size, fp);
  if (q < 0.004 || q > 0.996 || f <= 0.0) { return vec4f(0.0, 0.0, 0.0, q); }
  let l = max(size, 1e-5);
  let v = 0.62 * wave3(p / l, s) + vec4f(0.837, 0.837, 0.837, 0.27) * wave3(p * (3.1 / l), s + 1u) + vec4f(1.067, 1.067, 1.067, 0.11) * wave3(p * (9.7 / l), s + 2u);
  let w = soft + 0.6 * fp / l;
  // source: v is spread as a logistic of width 0.172, and the soft border widens it by its own variance, w * w / 5, so the share stays what was asked
  let t = sqrt(0.172 * 0.172 + 0.0608 * w * w) * log((1.0 - q) / q);
  let c = smoothstep(t - w, t + w, v.w);
  return vec4f(v.xyz * (4.0 * c * (1.0 - c) * f * (0.03 / w) / max(length(v.xyz), 1e-4)), mix(q, c, f));
}

// A face laid flat along the axis it looks along most: level faces by x and y, walls by their level way and z. Courses lie level.
struct Flat { q: vec2f, u: vec3f, v: vec3f }
fn flat_of(p: vec3f, n: vec3f) -> Flat {
  let a = abs(n);
  let level = a.z >= max(a.x, a.y);
  let side = !level & (a.x > a.y);
  return Flat(select(select(p.xz, p.yz, side), p.xy, level), select(vec3f(1.0, 0.0, 0.0), vec3f(0.0, 1.0, 0.0), side), select(vec3f(0.0, 0.0, 1.0), vec3f(0.0, 1.0, 0.0), level));
}

// Which of the first k substances a piece is made of; all of it one, or their mean as pieces fall under a pixel (f: 1 to 0).
fn one_of(share: vec4f, k: u32, x: f32, f: f32) -> vec4f {
  let order = vec4u(0u, 1u, 2u, 3u);
  let own = select(vec4f(0.0), share, order < vec4u(k));
  let all = own.x + own.y + own.z + own.w;
  let some = all > 0.0;
  let w = own / select(1.0, all, some);
  let past = vec3f(w.x, w.x + w.y, w.x + w.y + w.z);
  let found = select(select(select(k - 1u, 2u, x < past.z && k > 3u), 1u, x < past.y && k > 2u), 0u, x < past.x && k > 1u);
  let one = select(vec4f(0.0), vec4f(1.0), order == vec4u(found));
  return select(vec4f(1.0, 0.0, 0.0, 0.0), mix(w, select(vec4f(1.0, 0.0, 0.0, 0.0), one, dot(w, one) > 0.0), f), some);
}
// Substance i of a material alone, or the first when a material leaves it out.
fn slot(r: MaterialRow, i: u32) -> vec4f {
  var w = vec4f(0.0);
  w[select(i, 0u, r.sub[i] == NO_ROW)] = 1.0;
  return w;
}
// Share of a pixel taken by a line, d metres from its middle: the exact mean, however thin the line.
fn line_of(d: f32, wide: f32, fp: f32) -> f32 {
  let w = max(fp, 1e-6);
  return clamp((0.5 * (wide + w) - d) / w, 0.0, min(1.0, wide / w));
}
`;

export function materialHash(x: number, y: number, z: number, s: number): number { return latticeMaterial(x, y, z, s); }
export const materialRandom = (h: number, k: number) => materialHash(h, k, 0, 77) / 16777216;
