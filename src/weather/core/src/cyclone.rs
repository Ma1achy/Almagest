//! The cloud of a hurricane, drawn in the storm's own polar frame.
//!
//! Lengths follow measurement: a bowl of an eye whose wall leans outward by about 45 degrees, a shield whose edge is combed into
//! spokes 10-20 km apart (Knox 2010, Isabel; Talim 2017 study), bands that wind in at 10-20 degrees, cells that grow inward.
//! Cells sit on rings. Each ring turns rigidly with the wind at its radius, so cells are carried round exactly and never sheared;
//! each cell is born, grows and fades on its own clock, so nothing jumps.
use crate::m::{mix, smooth};
use crate::noise::*;
use crate::weather::{cross, dot, frame, Storm, V};
use std::f32::consts::TAU;

/// What the storm puts into one column. Optical depths, heights in km.
#[derive(Clone, Copy, Default, Debug)]
pub struct Core {
    pub deep: f32, pub top: f32, pub base: f32,
    pub ice: f32, pub ice_top: f32, pub ice_thick: f32,
    pub low: f32, pub low_top: f32,
    /// Share of the ordinary weather that is left here, deep and shallow: none in the core, all of it outside.
    pub calm: f32, pub shallow: f32,
    /// How heaped (rather than smooth) the deep cloud is, and the rain under it.
    pub heap: f32, pub rain: f32,
}

/// Wind round the centre, m/s, at r km: rises to vmax at rm, then falls as r^-0.6.
pub fn swirl(s: &Storm, r: f32) -> f32 {
    let x = r / (s.rm as f32 * 1e-3);
    s.vmax as f32 * if x < 1.0 { x } else { x.powf(-0.6) * (-(r / 900.0).powi(2)).exp() }
}
/// Turning rate, radians an hour.
fn omega(s: &Storm, r: f32) -> f32 { swirl(s, r.max(4.0)) * 3.6 / r.max(4.0) }

/// Noise that is long along r and fine in angle: `n` waves round the circle, `m` along each e-fold of radius.
fn spokes(th: f32, lr: f32, n: f32, m: f32, s: u32) -> f32 {
    let k = n / TAU;
    noise([(th.cos() * k) as f64, (th.sin() * k) as f64, (lr * m) as f64], s)
}
/// Isotropic noise in the plane of the storm.
fn plane(x: f32, y: f32, l: f32, z: f32, s: u32) -> f32 { noise([(x / l) as f64, (y / l) as f64, z as f64], s) }

/// Cells on turning rings of width w km. Calls f(dr, dt, hash, life weight) with the offset to each near cell, km, outward and along the wind.
fn ringcells(s: &Storm, r: f32, th: f32, w: f32, hours: f64, life: f64, seed: u32, mut f: impl FnMut(f32, f32, u32, f32)) {
    let i0 = (r / w).floor() as i32;
    for i in (i0 - 1).max(0)..=i0 + 1 {
        let rc = (i as f32 + 0.5) * w;
        let n = (TAU * rc / w).round().max(3.0) as i32;
        let turn = (omega(s, rc) as f64 * hours).rem_euclid(TAU as f64) as f32;
        let a = ((th - turn) / TAU).rem_euclid(1.0) * n as f32;
        let j0 = a.floor() as i32;
        for j in j0 - 1..=j0 + 1 {
            let jj = j.rem_euclid(n);
            // each place has its own clock; a new cell stands elsewhere in the place
            let h0 = hash(i, jj, 11, seed);
            let clock = hours / life + (h0 & 0xffff) as f64 / 65536.0;
            let id = clock.floor(); let age = (clock - id) as f32;
            let h = hash(i, jj, id as i32, seed ^ 0x51ab);
            let (u, v) = ((h & 1023) as f32 / 1023.0, (h >> 10 & 1023) as f32 / 1023.0);
            let dr = r - (i as f32 + 0.10 + 0.80 * v) * w;
            let dt = (a - (j as f32 + 0.05 + 0.90 * u)) / n as f32 * TAU * r;
            f(dr, dt, hash(i, jj, id as i32, seed ^ 0x77c1), (std::f32::consts::PI * age).sin().powf(0.7));
        }
    }
}

/// A heap made of a main dome and lesser ones round it, strung out along the second axis. Height 0..1 and depth inside its hull 0..1.
pub fn clump(h: u32, x: f32, y: f32, rad: f32, n: u32, out: f32) -> (f32, f32) {
    let (mut hh, mut mm) = (0f32, 0f32);
    for i in 0..n {
        let u = hash(h as i32, i as i32, 5, 3);
        let (a, l, s) = if i == 0 { (0.0, 0.0, 0.8) } else { ((u & 255) as f32 * 0.02454, rad * (0.35 + 0.85 * (u >> 8 & 255) as f32 / 255.0), 0.22 + 0.42 * ((u >> 16 & 255) as f32 / 255.0).powi(2)) };
        let (dx, dy) = (x - l * a.cos(), y - out * l * a.sin()); let z = 1.0 - (dx * dx + dy * dy) / (rad * s).powi(2);
        if z > 0.0 { hh = hh.max(z.powf(0.45) * (0.45 + 0.6 * s)); mm = 1.0 - (1.0 - mm) * (1.0 - z); }
    }
    (hh, mm)
}

/// Texel tx and hours decide what is drawn. None outside the storm.
pub fn core(s: &Storm, d: V, radius: f64, tx: f32, hours: f64) -> Option<Core> {
    let q = dot(d, s.c); if q < 0.985 { return None }
    let r = (cross(s.c, d).iter().map(|a| a * a).sum::<f64>().sqrt().atan2(q) * radius) as f32;
    let rm = (s.rm * 1e-3 * s.size) as f32; let x = r / rm; if x > 27.0 { return None }
    let (ce, cn) = frame(s.c);
    // angle grows with the wind, in both halves of the planet
    let th = dot(d, cn).atan2(dot(d, ce)) as f32 * s.sign as f32;
    let lr = (x + 0.3).ln(); let sd = s.seed * 1000;
    let seen = |l: f32| 1.0 - smooth(0.16, 0.42, tx / l);
    // the pattern of bands turns slower than the wind that blows through it: once in 11 hours
    let slow = ((hours - 48.0) * std::f64::consts::TAU / 11.0) as f32;
    // place in a frame wound into a trailing spiral; k: tightness (pitch = atan 1/k)
    let wound = |k: f32, turn: f32| { let a = th - turn + k * lr; (r * a.cos(), r * a.sin()) };
    let mut o = Core { base: 0.6, ..Default::default() };

    // ---- bands: long arcs winding in at some 15 degrees, no two alike
    let ph = th - slow + 3.6 * lr;
    let big = plane(r * (th - slow).cos(), r * (th - slow).sin(), 260.0, 3.3, sd + 1);
    let bw = |a: f32, m: f32, s: u32| noise([((ph + 0.30 * big).cos() * a) as f64, ((ph + 0.30 * big).sin() * a) as f64, (lr * m) as f64], sd + s);
    let bands = 1.05 * bw(0.75, 0.55, 2) + 0.70 * bw(1.7, 1.0, 3) + 0.42 * bw(3.6, 1.9, 4) + 0.20 * bw(7.5, 3.5, 5);
    let lop = 0.30 * (th - slow * 0.2 - 0.9).cos(); // more cloud on one side, as wind shear makes it

    // ---- the eye: a bowl. Its rim is scalloped by small whirls that run round with the wind
    let re = 0.60 * rm; let spin = omega(s, re * 1.25) as f64 * 0.7 * hours; let a5 = th - (spin % (std::f64::consts::TAU)) as f32;
    let scal = 0.055 * (5.0 * a5 + 0.6 * (2.0 * a5).sin()).cos() + 0.05 * spokes(a5, 0.0, 9.0, 0.0, sd + 9);
    let rim = re * (1.0 + scal);
    // height of the wall's face: steep at the foot, leaning back toward the top; 16 km climbed over about as much ground
    let climb = ((r - rim) / (0.58 * rm)).max(0.0);
    let face = 1.0 - (-climb * 1.15 - 0.55 * climb * climb).exp();

    // ---- shield
    let edge = 6.6 + 1.9 * big + 1.2 * lop + 1.3 * bands.clamp(-1.0, 1.2);
    // outflow leaves with a cyclonic turn and bends back against it further out
    let str_ = th - slow * 0.35 + 0.95 * lr - 0.34 * lr * lr;
    let (mut fib, mut tot) = (0f32, 0f32);
    for (i, (n, a)) in [(17.0f32, 0.9f32), (43.0, 1.0), (97.0, 0.80), (215.0, 0.50), (480.0, 0.28), (1100.0, 0.16)].into_iter().enumerate() {
        tot += a * a; let l = TAU * r / n; let v = seen(l) * smooth(0.6, 2.5, l); if v > 0.0 { fib += a * v * spokes(str_ + 0.05 * big, lr, n, [1.6, 2.4, 3.6, 5.0, 7.0, 9.0][i], sd + 20 + i as u32); }
    }
    // strong in some places, faint in others, never an even comb
    let fib = fib * 1.49 / tot.sqrt() * smooth(-1.1, 0.9, 1.3 * plane(r * (th - slow).cos(), r * (th - slow).sin(), 170.0, 8.1, sd + 7) + 0.25);
    // inside, the same air is wound into fine curved striae
    let (sx, sy) = wound(2.1, (omega(s, r.max(rm)) as f64 * 0.0) as f32 + slow);
    let mut stri = 0f32; for (i, l) in [70.0f32, 34.0, 16.0, 8.0, 4.0].into_iter().enumerate() { let v = seen(l / 2.8); if v > 0.0 { stri += [0.55, 0.6, 0.55, 0.42, 0.3][i] * v * plane(sx, sy, l, 0.7 * i as f32, sd + 40 + i as u32) } }
    let out = x - edge;
    let comb = smooth(-4.0, 1.5, out);
    let dense = 1.0 - smooth(-3.8, 1.5, out + 0.8 * fib * comb + 0.55 * stri);
    let veil = (1.0 - smooth(-1.0, 7.5, out + (2.0 + 1.6 * bands.clamp(-1.0, 1.0)) * fib)) * (0.75 * fib).exp();
    // the bare ring between shield and outer bands, and gaps along the bands
    o.ice = (46.0 * dense * dense + 2.6 * veil * (0.55 * bands).exp()) * smooth(0.55, 0.9, face);
    let mut zs = 16.3 - 0.36 * (x - 1.5).max(0.0) + 0.17 * stri * (0.35 + 0.65 * smooth(1.2, 3.0, x)) * smooth(-0.9, 1.0, big + 0.4) + 0.20 * bands.clamp(-1.0, 1.0) * smooth(1.5, 3.5, x) + 0.09 * fib * comb;
    // cell walls are ragged: the place of reading is stirred at sizes down to the texel
    let (px, py) = (r * (th - slow).cos(), r * (th - slow).sin());
    let stir = |k: u32| { let mut v = 0f32; for (i, l) in [13.0f32, 6.0, 2.8, 1.3, 0.6].into_iter().enumerate() { if seen(l * 0.6) > 0.0 { v += 0.13 * l * seen(l * 0.6) * plane(px, py, l, 2.9 + 0.4 * i as f32, sd + 100 + 7 * k + i as u32) } } v };
    let (qr, qt) = (stir(0), stir(1));
    // the canopy near the wall is made of tops that boil up and flatten
    let boil = { let mut b = 0f32; for (i, l) in [26.0f32, 12.0, 5.5, 2.6].into_iter().enumerate() { let v = seen(l * 0.45); if v > 0.0 { let (a, _, _) = worley([((sx + qr) / l) as f64, ((sy + qt) / l) as f64, 0.37 * i as f64], sd + 55 + i as u32); b += [0.5, 0.5, 0.42, 0.3][i] * v * (0.52 - a) * 3.0 } } b };
    zs += 0.30 * boil * (0.35 + 0.65 * smooth(-0.8, 0.9, big + 0.7 * bands)) * (1.0 - smooth(3.0, 6.5, x - 0.9 * bands));

    // ---- cells: rings of them, large ones inside, small ones outside; they join where the band is strong
    let fill = (0.62 * bands + 0.55 * lop + 0.10 - 0.055 * (x - 4.0).max(0.0)).clamp(-1.5, 1.4);
    let inner = 1.0 - smooth(2.2, 6.0, x); let far = 1.0 - smooth(12.0, 24.0, x);
    let (mut dome, mut tc, mut ht, mut hail, mut anv) = (0f32, 0f32, 0f32, 0f32, 0f32); let mut over = 0f32;
    for (i, (w, life)) in [(44.0f32, 4.0f64), (21.0, 2.4), (10.0, 1.5), (5.0, 0.9)].into_iter().enumerate() {
        let v = seen(w * 0.45); if v <= 0.0 { continue }
        // which sizes live here: the largest only near the core
        let here = [1.0 - smooth(5.0, 11.0, x), 1.0 - smooth(9.0, 17.0, x), 1.0, 1.0][i];
        ringcells(s, r, th, w, hours, life, sd + 60 + i as u32, |dr, dt, h, k| { let (dr, dt) = (dr + qr, dt + qt);
            let a = (h & 255) as f32 / 255.0; let b = (h >> 8 & 255) as f32 / 255.0; let c = (h >> 16 & 255) as f32 / 255.0;
            let p = [0.62f32, 0.75, 0.80, 0.72][i] * here * smooth(-0.30, 0.95, fill + 0.12 * i as f32); let g = smooth(0.0, 0.22, p - a) * k;
            if g <= 0.0 { return }
            let rad = w * (0.24 + 0.42 * b * b) * (0.45 + 0.55 * g); let (hh, mm) = clump(h, dr, dt, rad, [14, 11, 8, 6][i], 1.5 + 0.8 * c);
            if hh > 0.0 {
                let h = [13.5f32, 10.5, 6.5, 3.2][i] * (0.55 + 0.55 * c) * (0.5 + 0.5 * g) * (1.0 - 0.018 * x.min(20.0));
                let zt = 0.8 + h * hh; ht = ht.max(zt * v.powf(0.5)); let t_ = v * [70.0f32, 52.0, 30.0, 14.0][i] * smooth(0.0, 0.6, mm) * hh * g; tc = 1.0 - (1.0 - tc) * (1.0 - mm * v); dome = dome.max(t_); hail = hail.max(t_ * smooth(4.0, 9.0, zt)); }
            // its ice, blown outward and round
            if i < 2 { let (u, t) = ((dr - 0.7 * rad) / (2.6 * rad), dt / (2.2 * rad)); let z = 1.0 - (u * u + t * t) * (1.0 + 0.5 * fib); if z > 0.0 { anv = anv.max(v * g * z * [7.0, 4.5][i] * (0.6 * fib).exp()); } }
        });
    }
    // towers that push through the shield: in the wall, and along one strong band
    for (i, w) in [(0u32, 17.0f32), (1, 8.5), (2, 4.2)] {
        let v = seen(w * 0.4); if v <= 0.0 { continue }
        ringcells(s, r, th, w, hours, [1.6, 1.0, 0.7][i as usize], sd + 80 + i, |dr, dt, h, k| { let (dr, dt) = (dr + qr, dt + qt);
            let a = (h & 255) as f32 / 255.0; let b = (h >> 8 & 255) as f32 / 255.0;
            let wall = (-((x - 1.55) / 0.55).powi(2)).exp(); let arm = smooth(0.25, 1.1, bands + 0.6 * lop) * (1.0 - smooth(3.5, 6.0, x));
            let p = (0.42 * wall * (1.0 + 1.2 * lop) + 0.40 * arm) * [0.8, 1.0, 1.1][i as usize]; let g = smooth(0.0, 0.2, p - a) * k; if g <= 0.0 { return }
            let rad = w * (0.26 + 0.24 * b); let (z, _) = clump(h, dr, dt, rad, 9, 1.4); if z > 0.0 { over = over.max(v * g * z.powf(1.3) * [1.5, 1.05, 0.6][i as usize] * (0.6 + 0.6 * b)); }
        });
    }
    zs += over * (1.0 + 0.45 * boil).max(0.2);
    // cloud between the cells of a strong band: layers of middle height, thin at the rims
    let strat = soft(0.75 * bands + 0.45 * lop + 0.22 * stri - 0.10 - 0.06 * (x - 5.0).max(0.0), 0.02) * far;
    let body = (1.0 - smooth(3.2, 6.8, x - 0.8 * bands - 0.35 * stri)).max(0.0);
    let bowl = 0.4 + (zs - 0.4) * face;

    o.deep = smooth(0.02, 0.30, face) * (72.0 * body) + (8.0 * strat.min(1.6).powi(2) * (0.35 * stri).exp() + dome * far) * (1.0 - 0.6 * body) * smooth(0.7, 1.0, face);
    let out_top = ht.max(1.2 + 5.2 * strat.min(1.3) * (1.0 + 0.10 * stri));
    o.top = mix(out_top, zs - 0.6, smooth(0.15, 0.75, body)).min(bowl.max(1.0));
    o.ice += anv * (1.0 - dense) * smooth(0.7, 1.0, face); o.ice_top = bowl.max(1.0).max(ht * smooth(8.0, 12.0, ht)); o.ice_thick = (0.7 + 1.5 * dense).min(0.6 * o.ice_top);
    o.heap = mix(smooth(0.0, 0.25, tc) * 0.9, 0.30 + 0.4 * inner * smooth(0.0, 0.4, over), body); o.rain = 0.6 * o.deep.min(90.0) * mix(smooth(2.0, 20.0, hail), 1.0, body);

    // ---- floor of the eye: broken low cloud turning with the wind, a heaped knot in the middle, clear lanes
    if r < rim * 1.25 {
        let ex = r / rim; let turn = (spin * 1.2 % std::f64::consts::TAU) as f32; let a = th - turn + 1.9 * (1.0 - ex) * (1.0 - ex) + 1.4 * ex; let (px, py) = (r * a.cos(), r * a.sin());
        let mut n = 0f32; for (i, l) in [15.0f32, 7.0, 3.3, 1.6, 0.8].into_iter().enumerate() { let v = seen(l * 0.8); if v > 0.0 { n += [0.75, 0.62, 0.45, 0.30, 0.2][i] * v * plane(px, py, l, 0.3 * i as f32, sd + 90 + i as u32) } }
        let hub = (-(ex / 0.30).powi(2)).exp(); let lane = (-((ex - 0.55) / 0.16).powi(2)).exp();
        let c = soft(0.95 * n + 0.75 * hub - 0.42 * lane + 0.30 * smooth(0.65, 1.0, ex) - 0.02, 0.02) * (1.0 - smooth(1.05, 1.22, ex));
        o.low = 13.0 * c.min(1.5).powf(1.3); o.low_top = 0.75 + 0.7 * c.min(1.4) + 0.9 * hub * c.min(1.0);
    }
    o.calm = smooth(9.0, 22.0, x); o.shallow = smooth(4.5, 11.0, x);
    Some(o)
}
