use crate::{geometry::*, mesh::*};
#[derive(Clone, Copy, Debug, PartialEq)]
pub enum Under {
    Gills { full: usize, gap: f32, thick: f32, deep: f32, down: f32, free: f32 },

    Pores { wide: f32, deep: f32 },

    Teeth { gap: f32, long: f32 },
    Smooth,
}
#[derive(Clone, Debug)]
pub struct Rec {
    pub name: &'static str,

    pub r: f32,
    pub h: f32,
    pub sr: f32,
    pub bulb: (f32, f32),
    pub taper: f32,
    pub lean: f32,

    pub turn: [f32; 3],
    pub pow: f32,
    pub umbo: f32,
    pub tall: f32,

    pub flesh: f32,
    pub edge: f32,
    pub keep: f32,
    pub fan: f32,
    pub wave: (f32, f32),
    pub under: Under,

    pub warts: (usize, f32, f32),

    pub ring: (f32, f32),
    pub volva: usize,
    pub wool: f32,
    pub skin: [f32; 3],
    pub streak: f32,
    pub pale_rim: f32,
    pub shine: f32,
    pub grooves: f32,

    pub scales: (f32, f32),
    pub fuzz: f32,
    pub zones: f32,

    pub pits: (f32, f32),
    pub folds: (f32, f32),
    pub spines: (usize, f32),

    pub stem: [f32; 3],
    pub fibre: f32,
    pub shag: f32,
    pub net: f32,
    pub branch: (usize, usize, f32, f32, f32),
    pub cap_mat: Mat,
    pub gill_mat: Mat,
    pub stem_mat: Mat,
    pub veil_mat: Mat,

    pub bites: f32,
    pub dirt: f32,
    pub flute: (f32, f32),
    pub flare: f32,
    pub melts: bool,
}
/// source: ESTIMATE, fly agaric 471–486 & 414 nm, melanin/phenol shapes
pub const RED: B5 = [1.1, 2.9, 2.15, 0.10, 0.0];
pub const BROWN: B5 = [1.5, 1.15, 0.68, 0.38, 0.09];
pub const OCHRE: B5 = [1.5, 1.25, 0.42, 0.12, 0.02];
pub const YOLK: B5 = [1.0, 2.3, 0.50, 0.03, 0.0];
pub const INK: B5 = [2.2, 2.0, 1.9, 1.7, 0.9];
pub const DIRT: B5 = [2.0, 1.6, 1.25, 0.95, 0.45];
/// source: ESTIMATE, ~1/mm scattering in 5–10 um hyphae
pub fn white(s: f32) -> Mat {
    Mat::flesh([1.5 * s, 1.35 * s, 1.25 * s, 1.15 * s, 0.95 * s], [0.05, 0.0085, 0.0038, 0.0024, 0.0030], 0.55)
        .bump(0.10, 0.10)
        .pig(0, BROWN)
        .pig(1, DIRT)
        .pig(2, OCHRE)
        .warm(-2.9)
}
impl Default for Rec {
    fn default() -> Rec {
        Rec {
            name: "",
            r: 50.0,
            h: 100.0,
            sr: 7.0,
            bulb: (0.3, 0.12),
            taper: 0.15,
            lean: 0.12,
            turn: [165.0, 55.0, -5.0],
            pow: 1.2,
            umbo: 0.0,
            tall: 1.0,
            flesh: 8.0,
            edge: 0.8,
            keep: 2.0,
            fan: 0.0,
            wave: (0.05, 3.0),
            under: Under::Gills { full: 60, gap: 1.4, thick: 0.35, deep: 6.0, down: 0.0, free: 0.0 },
            warts: (0, 3.0, 1.5),
            ring: (0.7, 0.0),
            volva: 0,
            wool: 0.0,
            skin: [1.0, 0.0, 0.0],
            streak: 0.2,
            pale_rim: 0.0,
            shine: 0.0,
            grooves: 0.0,
            scales: (0.0, 0.0),
            fuzz: 0.0,
            zones: 0.0,
            pits: (0.0, 0.0),
            folds: (0.0, 0.0),
            spines: (0, 0.0),
            stem: [0.0; 3],
            fibre: 0.15,
            shag: 0.0,
            net: 0.0,
            branch: (0, 0, 0.0, 0.0, 0.0),
            cap_mat: white(1.0),
            gill_mat: white(1.0),
            stem_mat: white(1.0),
            veil_mat: white(1.2),
            bites: 0.0,
            dirt: 0.3,
            melts: false,
            flute: (0.0, 0.0),
            flare: 0.10,
        }
    }
}
#[derive(Clone, Copy)]
pub struct Mats {
    pub cap: u16,
    pub gill: u16,
    pub stem: u16,
    pub veil: u16,
}
pub fn mats(sc: &mut Scene, r: &Rec) -> Mats {
    Mats {
        cap: sc.mat(r.cap_mat.clone()),
        gill: sc.mat(r.gill_mat.clone()),
        stem: sc.mat(r.stem_mat.clone()),
        veil: sc.mat(r.veil_mat.clone()),
    }
}
#[derive(Clone, Copy, Debug)]
pub struct One {
    pub seed: u64,
    pub age: f32,
    pub size: f32,
    pub fine: f32,
    pub push: V,
    pub out: V,
}
impl Default for One {
    fn default() -> One {
        One { seed: 1, age: 0.5, size: 1.0, fine: 0.25, push: V(0.0, 0.0, 0.0), out: V(0.0, 1.0, 0.0) }
    }
}
struct Cap {
    l: f32,
    tab: Vec<[f32; 4]>,
    flesh: f32,
    edge: f32,
    keep: f32,
    wave: (f32, f32),
    fan: f32,
    m: M,
    seed: f32,
    bites: Vec<(f32, f32, f32, f32)>,
    melt: f32,
    old: f32,
}
const N: usize = 512;
impl Cap {
    fn bite_rim(&self, phi: f32) -> f32 {
        let mut k = 1.0f32;
        for (u, p, s, _) in &self.bites {
            if *u > 0.9 {
                let d = ((phi - p + PI).rem_euclid(TAU) - PI) * self.l;
                let e = 1.0 + 0.25 * noise(V(d * 0.9, self.seed, 3.0)) + 0.12 * noise(V(d * 2.7, self.seed, 5.0));
                let q = 1.0 - (d / (s * e)).powi(2);
                if q > 0.0 {
                    k = k.min(1.0 - s * 0.8 * q.sqrt() / self.l)
                }
            }
        }
        k
    }
    fn rim(&self, phi: f32) -> f32 {
        let (c, s) = (phi.cos(), phi.sin());
        let mut k = 1.0 + 0.035 * noise(V(c * 1.3, s * 1.3, self.seed)) + 0.012 * noise(V(c * 5.0, s * 5.0, self.seed));
        k *= 1.0 - self.melt * (0.75 + 0.35 * noise(V(c * 4.0, s * 4.0, self.seed + 3.0)));
        if self.fan > 0.0 {
            let b = smooth(-0.55, 0.45, s);
            k *= mix(
                1.0,
                mix(0.42, 1.0, b)
                    * (1.0
                        + 0.10 * noise(V(c * 2.2, s * 2.2, self.seed + 9.0))
                        + 0.03 * fbm(V(c * 5.0, s * 5.0, self.seed + 2.0), 3)),
                self.fan,
            )
        }
        k * self.bite_rim(phi)
    }
    fn thick(&self, u: f32) -> f32 {
        self.edge + (self.flesh - self.edge) * (1.0 - u.clamp(0.0, 1.0).powf(self.keep))
    }

    fn p(&self, u: f32, phi: f32, h: f32) -> V {
        let k = u * self.rim(phi);
        let x = (k * (N - 1) as f32).clamp(0.0, (N - 1) as f32);
        let i = (x as usize).min(N - 2);
        let f = k * (N - 1) as f32 - i as f32;
        let (a, b) = (self.tab[i], self.tab[i + 1]);
        let q = |j: usize| a[j] + (b[j] - a[j]) * f;
        let r = q(0) + q(2) * h;
        let (c, s) = (phi.cos(), phi.sin());
        let w = (q(0) / self.l).abs().min(1.2);
        let n = self.wave.1;
        let z = q(1)
            + q(3) * h
            + self.wave.0
                * self.l
                * w
                * w
                * (noise(V(c * n * 0.42, s * n * 0.42, self.seed + 40.0)) * 1.6
                    + 0.35 * w * noise(V(c * n * 1.1, s * n * 1.1, self.seed + 50.0)));
        self.m.p(V(r * c, r * s, z))
    }
    fn flat(&self, x: f32, y: f32, h: f32) -> V {
        self.p((x * x + y * y).sqrt(), y.atan2(x), h)
    }
    fn bite(&self, u: f32, phi: f32) -> f32 {
        let mut o = 0.0f32;
        for (bu, bp, s, d) in &self.bites {
            if *bu > 0.9 {
                continue;
            }
            let (x, y) = ((u * phi.cos() - bu * bp.cos()) * self.l, (u * phi.sin() - bu * bp.sin()) * self.l);
            let e = 1.0 + 0.45 * noise(V(x * 0.22, y * 0.22, bp * 9.0)) + 0.2 * noise(V(x * 0.9, y * 0.9, bp * 9.0));
            let q = (x * x + y * y).sqrt() / (s * e);
            o = o.max(d * smooth(1.0, 0.72, q) * (1.0 + 0.35 * noise(V(x * 1.4, y * 1.4, 2.0))))
        }
        o
    }
}
fn meridian(rec: &Rec, turn: f32, l: f32) -> Vec<[f32; 4]> {
    let mut t = Vec::with_capacity(N);
    let (mut r, mut z) = (0.0f32, 0.0f32);
    let ds = l / (N - 1) as f32;
    let a = turn.to_radians();
    for i in 0..N {
        let u = i as f32 / (N - 1) as f32;
        let um = rec.umbo * (-(u / 0.16).powi(2)).exp() * (u / 0.11);
        let th = a * u.powf(rec.pow) + um;
        let (c, s) = (th.cos(), th.sin());
        let n = V(s, 0.0, c / rec.tall).unit();
        t.push([r.max(0.0), z * rec.tall, n.0, n.2]);
        r += c * ds;
        z -= s * ds
    }
    t
}
pub fn tube(
    me: &mut Mesh,
    nt: usize,
    np: usize,
    mat: u16,
    ax: impl Fn(f32) -> V + Sync,
    rad: impl Fn(f32, f32) -> f32 + Sync,
    skin: impl Fn(f32, f32, V) -> [f32; 4] + Sync,
) {
    let t0 = me.t.len();
    let np = np.max(6);
    let nt = nt.max(3);
    let mut fr: Vec<(V, V, V)> = vec![];
    let mut a = V(1.0, 0.0, 0.0);
    for i in 0..nt {
        let t = i as f32 / (nt - 1) as f32;
        let e = 0.4 / nt as f32;
        let d = (ax((t + e).min(1.0)) - ax((t - e).max(0.0))).unit();
        a = (a - d * a.dot(d)).unit();
        fr.push((ax(t), a, d.cross(a)))
    }
    me.wide(nt + 2, np, false, true, mat, |i, j| {
        let k = i.clamp(1, nt) - 1;
        let t = k as f32 / (nt - 1) as f32;
        let phi = TAU * j as f32 / np as f32;
        let (o, a, b) = fr[k];
        let r = if i == 0 || i == nt + 1 { 0.0 } else { rad(t, phi) };
        let p = o + a * (r * phi.cos()) + b * (r * phi.sin());
        (p, skin(t, phi, p))
    });
    me.outward(t0)
}
fn ease(x: f32) -> f32 {
    smooth(0.0, 1.0, x)
}
/// source: ink-cap growth timings (stretch 36 h, open last 6 h)
pub fn growth(rec: &Rec, age: f32) -> (f32, f32, f32, f32) {
    let (a, b) = (ease(age / 0.55), ease((age - 0.02) / 0.42));
    let l = 0.30 + 0.70 * a;
    let h = 0.16 + 0.84 * b;
    let w = 1.12 - 0.12 * a;
    let t = if age < 0.5 {
        mix(rec.turn[0], rec.turn[1], ease((age - 0.08) / 0.42))
    } else {
        mix(rec.turn[1], rec.turn[2], ease((age - 0.5) / 0.42))
    };
    (l, h, w, t)
}
include!("fruit/fruit.rs");
include!("fruit/spores.rs");
include!("fruit/veil.rs");
include!("fruit/stem.rs");
include!("fruit/coral.rs");
