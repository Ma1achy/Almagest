// The picture: paths from the eye through true shapes, sun and sky by their own light, every bounce with its colour. No denoiser.
use crate::{air::*, cache::*, m::*, noise::*, scene::*};
use std::sync::atomic::{AtomicUsize, Ordering::Relaxed};
#[derive(Clone, Copy, PartialEq)] pub enum Look { Full, /** one grey for all: is the light and shape right? */ Grey, /** colour alone in even light */ Flat }
#[derive(Clone, Copy)] pub struct Cam { pub eye: V, pub fwd: V, /** focal length on 36 mm wide film, mm */ pub lens: f32, /** opening, m, and distance of focus, m */ pub open: f32, pub focus: f32, pub w: usize, pub h: usize }
impl Cam { pub fn px(&self) -> f32 { 36.0 / self.lens / self.w as f32 } }
/// Laine and Karras' hash: each bit changed only by the bits below it, which is a random flip of every branch of the binary tree.
#[inline] fn branch(mut x: u32, seed: u32) -> u32 { x = x.wrapping_add(seed); x ^= x.wrapping_mul(0x6c50b47c); x ^= x.wrapping_mul(0xb82f1e52); x ^= x.wrapping_mul(0xc7afe638); x ^= x.wrapping_mul(0x8d22f6e6); x }
#[inline] fn owen(x: u32, seed: u32) -> u32 { branch(x.reverse_bits(), seed).reverse_bits() }
#[inline] fn mixed(h: u32, k: u32) -> u32 { let mut x = h ^ k.wrapping_mul(0x9e3779b9); x = (x ^ (x >> 16)).wrapping_mul(0x45d9f3b); x = (x ^ (x >> 16)).wrapping_mul(0x45d9f3b); x ^ (x >> 16) }
/// Sample k of a well-spread set in the square. Each pixel and each use walks its own set in its own order, so that no two uses are tied to each other
/// (after Burley 2020: Sobol's first two dimensions, order and digits both scrambled). A shared sequence with shifted starts looks as good in one use and never settles over several.
#[inline] fn pair(k: u32, h: u32, use_: u32) -> (f32, f32) { let q = mixed(h, use_ + 1); let i = owen(k, q); let x = i.reverse_bits(); let mut y = 0u32; let mut v = 1u32 << 31; let mut n = i; while n != 0 { if n & 1 == 1 { y ^= v; } n >>= 1; v ^= v >> 1; } let f = |z: u32| (z >> 8) as f32 * (1.0 / 16777216.0); (f(owen(x, mixed(q, 11))), f(owen(y, mixed(q, 12)))) }
#[inline] fn disc(u: f32, v: f32) -> (f32, f32) { let (r, a) = (u.sqrt(), v * 6.2831853); (r * a.cos(), r * a.sin()) }
#[inline] fn lobe(n: V, u: f32, v: f32) -> V { let (x, y) = disc(u, v); let (t, b) = basis(n); (t * x + b * y + n * (1.0 - u).max(0.0).sqrt()).unit() }
#[inline] pub fn fresnel(c: f32, n: f32) -> f32 { let g = (n * n - 1.0 + c * c).max(0.0).sqrt(); let a = (g - c) / (g + c); let b = (c * (g + c) - 1.0) / (c * (g - c) + 1.0); 0.5 * a * a * (1.0 + b * b) }
/// Rough matte share toward l and v (Oren and Nayar, the qualitative form with energy kept by Fujii): sigma 0..1.
#[inline] fn matte(n: V, l: V, v: V, sg: f32) -> f32 { let (a, b) = (n.dot(l).max(0.0), n.dot(v).max(1e-3)); let s = l.dot(v) - a * b; let t = if s > 0.0 { a.max(b).max(1e-3) } else { 1.0 }; let k = 1.0 / (3.14159265 + (1.5707963 - 0.6666667) * sg); (1.0 + sg * s / t).max(0.0) * k }
/// Stone seen close: grain, pits and crusts of lichen finer than its corners. Seen parts only; `fp`: width of a pixel there, m.
fn worn(s: &mut Surf, fp: f32) { let q = s.own * s.big; let v = |l: f32| smooth(1.5, 4.0, l / fp); let mut c = 1.0; for (i, (l, a)) in [(0.05f32, 0.16f32), (0.018, 0.16), (0.006, 0.15), (0.002, 0.12)].iter().enumerate() { let k = v(*l); if k > 0.0 { let g = |p: V| gn(p * (1.0 / l), 500 + i as u32); let e = 0.25 * l; let g0 = g(q); c += a * k * g0; let t = V(g(q + V(e, 0.0, 0.0)) - g0, g(q + V(0.0, e, 0.0)) - g0, g(q + V(0.0, 0.0, e)) - g0) * (0.30 * k); s.n = (s.n - (t - s.n * t.dot(s.n))).unit(); } }
    let k = v(0.03); if k > 0.0 { let o = s.own * 40.0 + V::all(s.col.0 * 300.0); let h = fbm(q * 22.0 + o, 0.65, fp * 22.0, 520); let grey = smooth(0.18, 0.30, h) * k; s.col = mix(s.col, V(0.33, 0.33, 0.29), 0.55 * grey); let black = smooth(0.28, 0.36, fbm(q * 45.0 + o, 0.6, fp * 45.0, 521)) * k; s.col = mix(s.col, V(0.07, 0.068, 0.06), 0.65 * black); let gold = smooth(0.50, 0.56, fbm(q * 30.0 - o, 0.6, fp * 30.0, 522)) * k; s.col = mix(s.col, V(0.42, 0.22, 0.05), 0.7 * gold); }
    let l = s.col.lum(); let r = 0.5 + 0.7 * gn(q * 5.0, 523); s.col = mix(s.col, V(l * 1.05, l, l * 0.89), 0.6 * sat(r)) * c; }
pub struct Out { pub rgb: Vec<f32>, pub rays: u64 }
pub fn draw(sc: &Scene, air: &Air, cam: &Cam, spp: u32, look: Look, water: V, kept: Option<(&Cache, bool)>, guide: Option<&Guide>) -> Out {
    // kept: a store of light, and whether this pass fills it (whole paths, other random numbers) or reads it
    let fill = kept.map_or(false, |k| k.1); let salt = fill as u32 * 7777;
    let (w, h) = (cam.w, cam.h); let right = cam.fwd.cross(V(0.0, 0.0, 1.0)).unit(); let up = right.cross(cam.fwd); let px = cam.px(); let (st, sb) = basis(air.sun); let rays = AtomicUsize::new(0); let tile = 16; let (tw, th) = ((w + tile - 1) / tile, (h + tile - 1) / tile);
    // CROP=x0,y0,x1,y1 in shares of the picture: draw only that part
    let crop: Vec<f32> = std::env::var("CROP").ok().map(|c| c.split(',').map(|v| v.parse().unwrap()).collect()).unwrap_or(vec![0.0, 0.0, 1.0, 1.0]);
    let tiles = par(tw * th, |q| { let (x0, y0) = (q % tw * tile, q / tw * tile); let (fx, fy) = (x0 as f32 / w as f32, y0 as f32 / h as f32); if fx < crop[0] || fx > crop[2] || fy < crop[1] || fy > crop[3] { return vec![]; } let (x1, y1) = ((x0 + tile).min(w), (y0 + tile).min(h)); let mut o = Vec::with_capacity(tile * tile); let mut nr = 0usize;
        for y in y0..y1 { for x in x0..x1 { let id = hash(x as i32, y as i32, 77, 1 + salt); let mut rng = Rng::new((y * w + x) as u64, 991); let mut sum = V::default();
            for k in 0..spp { let (a, b) = pair(k, id, 0); let tent = |u: f32| if u < 0.5 { (2.0 * u).sqrt() - 1.0 } else { 1.0 - (2.0 - 2.0 * u).sqrt() }; let (dx, dy) = (tent(a) * 0.95, tent(b) * 0.95); let dir = cam.fwd + right * ((x as f32 + 0.5 + dx - w as f32 * 0.5) * px) - up * ((y as f32 + 0.5 + dy - h as f32 * 0.5) * px);
                let (la, lb) = pair(k, id, 1); let (lx, ly) = disc(la, lb); let mut o = cam.eye + (right * lx + up * ly) * (cam.open * 0.5); let mut d = (cam.eye + dir * cam.focus - o).unit();
                if look == Look::Flat { nr += 1; if let Some(t) = sc.trace::<false>(o, d, 0.01, 1e6) { sum += sc.surf(&t, o, d).col; } else { sum += V::all(1.0); } continue; }
                let (mut l, mut t) = (V::default(), V::all(1.0)); let (mut inside, mut first) = (false, true); let mut trail = [(V::default(), V::default(), V::default(), V::default(), V::default()); 12]; let mut nt = 0; let mut met = 0;
                for b in 0..12u32 { nr += 1; let hit = sc.trace::<false>(o, d, 1e-4, 1e6);
                    let deep = |air: &Air| (air.beam(0.0) * air.sun.2 + air.even * 3.14159) * V(0.0024, 0.0085, 0.0095); // clear water gives back .25 to 1 % of what enters
                    let Some(ht) = hit else { if inside { l += t * deep(air); break; } l += t * if first { air.heaven(d) } else { air.sky(d) }; break; };
                    let mut s = sc.surf(&ht, o, d); if first && s.kind == Kind::Ground && s.big > 0.0 { worn(&mut s, ht.t * px); }
                    if inside { let q = (-(water * ht.t)).exp(); l += t * deep(air) * (V::all(1.0) - q); t = t * q; }
                   
                    else if (ht.t > 30.0 || b == 0) && !(s.back && s.kind == Kind::Ground) { let u = pair(k, id, 2 + b).0; let m = Air::place(o, d, ht.t, u); let lit = if ht.t > if air.shade < 1.0 { 3.0 } else { 150.0 } { nr += 1; sc.trace::<true>(m, air.sun, 1e-3, 3e4).is_none() } else { true }; l += t * air.between(o, d, ht.t, u, lit as i32 as f32); t = t * air.thru(o, d, ht.t); }
                    let e = 2e-4 + ht.t * 2e-5;
                    if s.kind == Kind::Water { let n = 1.333; // waves too small to draw: a slope drawn from their spread
                        if s.w > 0.0 { let (u, v) = pair(k, id, 60 + b); let r = 0.1 * s.w * (-2.0 * (1.0 - u).max(1e-6).ln()).sqrt(); let (t, q) = basis(s.n); let a = v * 6.2831853; let m = (s.n + t * (r * a.cos()) + q * (r * a.sin())).unit(); if m.dot(d) < -0.001 { s.n = m; } }
                        let c = -s.n.dot(d); let f = if inside { let q = 1.0 - n * n * (1.0 - c * c); if q <= 0.0 { 1.0 } else { fresnel(q.sqrt(), n) } } else { fresnel(c.max(0.0), n) };
                        if pair(k, id, 80 + b).0 < f { d = (d + s.n * (2.0 * c)).unit(); if d.dot(s.ng) < 0.0 { d = (d - s.ng * (d.dot(s.ng) * 1.02)).unit(); } o = s.p + s.ng * e; } else { let r = if inside { n } else { 1.0 / n }; let q = (1.0 - r * r * (1.0 - c * c)).max(0.0).sqrt(); d = (d * r + s.n * (r * c - q)).unit(); o = s.p - s.ng * e; inside = !inside; } continue; }
                    if s.back && s.kind == Kind::Ground { if first { o = s.p + d * (1e-3 + ht.t * 1e-4); continue; } break; } // inside the rock: no light
                    let col = if look == Look::Grey { V::all(0.35) } else { s.col }; let v = -d; first = false; let sg = if s.kind == Kind::Leaf { 0.3 } else { 0.7 * (1.0 - s.w) }; let (u1, u2) = pair(k, id, 20 + 2 * b); let (sx, sy) = disc(u1, u2); let sd = (air.sun + (st * sx + sb * sy) * air.width).unit();
                    // passes light: a leaf seen from its shaded side
                    let thin = s.kind == Kind::Leaf; let (cs, cg) = (s.n.dot(sd), s.ng.dot(sd)); met += 1; let tr = if thin { V(col.0 * 0.70, col.1 * 0.90, col.2 * 0.40) * s.w } else { V::default() };
                    let sun = if inside { 1.0 - fresnel(air.sun.2, 1.333) } else { 1.0 };
                    // second meeting: a bounced ray stands for a wide cone, so it takes the mean sunlight of a patch that wide, and the kept light of the rest
                    if let (Some((c, false)), true) = (kept, met > 1 && !inside) { if let (Some(q), Some(z)) = (c.get(s.p, s.ng, 0, 12), c.sun(s.p, s.ng, ht.t)) { let back = if thin { c.get(s.p, -s.ng, 0, 12).unwrap_or(q) + c.sun(s.p, -s.ng, ht.t).unwrap_or_default() } else { V::default() }; l += t * (col * (q + z) + tr * back); break; } }
                    let mut got = V::default(); if cg > 0.0 && cs > 0.0 { let q = s.p + s.ng * e; nr += 1; if sc.trace::<true>(q, sd, 1e-4, 3e4).is_none() { let mut z = air.beam(s.p.2) * sun; if inside { z = z * crate::lake::net(s.p, air.sun); z = z * (-(water * ((-s.p.2).max(0.0) / air.sun.2.max(0.1)))).exp(); } got = z * (cs * 0.3183); l += t * z * col * (cs * matte(s.n, sd, v, sg)); } } else if thin && cg < 0.0 { let q = s.p - s.ng * e; nr += 1; if sc.trace::<true>(q, sd, 1e-4, 3e4).is_none() { got = air.beam(s.p.2) * ((-cs).max(0.0) * 0.3183); l += t * got * tr; } }
                    if let (Some((c, true)), false) = (kept, inside) { for k in 1..5 { c.add(s.p, s.ng, k, if cg > 0.0 { got } else { V::default() }); if thin { c.add(s.p, -s.ng, k, if cg > 0.0 { V::default() } else { got }); } } }
                    if let (Some((c, false)), true) = (kept, met > 1 && !inside) { let away = s.p + s.n * (0.0); if let Some(q) = c.get(away, s.ng, 0, 12) { let back = if thin { c.get(away, -s.ng, 0, 12).unwrap_or(q) } else { V::default() }; l += t * (col * q + tr * back); break; } }
                    let (u1, u2) = pair(k, id, 21 + 2 * b); let mut n = s.n; let mut f = col; let mut g = s.ng; if thin { let p = tr.lum() / (tr.lum() + col.lum()).max(1e-6); if rng.u() < p { n = -n; g = -g; f = tr * (1.0 / p.max(1e-3)); } else { f = col * (1.0 / (1.0 - p).max(1e-3)); } }
                    // a seen point: half of its rays go where light is known to come from
                    let known = if fill || met > 1 { None } else { guide.and_then(|q| q.at(s.p, g).map(|i| (q, i))) };
                    if let Some((q, i)) = known { let (a, u1) = if u1 < 0.5 { (true, u1 * 2.0) } else { (false, u1 * 2.0 - 1.0) }; d = if a { q.pick(i, u1, u2) } else { lobe(n, u1, u2) }; let c = d.dot(n); if c <= 0.0 || d.dot(g) <= 0.0 { break; } let c = c * 0.31830989; f = f * (c / (0.5 * c + 0.5 * q.chance(i, d))); } else { d = lobe(n, u1, u2); if fill && nt < 12 { trail[nt] = (s.p, g, t * f, l, d); nt += 1; } } if d.dot(g) <= 0.0 { d = (d - g * (2.0 * d.dot(g))).unit(); } o = s.p + g * e; t = t * f; if b > 2 { let p = t.0.max(t.1).max(t.2).min(0.97); if rng.u() > p { break; } t = t * (1.0 / p); } }
                if let (Some((c, true)), true) = (kept, nt > 0) { for i in 0..nt { let (p, n, t0, l0, d) = trail[i]; let e = l - l0; let e = V(e.0 / t0.0.max(1e-9), e.1 / t0.1.max(1e-9), e.2 / t0.2.max(1e-9)); c.add(p, n, 0, e); if let Some(q) = guide { q.add(p, n, d, e.lum()); } } }
                sum += l; }
            o.push((x, y, sum * (1.0 / spp as f32))); } }
        rays.fetch_add(nr, Relaxed); o });
    let mut rgb = vec![0f32; w * h * 3]; for t in tiles { for (x, y, c) in t { let i = (y * w + x) * 3; rgb[i] = c.0; rgb[i + 1] = c.1; rgb[i + 2] = c.2; } } Out { rgb, rays: rays.load(Relaxed) as u64 }
}
/// Linear floats, little-endian: width, height, then rgb rows from the top.
/// After the rows: the light on flat open ground, for the white balance.

#[cfg(test)] mod tests { use super::*;
    /// Points fill the square evenly, and two uses in one pixel are not tied to each other.
    #[test] fn samples_are_spread_and_free() { let n = 256u32; for h in 0..20u32 { let mut cell = [0; 256]; let (mut sxy, mut sx, mut sy) = (0.0f64, 0.0f64, 0.0f64); let mut both = [0; 64]; for k in 0..n { let (x, y) = pair(k, h * 977, 3); cell[(x * 16.0) as usize * 16 + (y * 16.0) as usize] += 1; let (u, _) = pair(k, h * 977, 4); both[(x * 8.0) as usize * 8 + (u * 8.0) as usize] += 1; sxy += (x * u) as f64; sx += x as f64; sy += u as f64; } assert!(cell.iter().all(|c| *c == 1), "one point in every cell of 16 by 16"); let c = sxy / 256.0 - sx * sy / 65536.0; assert!(c.abs() < 0.02, "tied: {c}"); assert!(both.iter().filter(|c| **c == 0).count() < 12, "holes between two uses"); } } }
