use crate::{bvh::*, geo::*, look::*, math::*, wing::Paint};
pub struct Inst {
    pub model: u32,
    pub to: M,
    pub inv: M,
    pub a: f32,
    pub b: f32,
    pub tint: V,
}
#[derive(Default)]
pub struct Scene {
    pub skins: Vec<Skin>,
    pub wings: Vec<Paint>,
    pub models: Vec<Model>,
    pub inst: Vec<Inst>,
    b: Option<Bvh>,
    clear: Vec<bool>,
    pub band: Option<Band>,
}
#[derive(Clone, Copy)]
pub struct Hit {
    pub t: f32,
    pub inst: u32,
    pub id: u32,
    pub rod: bool,
    pub u: f32,
    pub v: f32,
}
impl Scene {
    pub fn skin(&mut self, s: Skin) -> u32 {
        self.skins.push(s);
        self.skins.len() as u32 - 1
    }
    pub fn model(&mut self, g: Geo) -> u32 {
        self.models.push(Model::new(g));
        self.models.len() as u32 - 1
    }
    pub fn put(&mut self, model: u32, to: M) {
        self.put_part(model, to, 0.0, 1.0, V::all(1.0));
    }
    pub fn put_part(&mut self, model: u32, to: M, a: f32, b: f32, tint: V) {
        self.inst.push(Inst { model, inv: to.inv(), to, a, b, tint });
    }
    pub fn seal(&mut self) {
        let bx: Vec<Box3> = self
            .inst
            .iter()
            .map(|i| {
                let q = &self.models[i.model as usize].all;
                let mut o = Box3::NONE;
                if q.a.0 > q.b.0 {
                    return Box3 { a: O, b: O };
                }
                for k in 0..8 {
                    o.pt(i.to.pt(V(
                        if k & 1 > 0 { q.a.0 } else { q.b.0 },
                        if k & 2 > 0 { q.a.1 } else { q.b.1 },
                        if k & 4 > 0 { q.a.2 } else { q.b.2 },
                    )));
                }
                o
            })
            .collect();
        self.b = Some(Bvh::new(&bx, 1));
        self.clear = self.skins.iter().map(|s| s.pass.v(Band::Eye).max3() > 0.0 || s.glass).collect();
    }
    pub fn tris(&self) -> (usize, usize) {
        (
            self.inst.iter().map(|i| self.models[i.model as usize].f.len()).sum(),
            self.inst.iter().map(|i| self.models[i.model as usize].rod.len()).sum(),
        )
    }
    fn thin(&self, m: u32) -> V {
        let s = &self.skins[m as usize];
        if s.glass {
            V::all(0.9)
        } else {
            s.pass.v(self.band.unwrap_or(Band::Eye)) * 0.88
        }
    }
    pub fn trace<const ANY: bool>(&self, o: V, d: V, tmin: f32, tmax: f32, xi: f32, veil: &mut V) -> Option<Hit> {
        let mut best: Option<Hit> = None;
        let mut far = tmax;
        let top = self.b.as_ref().expect("the contact surface is sealed before feet are placed");
        top.walk(o, d, tmin, &mut far, |ii, _, far| {
            let iid = top.order[ii];
            let i = &self.inst[iid as usize];
            if xi < i.a || xi >= i.b {
                return false;
            }
            let m = &self.models[i.model as usize];
            let (o, d) = (i.inv.pt(o), i.inv.dir(d));
            let stop = !m.tri.is_empty()
                && m.tb.walk(o, d, tmin, far, |f, n, far| {
                    for k in f..f + n {
                        let q = &m.tri[k];
                        let (a, e, g) = (V(q[0], q[1], q[2]), V(q[3], q[4], q[5]), V(q[6], q[7], q[8]));
                        let p = d.cross(g);
                        let det = e.dot(p);
                        if det == 0.0 {
                            continue;
                        }
                        let iv = 1.0 / det;
                        let s = o - a;
                        let u = s.dot(p) * iv;
                        if !(u >= 0.0 && u <= 1.0) {
                            continue;
                        }
                        let c = s.cross(e);
                        let v = d.dot(c) * iv;
                        if !(v >= 0.0 && u + v <= 1.0) {
                            continue;
                        }
                        let t = g.dot(c) * iv;
                        if t > tmin && t < *far {
                            if ANY && self.clear[m.m[k] as usize] {
                                *veil = *veil * self.thin(m.m[k]);
                                if veil.max3() > 0.01 {
                                    continue;
                                }
                            }
                            if !ANY {
                                *far = t;
                            }
                            best = Some(Hit { t, inst: iid, id: k as u32, rod: false, u, v });
                            if ANY {
                                return true;
                            }
                        }
                    }
                    false
                });
            if stop {
                return true;
            }
            !m.rod.is_empty()
                && m.rb.walk(o, d, tmin, far, |f, n, far| {
                    for k in f..f + n {
                        if let Some((t, u, v)) = rod(&m.rod[k], o, d) {
                            if t > tmin && t < *far {
                                if !ANY {
                                    *far = t;
                                }
                                best = Some(Hit { t, inst: iid, id: k as u32, rod: true, u, v });
                                if ANY {
                                    return true;
                                }
                            }
                        }
                    }
                    false
                })
        });
        best
    }
}

#[inline(always)]
fn rod(s: &Rod, o: V, d: V) -> Option<(f32, f32, f32)> {
    let e = s.b - s.a;
    let w = o - s.a;
    let (dd, de, ee, dw, ew) = (d.dot(d), d.dot(e), e.dot(e), d.dot(w), e.dot(w));
    let q = dd * ee - de * de;
    let mut u = if q > 1e-12 * dd * ee { (dd * ew - de * dw) / q } else { 0.5 };
    u = u.max(0.0).min(1.0);
    let t = (de * u - dw) / dd;
    let g = w + d * t - e * u;
    let r = s.ra + (s.rb - s.ra) * u;
    let l2 = g.dot(g);
    if l2 > r * r {
        return None;
    }
    let l = l2.sqrt();
    let side = if g.dot(e.cross(d)) > 0.0 { 1.0 } else { -1.0 };
    Some((t - (r * r - l2).sqrt() / dd.sqrt(), u, side * l / r.max(1e-12)))
}
#[derive(Clone, Debug)]
pub struct View {
    pub eye: V,
    pub look: V,
    pub fov: f32,
    pub lens: f32,
    pub focus: f32,
    pub size: [usize; 2],
    pub spp: usize,
    pub bounces: usize,
    pub clamp: f32,
    pub seed: u64,
    pub mist: f32,
    pub lean: f32,
    pub crop: Option<[f32; 4]>,
    pub grey: bool,
    pub back: Option<V>,
    pub up: V,
    pub blades: u32,
    pub black: bool,
}
impl Default for View {
    fn default() -> View {
        View {
            eye: V(0.0, -100.0, 20.0),
            look: O,
            fov: 20.0,
            lens: 0.0,
            focus: 100.0,
            size: [1600, 1067],
            spp: 64,
            bounces: 10,
            clamp: 12.0,
            seed: 1,
            mist: 0.0,
            lean: 0.75,
            crop: None,
            grey: false,
            back: None,
            up: Z,
            blades: 0,
            black: false,
        }
    }
}
