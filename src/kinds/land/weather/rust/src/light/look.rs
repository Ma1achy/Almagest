#[path = "look/sea.rs"]
mod sea;
#[path = "look/sight.rs"]
mod sight;
pub use sea::SkyDome;
use crate::{
    base::*,
    field::*,
    grid::*,
};
pub struct Lit<'a> {
    pub sc: &'a Scene,
    pub levels: &'a [Level],
    pub fine: f32,
    pub near: usize,
    pub dense: bool,
    pub count: Option<&'a [std::sync::atomic::AtomicU64; 6]>,
    pub disc: bool,
}

struct Src {
    a: B,
    b: B,
}
// source: Snell ice-plate optics; plate share/wobble ESTIMATE; 4pi sr^-1
fn plates(d: V, s: V) -> B {
    let c = dot(d, s);
    if !(0.55..0.94).contains(&c) || s[2] <= 0.0 {
        return B0;
    }
    let ch = (1.0 - s[2] * s[2]).max(1e-6).sqrt();
    let dz = d[2].asin() - s[2].asin();
    let da = {
        let l = (d[0] * d[0] + d[1] * d[1]).sqrt().max(1e-6);
        (((d[0] * s[0] + d[1] * s[1]) / (l * ch)).clamp(-1.0, 1.0)).acos()
    };
    bmap(|b| {
        let n = [1.3175f32, 1.3143, 1.3104, 1.3078][b];
        let mut v = 0.0;
        let m = 0.5 * (n * n - s[2] * s[2]).sqrt() / ch;
        if m < 1.0 && dz.abs() < 0.06 {
            let a = 2.0 * m.asin() - PI / 3.0;
            let x = da - a;
            let along = if x < 0.0 { (-(x / 0.007).powi(2)).exp() } else { (-x / 0.030).exp() };
            v += 0.0025 * 4.0 * PI * along * (-(dz / 0.022).powi(2)).exp() / (2.0 * 0.037 * 0.039 * ch)
        }
        let u = n * n - ch * ch;
        if u < 1.0 {
            let e = u.sqrt().asin();
            let x = d[2].asin() - e;
            v += 0.004 * 4.0 * PI * (-(x / 0.006).powi(2)).exp() * smooth(1.5, 0.6, da) / (0.0106 * 2.0)
        }
        v
    })
}
impl<'a> Lit<'a> {
    #[inline]
    fn tally(&self, i: usize, n: u64) {
        if let Some(c) = self.count {
            c[i].fetch_add(n, std::sync::atomic::Ordering::Relaxed);
        }
    }
    #[inline]
    fn level(&self, q: V) -> Option<(usize, f32)> {
        self.levels.iter().enumerate().find_map(|(i, l)| {
            let k = l.inside(q);
            if k > 0.0 {
                Some((i, k))
            } else {
                None
            }
        })
    }
    fn field(&self, q: V, within: bool) -> (Mom, Mom) {
        let Some((i, k)) = self.level(q) else {
            return match self.levels.last() {
                Some(l) => {
                    let c = l.clear_mom(q);
                    (c, c)
                }
                None => (M0, M0),
            };
        };
        let l = &self.levels[i];
        let c = l.clear_mom(q);
        let a = l.read(q, within).unwrap_or(c);
        if k >= 1.0 {
            return (a, c);
        }
        let (b, _) = if let Some(n) = self.levels.get(i + 1) {
            if n.inside(q) > 0.0 {
                let d = n.clear_mom(q);
                let mut m = n.read(q, within).unwrap_or(d);
                for z in 0..4 {
                    for x in 0..4 {
                        m[z][x] += c[z][x] - d[z][x]
                    }
                }
                (m, c)
            } else {
                (c, c)
            }
        } else {
            (c, c)
        };
        let mut m = M0;
        for z in 0..4 {
            m[z] = blerp(b[z], a[z], k)
        }
        (m, c)
    }
    fn toward(&self, lamp: usize, p: V, q: V, foot: f32, jit: f32, hills: bool, here: f32) -> M3 {
        let s = self.sc.suns[lamp].d;
        let Some((i, _)) = self.level(q) else { return [0.0; KINDS] };
        let l = &self.levels[i];
        let reach = 1.7 * l.cell.min(l.cz / s[2].abs().max(0.05));
        let mut a = [0f32; KINDS];
        let mut t = 0f32;
        let near = if here * reach < 0.12 { 0 } else { self.near };
        let w_: &[f32] = match near {
            0 => &[],
            1 => &[0.4],
            2..=3 => &[0.08, 0.22, 0.40],
            _ => &[0.03, 0.06, 0.11, 0.18, 0.27, 0.35],
        };
        let reach = match near {
            0 => 0.0,
            1 => 0.4 * reach,
            2..=3 => 0.7 * reach,
            _ => reach,
        };
        let full = reach / w_.iter().sum::<f32>().max(1e-9);
        for (n, w) in w_.iter().enumerate() {
            let d = full * w;
            let x = t + d * (jit + n as f32 * 0.618).fract();
            let e = self.sc.ext(mad(p, s, x), foot.max(0.35 * d));
            for z in 0..KINDS {
                a[z] += e[z] * d
            }
            t += d
        }
        let far = l.depth_(self.sc.arc(mad(p, s, reach)), hills, lamp);
        self.tally(3, w_.len() as u64 + 1);
        for z in 0..KINDS {
            a[z] += far[z]
        }
        a
    }
    fn cloud(&self, p: V, q: V, d: V, m: M3, foot: f32, jit: f32, plain: f32) -> Src {
        let sc = self.sc;
        let sky = &sc.sky;
        let k0 = sky.k;
        let mut a = B0;
        let mut b = B0;
        let f = self.field(q, self.dense).0;
        let all: f32 = m.iter().sum();
        self.tally(2, 1);
        for (lamp, sun) in sc.suns.iter().enumerate() {
            let c = dot(d, sun.d);
            let e = bmul(sky.sun(p, sun.d), sun.e);
            let day = bmax(e) > 0.0;
            let t = if day { self.toward(lamp, p, q, foot, jit, true, all) } else { [90.0; KINDS] };
            let ts = t[0] + t[1] + t[RAIN];
            for z in 0..KINDS {
                if m[z] <= 0.0 {
                    continue;
                }
                let ph = &sky.phase[k0 + z];
                let col = if z == MIST { sky.mist } else { B1 };
                let v = |less: bool| {
                    if z == MIST {
                        bk(ph.at(c), ex(-ts * (1.0 - sky.phase[k0].f[1])))
                    } else {
                        ph.seen(c, ts, less)
                    }
                };
                let (va, vb) = (if plain > 0.0 { v(false) } else { B0 }, if plain < 1.0 { v(true) } else { B0 });
                let flat = if z == 1 && ts < 12.0 && day { bmul(plates(d, sun.d), bk(B1, ex(-ts))) } else { B0 };
                let (va, vb) = (bmap(|x| va[x] + flat[x]), bmap(|x| vb[x] + flat[x]));
                for x in 0..4 {
                    let s = m[z] * col[x] * ph.omega[x];
                    let mist = ex(-t[2] * sky.mist[x] * (1.0 - sky.phase[k0 + 2].f[x]));
                    let one = s * e[x] * mist * (0.25 / PI);
                    let fl = -(f[1][x] * d[0] + f[2][x] * d[1] + f[3][x] * d[2]);
                    let diffuse = if lamp == 0 { s } else { 0.0 };
                    a[x] += plain * (one * va[x] + diffuse * (f[0][x] + 3.0 * ph.g[x] * fl).max(0.0));
                    b[x] += (1.0 - plain)
                        * (one * vb[x]
                            + diffuse * ((1.0 - ph.f[x]) * f[0][x] + 3.0 * (ph.g[x] - ph.f[x]) * fl).max(0.0))
                }
            }
        }
        Src { a, b }
    }

    fn air(&self, p: V, q: V, d: V) -> (B, B) {
        let sc = self.sc;
        let sky = &sc.sky;
        let h = q[2].max(0.0);
        let node = sky.node(h);
        let Some(air) = &sky.solved else { return (B0, node.ext) };
        let u = sky.up(p);
        let up = dot(u, d);
        let mut l = B0;
        let loc = air.local(h * 1e3);
        let thin = bmap(|b| loc.ext[b] * 1e3);
        self.tally(1, 1);
        for (i, sun) in sc.suns.iter().enumerate() {
            let ms = dot(u, sun.d);
            let c = dot(d, sun.d);
            let e = sky.sun(p, sun.d);
            if bmax(e) > 0.0 {
                let mut sh = B1;
                if let Some((a, k)) = self.level(q) {
                    let t = self.levels[a].depth_(q, true, i);
                    self.tally(4, 1);
                    let v = if t[0] > 85.0 {
                        0.0
                    } else {
                        ex(-t[0] * (1.0 - sky.phase[sky.k].f[1])
                            - t[1] * (1.0 - sky.phase[sky.k + 1].f[1])
                            - t[3] * (1.0 - sky.phase[sky.k + 3].f[1]))
                    };
                    for x in 0..4 {
                        sh[x] =
                            1.0 - k * (1.0 - v * ex(-t[2] * sky.mist[x] * (1.0 - sky.phase[sky.k + 2].f[x])))
                    }
                }
                let depth = sky.haze_depth(p, sun.d, e);
                for z in 0..sky.k {
                    let v = sky.phase_at(z, c, depth);
                    for x in 0..4 {
                        l[x] += node.sca[z][x] * v[x] * (0.25 / PI) * e[x] * sun.e[x] * sh[x]
                    }
                }
            }
            if ms > -0.42 {
                let den = ((1.0 - ms * ms) * (1.0 - up * up)).max(1e-12).sqrt();
                let v = air.later(&air.a, h * 1e3, &loc, up, ms, ((c - ms * up) / den).clamp(-1.0, 1.0));
                for x in 0..4 {
                    l[x] += v[x] * 1e3 * sun.e[x]
                }
            }
        }
        if self.level(q).is_some() {
            let (f, c) = self.field(q, false);
            self.tally(5, 1);
            for z in 0..sky.k {
                let g = &sky.phase[z].g;
                for x in 0..4 {
                    let fl = -((f[1][x] - c[1][x]) * d[0]
                        + (f[2][x] - c[2][x]) * d[1]
                        + (f[3][x] - c[3][x]) * d[2]);
                    l[x] += node.sca[z][x] * ((f[0][x] - c[0][x]) + 3.0 * g[x] * fl)
                }
            }
            for x in 0..4 {
                l[x] = l[x].max(0.0)
            }
        }
        (l, thin)
    }
    pub fn surface_light(&self, p: V) -> (B, B) {
        let sc = self.sc;
        let sky = &sc.sky;
        let u = sky.up(p);
        let p1 = mad(p, u, 5e-3);
        let q = sc.arc(p1);
        let mut direct = B0;
        let mut diffuse = B0;
        for (i, s) in sc.suns.iter().enumerate() {
            let c = dot(u, s.d);
            let e = bmul(sky.sun(p, s.d), s.e);
            if bmax(e) > 0.0 && c > 0.0 {
                let seen = sc.over(p1, s.d, s.radius_rad, 0.0);
                if seen > 0.0 {
                    let t = self.toward(i, p1, q, 0.0, 0.5, false, 1e3);
                    let k = seen
                        * ex(-t[0] * (1.0 - sky.phase[sky.k].f[1])
                            - t[1] * (1.0 - sky.phase[sky.k + 1].f[1])
                            - t[3] * (1.0 - sky.phase[sky.k + 3].f[1])
                            - 0.5 * t[2]);
                    for x in 0..4 {
                        direct[x] += e[x] * c * k
                    }
                }
            }
            if let Some(a) = &sky.solved {
                let g = a.ground_sky(c);
                for x in 0..4 {
                    diffuse[x] += g[x] * s.e[x]
                }
            }
        }
        for x in 0..4 {
            diffuse[x] += PI * sc.night[x]
        }
        if self.level(q).is_some() {
            let (f, c) = self.field(q, false);
            for x in 0..4 {
                let of = |m: &Mom| {
                    (PI * m[0][x] - 2.0 * PI * (0..3).map(|a| m[a + 1][x] * u[a]).sum::<f32>()).max(0.0)
                };
                let (a, b) = (of(&f), of(&c));
                if b > 1e-9 {
                    let r = (a / b).min(1.0);
                    if diffuse[x] < 1e3 * b {
                        diffuse[x] = a * (1.0 - r) + diffuse[x] * (a / b) * r
                    }
                } else {
                    diffuse[x] += a
                }
            }
        }
        (direct, diffuse)
    }
    fn ground(&self, p: V, d: V, foot: f32, jit: f32, deep: u32) -> B {
        let sc = self.sc;
        let sky = &sc.sky;
        let (al, n, wet) = sc.soil(p);
        let u = sky.up(p);
        let p1 = mad(p, u, 5e-3 + 0.02 * foot);
        let q = sc.arc(p1);
        let mut o = B0;
        let v = mul(d, -1.0);
        let waves = if wet { Some(sea::Waves::at(p, sc.arc(p), d, n, foot, sc.waves)) } else { None };
        let mut down = B0;
        let mut gl = B0;
        if let Some(g) = &sc.ground {
            let a = g.shine(q[0], q[1]);
            for x in 0..4 {
                o[x] += a[x] / PI
            }
        }
        for (i, s) in sc.suns.iter().enumerate() {
            let c = dot(n, s.d);
            let e = bmul(sky.sun(p, s.d), s.e);
            if bmax(e) > 0.0 && (c > 0.0 || (wet && c > -0.012)) {
                let seen = sc.over(p1, s.d, s.radius_rad, foot);
                if seen > 0.0 {
                    let t = self.toward(i, p1, q, foot, jit, false, 1e3);
                    let k = ex(-t[0] * (1.0 - sky.phase[sky.k].f[1])
                        - t[1] * (1.0 - sky.phase[sky.k + 1].f[1])
                        - t[3] * (1.0 - sky.phase[sky.k + 3].f[1])
                        - 0.5 * t[2]);
                    let k = k * seen;
                    let sharp = seen * ex(-t[0] - t[1] - t[2] - t[3]);
                    let glitter = waves.as_ref().map_or(0.0, |w| w.glitter(v, s.d, n) * sharp);
                    for x in 0..4 {
                        if c > 0.0 {
                            down[x] += e[x] * c * k;
                        }
                        if wet {
                            gl[x] += e[x] * glitter;
                        }
                    }
                }
            }
            if let Some(a) = &sky.solved {
                let g = a.ground_sky(dot(u, s.d));
                for x in 0..4 {
                    down[x] += g[x] * s.e[x]
                }
            }
        }
        for x in 0..4 {
            down[x] += PI * sc.night[x]
        }
        if self.level(q).is_some() {
            let (f, c) = self.field(q, false);
            for x in 0..4 {
                let of = |m: &Mom| {
                    (PI * m[0][x] - 2.0 * PI * (0..3).map(|a| m[a + 1][x] * n[a]).sum::<f32>()).max(0.0)
                };
                let (a, b) = (of(&f), of(&c));
                if b > 1e-9 {
                    let r = (a / b).min(1.0);
                    if down[x] < 1e3 * b {
                        down[x] = a * (1.0 - r) + down[x] * (a / b) * r
                    }
                } else {
                    down[x] += a
                }
            }
        }
        let (reflected, fs) = match &waves {
            Some(w) => w.reflect(self, p1, d, n, jit, deep),
            None => (B0, 0.0),
        };
        for x in 0..4 {
            o[x] += al[x] / PI * down[x] * (1.0 - fs) + gl[x] + reflected[x]
        }
        o
    }
    pub fn ray(&self, o: V, d: V, px: f32, jit: f32, deep: u32) -> (B, B) {
        let sc = self.sc;
        let sky = &sc.sky;
        let mut l = B0;
        let mut ta = B1;
        let (mut t1, mut t2) = (0f32, B0);
        self.tally(0, 1);
        let mut p0 = o;
        let mut dist = 0f32;
        if sky.alt(o) > sky.top {
            match sky.ends(o, d, 0.0).1 {
                Some((a, _)) => {
                    p0 = mad(o, d, a);
                    dist = a
                }
                None => return (sc.night, B1),
            }
        }
        let far = sky.ends(p0, d, 0.0).1.map_or(0.0, |x| x.1);
        let ground = sc.hit(p0, d, far);
        let end = ground.unwrap_or(far);
        let k0 = sky.k;
        let fr = sky.phase[(k0 + 3).min(sky.phase.len() - 1)].f[1];
        let (fd, fi, fm) = (
            sky.phase[k0].f[1],
            sky.phase[(k0 + 1).min(sky.phase.len() - 1)].f[1],
            sky.phase[(k0 + 2).min(sky.phase.len() - 1)].f,
        );
        let plain = sc.suns.iter().map(|s| smooth(0.970, 0.996, dot(d, s.d))).fold(0f32, f32::max);
        let dim =
            |t1: f32, t2: f32| if plain >= 1.0 { ex(-t1) } else { plain * ex(-t1) + (1.0 - plain) * ex(-t2) };
        let mut t = 0f32;
        let mut hz = jit;
        let mut n = 0;
        let mut air = (B0, B0);
        let mut next = -1f32;
        let mut last = -1e9f32;
        let grain = if deep > 0 { 3.0 } else { 1.0 } / self.fine;
        while t < end - 1e-6 && n < 30000 {
            n += 1;
            hz = (hz + 0.618_034).fract();
            let p = mad(p0, d, t);
            let q = sc.arc(p);
            let h = q[2].max(0.0);
            let up = dot(sky.up(p), d);
            if h > sky.top && up > 0.0 {
                break;
            }
            let foot = (dist + t) * px;
            let inside = self.level(q);
            let mut da = (0.22 * sky.scale(h) / up.abs().max(0.02))
                .min(0.16 * (2.0 * sky.r * sky.scale(h)).sqrt())
                * grain;
            if let Some((i, _)) = inside {
                da = da.min((2.0 * self.levels[i].cell + 0.02 * (dist + t)) * grain)
            }
            let (m, seg) = sc.bound(p, d);
            let mut ds = da.min(end - t).min(seg);
            let mut e = [0f32; KINDS];
            let mut x = p;
            let mut qx = q;
            let only_dense = sc.clouds.is_empty() && sc.live.is_empty();
            if m > 0.0 {
                let way = sc.way(q);
                let near = ((0.010 + 0.7 * foot).max(if only_dense {
                    let cell = sc
                        .dense
                        .iter()
                        .map(|c| c.size[0].min(c.size[2]))
                        .fold(f32::MAX, f32::min);
                    (0.12 / m).min(0.5 * cell)
                } else {
                    (0.12 / m.max(1.0)).min(0.016)
                }) * (1.0 + 0.35 * t1.min(8.0))
                    * grain)
                    .min(if only_dense { 2.0 } else { 0.25 });
                ds = ds.min(way.max(near));
                if only_dense {
                    x = mad(p, d, 0.5 * ds);
                } else {
                    x = mad(p, d, ds * hz);
                }
                qx = sc.arc(x);
                e = sc.ext_q(qx, foot.max(0.25 * ds))
            }
            if n == 1 && !only_dense {
                ds *= (jit + 0.05).min(1.0)
            }
            if t >= next || t - last > da || (t + 0.5 * ds > next && ds > 1.6 * (next - last)) {
                let c = mad(p, d, 0.5 * ds.max(0.5 * da));
                let qc = sc.arc(c);
                air = self.air(c, qc, d);
                last = t;
                next = t + 0.7 * da
            }
            let (a, ea) = (air.0, air.1);
            let all: f32 = e.iter().sum();
            if all <= 1e-6 {
                for b in 0..4 {
                    let w = ea[b] * ds;
                    let g = mean_t(w) * ds;
                    l[b] += ta[b] * dim(t1, t2[b]) * a[b] * g;
                    ta[b] *= ex(-w)
                }
            } else {
                let s = self.cloud(x, qx, d, e, foot, hz, plain);
                let d1 = all * ds;
                let c1 = ex(-t1);
                for b in 0..4 {
                    let am = if e[MIST] > 0.0 { e[MIST] * sky.mist[b] } else { 0.0 };
                    let g = (e[0] + e[1] + e[3]) * ds + am * ds;
                    let g2 = (e[0] * (1.0 - fd * sky.phase[k0].omega[b])
                        + e[1] * (1.0 - fi)
                        + e[3] * (1.0 - fr)
                        + am * (1.0 - fm[b]))
                        * ds;
                    let c2 = ex(-t2[b]);
                    let w = ea[b] * ds;
                    l[b] += ta[b]
                        * ds
                        * (s.a[b] * c1 * mean_t(g + w)
                            + s.b[b] * c2 * mean_t(g2 + w)
                            + a[b]
                                * (plain * c1 * mean_t(g + w)
                                    + if plain < 1.0 { (1.0 - plain) * c2 * mean_t(g2 + w) } else { 0.0 }));
                    t2[b] += g2;
                    ta[b] *= ex(-w)
                }
                t1 += d1;
                if t2[1] > 9.0 {
                    return (l, B0);
                }
            }
            t += ds
        }
        let c1 = ex(-t1);
        let c2 = bmap(|b| ex(-t2[b]));
        let tr = bk(ta, c1);
        if let Some(tg) = ground {
            if !(tg <= 0.0 && false) {
                let p = mad(p0, d, tg);
                let g = self.ground(p, d, (dist + tg) * px, jit, deep);
                let blur = if plain < 1.0 && t1 > 0.02 {
                    let q = sc.arc(p);
                    let (f, _) = self.field([q[0], q[1], q[2] + 0.02], false);
                    bmap(|b| (f[0][b] - 3.0 * (f[1][b] * d[0] + f[2][b] * d[1] + f[3][b] * d[2])).max(0.0))
                } else {
                    B0
                };
                for b in 0..4 {
                    l[b] += ta[b] * (g[b] * c1 + (1.0 - plain) * blur[b] * (c2[b] - c1).max(0.0))
                }
            }
            return (l, B0);
        }
        for b in 0..4 {
            l[b] += ta[b] * dim(t1, t2[b]) * sc.night[b]
        }
        if !sc.shells.is_empty() && deep == 0 {
            let f = |v: V| v.map(|x| x as f64 * 1e3);
            let mut p = f(o);
            p[2] += sky.r as f64 * 1e3;
            let g = crate::glow::along(&sc.shells, sky.r as f64 * 1e3, p, d.map(|x| x as f64), 1e12);
            let m = &sky.rgb;
            let mut a = [[0f32; 4]; 3];
            for i in 0..3 {
                for j in 0..3 {
                    a[i][j] = (0..4).map(|b| m[i][b] * m[j][b]).sum()
                }
                a[i][3] = g[i]
            }
            for i in 0..3 {
                let k = 1.0 / a[i][i];
                for c in 0..4 {
                    a[i][c] *= k
                }
                for r in 0..3 {
                    if r != i {
                        let k = a[r][i];
                        for c in 0..4 {
                            a[r][c] -= k * a[i][c]
                        }
                    }
                }
            }
            for b in 0..4 {
                l[b] += ta[b] * dim(t1, t2[b]) * (0..3).map(|i| m[i][b] * a[i][3]).sum::<f32>()
            }
        }
        if self.disc && deep == 0 {
            sight::discs(sc, o, d, c1, ta, &mut l);
        }
        (l, tr)
    }
}
impl Scene {
    #[inline]
    pub fn way(&self, q: V) -> f32 {
        if self.step.is_some() {
            return 0.0;
        }
        let mut w = 1e3f32;
        for c in &self.clouds {
            let a = c.way(q);
            if a < 1e3 {
                w = w.min(a)
            }
        }
        for l in &self.live {
            w = w.min(l.way(q))
        }
        for d in &self.dense {
            let r = if d.ground { [q[0], q[1], q[2] - self.floor(q)] } else { q };
            if d.near(r) {
                return 0.0;
            }
        }
        if w >= 1e3 {
            0.0
        } else {
            w
        }
    }
}
