//! The bed as seen from above the water: sunlight gathered into nets, light lost with depth. The eye under water is `dive`.
use crate::{core::*, render::*, shore::*, tiles::*};
use planet_water::{mirror, noise::{cells, grad2, unit as frac}, refract};
/// Sunlight bent by the moving surface and dropped on level sheets at several depths: share of the mean, 1 where nothing gathers.
/// Energy is exact; between two sheets the picture is a blend.
pub struct Nets { pub half: f32, pub cx: f32, pub cy: f32, depth: Vec<f32>, sheet: Vec<Page<1>> }
impl Nets {
    pub fn new(sc: &Scene, cx: f32, cy: f32, half: f32, n: usize, deepest: f32) -> Nets {
        let s = sc.sky.sun; let mut depth = vec![]; let mut d = 0.25f32; while d < deepest * 1.5 { depth.push(d); d *= 1.6; } let big = half * 1.25; let m = n * 5 / 4; let cell = 2.0 * big / m as f32; let mut ray = vec![[0f32; 5]; m * m];
        par(&mut ray, m, |j, row| { let mut rd = Reader::new(&sc.sea, &sc.winds); for (i, o) in row.iter_mut().enumerate() { let (x, y) = (cx - big + (i as f32 + 0.5) * cell, cy - big + (j as f32 + 0.5) * cell); let q = sc.surface(&mut rd, x, y, cell * 1.5); let nr = unit([-q.sx, -q.sy, 1.0]); if let Some(r) = refract(mul(s, -1.0), nr, 1.0 / sc.water.n) { let f = 1.0 - mirror(dot(nr, s).max(0.0), sc.water.n); *o = [x, y, r[0] / r[2].min(-0.2), r[1] / r[2].min(-0.2), f * (dot(nr, s) / (s[2] * nr[2])).max(0.0)]; } } });
        let mut sheet: Vec<Page<1>> = depth.iter().map(|_| Page::new(n, cx, cy, half)).collect(); let (ray, dd) = (&ray, &depth); par(&mut sheet, 1, |k, p| { let p = &mut p[0]; let d = dd[k]; let q = n as f32 / (2.0 * half); for r in ray { let (x, y) = (r[0] - r[2] * d, r[1] - r[3] * d); let (px, py) = ((x - cx + half) * q - 0.5, (y - cy + half) * q - 0.5); if px < 0.0 || py < 0.0 || px >= n as f32 - 1.0 || py >= n as f32 - 1.0 { continue; } let (i, j) = (px as usize, py as usize); let (a, b) = (px - i as f32, py - j as f32); let e = r[4]; p.d[j * n + i][0] += e * (1.0 - a) * (1.0 - b); p.d[j * n + i + 1][0] += e * a * (1.0 - b); p.d[(j + 1) * n + i][0] += e * (1.0 - a) * b; p.d[(j + 1) * n + i + 1][0] += e * a * b; }
            // the star is a disc: spread by its size; a last touch hides the grid of rays
            let w = ((d * 0.0047 / 1.34 * q) as usize).clamp(1, 6); for dir in 0..2 { let old = p.d.clone(); for j in 0..n { for i in 0..n { let mut s = 0.0; for z in 0..=2 * w { let t = |v: usize| (v + z).saturating_sub(w).min(n - 1); s += if dir == 0 { old[j * n + t(i)][0] } else { old[t(j) * n + i][0] }; } p.d[j * n + i][0] = s / (2 * w + 1) as f32; } } } });
        Nets { half, cx, cy, depth, sheet }
    }
    pub fn read(&self, x: f32, y: f32, d: f32) -> f32 { let e = ((x - self.cx).abs().max((y - self.cy).abs())) / self.half; if e > 0.97 { return 0.95; } let u = ((d.max(0.02) / 0.25).ln() / 1.6f32.ln()).clamp(0.0, self.depth.len() as f32 - 1.001); let i = u as usize; let f = u - i as f32; let v = self.sheet[i].read(x, y)[0] * (1.0 - f) + self.sheet[i + 1].read(x, y)[0] * f; let v = if d < 0.25 { mix(1.0, v, d / 0.25) } else { v }; mix(v, 0.95, smooth(0.75, 0.97, e)) }
}
/// Colour of the bed (diffuse reflectance) and its slope.
pub fn bed_colour(s: &Spec, g: &Ground, x: f32, y: f32, fp: f32) -> V3 {
    let f = |l: f32, q: u32| smooth(1.0, 0.35, fp / l) * grad2(x / l, y / l, q); let grain = 0.05 * f(0.02, 1) + 0.05 * f(0.11, 2) + 0.06 * f(0.9, 3) + 0.05 * f(7.0, 4); let coral = matches!(s.kind, Kind::Lagoon | Kind::Cove); let mut c = mul(if coral { [0.62, 0.56, 0.45] } else { [0.36, 0.295, 0.215] }, 1.0 + grain);
    if g.grass > 0.0 { let b = 0.5 + 0.5 * f(0.35, 7) + 0.35 * f(0.09, 8); c = mix3(c, mul([0.055, 0.085, 0.030], 0.6 + 0.9 * b.max(0.0)), g.grass * smooth(0.15, 0.5, b + 0.35)); }
    if g.reef > 0.0 { let (a, _, id) = cells(x / 0.9, y / 0.9, 40, 0); let h = frac(id); let k = [[0.17, 0.13, 0.07], [0.22, 0.17, 0.10], [0.11, 0.12, 0.07], [0.24, 0.15, 0.14], [0.15, 0.11, 0.13]][(h * 4.99) as usize]; let w = 0.75 + 0.5 * f(0.23, 41) + 0.35 * f(0.06, 42); let far = [0.15, 0.13, 0.08]; let k = mix3(k, far, smooth(0.3, 1.5, fp)); let sand = smooth(0.25, 0.45, 0.5 * f(5.5, 43) + 0.5 * f(1.7, 44)); c = mix3(c, mul(k, w * (1.15 - 0.5 * a)), g.reef * (1.0 - 0.8 * sand)); }
    if g.rock > 0.0 { let z0 = g.z; let m = 0.5 + 0.35 * f(1.6, 51) + 0.25 * f(0.31, 52) + 0.22 * f(0.05, 53); let bnd = 0.5 + 0.5 * ((0.45 * x + 0.75 * y + 2.2 * g.z + 0.7 * f(2.6, 61)) * 3.1).sin(); let mut r = mix3([0.075, 0.068, 0.064], mix3([0.21, 0.185, 0.155], [0.26, 0.20, 0.145], bnd), sat(m)); r = mix3(r, [0.30, 0.27, 0.10], smooth(0.38, 0.6, f(0.45, 62) + 0.5 * f(0.09, 63)) * smooth(0.7, 1.2, z0) * 0.6); let z = g.z + 0.25 * f(0.8, 54); r = mix3(r, [0.035, 0.040, 0.022], smooth(0.45, 0.05, z) * 0.8); r = mix3(r, [0.30, 0.285, 0.26], smooth(0.55, 0.8, z) * smooth(1.1, 0.8, z) * smooth(0.1, 0.4, f(0.07, 55) + 0.3 * f(0.6, 56)) * 0.7); if s.kind == Kind::Islands { let v = smooth(3.5, 8.0, g.z + 3.0 * f(26.0, 57)); let t = 0.5 + 0.5 * f(6.5, 58) + 0.3 * f(2.2, 59); r = mix3(r, mul([0.050, 0.068, 0.024], 0.45 + 0.9 * t.max(0.0)), v); r = mix3(r, [0.50, 0.44, 0.34], smooth(3.0, 1.0, g.z) * smooth(-0.6, 0.6, g.z) * smooth(0.0, 0.3, f(90.0, 60))); } c = mix3(c, r, g.rock); }
    [c[0].max(0.01), c[1].max(0.01), c[2].max(0.01)]
}
impl Scene {
    /// Light leaving the bed upward at x, y, under d metres of water, before the way back to the eye.
    pub fn bed_light(&self, s: &Spec, x: f32, y: f32, d: f32, fp: f32, sun: f32) -> V3 {
        let g = s.ground(x, y, fp); let e = fp.max(0.012); let gx = (s.ground(x + e, y, fp).z - g.z) / e; let gy = (s.ground(x, y + e, fp).z - g.z) / e; let n = unit([-gx, -gy, 1.0]); let st = self.sky.sun; let sw = [st[0] / self.water.n, st[1] / self.water.n, (1.0 - (1.0 - st[2] * st[2]) / (self.water.n * self.water.n)).sqrt()]; let net = self.nets.as_ref().map_or(0.95, |q| q.read(x, y, d)); let c = bed_colour(s, &g, x, y, fp); let tr = self.water.through(d / sw[2]); let ts = self.water.through(1.2 * d); let mut o = [0.0; 3];
        for q in 0..3 { o[q] = c[q] / std::f32::consts::PI * (self.sky.e[q] * sun * st[2].max(0.0) / sw[2] * net * dot(n, sw).max(0.0) * tr[q] + self.sky.amb[q] * 0.94 * ts[q] * (0.55 + 0.45 * n[2])); } o
    }
}
