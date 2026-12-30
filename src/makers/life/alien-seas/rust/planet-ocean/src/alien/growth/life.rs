use super::mesh::*;
use crate::{
    core::*,
    dive::{floor::lumps, light::*},
};
use planet_water::noise::{cells, grad3, hash, unit as frac};
use std::{
    f32::consts::{PI, TAU},
    sync::Arc,
};

#[derive(Clone, Copy, Debug)]
pub struct Dye(pub f32, pub f32, pub f32);
/// source: Kubelka & Munk (1931)
pub fn flesh(b: &Bands, dyes: &[Dye], base: f32, film: f32) -> (S, S) {
    let k = |l: f32| base + dyes.iter().map(|d| d.2 * (-((l - d.0) / d.1).powi(2)).exp()).sum::<f32>();
    (
        b.mean(|l| {
            let x = k(l);
            0.96 * (1.0 + x - (x * x + 2.0 * x).sqrt())
        }),
        b.mean(|l| 0.62 * (-k(l) * film).exp()),
    )
}
#[derive(Clone, Copy, PartialEq, Debug)]
pub enum Marks {
    Mottle,
    Bands,
    Spots,
    Ribs,
    Lines,
    Eye,
}
#[derive(Clone, Debug)]
pub struct Hide {
    pub a: S,
    pub b: S,
    pub marks: Marks,
    pub size: f32,
    pub much: f32,
    pub thru: S,
    pub grain: f32,
    pub deep: f32,
    pub shine: f32,
    pub width: f32,
    pub clear: f32,
    pub glow: S,
    pub dust: f32,
    pub cups: f32,
    pub under: f32,
    pub scar: f32,
    pub soft: f32,
    pub grown: bool,
    pub turf: S,
}
impl Hide {
    pub fn new(a: (S, S), b: (S, S)) -> Hide {
        Hide {
            a: a.0,
            b: b.0,
            marks: Marks::Mottle,
            size: 0.05,
            much: 0.4,
            thru: a.1,
            grain: 0.004,
            deep: 0.25,
            shine: 0.02,
            width: 0.35,
            clear: 0.0,
            glow: [0.0; N],
            dust: 0.0,
            cups: 0.0,
            under: 0.0,
            scar: 0.0,
            soft: 0.0,
            grown: false,
            turf: [0.0; N],
        }
    }
}
#[derive(Clone)]
pub struct Inst {
    pub m: Place,
    pub mesh: u32,
    pub id: u32,
    pub tone: f32,
    pub glow: f32,
}
#[derive(Clone, Copy)]
pub struct Hit {
    pub t: f32,
    pub p: V3,
    pub n: V3,
    pub face: V3,
    pub local: V3,
    pub q: Q,
    pub hide: u16,
    pub inst: u32,
}
/// A small source: place, light at 1 m over starlight on a card.
#[derive(Clone, Copy, Debug)]
pub struct Ember {
    pub p: V3,
    pub i: S,
    pub r: f32,
    pub seen: bool,
}
#[inline]
pub fn cut(m: &Mesh, i: u32, o: V3, d: V3) -> Option<(f32, f32, f32)> {
    let [a, b, c] = m.f[i as usize].map(|k| m.p[k as usize]);
    let (e, f) = (add(b, a, -1.0), add(c, a, -1.0));
    let p = cross(d, f);
    let det = dot(e, p);
    if det.abs() < 1e-14 {
        return None;
    }
    let k = 1.0 / det;
    let s = add(o, a, -1.0);
    let u = dot(s, p) * k;
    if !(-1e-5..=1.00001).contains(&u) {
        return None;
    }
    let q = cross(s, e);
    let v = dot(d, q) * k;
    if v < -1e-5 || u + v > 1.00001 {
        return None;
    }
    let t = dot(f, q) * k;
    if t > 0.0 {
        Some((t, u, v))
    } else {
        None
    }
}
#[derive(Default)]
pub struct Life {
    pub swimmers: Vec<super::ways::Swimmer>,
    pub meshes: Vec<Arc<Mesh>>,
    pub hides: Vec<Hide>,
    pub inst: Vec<Inst>,
    tree: Tree,
    pub embers: Vec<Ember>,
    glow: Option<Glow>,
    sky: Option<Open>,
    sun: Option<SunMap>,
    pub t: f32,
    pub reach: f32,
}
impl Life {
    pub fn bounds(&self) -> Option<(V3, V3)> {
        self.tree.n.first().map(|n| (n.lo, n.hi))
    }
    pub fn hide(&mut self, h: Hide) -> u16 {
        self.hides.push(h);
        self.hides.len() as u16 - 1
    }
    pub fn shape(&mut self, m: Mesh) -> u32 {
        self.meshes.push(Arc::new(m.done()));
        self.meshes.len() as u32 - 1
    }
    pub fn put(&mut self, mesh: u32, m: Place, id: u32) -> &mut Inst {
        self.inst.push(Inst { m, mesh, id, tone: 0.8 + 0.4 * frac(hash(id as i32, 5, 9, 77)), glow: 1.0 });
        self.inst.last_mut().expect("the instance was just added")
    }
    pub fn triangles(&self) -> (usize, usize) {
        (
            self.meshes.iter().map(|m| m.f.len()).sum(),
            self.inst.iter().map(|i| self.meshes[i.mesh as usize].f.len()).sum(),
        )
    }
    pub fn bytes(&self) -> usize {
        self.meshes
            .iter()
            .map(|m| m.p.len() * 40 + m.f.len() * 14 + m.tree.n.len() * 32 + m.tree.o.len() * 4)
            .sum::<usize>()
            + self.inst.len() * 72
            + self.tree.n.len() * 32
    }
    fn boxed(&self, i: &Inst) -> (V3, V3) {
        let (l, h) = self.meshes[i.mesh as usize].bound();
        let mut r = ([f32::MAX; 3], [f32::MIN; 3]);
        for k in 0..8 {
            let p = i.m.out([
                if k & 1 == 0 { l[0] } else { h[0] },
                if k & 2 == 0 { l[1] } else { h[1] },
                if k & 4 == 0 { l[2] } else { h[2] },
            ]);
            r = (lo(r.0, p), hi(r.1, p));
        }
        r
    }
    pub fn ready(
        &mut self,
        sun: Option<(V3, [f32; 2])>,
        eye: V3,
        water: &Water,
        floor: &(dyn Fn(V3, V3) -> f32 + Sync),
        reach: f32,
    ) {
        let b: Vec<_> = self.inst.iter().map(|i| self.boxed(i)).collect();
        self.tree = Tree::new(&b, 1);
        self.sky = Some(Open::new(self, eye, reach, floor));
        if !self.inst.is_empty() {
            if let Some((s, lean)) = sun {
                self.sun = Some(SunMap::new(self, s, lean, eye, reach));
            }
        }
        if !self.embers.is_empty() {
            self.glow = Some(Glow::new(&self.embers, water, self.reach));
        }
    }
    pub fn stand(&mut self, water: &Water) {
        let b: Vec<_> = self.inst.iter().map(|i| self.boxed(i)).collect();
        self.tree = Tree::new(&b, 1);
        if !self.embers.is_empty() {
            self.glow = Some(Glow::new(&self.embers, water, self.reach));
        }
    }
    pub fn join(&mut self, o: Life) {
        let (m, h) = (self.meshes.len() as u32, self.hides.len() as u16);
        self.hides.extend(o.hides);
        for a in o.meshes {
            let mut a = Arc::try_unwrap(a).unwrap_or_else(|a| (*a).clone());
            for x in a.h.iter_mut() {
                *x += h;
            }
            self.meshes.push(Arc::new(a));
        }
        self.inst.extend(o.inst.into_iter().map(|mut i| {
            i.mesh += m;
            i
        }));
        self.embers.extend(o.embers);
    }
    pub fn tally(&self, o: V3, d: V3, far: f32) -> (usize, usize) {
        let far = self.first(o, d, far).map_or(far, |h| h.t);
        let (mut b, mut t) = (0, 0);
        let top = self.tree.tally(o, d, far, &mut |k| {
            let i = &self.inst[k as usize];
            b += self.meshes[i.mesh as usize]
                .tree
                .tally(i.m.home(o), i.m.back(d), far / i.m.s, &mut |_| t += 1);
        });
        (top + b, t)
    }
    pub fn first(&self, o: V3, d: V3, far: f32) -> Option<Hit> {
        let mut best: Option<(f32, u32, u32, f32, f32)> = None;
        self.tree.walk(o, d, far, &mut |k, far| {
            let i = &self.inst[k as usize];
            let m = &self.meshes[i.mesh as usize];
            let (a, b) = (i.m.home(o), i.m.back(d));
            let mut near = far / i.m.s;
            m.tree.walk(a, b, near, &mut |t, f| {
                if let Some((x, u, v)) = cut(m, t, a, b) {
                    if x < f && x * i.m.s > 1e-4 {
                        best = Some((x * i.m.s, k, t, u, v));
                        near = x;
                        return x;
                    }
                }
                f
            });
            near * i.m.s
        });
        let (t, k, f, u, v) = best?;
        let i = &self.inst[k as usize];
        let m = &self.meshes[i.mesh as usize];
        let c = m.f[f as usize].map(|x| x as usize);
        let w = [1.0 - u - v, u, v];
        let mut n = [0f32; 3];
        let mut q = [0f32; 4];
        let mut l = [0f32; 3];
        let at = if m.r.is_empty() { &m.p } else { &m.r };
        for j in 0..3 {
            n = add(n, m.n[c[j]], w[j]);
            l = add(l, at[c[j]], w[j]);
            for z in 0..4 {
                q[z] += m.q[c[j]][z] * w[j];
            }
        }
        let face = unit(i.m.turn(cross(add(m.p[c[1]], m.p[c[0]], -1.0), add(m.p[c[2]], m.p[c[0]], -1.0))));
        let mut n = unit(i.m.turn(n));
        let face = if dot(face, d) > 0.0 { mul(face, -1.0) } else { face };
        if dot(n, face) < 0.0 {
            n = mul(n, -1.0);
        }
        if dot(n, d) > -0.02 {
            n = unit(add(n, d, -(dot(n, d) + 0.03)));
        }
        Some(Hit { t, p: add(o, d, t), n, face, local: mul(l, i.m.s), q, hide: m.h[f as usize], inst: k })
    }
    pub fn through(&self, o: V3, d: V3, far: f32) -> f32 {
        let mut left = 1f32;
        self.tree.walk(o, d, far, &mut |k, far| {
            let i = &self.inst[k as usize];
            let m = &self.meshes[i.mesh as usize];
            let (a, b) = (i.m.home(o), i.m.back(d));
            m.tree.walk(a, b, far / i.m.s, &mut |t, f| {
                if let Some((x, _, _)) = cut(m, t, a, b) {
                    if x * i.m.s > 2e-3 && x < f {
                        let h = &self.hides[m.h[t as usize] as usize];
                        let thin = m.q[m.f[t as usize][0] as usize][2];
                        left *= if h.clear > 0.0 { 0.93 } else { 0.32 * thin };
                        if left < 0.02 {
                            left = 0.0;
                            return -1.0;
                        }
                    }
                }
                f
            });
            if left <= 0.0 {
                -1.0
            } else {
                far
            }
        });
        left
    }
    pub fn sunlit(&self, p: V3, sun: V3, near: bool) -> f32 {
        if near {
            let m = if let Some(s) = &self.sun { s.read(add(p, sun, 4.0)) } else { 1.0 };
            if m < 0.02 {
                0.0
            } else {
                m * self.through(p, sun, 4.0)
            }
        } else {
            self.sun.as_ref().map_or(1.0, |s| s.read(p))
        }
    }
    pub fn open(&self, p: V3) -> f32 {
        self.sky.as_ref().map_or(1.0, |s| s.read(p))
    }
    pub fn alight(&self, p: V3, n: Option<V3>, w: &Water) -> S {
        self.glow.as_ref().map_or([0.0; N], |g| g.on(&self.embers, p, n, w))
    }
    pub fn skin(&self, h: &Hit, fp: f32) -> (S, S, V3, f32, f32, S) {
        let i = &self.inst[h.inst as usize];
        let k = &self.hides[h.hide as usize];
        let l = h.local;
        let s = i.id ^ 0x51;
        let noise = |z: f32, q: u32| {
            let f = smooth(0.7, 0.25, fp / z);
            if f > 0.0 {
                f * grad3(l[0] / z, l[1] / z, l[2] / z, s ^ q)
            } else {
                0.0
            }
        };
        let wob = noise(k.size * 1.7, 1) + 0.5 * noise(k.size * 0.6, 2);
        let v = match k.marks {
            Marks::Mottle => 0.5 + 0.9 * wob,
            Marks::Bands => 0.5 + 0.5 * (h.q[0] / k.size * TAU + 1.6 * wob).sin(),
            Marks::Ribs => 0.5 + 0.5 * (h.q[1] / k.size * TAU + 0.5 * wob).cos(),
            Marks::Lines => {
                let g = (noise(k.size, 3)).abs();
                smooth(0.10, 0.02, g)
            }
            Marks::Eye => smooth(0.20, 0.17, h.q[0]).max(smooth(0.33, 0.40, h.q[0])),
            Marks::Spots => {
                let u = k.size;
                let a = cells(l[0] / u + 0.31 * l[2] / u, l[1] / u + 0.77 * l[2] / u, s, 0);
                smooth(0.42, 0.30, a.0 + 0.15 * wob)
            }
        };
        let sharp = if k.marks == Marks::Eye {
            v
        } else if matches!(k.marks, Marks::Spots | Marks::Lines) {
            sat(v) * sat(k.much * 2.0)
        } else {
            smooth(1.0 - k.much - 0.22, 1.0 - k.much + 0.22, v)
        };
        let sharp = if k.under > 0.0 {
            let b = smooth(0.62, 0.22, h.q[1] + 0.10 * wob) * k.under;
            (sharp * (1.0 - b)).max(b)
        } else {
            sharp
        };
        let grit = 1.0 + 0.30 * noise(k.grain * 3.1, 4) + 0.28 * noise(k.grain, 5);
        let mut a = sk(smix(k.a, k.b, sharp), i.tone * grit.max(0.3));
        if k.grown {
            a = self.built(h, k, a, fp, s);
        }
        if k.scar > 0.0 {
            let u = 0.42;
            let turn = [l[0] * 0.35 + 0.2 * l[2], l[1], l[2] + 0.5 * l[0]];
            let g = grad3(turn[0] / u, turn[1] / u, turn[2] / u, s ^ 31);
            let near = smooth(0.018 + 0.5 * fp, 0.004, g.abs())
                * smooth(0.10, 0.28, grad3(l[0] / 1.7, l[1] / 1.7, l[2] / 1.7, s ^ 32));
            let (c, d, id) = {
                let q = cells(l[0] / 0.9 + 0.3 * l[2], l[1] / 0.9 + 0.9 * l[2], s ^ 33, 0);
                (q.0, q.1, hash((q.0 * 1e3) as i32, 1, 1, 1))
            };
            let _ = (d, id);
            let ring = smooth(0.035, 0.012, (c - 0.09).abs()) * 0.7 + smooth(0.075, 0.05, c) * 0.35;
            let v = ((near + ring) * k.scar * smooth(0.05, 0.004, fp)).min(0.9);
            a = smix(a, k.b, v);
        }
        if k.dust > 0.0 {
            let up = sat(h.n[2] * 1.5 - 0.5 + 0.5 * noise(0.05, 6)) * k.dust;
            a = smix(a, [0.17, 0.18, 0.20, 0.22, 0.235, 0.245, 0.25, 0.26], up);
        }
        let mut n = h.n;
        for (z, d) in [(k.grain, k.deep), (k.grain * 2.3, k.deep * 0.45), (k.grain * 9.0, k.deep * 0.28)] {
            let f = smooth(0.6, 0.15, fp / z);
            if f <= 0.0 || d <= 0.0 {
                continue;
            }
            let e = 0.25;
            let g = |x: f32, y: f32, w: f32| grad3(l[0] / z + x, l[1] / z + y, l[2] / z + w, s ^ 7);
            let c = g(0.0, 0.0, 0.0);
            let q = i.m.turn([(g(e, 0.0, 0.0) - c) / e, (g(0.0, e, 0.0) - c) / e, (g(0.0, 0.0, e) - c) / e]);
            let q = add(q, n, -dot(q, n));
            n = unit(add(n, q, -f * d));
        }
        if k.cups > 0.0 {
            let u = k.cups;
            let f = smooth(0.42, 0.12, fp / u);
            if f > 0.0 {
                let g = |p: V3| (lumps(p, u, s ^ 9, 0.30, 0.52).0 / u).clamp(-0.22, 0.22);
                let c = g(l);
                let e = 0.12 * u;
                let q = i.m.turn([
                    (g(add(l, [e, 0.0, 0.0], 1.0)) - c) * 8.3,
                    (g(add(l, [0.0, e, 0.0], 1.0)) - c) * 8.3,
                    (g(add(l, [0.0, 0.0, e], 1.0)) - c) * 8.3,
                ]);
                let q = add(q, n, -dot(q, n));
                n = unit(add(n, q, 0.34 * f));
                a = sk(a, mix(1.0, 1.06 - 1.5 * (c + 0.05).max(0.0), f));
            }
        }
        (a, sk(k.thru, h.q[2] * i.tone.min(1.1)), n, k.shine, k.width, sk(k.glow, h.q[3] * i.glow))
    }
    /// source: ESTIMATE, wavelength creep shape
    pub fn soft(&self, h: &Hit) -> f32 {
        self.hides[h.hide as usize].soft
    }
    pub fn clear(&self, h: &Hit) -> f32 {
        self.hides[h.hide as usize].clear
    }
}
struct Open {
    lo: V3,
    cell: V3,
    n: [usize; 3],
    d: Vec<f32>,
}
fn grid(lo: V3, cell: V3, n: [usize; 3], d: &[f32], p: V3) -> f32 {
    let q = [0, 1, 2].map(|a| ((p[a] - lo[a]) / cell[a]).clamp(0.0, n[a] as f32 - 1.001));
    let i = q.map(|x| x as usize);
    let f = [q[0] - i[0] as f32, q[1] - i[1] as f32, q[2] - i[2] as f32];
    let mut r = 0.0;
    for k in 0..8 {
        let c = [k & 1, k >> 1 & 1, k >> 2];
        let w = (0..3).map(|a| if c[a] == 1 { f[a] } else { 1.0 - f[a] }).product::<f32>();
        r += w * d[((i[2] + c[2]) * n[1] + i[1] + c[1]) * n[0] + i[0] + c[0]];
    }
    r
}
impl Open {
    fn new(l: &Life, eye: V3, reach: f32, floor: &(dyn Fn(V3, V3) -> f32 + Sync)) -> Open {
        let r = reach;
        let (a, b) = l.tree.n.first().map_or((eye[2] - 12.0, eye[2] + 12.0), |b| {
            (b.lo[2].min(eye[2] - 6.0), b.hi[2].max(eye[2] + 6.0))
        });
        let lo = [eye[0] - r, eye[1] - r, a.max(eye[2] - r)];
        let hi = [eye[0] + r, eye[1] + r, b.min(eye[2] + r).min(0.0f32.max(eye[2])) + 0.5];
        let n = [44, 44, 28];
        let cell = [0, 1, 2].map(|a| ((hi[a] - lo[a]) / (n[a] - 1) as f32).max(0.01));
        let mut d = vec![0f32; n[0] * n[1] * n[2]];
        par(&mut d, n[0], |row, out| {
            let (j, k) = (row % n[1], row / n[1]);
            for (i, o) in out.iter_mut().enumerate() {
                let h = hash(i as i32, j as i32, k as i32, 3);
                let mut s = 0.0;
                let m = 7;
                for q in 0..m {
                    let mu: f32 = 1.0 - 0.62 * (q as f32 + 0.5) / m as f32;
                    let a = TAU * (0.618 * q as f32 + frac(h));
                    let sn = (1.0 - mu * mu).sqrt();
                    let p = [0, 1, 2].map(|a| {
                        lo[a]
                            + cell[a]
                                * ([i, j, k][a] as f32 + 0.8 * (frac(hash(h as i32, q, a as i32, 1)) - 0.5))
                    });
                    let d = [sn * a.cos(), sn * a.sin(), mu];
                    let g = floor(p, d);
                    if g > 0.0 {
                        s += g * l.through(p, d, 30.0);
                    }
                }
                *o = 0.03 + 0.97 * s / m as f32;
            }
        });
        Open { lo, cell, n, d }
    }
    fn read(&self, p: V3) -> f32 {
        let e = [0, 1].map(|a| {
            let u = (p[a] - self.lo[a]) / (self.cell[a] * (self.n[a] - 1) as f32);
            smooth(-0.15, 0.0, u) * smooth(1.15, 1.0, u)
        });
        if p[2] > self.lo[2] + self.cell[2] * (self.n[2] - 1) as f32 {
            return 1.0;
        }
        mix(1.0, grid(self.lo, self.cell, self.n, &self.d, p), e[0] * e[1])
    }
}
struct SunMap {
    c: [f32; 2],
    half: f32,
    n: usize,
    lean: [f32; 2],
    top: f32,
    step: f32,
    d: Vec<[f32; 16]>,
}
impl SunMap {
    fn new(l: &Life, sun: V3, lean: [f32; 2], eye: V3, reach: f32) -> SunMap {
        let b = l.tree.n[0];
        let c = [eye[0] - lean[0] * eye[2], eye[1] - lean[1] * eye[2]];
        let (n, half) = (640usize, reach);
        let top = b.hi[2] + 0.05;
        let step = (top - b.lo[2].max(eye[2] - reach)).max(0.1) / 15.0;
        let mut d = vec![[1f32; 16]; n * n];
        par(&mut d, n, |j, row| {
            for (i, o) in row.iter_mut().enumerate() {
                let u = [
                    c[0] + half * (2.0 * (i as f32 + 0.5) / n as f32 - 1.0),
                    c[1] + half * (2.0 * (j as f32 + 0.5) / n as f32 - 1.0),
                ];
                let at = |z: f32| [u[0] + lean[0] * z, u[1] + lean[1] * z, z];
                let mut left = 1.0;
                for k in 1..16 {
                    if left > 0.0 {
                        left *= l.through(at(top - step * k as f32), sun, step / sun[2]);
                    }
                    o[k] = left;
                }
            }
        });
        SunMap { c, half, n, lean, top, step, d }
    }
    fn read(&self, p: V3) -> f32 {
        let u = [p[0] - self.lean[0] * p[2], p[1] - self.lean[1] * p[2]];
        let q = [0, 1].map(|a| ((u[a] - self.c[a]) / self.half + 1.0) * 0.5 * self.n as f32 - 0.5);
        let m = self.n as f32 - 1.001;
        if q[0] < 0.0 || q[1] < 0.0 || q[0] >= m || q[1] >= m {
            return 1.0;
        }
        let z = ((self.top - p[2]) / self.step).clamp(0.0, 14.999);
        let (i, j, k) = (q[0] as usize, q[1] as usize, z as usize);
        let (f, g, h) = (q[0] - i as f32, q[1] - j as f32, z - k as f32);
        let r = |i: usize, j: usize| {
            let t = &self.d[j * self.n + i];
            t[k] + (t[k + 1] - t[k]) * h
        };
        (r(i, j) * (1.0 - f) + r(i + 1, j) * f) * (1.0 - g)
            + (r(i, j + 1) * (1.0 - f) + r(i + 1, j + 1) * f) * g
    }
}
struct Glow {
    lo: V3,
    cell: f32,
    n: [usize; 3],
    d: Vec<(S, V3)>,
    near: Vec<Vec<u32>>,
}
fn fall(w: &Water, r2: f32) -> S {
    let r = r2.sqrt();
    let k = 1.0 / r2;
    each(|i| k * exp(-w.k[i] * r))
}
impl Glow {
    fn new(e: &[Ember], w: &Water, reach: f32) -> Glow {
        let (mut a, mut b) = ([f32::MAX; 3], [f32::MIN; 3]);
        for q in e {
            a = lo(a, q.p);
            b = hi(b, q.p);
        }
        let pad = if reach > 0.0 { reach } else { 5.0 };
        let (a, b) = (add(a, [1.0; 3], -pad), add(b, [1.0; 3], pad));
        let size = add(b, a, -1.0);
        let cell =
            (size[0] * size[1] * size[2] / if reach > 0.0 { 260000.0 } else { 90000.0 }).cbrt().max(0.35);
        let n = size.map(|s| (s / cell).ceil() as usize + 1);
        let mut d = vec![([0f32; N], [0f32; 3]); n[0] * n[1] * n[2]];
        let at =
            |i: usize| add(a, [(i % n[0]) as f32, (i / n[0] % n[1]) as f32, (i / n[0] / n[1]) as f32], cell);
        par(&mut d, 64, |s, out| {
            for (j, o) in out.iter_mut().enumerate() {
                let p = at(s * 64 + j);
                for q in e {
                    let v = add(q.p, p, -1.0);
                    let r2 = dot(v, v);
                    if r2 > 900.0 + 9.0 * reach * reach {
                        continue;
                    }
                    let far = smooth(1.2, 2.0, r2.sqrt() / cell);
                    if far <= 0.0 {
                        continue;
                    }
                    let f = sk(sm(fall(w, r2), q.i), far);
                    let s: f32 = f.iter().sum();
                    o.0 = sa(o.0, f, 1.0);
                    o.1 = add(o.1, v, s / r2.sqrt());
                }
            }
        });
        let mut near = vec![vec![]; d.len()];
        for (k, q) in e.iter().enumerate() {
            let c = [0, 1, 2].map(|z| ((q.p[z] - a[z]) / cell) as i32);
            for z in -2..=2 {
                for y in -2..=2 {
                    for x in -2..=2 {
                        let g = [c[0] + x, c[1] + y, c[2] + z];
                        if (0..3).any(|i| g[i] < 0 || g[i] >= n[i] as i32) {
                            continue;
                        }
                        near[(g[2] as usize * n[1] + g[1] as usize) * n[0] + g[0] as usize].push(k as u32);
                    }
                }
            }
        }
        let power = |k: &u32| -e[*k as usize].i.iter().sum::<f32>();
        for l in near.iter_mut() {
            if l.len() > 40 {
                l.sort_by(|a, b| power(a).total_cmp(&power(b)));
                l.truncate(40);
            }
        }
        Glow { lo: a, cell, n, d, near }
    }
    fn on(&self, e: &[Ember], p: V3, n: Option<V3>, w: &Water) -> S {
        let q = [0, 1, 2].map(|a| (p[a] - self.lo[a]) / self.cell);
        if (0..3).any(|a| q[a] < 0.0 || q[a] >= self.n[a] as f32 - 1.001) {
            return [0.0; N];
        }
        let i = q.map(|x| x as usize);
        let f = [q[0] - i[0] as f32, q[1] - i[1] as f32, q[2] - i[2] as f32];
        let mut s = [0f32; N];
        let mut v = [0f32; 3];
        for k in 0..8 {
            let c = [k & 1, k >> 1 & 1, k >> 2];
            let g = (0..3).map(|a| if c[a] == 1 { f[a] } else { 1.0 - f[a] }).product::<f32>();
            let d = &self.d[((i[2] + c[2]) * self.n[1] + i[1] + c[1]) * self.n[0] + i[0] + c[0]];
            s = sa(s, d.0, g);
            v = add(v, d.1, g);
        }
        let all: f32 = s.iter().sum();
        let mut r = match n {
            None => s,
            Some(n) => {
                let m = dot(v, v).sqrt() / all.max(1e-30);
                sk(
                    s,
                    0.25 * (1.0 - m).max(0.0)
                        + m.min(1.0) * (dot(v, n) / dot(v, v).sqrt().max(1e-30)).max(0.0),
                )
            }
        };
        for k in &self.near[(i[2] * self.n[1] + i[1]) * self.n[0] + i[0]] {
            let q = &e[*k as usize];
            let v = add(q.p, p, -1.0);
            let r2 = dot(v, v);
            let share = 1.0 - smooth(1.2, 2.0, r2.sqrt() / self.cell);
            if share <= 0.0 {
                continue;
            }
            let r2 = r2.max((q.r * q.r).max(4e-4));
            let c = match n {
                None => 1.0,
                Some(n) => (dot(v, n) / r2.sqrt()).max(0.0),
            };
            if c > 0.0 {
                r = sa(r, sm(fall(w, r2), q.i), share * c);
            }
        }
        r
    }
}

pub fn photons(b: &Bands, rate: f32, peak: f32, half: f32, flux: f32) -> S {
    let w = (b.hi - b.lo) / N as f32;
    let e = b.mean(|l| (-((l - peak) / (0.601 * half)).powi(2)).exp());
    let all: f32 = e.iter().sum::<f32>() * w;
    let watt = rate * 1.986e-16 / peak / (4.0 * PI);
    let star = flux / (b.hi - b.lo);
    each(|i| e[i] * watt / all.max(1e-9) / star)
}
#[cfg(test)]
mod tests {
    use super::*;
    use planet_water::{Record, SEA};
    fn b() -> Bands {
        Bands::new("visible", 5778.0)
    }
    #[test]
    fn flesh_keeps_its_light() {
        let (r, t) = flesh(&b(), &[Dye(450.0, 40.0, 3.0)], 0.05, 0.4);
        for i in 0..N {
            assert!(r[i] > 0.0 && r[i] < 1.0 && t[i] < 1.0);
        }
        assert!(r[1] < 0.25 && r[7] > 0.6, "{r:?}");
        let w = flesh(&b(), &[], 0.0, 0.4).0;
        assert!((w[3] - 0.96).abs() < 1e-3);
    }
    #[test]
    fn photons_are_counted() {
        let q = photons(&b(), 1e12, 480.0, 60.0, 400.0);
        let w = (0..N).map(|i| q[i] * 400.0 / 8.0).sum::<f32>() * 4.0 * PI;
        let e = 1e12 * crate::constants::PLANCK_JS * crate::constants::LIGHT_SPEED_M_S / 480e-9;
        assert!((f64::from(w) / e - 1.0).abs() < 0.05, "{w} {e}");
    }
    #[test]
    fn stored_light_equals_the_sum() {
        let w = Water::new(&Record { chl: 0.03, ..SEA }, &b());
        let mut r = planet_water::noise::Rand(4);
        let e: Vec<Ember> = (0..300)
            .map(|_| Ember {
                p: [(r.u() * 12.0) as f32, (r.u() * 12.0) as f32, (r.u() * 5.0) as f32],
                i: [1.0; N],
                r: 0.0,
                seen: true,
            })
            .collect();
        let g = Glow::new(&e, &w, 0.0);
        let mut worst = 0f32;
        for _ in 0..200 {
            let p = [(r.u() * 12.0) as f32, (r.u() * 12.0) as f32, (r.u() * 5.0) as f32];
            let a = g.on(&e, p, None, &w);
            let mut s = [0f32; N];
            for q in &e {
                let v = add(q.p, p, -1.0);
                s = sa(s, fall(&w, dot(v, v).max(4e-4)), 1.0);
            }
            worst = worst.max((a[3] / s[3] - 1.0).abs());
        }
        assert!(worst < 0.12, "{worst}");
    }
    #[test]
    fn films_let_light_by() {
        let mut l = Life::default();
        let h = l.hide(Hide::new(([0.3; N], [0.3; N]), ([0.3; N], [0.3; N])));
        for thin in [0.0, 1.0] {
            let mut m = Mesh::default();
            m.sheet(2, 2, h, false, &|u, v| ([u - 0.5, v - 0.5, 0.0], thin, 0.0));
            let s = l.shape(m);
            l.put(s, Place::new([3.0 * thin, 0.0, 0.0], [0.0, 0.0, 1.0], 0.0, 1.0), 1);
        }
        l.ready(None, [0.0; 3], &Water::new(&SEA, &b()), &|_, _| 1.0, 5.0);
        assert_eq!(l.through([0.0, 0.0, -1.0], [0.0, 0.0, 1.0], 9.0), 0.0);
        let t = l.through([3.13, 0.07, -1.0], [0.0, 0.0, 1.0], 9.0);
        assert!(t > 0.1 && t < 0.6, "{t}");
        let h = l.first([0.1, 0.1, 2.0], [0.0, 0.0, -1.0], 9.0).unwrap();
        assert!((h.t - 2.0).abs() < 1e-4 && h.n[2] > 0.99);
    }
}
