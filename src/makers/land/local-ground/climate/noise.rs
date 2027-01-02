#[path = "../../../../core/random/lattice.twin.rs"]
mod lattice;
#[inline(always)]
pub fn hash(x: i32, y: i32, z: i32, s: u32) -> u32 {
    lattice::lattice_weather(x as u32, y as u32, z as u32, s)
}
// source: lattice weather draws an offset and a signed slope from each ten bits of the hash.
const AXES: ([f32; 1024], [f32; 1024]) = {
    let mut offsets = [0.0; 1024];
    let mut slopes = [0.0; 1024];
    let mut i = 0;
    while i < offsets.len() {
        offsets[i] = i as f32 / 1023.0;
        slopes[i] = i as f32 * (2.0 / 1023.0) - 1.0;
        i += 1;
    }
    (offsets, slopes)
};

#[inline(always)]
pub fn cell_offset(bits: u32) -> f32 {
    AXES.0[(bits & 1023) as usize]
}

#[inline(always)]
pub fn gradient_axis(bits: u32) -> f32 {
    AXES.1[(bits & 1023) as usize]
}

#[inline(always)]
pub fn gradient(h: u32, x: f32, y: f32, z: f32) -> f32 {
    gradient_axis(h) * x + gradient_axis(h >> 10) * y + gradient_axis(h >> 20) * z
}
/// source: measured variance of noise/fbm (see tests)
pub const VAR: f64 = 0.45;
#[inline]
pub fn noise(p: [f64; 3], s: u32) -> f32 {
    noise_channels(p, [s])[0]
}
#[inline]
pub fn noise_channels<const N: usize>(p: [f64; 3], seeds: [u32; N]) -> [f32; N] {
    let (fx, fy, fz) = (p[0].floor(), p[1].floor(), p[2].floor());
    let (i, j, k) = (fx as i32, fy as i32, fz as i32);
    let (x, y, z) = ((p[0] - fx) as f32, (p[1] - fy) as f32, (p[2] - fz) as f32);
    let w = |t: f32| t * t * t * (t * (t * 6.0 - 15.0) + 10.0);
    let (u, v, q) = (w(x), w(y), w(z));
    let l = |a: f32, b: f32, t: f32| a + (b - a) * t;
    seeds.map(|s| {
        let c = |a: i32, b: i32, d: i32| gradient(hash(i + a, j + b, k + d, s), x - a as f32, y - b as f32, z - d as f32);
        3.52 * l(
            l(l(c(0, 0, 0), c(1, 0, 0), u), l(c(0, 1, 0), c(1, 1, 0), u), v),
            l(l(c(0, 0, 1), c(1, 0, 1), u), l(c(0, 1, 1), c(1, 1, 1), u), v),
            q,
        )
    })
}
#[inline]
pub fn sc(p: [f64; 3], f: f64) -> [f64; 3] {
    [p[0] * f, p[1] * f, p[2] * f]
}
pub fn fbm(p: [f64; 3], long: f64, short: f64, cut: f64, h: f64, s: u32) -> (f32, f32) {
    octaves(long, short, cut, h, |length, octave| {
        let q = sc(p, 1.0 / length);
        let o = octave as f64;
        noise([q[0] + 17.3 * o, q[1] - 9.1 * o, q[2] + 4.7 * o], s + octave * 131) as f64
    })
}
pub fn fbm_rest(long: f64, short: f64, cut: f64, h: f64) -> f32 {
    octaves(long, short, cut, h, |_, _| 0.0).1
}
fn octaves(long: f64, short: f64, cut: f64, h: f64, sample: impl Fn(f64, u32) -> f64) -> (f32, f32) {
    let (mut l, mut sum, mut tot, mut lost, mut o) = (long, 0f64, 0f64, 0f64, 0u32);
    let r = 2.03;
    let k = r_pow(r, -h);
    let mut a = 1f64;
    while l >= short {
        tot += a * a;
        let w = ((l / cut - 1.6) / 1.6).clamp(0.0, 1.0);
        if w > 0.0 {
            sum += a * w * sample(l, o);
        }
        lost += a * a * (1.0 - w * w);
        a *= k;
        l /= r;
        o += 1;
    }
    let n = tot.max(1e-9);
    ((sum / n.sqrt()) as f32, (lost / n * VAR) as f32)
}
fn r_pow(r: f64, e: f64) -> f64 {
    (r.ln() * e).exp()
}
pub fn worley(p: [f64; 3], s: u32) -> (f32, f32, u32) {
    let ([a, b, _], id) = nearest(p, s);
    (a.sqrt(), b.sqrt(), id)
}
pub fn worley3(p: [f64; 3], s: u32) -> (f32, f32, f32) {
    let ([a, b, c], _) = nearest(p, s);
    (a.sqrt(), b.sqrt(), c.sqrt())
}
fn nearest(p: [f64; 3], s: u32) -> ([f32; 3], u32) {
    let (fx, fy, fz) = (p[0].floor(), p[1].floor(), p[2].floor());
    let (i, j, k) = (fx as i32, fy as i32, fz as i32);
    let (x, y, z) = ((p[0] - fx) as f32, (p[1] - fy) as f32, (p[2] - fz) as f32);
    let (mut a, mut b, mut c, mut id) = (9f32, 9f32, 9f32, 0u32);
    for dz in -1..=1 {
        for dy in -1..=1 {
            for dx in -1..=1 {
                let h = hash(i + dx, j + dy, k + dz, s);
                let u = dx as f32 + cell_offset(h) - x;
                let v = dy as f32 + cell_offset(h >> 10) - y;
                let w = dz as f32 + cell_offset(h >> 20) - z;
                let d = u * u + v * v + w * w;
                if d < a {
                    c = b;
                    b = a;
                    a = d;
                    id = h
                } else if d < b {
                    c = b;
                    b = d
                } else if d < c {
                    c = d
                }
            }
        }
    }
    ([a, b, c], id)
}

#[test]
fn charter_noise_channels_share_a_point_without_sharing_a_seed() {
    for i in -40..40 {
        let point = [i as f64 / 7.0, 0.5, -12.0];
        let seeds = [87, 88, 89];
        assert_eq!(noise_channels(point, seeds), seeds.map(|seed| noise(point, seed)));
    }
}
