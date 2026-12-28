use std::fmt::Write;
type P = (f64, f64, f64);
#[derive(Clone, Copy, Debug, PartialEq)]
pub enum Foot {
    Hoof,
    Toes(usize),
    Pad,
    Spike,
    Hook,
}
#[derive(Clone, Copy, Debug, PartialEq)]
pub enum Use {
    Bear,
    Hand(usize),
    Blade,
    Wing(usize),
    Fin,
    Feeler,
}

#[derive(Clone, Copy, Debug)]
pub struct Seg {
    pub share: f64,
    pub ahead: f64,
    pub out: f64,
}
#[derive(Clone, Debug)]
pub struct Limb {
    pub at: f64,
    pub out: f64,
    pub down: f64,
    pub segs: Vec<Seg>,
    pub len: f64,
    pub r: f64,
    pub beef: f64,
    pub foot: Foot,
    pub job: Use,
    pub mid: bool,
    pub ahead: f64,
    pub room: f64,
}
#[derive(Clone, Copy, Debug, PartialEq)]
pub enum Face {
    Muzzle,
    Beak,
    Tube,
    Tongs,
    Comb,
    Hammer,
}
#[derive(Clone, Debug)]
pub struct Head {
    pub len: f64,
    pub deep: f64,
    pub wide: f64,
    pub muz_deep: f64,
    pub muz_wide: f64,
    pub stop: f64,
    pub droop: f64,
    pub face: Face,
    pub eye_r: f64,
    pub eye_at: f64,
    pub eye_up: f64,
    pub eye_ahead: f64,
    pub eyes: usize,
    pub ear: f64,
    pub ear_wide: f64,
    pub ear_out: f64,
    pub gape: f64,
    pub dome: f64,
    pub casque: f64,
}

#[derive(Clone, Copy, Debug, PartialEq)]
pub enum Idea {
    None,
    Sail,
    Horns,
    Comb,
    Pouch,
    Hump,
    Plates,
    TailFan,
    Frill,
    Crest,
    Whips,
    Spines,
}
#[derive(Clone, Copy, Debug, PartialEq)]
pub enum Build {
    Level,
    Hung,
    Curled,
    Rooted(usize),
}
#[derive(Clone, Debug)]
pub struct Form {
    pub name: String,
    pub len: f64,
    pub deep: f64,
    pub wide: f64,
    pub rump: f64,
    pub chest: f64,
    pub arch: f64,
    pub prof: Vec<f64>,
    pub breadth: Vec<f64>,
    pub hump: (f64, f64, f64),
    pub rings: (usize, f64),
    pub limbs: Vec<Limb>,
    pub neck: f64,
    pub neck_from: f64,
    pub neck_to: f64,
    pub neck_bow: f64,
    pub neck_r: (f64, f64),
    pub head: Option<Head>,
    pub head_dip: f64,
    pub tail: f64,
    pub tail_from: f64,
    pub tail_to: f64,
    pub tail_r: f64,
    pub tail_flat: f64,
    pub idea: Idea,
    pub idea_size: f64,
    pub idea_at: (f64, f64),
    pub shell: f64,
    pub build: Build,
    pub go: String,
    pub cell: f64,
    pub seed: u64,
}
fn lin(v: &[f64], t: f64) -> f64 {
    let x = t.clamp(0.0, 1.0) * (v.len() - 1) as f64;
    let i = (x as usize).min(v.len().max(2) - 2);
    if v.len() == 1 {
        return v[0];
    }
    let f = x - i as f64;
    let f = f * f * (3.0 - 2.0 * f);
    v[i] + (v[i + 1] - v[i]) * f
}
fn rad(d: f64) -> f64 {
    d * std::f64::consts::PI / 180.0
}
fn n(x: f64) -> String {
    let s = format!("{x:.5}");
    let s = s.trim_end_matches('0').trim_end_matches('.').to_string();
    if s == "-0" || s.is_empty() {
        "0".into()
    } else {
        s
    }
}
fn ns(v: &[f64]) -> String {
    v.iter().map(|x| n(*x)).collect::<Vec<_>>().join(",")
}
impl Form {
    pub fn back(&self, t: f64) -> (f64, f64) {
        match self.build {
            Build::Curled => return ((t - 0.5) * self.len, self.rump),
            Build::Rooted(_) => return (0.10 * self.len * (t * 3.0).sin() * t, self.len * t),
            _ => {}
        }
        let x = (t - 0.5) * self.len;
        (x, self.rump + (self.chest - self.rump) * t + self.arch * self.len * 4.0 * t * (1.0 - t))
    }
    pub fn girth(&self, t: f64) -> (f64, f64, f64) {
        let d = self.deep * lin(&self.prof, t);
        let w = 0.5 * self.wide * lin(&self.breadth, t);
        if let Build::Rooted(_) = self.build {
            return (0.5 * d, 0.5 * d, w);
        }
        if self.build == Build::Curled {
            return (0.5 * d, 0.5 * d, w);
        }
        let h = self.hump.1 * self.deep * (-((t - self.hump.0) / self.hump.2.max(0.02)).powi(2)).exp();
        (0.27 * d + h, 0.73 * d, w)
    }
    pub fn middle(&self) -> f64 {
        let f = self;
        let t: Vec<(f64, f64)> = (0..12)
            .map(|i| {
                let t = (i as f64 + 0.5) / 12.0;
                let q = f.girth(t);
                (f.back(t).0, (q.0 + q.1) * q.2)
            })
            .collect();
        let (nk, hd) =
            (f.neck * (0.5 * f.neck_r.0 + 0.5 * f.neck_r.1).powi(2) * 2.7, f.head.as_ref().map_or(0.0, |h| h.len.powi(3) * 0.12));
        let tl = f.tail * f.tail_r * f.tail_r * 1.2;
        let v = f.len / 12.0 * 1.6;
        let all: f64 = t.iter().map(|x| x.1 * v).sum::<f64>() + nk + hd + tl;
        let x = (t.iter().map(|x| x.0 * x.1 * v).sum::<f64>()
            + nk * (0.5 * f.len + 0.35 * f.neck)
            + hd * (0.5 * f.len + 0.8 * f.neck)
            - tl * (0.5 * f.len + 0.3 * f.tail))
            / all;
        x
    }
    fn seat(&self, l: &Limb) -> P {
        let (x, z) = self.back(l.at);
        let g = self.girth(l.at);
        (x, if l.mid { 0.0 } else { l.out * g.2 }, z - l.down * g.1)
    }
    pub fn joints(&self, l: &Limb) -> Vec<P> {
        let a = self.seat(l);
        let all: f64 = l.segs.iter().map(|s| s.share).sum();
        let dir = |s: &Seg, q: f64| {
            let (p, o) = (rad(s.ahead + q), rad(if l.mid { 0.0 } else { s.out }));
            (p.sin() * o.cos(), o.sin(), -p.cos() * o.cos())
        };
        let sole = 0.0;
        let run = |q: f64| -> (Vec<P>, f64) {
            let d: Vec<P> = l
                .segs
                .iter()
                .enumerate()
                .map(|(i, s)| {
                    let last = i + 1 == l.segs.len();
                    let mut v = dir(s, if last { 0.0 } else { q });
                    if self.build == Build::Hung {
                        v.2 = -v.2;
                    }
                    (v.0 * s.share / all, v.1 * s.share / all, v.2 * s.share / all)
                })
                .collect();
            let k = if l.job == Use::Bear {
                let dz: f64 = d.iter().map(|v| v.2).sum::<f64>().abs();
                (a.2 - sole).abs().max(0.02 * self.deep) / dz.max(0.15)
            } else {
                l.len
            };
            let mut p = vec![a];
            for v in &d {
                let b = *p.last().expect("the path starts with the attachment point");
                p.push((b.0 + v.0 * k, b.1 + v.1 * k, b.2 + v.2 * k));
            }
            let e = p.last().expect("the path starts with the attachment point").0 - a.0;
            (p, e)
        };
        if l.job != Use::Bear {
            return run(0.0).0;
        }
        let (mut lo, mut hi) = (-32.0, 32.0);
        for _ in 0..24 {
            let m = 0.5 * (lo + hi);
            if run(m).1 < l.ahead {
                lo = m
            } else {
                hi = m
            }
        }
        run(0.5 * (lo + hi)).0
    }
    fn bones(&self) -> usize {
        5
    }
    fn on(&self, t: f64) -> (usize, f64) {
        let n = self.bones();
        let x = t.clamp(0.0, 1.0) * n as f64;
        let i = (x as usize).min(n - 1);
        (i, x - i as f64)
    }
}
include!("kin/body_record.rs");
include!("limb.rs");
include!("appearance/face.rs");
impl Form {
    fn idea(&self, o: &mut String, nn: usize, nt: usize) {
        let z = self.idea_size;
        if z <= 0.0 || !matches!(self.build, Build::Level | Build::Hung) {
            return;
        }
        let (a, b) = self.idea_at;
        let chain = |a: f64, b: f64| format!("from={} to={}", n(a), n(b));
        let nb = |v: &[f64]| -> Vec<f64> {
            v.iter()
                .enumerate()
                .map(|(i, x)| {
                    let s = i as f64 / (v.len() - 1) as f64;
                    x + 0.9 * (self.neck_r.1 + (self.neck_r.0 - self.neck_r.1) * (1.0 - s).powf(1.5))
                })
                .collect()
        };
        match self.idea {
            Idea::None => {}
            Idea::Sail => {
                let hs: Vec<f64> = (0..8)
                    .map(|i| {
                        let q = i as f64 / 7.0;
                        lin(&[0.05 * z, 0.62 * z, z, 0.94 * z, 0.60 * z, 0.05 * z], q) + self.girth(a + (b - a) * q).0 * 0.85
                    })
                    .collect();
                *o += &format!("blade sail trunk h={} sweep=.25 {} rag=.03\n", ns(&hs), chain(a, b));
                let c = 11;
                for i in 0..c {
                    let q = (i as f64 + 0.5) / c as f64;
                    let t = a + (b - a) * q;
                    let (k, u) = self.on(t);
                    let h = lin(&[0.05 * z, 0.62 * z, z, 0.94 * z, 0.60 * z, 0.05 * z], q) + self.girth(t).0 * 0.85;
                    *o += &format!(
                        "horn ray{i} trunk{k} {} {} 0 len={} r={} dir=104 curve=-6\n",
                        n(u),
                        n(0.0),
                        n(h * 1.02),
                        n((0.018 * z).max(0.4 * self.cell))
                    );
                }
            }
            Idea::Crest => {
                if nn > 0 {
                    *o += &format!(
                        "blade mane neck h={} sweep=.35 from=.02 to=1 rag=.06\n",
                        ns(&nb(&[0.15 * z, 0.7 * z, z, 0.8 * z, 0.35 * z]))
                    );
                } else {
                    *o +=
                        &format!("blade mane trunk h={} sweep=.35 from=.35 to=1 rag=.06\n", ns(&[0.05 * z, 0.5 * z, z, 0.8 * z]));
                }
            }
            Idea::Frill => {
                if nn > 0 {
                    *o += &format!(
                        "blade frill neck h={} lean=72 sweep=.30 from=.12 to=.98 pair=1 rag=.10\n",
                        ns(&nb(&[0.2 * z, 0.8 * z, z, 0.7 * z, 0.25 * z]))
                    );
                } else {
                    *o += &format!(
                        "blade frill trunk h={} lean=74 sweep=.3 from=.45 to=.98 pair=1 rag=.10\n",
                        ns(&[0.1 * z, 0.8 * z, z, 0.5 * z])
                    );
                }
            }
            Idea::TailFan => {
                if nt > 0 {
                    *o += &format!(
                        "blade fan tail h={} lean=88 pair=1 sweep=-.35 from=.52 to=1 rag=.05\n",
                        ns(&[0.02 * z, 0.45 * z, 0.9 * z, z, 0.5 * z])
                    );
                }
            }
            Idea::Horns => {
                if let Some(h) = &self.head {
                    let l = h.len;
                    let d = h.deep * l * 0.5;
                    let w = h.wide * l * 0.5;
                    let q = (self.seed >> 7) as f64 % 4.0;
                    let (dir, sp, cv) =
                        [(118.0, 22.0, -50.0), (62.0, 30.0, -70.0), (150.0, 40.0, 60.0), (96.0, 8.0, -20.0)][q as usize % 4];
                    *o += &format!(
                        "horn horn~ head {} {} {} len={} r={} dir={},{} curve={} rings=14\n",
                        n(h.stop * 0.5),
                        n(d * 0.75),
                        n(w * 0.45),
                        n(z),
                        n((0.075 * z).max(0.05 * l)),
                        n(dir),
                        n(sp),
                        n(cv)
                    );
                    *o += &format!(
                        "knob hornbase~ head {} {} {} r={} k={}\n",
                        n(h.stop * 0.5),
                        n(d * 0.80),
                        n(w * 0.45),
                        ns(&[0.10 * z.min(2.0 * l), 0.08 * z.min(2.0 * l), 0.08 * z.min(2.0 * l)]),
                        n(0.05 * l)
                    );
                }
            }
            Idea::Comb => {
                let c = 13;
                for i in 0..c {
                    let q = i as f64 / (c - 1) as f64;
                    let t = a + (b - a) * q;
                    let (k, u) = self.on(t);
                    let g = self.girth(t);
                    let h = z * (0.45 + 0.55 * (std::f64::consts::PI * (0.12 + 0.80 * q)).sin());
                    *o += &format!(
                        "horn comb{i}~ trunk{k} {} {} {} len={} r={} dir={},{} curve=-26\n",
                        n(u),
                        n(g.0 * 0.55),
                        n(g.2 * 0.40),
                        n(h),
                        n((0.016 * z).max(0.4 * self.cell)),
                        n(100.0 - 8.0 * q),
                        n(16.0 + 4.0 * q)
                    );
                }
            }
            Idea::Pouch => {
                let (k, u) = self.on(0.96);
                let _ = (k, u);
                if nn > 0 {
                    let r = z * 0.5;
                    *o += &format!(
                        "ball pouch neck{} .4 {} 0 r={} k={}\n",
                        (nn / 3).min(nn - 1),
                        n(-self.neck_r.0 * 0.85 - r * 0.45),
                        ns(&[r * 1.15, r * 0.95, r * 0.85]),
                        n(r * 0.4)
                    );
                }
            }
            Idea::Hump => {}
            Idea::Plates => {
                let c = 10;
                for i in 0..c {
                    let q = i as f64 / (c - 1) as f64;
                    let t = a + (b - a) * q;
                    let (k, u) = self.on(t);
                    let g = self.girth(t);
                    let h = z * (0.40 + 0.60 * (std::f64::consts::PI * (0.10 + 0.84 * q)).sin());
                    *o += &format!(
                        "horn plate{i} trunk{k} {} {} 0 len={} r={} dir=112 curve=-14 flat=.22\n",
                        n(u),
                        n(g.0 * 0.78),
                        n(h),
                        n(h * 0.42)
                    );
                }
            }
            Idea::Spines => {
                let c = 9;
                for i in 0..c {
                    let q = i as f64 / (c - 1) as f64;
                    let t = a + (b - a) * q;
                    let (k, u) = self.on(t);
                    let g = self.girth(t);
                    let h = z * (0.35 + 0.65 * (std::f64::consts::PI * (0.05 + 0.80 * q)).sin());
                    for (r, (e, sp)) in [(0.55, 28.0), (0.05, 58.0)].iter().enumerate() {
                        *o += &format!(
                            "horn spine{i}{r}~ trunk{k} {} {} {} len={} r={} dir=128,{} curve=-10\n",
                            n(u + 0.3 * r as f64 * 0.4),
                            n(g.0 * e),
                            n(g.2 * (0.55 + 0.35 * r as f64)),
                            n(h * (1.0 - 0.25 * r as f64)),
                            n(h * 0.055),
                            n(*sp)
                        );
                    }
                }
            }
            Idea::Whips => {
                if let Some(h) = &self.head {
                    let l = h.len;
                    let d = h.deep * l * 0.5;
                    let w = h.wide * l * 0.5;
                    *o += &format!("horn whip~ head {} {} {} len={} r={} dir=128,16 curve=-80\nhorn whipb~ head {} {} {} len={} r={} dir=100,34 curve=-95\n", n(h.stop * 0.3), n(d * 0.72), n(w * 0.4), n(z), n(0.030 * l + 0.008 * z), n(h.stop * 0.6), n(d * 0.70), n(w * 0.55), n(0.62 * z), n(0.024 * l + 0.007 * z));
                }
            }
        }
    }
}
