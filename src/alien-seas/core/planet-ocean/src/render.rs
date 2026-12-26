//! The picture of the sea. A mesh laid out from the eye is moved by the waves, so crests hide troughs and breakers can hang over.
//! Every sample is then lit: mirrored sky over the slopes too fine to draw, sparkle, light from inside the water and through crests, foam, air.
use crate::{camera::*, core::*, flow::*, foam::*, ice::*, shore::*, sky::*, tiles::*, under::*, wind::*};
use planet_water::{foam::Lace, mirror, noise::{grad3, hash}, phase, refract, Optics};
pub struct Quality { /** mesh step, samples */ pub mesh: f32, /** light reads a sample along a grazing footprint, up to */ pub long: usize, /** mirror directions */ pub nodes: usize, /** steps for light through crests; 0: closed form */ pub crest: usize, /** bands read with full patches */ pub patched: usize }
pub const REFERENCE: Quality = Quality { mesh: 1.25, long: 6, nodes: 3, crest: 5, patched: 99 };
pub const DEFAULT: Quality = Quality { mesh: 2.0, long: 3, nodes: 3, crest: 0, patched: 2 };
pub const CHEAP: Quality = Quality { mesh: 3.0, long: 1, nodes: 2, crest: 0, patched: 0 };
pub struct Scene { pub sea: Sea, pub winds: Winds, pub foam: Foam, pub sky: Sky, pub water: Optics, pub lace: Lace, pub cam: Cam, pub q: Quality, pub radius: f32, /** water in the air at the surface, 1/m */ pub spray: f32, pub t: f64, pub mesh: bool, pub shore: Option<Shore>, pub nets: Option<Nets>, pub ice: Option<Ice>, pub flow: Option<Eddies>, /** water by plankton factor, 9 steps of a quarter in log10 */ pub blooms: Vec<Optics>, /** light of stirred plankton over starlight on a white card */ pub alive: f32, /** melt, K; 0: cold */ pub heat: f32, /** tile map reads by the light, samples lit, light reads of the sea */ pub count: [std::sync::atomic::AtomicU64; 3] }
/// A sample: distance along the camera axis, rest place, place.
#[derive(Clone, Copy)]
pub struct Hit { pub d: f32, pub qx: f32, pub qy: f32, pub x: f32, pub y: f32, pub z: f32 }
const NONE: Hit = Hit { d: 1e30, qx: 0.0, qy: 0.0, x: 0.0, y: 0.0, z: 0.0 };
#[derive(Clone, Copy, Default)] struct Vert { sx: f32, sy: f32, w: f32, qx: f32, qy: f32, x: f32, y: f32 }
struct Block { rows: Vec<f32>, m: f32, cnt: usize }
impl Scene {
    /// The moving surface with everything the shore and ice do to it. The surf's own slopes and stretch are added in.
    pub fn surface(&self, r: &mut Reader, x: f32, y: f32, fp: f32) -> Surface { self.surf(r, x, y, fp).0 }
    fn surf(&self, r: &mut Reader, x: f32, y: f32, fp: f32) -> (Surface, Surf) {
        let mut s = r.read(x, y, fp, true); let mut u = Surf { calm: 1.0, bed: -1e4, ..Default::default() }; if let Some(i) = &self.ice { s.damp(i.calm()); }
        if let Some(sh) = &self.shore { let e = (0.5 * fp).max(0.03); u = sh.at(x, y, self.t); let mut c = u.calm; if u.h < u.bed { c = 0.0; } s.damp(c); let q = [sh.at(x + e, y, self.t), sh.at(x - e, y, self.t), sh.at(x, y + e, self.t), sh.at(x, y - e, self.t)]; let k = 0.5 / e; s.h += u.h; s.x += u.run * u.dx; s.y += u.run * u.dy; s.sx += (q[0].h - q[1].h) * k; s.sy += (q[2].h - q[3].h) * k; s.xx += (q[0].run * q[0].dx - q[1].run * q[1].dx) * k; s.yy += (q[2].run * q[2].dy - q[3].run * q[3].dy) * k; s.xy += (q[2].run * q[2].dx - q[3].run * q[3].dx) * k; }
        (s, u)
    }
    /// Where the water (or the ground, or ice) of rest place x, y stands now.
    fn place(&self, r: &mut Reader, x: f32, y: f32, fp: f32) -> V3 {
        let mut s = r.read(x, y, fp, false); if let Some(i) = &self.ice { let long = 0.75; s.h *= long; s.x *= long; s.y *= long; s.h += i.at(x, y, fp).h; }
        if let Some(sh) = &self.shore { let u = sh.at(x, y, self.t); let c = u.calm; s.h = s.h * c + u.h; s.x = s.x * c + u.run * u.dx; s.y = s.y * c + u.run * u.dy; let g = sh.s.ground(x + s.x, y + s.y, fp).z; if g > s.h { let g = sh.s.ground(x, y, fp).z.max(s.h - 0.02); return [x, y, g]; } }
        [x + s.x, y + s.y, s.h]
    }
    /// Rest place of the water that now stands at the camera's foot, so that the mesh starts there and leaves no gap.
    fn foot(&self) -> [f32; 2] { let mut r = Reader::new(&self.sea, &self.winds); let mut q = [0.0f32; 2]; for _ in 0..12 { let p = self.place(&mut r, q[0], q[1], 0.05); q[0] -= 0.7 * p[0]; q[1] -= 0.7 * p[1]; } q }
    fn plan(&self) -> Vec<Block> {
        let c = &self.cam; let (w, h) = ((c.w * c.ss) as f32, (c.h * c.ss) as f32); let px = 2.0 * c.tan / h; let hs = self.sea.hs + self.shore.as_ref().map_or(0.0, |s| s.s.hs); let dm = 0.75 * hs + 0.05; let he = (c.z + 0.35 * hs).max(0.12); let near = c.z.max(0.06); let end = (2.0 * self.radius * c.z.max(0.5)).sqrt() + (2.0 * self.radius * hs.max(0.01)).sqrt() + 50.0; let low = -c.f[2].clamp(-0.999, 0.999).asin() + (c.tan * (1.0f32).hypot(w / h)).atan() + 0.02;
        let st = self.q.mesh; let mut d = if low > 1.5 { 0.02 * he } else { (near / low.max(0.05).tan() - dm).max(0.05 * near) }; let mut rows = vec![]; while d < end && rows.len() < 40000 { rows.push(d); d += (px * (d * d + near * near) / he * 0.88 * st).min(4.8 * st * d.hypot(near) * px).max(4e-4); } rows.push(end);
        let mar = |x: f32| { let a = (dm / (x - 0.7 * dm).max(0.35 * x) / px + 3.0).min(1.2 * w); 2f32.powf(a.log2().ceil()) }; let mut out = vec![]; let mut i = 0; while i + 1 < rows.len() { let m = mar(rows[i]); let mut j = i + 1; while j + 1 < rows.len() && j - i < 127 && mar(rows[j]) == m { j += 1; } out.push(Block { rows: rows[i..=j].to_vec(), m, cnt: ((w + 2.0 * m) / st).ceil() as usize + 1 }); i = j; } out
    }
    /// Finds the sea in every sample.
    pub fn lay(&self) -> Vec<Hit> {
        let c = &self.cam; let (w, h) = (c.w * c.ss, c.h * c.ss); let mut g = vec![NONE; w * h]; if !self.mesh { self.direct(&mut g); return g; }
        let (wf, hf) = (w as f32, h as f32); let px = 2.0 * c.tan / hf; let sp = -c.f[2].clamp(-0.999, 0.999); let cp = c.f[0].hypot(c.f[1]); let (hx, hy) = (c.f[0] / cp, c.f[1] / cp); let he = (c.z + 0.35 * self.sea.hs).max(0.12); let st = self.q.mesh; let foot = self.foot();
        for b in self.plan() {
            let mut v = vec![Vert::default(); b.rows.len() * b.cnt]; par(&mut v, b.cnt, |ri, row| { let mut rd = Reader::new(&self.sea, &self.winds); let dist = b.rows[ri]; let th = he / dist; let fp = (dist.hypot(c.z) * px * 1.2 * st * 0.5).max(0.002);
                for (k, o) in row.iter_mut().enumerate() { let uc = (k as f32 * st - b.m - wf / 2.0) * px; let kk = (1.0 + uc * uc * cp * cp).sqrt(); let ph = (uc * cp).atan() + (uc * th * sp / kk).clamp(-1.0, 1.0).asin(); let (s, co) = ph.sin_cos(); let (x, y) = (foot[0] + dist * (hx * co + hy * s), foot[1] + dist * (hy * co - hx * s)); let p = if self.shore.is_none() && self.ice.is_none() && self.sea.hs < 0.25 * dist * px { [x, y, 0.0] } else { self.place(&mut rd, x, y, fp) };
                    let z = p[2] - (p[0] * p[0] + p[1] * p[1]) / (2.0 * self.radius) - c.z; let e = [p[0], p[1], z]; let d = dot(e, c.f); *o = Vert { sx: if d > 0.02 { wf / 2.0 + dot(e, c.r) / d / px } else { f32::NAN }, sy: hf / 2.0 - dot(e, c.u) / d / px, w: 1.0 / d, qx: x, qy: y, x: p[0], y: p[1] }; } });
            // strips of rows of samples, each filled by one thread
            let band = 16; let nr = b.rows.len(); let lim: Vec<(f32, f32)> = (0..nr).map(|r| v[r * b.cnt..(r + 1) * b.cnt].iter().fold((f32::MAX, f32::MIN), |a, q| if q.sx.is_nan() { a } else { (a.0.min(q.sy), a.1.max(q.sy)) })).collect();
            par(&mut g, w * band, |bi, out| { let (y0, y1) = ((bi * band) as f32, (bi * band) as f32 + (out.len() / w) as f32); for r in 0..nr - 1 { if lim[r].0.min(lim[r + 1].0) > y1 || lim[r].1.max(lim[r + 1].1) < y0 { continue; } for k in 0..b.cnt - 1 { let o = r * b.cnt + k; let (a, q, d, e) = (&v[o], &v[o + 1], &v[o + b.cnt], &v[o + b.cnt + 1]); tri(out, w, bi * band, a, q, d); tri(out, w, bi * band, q, e, d); } } });
        }
        par(&mut g, w, |j, row| for (i, o) in row.iter_mut().enumerate() { if o.d < 1e29 { let k = px; let up = c.f[2] + (i as f32 + 0.5 - wf / 2.0) * k * c.r[2] + (hf / 2.0 - j as f32 - 0.5) * k * c.u[2]; o.z = c.z + o.d * up + (o.x * o.x + o.y * o.y) / (2.0 * self.radius); } }); g
    }
    /// From high up: rays meet the ball directly, with the waves as a small shift.
    fn direct(&self, g: &mut [Hit]) {
        let c = &self.cam; let w = c.w * c.ss; let hs = self.sea.hs; let px = c.px() / c.ss as f32; let r = self.radius as f64; par(g, w, |j, row| { let mut rd = Reader::new(&self.sea, &self.winds); for (i, o) in row.iter_mut().enumerate() { let d0 = c.ray((i as f32 + 0.5) / c.ss as f32, (j as f32 + 0.5) / c.ss as f32); let l = dot(d0, d0).sqrt(); let d = mul(d0, 1.0 / l); if d[2] >= 0.0 { continue; } let (mut z, mut s) = (0f32, Surface::default());
            for it in 0..3 { let b = (r + c.z as f64) * d[2] as f64; let k = (c.z - z) as f64 * (2.0 * r + c.z as f64 + z as f64); let q = b * b - k; if q < 0.0 { break; } let t = (k / (-b + q.sqrt())) as f32; let (x, y) = (d[0] * t, d[1] * t); let fp = t * px * 1.5; *o = Hit { d: t / l, qx: x - s.x, qy: y - s.y, x, y, z }; if it == 2 || fp > 0.4 * hs { break; } s = rd.read(x - s.x, y - s.y, fp, false); z = s.h; } } });
    }
    /// Lights the picture.
    pub fn shade(&self, g: &[Hit]) -> Vec<V3> {
        let c = &self.cam; let ss = c.ss; let w = c.w * ss; let mut out = vec![[0f32; 3]; c.w * c.h]; let dip = (2.0 * c.z.max(0.0) / self.radius).sqrt();
        par(&mut out, c.w, |j, row| { let mut rd = Reader::new(&self.sea, &self.winds); let mut n = 0u64; for (i, o) in row.iter_mut().enumerate() { let mut sum = [0f32; 3]; let mut crest: Option<V3> = None; for q in 0..ss * ss { let h = &g[(j * ss + q / ss) * w + i * ss + q % ss];
            let d = unit(c.ray(i as f32 + ((q % ss) as f32 + 0.5) / ss as f32, j as f32 + ((q / ss) as f32 + 0.5) / ss as f32)); let v = if h.d > 1e29 { if d[2] + dip < -0.004 { mul(self.sky.dome([d[0], d[1], 0.01], 0.05), 1.0) } else if c.z > 2e4 { self.space(d) } else { let e = unit([d[0], d[1], d[2] + dip]); let s = self.sky.view(e); self.mist(d, 1e5, 1e3, s) } } else { self.light(&mut rd, h, d, hash(i as i32, j as i32, q as i32, 3), &mut crest) }; n += (h.d < 1e29) as u64; sum = add(sum, v, 1.0); } *o = had(sum, mul(self.sky.tint, self.sky.gain / (ss * ss) as f32)); } for (c, v) in self.count.iter().zip([rd.n[0], n, rd.n[1]]) { c.fetch_add(v, std::sync::atomic::Ordering::Relaxed); } }); out
    }
    fn space(&self, d: V3) -> V3 { self.sky.air.segment(self.cam.z, d, 1e9, 32).0 }
    /// Lights one sample.
    fn light(&self, rd: &mut Reader, h: &Hit, d: V3, seed: u32, crest: &mut Option<V3>) -> V3 {
        let c = &self.cam; let r = self.radius; let gd = h.x.hypot(h.y) + 1e-9; let z = h.z - gd * gd / (2.0 * r) - c.z; let t = gd.hypot(z); let v = [-h.x / t, -h.y / t, -z / t]; let up = [h.x / r, h.y / r, (1.0 - (gd / r).powi(2)).max(1e-4).sqrt()]; let a = t * c.px() / c.ss as f32; let (ex, ey) = (h.x / gd, h.y / gd); let _ = d;
        let cm = dot(v, up).max(1e-4); let keep = rd.n; let s0 = rd.read(h.qx, h.qy, (a * 6.0).max(0.02), true); rd.n = keep; // a live renderer has this slope from its mesh
        let cl = (cm - s0.sx * v[0] - s0.sy * v[1]).clamp(0.02, 1.0); let long = (a / cl).min(40.0 * a); let k = ((long / (1.8 * a)).ceil() as usize).clamp(1, self.q.long); let fp = (if k == 1 && long > 2.0 * a { ((a * long).sqrt() * 1.5).min(long) } else { long / k as f32 }).max(a) * 1.05; let jit = unit_(seed); let sun = self.sky.shade(h.x, h.y); let mut o = [0f32; 3];
        for i in 0..k { let u = ((i as f32 + if k > 1 { jit } else { 0.5 }) / k as f32 - 0.5) * long; o = add(o, self.one(rd, h.qx + ex * u, h.qy + ey * u, fp, v, up, [ex, ey], h, sun, t, crest), 1.0 / k as f32); }
        self.mist(mul(v, -1.0), t, h.z, o)
    }
    /// Spray and haze between the eye and a place t off along d, over light `o` from there.
    fn mist(&self, d: V3, t: f32, z1: f32, o: V3) -> V3 {
        let mut o = o; if self.spray > 0.0 { let (g, tr) = self.torn(d, t, z1); o = add(mul(o, tr), g, 1.0); } if t > 9e4 && z1 > 500.0 { return o; } let (l, tr) = self.sky.veil(self.cam.z, d, t); add(had(o, tr), l, 1.0)
    }
    /// Water torn off the crests: thick just over the sea, thinning upward, in sheets that trail downwind from the breakers.
    fn torn(&self, d: V3, t: f32, z1: f32) -> (V3, f32) {
        let s = self.sky.sun; let hs = self.sea.hs; let top = 5.0 + 1.0 * hs; let z0 = self.cam.z; let (sn, co) = self.foam.dir.sin_cos(); let t = t.min(2500.0); let n = 14; let (mut a, mut l) = (1.0f32, [0f32; 3]); let mut p = 0.0; let cs = dot(d, s); let ph = 0.5 * phase(cs) + 0.5 / 12.566; let sun = self.sky.through * if self.sky.lid > 0.0 { (-self.sky.lid / s[2].max(0.05)).exp() } else { 1.0 }; let up = add(mul(self.sky.e, sun * s[2].max(0.0)), self.sky.amb, 1.0); let white = mul(up, 0.72 / std::f32::consts::PI); let _ = z1;
        for k in 0..n { let e = t * ((k + 1) as f32 / n as f32).powf(2.2); let m = 0.5 * (p + e); let h = e - p; p = e; let (x, y, z) = (d[0] * m, d[1] * m, z0 + d[2] * m); if z > 4.0 * top { continue; } let (u, w) = (co * x + sn * y, -sn * x + co * y); let lift = z.max(0.0); let drift = 6.0 + 2.5 * lift; let near = if m < 900.0 { self.foam.read(x - co * drift, y - sn * drift, self.foam.u, 1.0).fresh } else { 0.12 };
            let tm = self.t as f32 * self.foam.u * 0.55; let q = 1.0 + 1.1 * grad3((u - tm) / 46.0, w / 7.0, z / 5.0, 77) + 0.8 * grad3((u - tm) / 13.0, w / 2.1, z / 1.8, 78); let x = self.spray * q.max(0.03) * ((-(lift) / (0.35 * top)).exp() * (0.55 + 6.0 * near * near) + 0.22 * (-lift / (1.6 * top)).exp()); let tr = (-x * h).exp(); l = add(l, add(mul(self.sky.e, sun * ph), white, 1.0), a * (1.0 - tr)); a *= tr; }
        (l, a)
    }
    /// Light through a crest from the star behind it: single scattering along the bent line of sight, with the true way in from the lit side.
    fn through(&self, rd: &mut Reader, qx: f32, qy: f32, h: &Hit, nrm: V3, v: V3, plume: f32) -> V3 {
        let s = self.sky.sun; let Some(d) = refract(mul(v, -1.0), nrm, 1.0 / self.water.n) else { return [0.0; 3] }; let sw = { let z = (1.0 - (1.0 - s[2] * s[2]) / (self.water.n * self.water.n)).sqrt(); [s[0] / self.water.n, s[1] / self.water.n, z] }; let ph = phase(dot(d, sw)); let hs = self.sea.hs; let fp = (0.12 * hs).max(0.15); let n = self.q.crest; let mut l = [0f32; 3]; let mut p = 0.0; let end = (2.5 * hs).clamp(1.5, 14.0); let base = rd.read(qx, qy, fp, false).h; let sc = add(self.water.scatter, [1.0; 3], 0.35 * plume * plume);
        for i in 0..n { let e = end * ((i + 1) as f32 / n as f32).powi(2); let m = 0.5 * (p + e); let len = e - p; p = e; let q = [qx + d[0] * m, qy + d[1] * m, h.z + d[2] * m]; let over = rd.read(q[0], q[1], fp, false).h + (h.z - base) - q[2]; if over < 0.0 { break; } let mut w = over / sw[2]; for _ in 0..2 { let hh = rd.read(q[0] + sw[0] * w, q[1] + sw[1] * w, fp, false).h + (h.z - base); w = (0.35 * w + 0.65 * (w + (hh - q[2] - sw[2] * w) / (sw[2] + 0.55)).max(0.02)).min(60.0); } let tr = self.water.through(m + w); l = add(l, had(had(self.sky.e, sc), tr), ph * len * (-(sc[1] * 0.25) * (m + w)).exp()); }
        let f = mirror(dot(nrm, v).max(0.0), self.water.n); mul(l, 0.95 * (1.0 - f) / (self.water.n * self.water.n))
    }
    #[allow(clippy::too_many_arguments)]
    fn one(&self, rd: &mut Reader, x: f32, y: f32, fp: f32, v: V3, up: V3, e: [f32; 2], h: &Hit, sun: f32, dist: f32, crest: &mut Option<V3>) -> V3 {
        let (mut s, u) = self.surf(rd, x, y, fp); if let Some(f) = &self.flow { let _ = f; }
        if let Some(sh) = &self.shore { let g = sh.s.ground(x, y, fp); if g.z > s.h - 0.004 { return self.land(&sh.s, &g, x, y, fp, v, u.wet, sun, dist); } }
        let mut fr = self.foam.read(x, y, s.gust, fp); let (a, d, b) = (1.0 + s.xx, 1.0 + s.yy, s.xy); let steep = if self.shore.is_some() { 5.0 } else { 3.0 }; let det = (a * d - b * b).max(if self.shore.is_some() { 0.12 } else { 0.25 }); let gx = ((d * s.sx - b * s.sy) / det).clamp(-steep, steep) - up[0] / up[2]; let gy = ((a * s.sy - b * s.sx) / det).clamp(-steep, steep) - up[1] / up[2];
        if self.shore.is_some() { fr.life = (fr.life * u.calm).max(u.life); fr.fresh = fr.fresh.max(u.fresh); fr.plume = (fr.plume * u.calm).max(u.plume); }
        let mut cold = Cold::default(); if let Some(i) = &self.ice { cold = i.at(x, y, fp); let k = 1.0 - 0.85 * cold.slush; s.damp(k); if cold.on > 0.02 { let q = (0.5 * fp).max(0.02); let (hx, hy) = ((i.at(x + q, y, fp).h - i.at(x - q, y, fp).h) / (2.0 * q), (i.at(x, y + q, fp).h - i.at(x, y - q, fp).h) / (2.0 * q)); let o = self.floe(&cold, hx + 0.6 * gx, hy + 0.6 * gy, sun); if cold.on > 0.98 { return o; } let w = self.wet(rd, x, y, fp, v, e, h, gx * k, gy * k, &s, &fr, sun, dist, crest, -1e4, &cold); return mix3(w, o, cold.on); } }
        self.wet(rd, x, y, fp, v, e, h, gx, gy, &s, &fr, sun, dist, crest, u.bed, &cold)
    }
    /// Water: mirror and sparkle, then what comes up from below: open deep, the bed, bubbles, light through crests; foam on top.
    #[allow(clippy::too_many_arguments)]
    fn wet(&self, rd: &mut Reader, x: f32, y: f32, fp: f32, v: V3, e: [f32; 2], h: &Hit, gx: f32, gy: f32, s: &Surface, fr: &Froth, sun: f32, dist: f32, crest: &mut Option<V3>, bed: f32, cold: &Cold) -> V3 {
        let (cover, lump) = if self.foam.u > 12.0 { // wind draws old foam out into threads
            let (sn, co) = self.foam.dir.sin_cos(); let (a, b) = (co * x + sn * y, -sn * x + co * y); let k = 1.0 + 0.9 * smooth(12.0, 20.0, self.foam.u) + 2.6 * smooth(24.0, 38.0, self.foam.u); self.lace.cover(a / k + 0.25 * b, b * 1.25, fr.life, fp) } else { self.lace.cover(x, y, fr.life, fp) }; let nrm = unit([-gx, -gy, 1.0]); let st = self.sky.sun; let (r, f) = self.water(gx, gy, s, v, e, sun); let ed = add(mul(self.sky.e, sun * st[2].max(0.0)), self.sky.amb, 1.0); let mut opt = &self.water; let mut bloom = None; if let Some(q) = &self.flow { if !self.blooms.is_empty() { let c = q.page.read(x, y)[0]; opt = &self.water; let u = (c * 5.0 + 4.0).clamp(0.0, 7.999); let i = u as usize; bloom = Some(mix3(self.blooms[i].deep, self.blooms[i + 1].deep, u - i as f32)); } }
        let deep = mul(had(ed, bloom.unwrap_or(opt.bubbles(sat(0.48 * fr.plume)))), 1.03 / std::f32::consts::PI); let mut under = deep; let dep = (s.h - bed).max(0.0);
        if let Some(sh) = &self.shore { if dep < 28.0 { if let Some(d) = refract(mul(v, -1.0), nrm, 1.0 / self.water.n) { let z = (-d[2]).max(0.25); let l = dep / z; let mut p = [h.x + d[0] * l, h.y + d[1] * l]; let g = sh.s.ground(p[0], p[1], fp).z; let l = ((s.h - g).max(0.02) / z).min(3.0 * dep + 0.5); p = [h.x + d[0] * l, h.y + d[1] * l]; let b = self.bed_light(&sh.s, p[0], p[1], (s.h - sh.s.ground(p[0], p[1], fp).z).max(0.0), fp * 1.1, sun); let t = self.water.through(l); let t2 = self.water.through(2.0 * l); let milk = (-1.6 * sat(fr.plume) * l.min(2.0)).exp(); for q in 0..3 { under[q] = deep[q] * (1.0 - t2[q] * milk) + b[q] * t[q] * milk * 1.25 / (self.water.n * self.water.n); } } } }
        if cold.slush > 0.0 { under = mix3(under, mul(ed, 0.16 / std::f32::consts::PI), 0.75 * cold.slush); }
        let mut o = add(mul(r, 1.0 - 0.45 * cold.slush), under, 1.0 - f); let back = -(st[0] * v[0] + st[1] * v[1]);
        let hs = self.sea.hs.max(self.shore.as_ref().map_or(0.0, |s| s.s.hs)); if sun > 0.02 && hs > 0.2 && dist < 900.0 && st[2] > 0.0 && !self.water.opaque { let c = if self.q.crest > 0 { *crest.get_or_insert_with(|| self.through(rd, x, y, h, nrm, v, fr.plume)) } else { // closed form: a wedge of water standing over the mean level, seen against the star
                let s1 = gx * e[0] + gy * e[1]; let hs = if h.z > 0.35 * self.sea.hs { hs.min(2.5 * h.z.max(self.sea.hs)) } else { self.sea.hs }; let top = h.z / hs.max(0.1); let l = hs * (0.9 - 0.8 * top).clamp(0.12, 2.0); let ph = phase((0.55 + 0.42 * back.max(0.0)).min(0.99)); mul(had(had(self.sky.e, add(self.water.scatter, [1.0; 3], 0.35 * fr.plume * fr.plume)), self.water.through(2.2 * l)), ph * 0.45 * l.min(2.5) * sat(0.25 + 1.8 * s1) * smooth(-0.2, 0.7, top) * back.max(0.0)) }; o = add(o, c, sun); }
        if cover > 0.0 { let f = self.froth(nrm, lump, fr, sun, fp); o = mix3(o, f, cover); }
        if self.heat > 0.0 { // a skin cools on the melt; where the surface is drawn apart or folds, fresh melt shows
            let open = (s.xx + s.yy).abs() * 3.0; let (crust, l) = self.lace.cover(x * 0.6, y * 0.6, sat(0.94 - open), fp * 0.6); let glow = |t: f32| mul(planet_water::body_colour(t, 5778.0), planet_water::body_light(t) / 133100.0); let hot = glow(self.heat - 60.0 * l.abs()); let cool = add(glow(self.heat * 0.70), mul(ed, 0.05 / std::f32::consts::PI), 1.0); return add(mix3(hot, cool, crust), r, 0.35); }
        if self.alive > 0.0 { let k = self.alive * (cover * (0.15 + fr.fresh) + 0.10 * fr.plume * fr.plume); o = add(o, had(self.sky.e, [0.03, 0.42, 1.0]), k / std::f32::consts::PI); } o
    }
    fn floe(&self, c: &Cold, gx: f32, gy: f32, sun: f32) -> V3 { let st = self.sky.sun; let n = unit([-gx, -gy, 1.0]); let mu = dot(n, st).max(0.0); let b = c.blue / c.on.max(1e-3); let mut o = [0.0; 3]; for q in 0..3 { let al = mix([0.86, 0.87, 0.885][q], [0.38, 0.52, 0.58][q], sat(b)); o[q] = al / std::f32::consts::PI * (self.sky.e[q] * sun * mu + self.sky.amb[q] * (0.5 + 0.5 * n[2]) + 0.3 * al * self.sky.amb[q] * (1.0 - n[2])); } o }
    /// Dry or wet ground above the water, with the shadow of its own relief.
    #[allow(clippy::too_many_arguments)]
    fn land(&self, s: &Spec, g: &Ground, x: f32, y: f32, fp: f32, v: V3, wet: f32, sun: f32, dist: f32) -> V3 {
        let e = (0.6 * fp).max(0.012); let gx = (s.ground(x + e, y, fp).z - s.ground(x - e, y, fp).z) / (2.0 * e); let gy = (s.ground(x, y + e, fp).z - s.ground(x, y - e, fp).z) / (2.0 * e); let n = unit([-gx, -gy, 1.0]); let st = self.sky.sun; let mut lit = 1.0f32; let mut open = 0.5 + 0.5 * n[2]; if g.rock > 0.0 && dist < 3000.0 { let mut t = 2.0 * fp + 0.04; for _ in 0..14 { let z = s.ground(x + st[0] * t, y + st[1] * t, fp.max(0.1 * t)).z; let c = g.z + st[2] * t - z; lit = lit.min(sat(0.5 + c / (0.06 * t + 0.01))); t *= 1.55; if lit <= 0.0 { break; } } let r = (3.0 * fp).max(0.35); let mut m = 0.0; for (a, b) in [(1.0, 0.0), (-1.0, 0.0), (0.0, 1.0), (0.0, -1.0)] { m += ((s.ground(x + a * r, y + b * r, r * 0.5).z - g.z) / r).max(0.0); } open *= 1.0 / (1.0 + 0.55 * m); }
        let c = bed_colour(s, g, x, y, fp); let wet = if g.rock > 0.5 { wet.max(smooth(0.55, 0.25, g.z)) } else { wet }; let mu = dot(n, st).max(0.0) * sun * lit; let k = 1.0 - 0.50 * wet; let ch = dot(n, v).max(0.03); let f = wet * mirror(ch, 1.33) * if g.rock > 0.5 { 0.6 } else { 0.85 }; let d = add(mul(n, 2.0 * ch), v, -1.0); let m = self.sky.dome(unit([d[0], d[1], d[2].abs().max(0.01)]), if g.rock > 0.5 { 0.5 } else { 0.10 }); let mut o = [0.0; 3];
        for q in 0..3 { o[q] = c[q] * k / std::f32::consts::PI * (self.sky.e[q] * mu + self.sky.amb[q] * open + 0.10 * (1.0 - n[2]) * self.sky.e[q]) * (1.0 - f) + f * m[q] * open; } if wet > 0.1 { let hh = unit(add(st, v, 1.0)); let sp = dot(hh, n).max(0.0).powf(if g.rock > 0.5 { 40.0 } else { 160.0 }); o = add(o, self.sky.e, wet * lit * sun * sp * if g.rock > 0.5 { 0.12 } else { 0.5 }); } o
    }
    /// Light off foam: a rough white sheet, thick when fresh.
    fn froth(&self, n: V3, lump: f32, fr: &Froth, sun: f32, _fp: f32) -> V3 { let s = self.sky.sun; let mu = dot(n, s).max(0.0) * 0.7 + 0.3 * s[2].max(0.0); let al = (0.32 + 0.26 * fr.fresh + 0.10 * fr.life) * (1.0 + 0.55 * lump); let e = add(mul(self.sky.e, sun * mu * (1.0 + 0.8 * lump).max(0.15)), self.sky.amb, 1.0 + 0.40 * lump); mul(e, al.clamp(0.08, 0.85) / std::f32::consts::PI) }
    /// The top of clean water with slope gx, gy and the spread of finer slopes: light mirrored, and the share mirrored.
    fn water(&self, gx: f32, gy: f32, s: &Surface, v: V3, e: [f32; 2], sun: f32) -> (V3, f32) {
        let n1 = self.water.n; let sky = &self.sky; let (ex, ey) = (e[0], e[1]); let v1 = s.vxx * ex * ex + 2.0 * s.vxy * ex * ey + s.vyy * ey * ey + 1e-6; let v2 = s.vxx * ey * ey - 2.0 * s.vxy * ex * ey + s.vyy * ex * ex + 1e-6; let s1 = gx * ex + gy * ey; let s2 = -gx * ey + gy * ex; let sd = v1.sqrt(); let hv = -v[0].hypot(v[1]); let wid = 2.0 * v2.sqrt() * (v[2] + 0.12);
        let (mut r, mut fr, mut sw) = ([0f32; 3], 0f32, 0f32); let nodes = if sd < 0.004 { 1 } else { self.q.nodes }; const X: [f32; 3] = [-1.732, 0.0, 1.732]; const W: [f32; 3] = [1.0 / 6.0, 2.0 / 3.0, 1.0 / 6.0];
        for q in 0..nodes { let (m1, wq) = match nodes { 1 => (s1, 1.0), 2 => (s1 + (2.0 * q as f32 - 1.0) * sd, 0.5), _ => (s1 + X[q] * sd, W[q]) }; let il = 1.0 / (1.0 + m1 * m1 + s2 * s2).sqrt(); let ch = (v[2] - hv * m1) * il; if ch <= 0.001 { continue; } let f = mirror(ch, n1); let k = 2.0 * ch * il; let (nx, ny) = (-(m1 * ex - s2 * ey), -(m1 * ey + s2 * ex)); let mut d = [k * nx - v[0], k * ny - v[1], k - v[2]]; let wt = wq * ch / il;
            // a mirrored ray that goes down meets another wave: it brings that wave's dark side and its own mirrored sky
            let mut dim = 1.0; if d[2] < 0.03 { dim = 1.0 - 0.62 * smooth(0.03, -0.30, d[2]); d[2] = (d[2] - 0.03).abs() * 1.3 + 0.03; } r = add(r, sky.dome(unit(d), wid + if nodes == 1 { 0.0 } else { 0.9 * sd }), wt * f * dim); fr += wt * f; sw += wt; }
        if sw > 0.0 { r = mul(r, 1.0 / sw); fr /= sw; }
        let st = sky.sun; if sun > 0.002 && st[2] > -0.02 { let hh = add(st, v, 1.0); if hh[2] > 1e-3 { let (zx, zy) = (-hh[0] / hh[2] - gx, -hh[1] / hh[2] - gy); let w = sky.disc * sky.disc / 14.0 + 1.5e-5; let (a, d, b) = (s.vxx + w, s.vyy + w, s.vxy); let dt = (a * d - b * b).max(1e-12); let q = (d * zx * zx - 2.0 * b * zx * zy + a * zy * zy) / (2.0 * dt); if q < 14.0 { let hl = dot(hh, hh).sqrt(); let c2 = (hh[2] / hl).powi(2).max(0.12); let ch = dot(hh, v) / hl; let mv = (v[2] - v[0] * gx - v[1] * gy).max(0.03); let g = mirror(ch, n1) * (-q).exp() / (std::f32::consts::TAU * dt.sqrt()) / (4.0 * mv * c2 * c2) * sun / (1.0 + lam(sat(st[2]), a + d) + lam(sat(v[2]), a + d)); r = add(r, sky.e, g); } } }
        (r, fr)
    }
}
fn unit_(h: u32) -> f32 { planet_water::noise::unit(h) }
fn lam(c: f32, s2: f32) -> f32 { let v = c / (2.0 * s2 * (1.0 - c * c).max(1e-9)).sqrt(); if v > 2.5 { 0.0 } else if v < 0.02 { 14.1 } else { let t = 1.0 / (1.0 + 0.327_591_1 * v); let x = (-v * v).exp(); let er = ((((1.061_405_4 * t - 1.453_152) * t + 1.421_413_8) * t - 0.284_496_74) * t + 0.254_829_6) * t * x; (x / (v * 1.772_453_9) - er) / 2.0 } }
fn tri(g: &mut [Hit], w: usize, y0: usize, a: &Vert, b: &Vert, c: &Vert) {
    if a.sx.is_nan() || b.sx.is_nan() || c.sx.is_nan() { return; } let h = g.len() / w; let (lx, hx) = (a.sx.min(b.sx).min(c.sx), a.sx.max(b.sx).max(c.sx)); let (ly, hy) = (a.sy.min(b.sy).min(c.sy), a.sy.max(b.sy).max(c.sy)); let i0 = (lx - 0.5).ceil().max(0.0) as usize; let i1 = (hx - 0.5).floor().min(w as f32 - 1.0); if i1 < i0 as f32 { return; } let j0 = (ly - 0.5 - y0 as f32).ceil().max(0.0) as usize; let j1 = (hy - 0.5 - y0 as f32).floor().min(h as f32 - 1.0); if j1 < j0 as f32 { return; }
    let ar = (b.sx - a.sx) * (c.sy - a.sy) - (c.sx - a.sx) * (b.sy - a.sy); if ar.abs() < 1e-9 { return; } let q = 1.0 / ar;
    for j in j0..=j1 as usize { for i in i0..=i1 as usize { let (x, y) = (i as f32 + 0.5, (j + y0) as f32 + 0.5); let l1 = ((x - a.sx) * (c.sy - a.sy) - (c.sx - a.sx) * (y - a.sy)) * q; let l2 = ((b.sx - a.sx) * (y - a.sy) - (x - a.sx) * (b.sy - a.sy)) * q; let l0 = 1.0 - l1 - l2; if l0 < -1e-4 || l1 < -1e-4 || l2 < -1e-4 { continue; } let (p0, p1, p2) = (l0 * a.w, l1 * b.w, l2 * c.w); let d = 1.0 / (p0 + p1 + p2); let o = &mut g[j * w + i]; if d <= 0.0 || d >= o.d { continue; } let m = |f: fn(&Vert) -> f32| (p0 * f(a) + p1 * f(b) + p2 * f(c)) * d; *o = Hit { d, qx: m(|v| v.qx), qy: m(|v| v.qy), x: m(|v| v.x), y: m(|v| v.y), z: 0.0 }; } }
}
