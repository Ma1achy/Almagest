use crate::{base::*, cause::*, draw::*, globe::*, math::*, matter::*, terrain_noise::*, optics::*, plates::*, record::*, rock::*, sheet::*};
use crate::sheet::Cell;
pub struct World { pub rc: Rec, pub g: Globe, pub rk: Rocks, pub z: Slide }
pub fn world_of(name: &str, seed: Option<u32>) -> World {
    let mut rc = world(name).expect("fault sites use only registered geology designs");
    if let Some(seed) = seed { rc.seed = seed; rc.name = format!("{name}{seed}"); }
    let g = Globe::new(&rc, 512);
    let rk = Rocks::new(&g.s);
    let z = Slide::new(&g.s);
    World { rc, g, rk, z }
}
pub fn sky_dir(az: f64, el: f64) -> D3 { let k = std::f64::consts::PI / 180.0; [sin(az * k) * cos(el * k), cos(az * k) * cos(el * k), sin(el * k)] }
pub fn plain<'a>(b: &'a Base) -> impl Fn(f64, f64, f32) -> Cell + Sync + 'a { move |x, y, dx| { let (h, bx) = b.mapped(x, y, dx); let mut c = Cell { lo: h, hi: h, ..Default::default() }; if let Some(t) = b.tile(x, y) { c.soil = (0.55 + 0.45 * smooth(1.0, 12.0, t.read(&t.silt, x, y))).min(1.0); let i = (((y + t.half) / t.dx) as usize).min(t.w - 1) * t.w + (((x + t.half) / t.dx) as usize).min(t.w - 1); if t.wet[i] > 0.5 { c.water = t.level[i] } }
    let mut l = (bx * 2.0) as f64; let mut k = 0; let mut s = 0f32; while l > 2.2 * dx as f64 && l > 0.5 { s += smooth(2.2, 4.4, (l / dx as f64) as f32) * 0.014 * l as f32 * noise([x / l, y / l, 0.3 + k as f64], 7400); l *= 0.47; k += 1 } c.lift(s); c.tone = 0.5 * noise([x / 40.0, y / 40.0, 0.7], 7410) + 0.4 * noise([x / 9.0, y / 9.0, 0.7], 7411); c.rub = 0.05 + 0.05 * noise([x / 70.0, y / 70.0, 0.1], 7412).max(0.0); c.big = 0.5; c } }
pub struct Plain<'a> { pub b: &'a Base<'a>, pub at: (f64, f64), pub c: f64, pub s: f64, pub wide: f64, pub young: f32 }
pub fn lobes(x: f64, y: f64, l: f64, s: u32) -> (f32, f32) { let p = [x / l + 0.35 * noise([x / l * 0.7, y / l * 0.7, 0.5], s + 5) as f64, y / l + 0.35 * noise([x / l * 0.7, y / l * 0.7, 9.5], s + 6) as f64, 0.5]; let (a, b, _) = worley([p[0], p[1], p[2]], s); (a, b) }
impl Plain<'_> {
    pub fn lay_kind(&self, x: f64, y: f64) -> bool { let mut c = Cell { skin: 0.0, ..Default::default() }; self.lay(&mut c, x, y, 1.0); c.skin == 1.0 }
    fn level(&self, x: f64, y: f64) -> f32 { self.b.mapped(x, y, 2600.0).0 } }
impl Form for Plain<'_> { fn lay(&self, c: &mut Cell, x: f64, y: f64, dx: f32) {
    let (p, q) = (x - self.at.0, y - self.at.1); let (l, a) = (p * self.c + q * self.s, q * self.c - p * self.s); let n = |f: f64, k: u32| noise([l / f / 3.0, a / f, 0.5], 7500 + k); let mid = (a / self.wide) as f32; let v = 1.6 * mid.abs() + 0.8 * n(2600.0, 0) + 0.45 * n(700.0, 1) + 0.22 * n(170.0, 2) + 0.10 * n(45.0, 3);
    let k = (v * 4.0).floor(); let t = v * 4.0 - k; let age = self.young + 0.42 * k.max(0.0) + 0.3 * ((hash(k as i32, 7, 7, 3) & 255) as f32 / 255.0); let aa = hash(k as i32, 8, 7, 3) & 7 < 3;
    let zone = smooth(1.9, 1.25, mid.abs() + 0.25 * n(3000.0, 9)); if zone <= 0.0 { return } let step = 2.2 * (-(k + smooth(0.93, 1.0, t))).clamp(-9.0, 2.0); let now = c.top(); let flat = self.level(x, y); let was = c.clone(); c.lift((flat + step - now).max(-1e9) * zone);
    let mut h = 0f32; let mut z = 0; for (w, t) in [(75.0f64, 0.050f32), (24.0, 0.060), (8.0, 0.065), (2.7, 0.07)] { if (w as f32) < 3.0 * dx { break } let on = smooth(3.0, 6.0, w as f32 / dx); let (e, b) = lobes(x, y, w, 7510 + z); h += on * t * w as f32 * ((1.0 - e * e).max(-0.2) * smooth(0.0, 0.25, b - e) - 0.35) * if aa { 0.6 } else { 1.0 }; z += 1 }
    c.lift(h * zone); if zone < 0.4 { return } let _ = was; let old = smooth(3.0, 4.6, age); c.age = age; c.skin = if aa { 2.0 } else { 1.0 }; c.soil = 0.55 * old * smooth(0.25, -0.5, h) + 0.25 * old; c.rub = mix(if aa { 0.55 } else { 0.05 }, 0.10, 0.6 * old); c.big = if aa { 0.7 } else { 0.45 }; c.red = 0.0; c.tone = (hash(k as i32, 9, 7, 3) & 255) as f32 / 255.0 - 0.5 + 0.3 * noise([x / 13.0, y / 13.0, 0.4], 7520); } }
pub struct Opt { pub w: usize, pub h: usize, pub cells: usize, pub band: usize, pub grey: bool, pub only: usize }
/// Where the camera is, where it looks and how wide: x, y, height over ground; x, y, height over ground; degrees.
#[derive(Clone, Copy)] pub struct Look { pub eye: [f64; 3], pub to: [f64; 3], pub fov: f64 }
pub fn scene<'a>(w: &'a World, b: &'a Base<'a>, pages: Pages, sun: D3, o: &Opt, _haze: f32) -> Scene<'a> { let band = [Band::Eye, Band::Near, Band::Heat][o.band]; let nodes = Nodes::new(band); let sub = Subst::new(&nodes); let h = b.mapped(0.0, 0.0, 100.0).0.max(0.0) as f64; 
    let green = if w.rc.rain > 0.0 { smooth(0.10, 0.45, runoff(&w.rc, f3(b.f.d))) } else { 0.0 }; Scene { b, pages, sun, nodes, sub, top: 9000.0, turn_: 0.0, green, lamps: vec![], gas: vec![], grey: o.grey, magma: 1.0, flowtop: h as f32 + 60.0, snow: if w.rc.rain > 0.0 { 266.5 } else { 0.0 } } }
pub fn aim(s: &Scene, l: &Look, o: &Opt) -> Cam { let r = s.b.f.r; let pt = |x: f64, y: f64, z: f64| { let q = (x * x + y * y).sqrt() / r; let c = 1.0 / (1.0 + q * q).sqrt(); [x * c * (1.0 + z / r), y * c * (1.0 + z / r), (r + z) * c - r] }; let g = |x: f64, y: f64| s.cell(x, y, 0.3, NF).0.hi as f64; let e = pt(l.eye[0], l.eye[1], g(l.eye[0], l.eye[1]) + l.eye[2]); let t = pt(l.to[0], l.to[1], g(l.to[0], l.to[1]) + l.to[2]); let f = dunit([t[0] - e[0], t[1] - e[1], t[2] - e[2]]); let up = dunit([e[0], e[1], e[2] + r]); let rt = dunit(dcross(f, up)); Cam { o: e, f, r: rt, u: dcross(rt, f), tan: (l.fov * 0.5f64).to_radians().tan(), w: o.w, h: o.h } }
pub fn stand(s: &Scene, at: (f64, f64), foot: f64, high: f64, dist: &[f64], alt: f64, want: f64) -> (f64, f64) { let rr = s.b.f.r; let mut b = (-1e9f64, (at.0 + dist[0], at.1)); for r in dist { for k in 0..40 { let t = k as f64 * 0.15708; let e = (at.0 + r * cos(t), at.1 + r * sin(t)); let z = s.cell(e.0, e.1, 1.0, NF).0.top() as f64; if z < 1.0 { continue } let o = [e.0, e.1, z + alt - (e.0 * e.0 + e.1 * e.1) / (2.0 * rr)]; let mut seen = 0.0; for j in 0..8 { let h = foot + high * (0.12 + 0.11 * j as f64); let d = [at.0 - o[0], at.1 - o[1], h - o[2]]; let l = ddot(d, d).sqrt(); let hit = s.march(o, dunit(d), 0.0, 0.003, 1.2 * l, 300, 2).map(|h| h.0).unwrap_or(2.0 * l); if hit > 0.72 * l { seen += 1.0 } } let mut da = (t - want).rem_euclid(6.28319); if da > 3.14159 { da = 6.28319 - da } let v = seen - 0.0008 * (z - foot).abs() - 0.5 * da; if v > b.0 { b = (v, e) } } } b.1 }
