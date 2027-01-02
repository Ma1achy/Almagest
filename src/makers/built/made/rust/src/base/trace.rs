use super::{bvh::*, globe::*, math::*, mats::*, mesh::*};
pub struct Inst {
    pub mesh: usize,
    pub t: T,
    inv: M,
    pub seed: u64,
}
#[derive(Clone, Copy)]
pub struct Lamp {
    pub p: V,
    pub r: f64,
    pub flow: f64,
    pub kelvin: f64,
    pub dir: V,
    pub cone: f64,
}
#[derive(Clone, Copy)]
pub struct Murk {
    pub scat: V,
    pub take: V,
    pub g: f64,
    pub day: V,
    pub fade: V,
    pub up: V,
    pub top: f64,
    pub reach: f64,
    pub sea: bool,
}
pub struct Scene {
    pub loose: bool,
    pub turns: Vec<(usize, V, V, V)>,
    pub spins: Vec<(usize, V, V, f64)>,
    pub meshes: Vec<Blas>,
    pub inst: Vec<Inst>,
    pub tree: Tree,
    pub mats: Vec<Mat>,
    pub suns: Vec<Sun>,
    pub lamps: Vec<Lamp>,
    pub far: Vec<Box<dyn Far>>,
    pub murk: Option<Murk>,
    pub stars: f64,
    pub warm: f64,
    pub points: Vec<(V, V)>,
    pub dirt: f64,
}
#[derive(Clone, Copy)]
pub struct Hit {
    pub t: f64,
    pub p: V,
    pub ng: V,
    pub n: V,
    pub mat: u16,
    pub inst: u32,
    pub uv: (f64, f64),
    pub tu: V,
    pub tv: V,
    pub local: V,
    pub slim: f64,
}
#[derive(Clone, Copy)]
pub struct Cam {
    pub eye: V,
    pub look: V,
    pub up: V,
    pub lens: f64,
    pub open: f64,
    pub sharp: f64,
}
const S3: fn(V) -> [f32; 3] = |p| [p.0 as f32, p.1 as f32, p.2 as f32];
fn d3(p: [f32; 3]) -> V {
    v(p[0] as f64, p[1] as f64, p[2] as f64)
}
impl Scene {
    pub fn new() -> Scene {
        Scene {
            loose: false,
            turns: vec![],
            spins: vec![],
            meshes: vec![],
            inst: vec![],
            tree: Tree { nodes: vec![], order: vec![] },
            mats: table(),
            suns: vec![],
            lamps: vec![],
            far: vec![],
            murk: None,
            stars: 1.0,
            warm: 0.0,
            points: vec![],
            dirt: 0.0,
        }
    }
    pub fn mesh(&mut self, m: Mesh) -> usize {
        self.meshes.push(m.done());
        self.meshes.len() - 1
    }
    pub fn put(&mut self, mesh: usize, t: T, seed: u64) {
        let m = t.m;
        let c = [m.0, m.1, m.2];
        let det = c[0].dot(c[1].cross(c[2]));
        let r = [c[1].cross(c[2]) / det, c[2].cross(c[0]) / det, c[0].cross(c[1]) / det];
        let inv = M(v(r[0].0, r[1].0, r[2].0), v(r[0].1, r[1].1, r[2].1), v(r[0].2, r[1].2, r[2].2));
        self.inst.push(Inst { mesh, t, inv, seed })
    }
    pub fn place(&mut self, m: Mesh, t: T) {
        let i = self.mesh(m);
        let s = self.inst.len() as u64;
        self.put(i, t, s)
    }
    pub fn lamp(&mut self, p: V, r: f64, flow: f64, kelvin: f64) {
        self.lamps.push(Lamp { p, r, flow, kelvin, dir: v(0., 0., 1.), cone: -1.0 })
    }
    pub fn spot(&mut self, p: V, dir: V, half: f64, r: f64, flow: f64, kelvin: f64) {
        self.lamps.push(Lamp { p, r, flow, kelvin, dir: dir.norm(), cone: half.cos() })
    }
    pub fn ready(&mut self) {
        self.meshes.iter_mut().for_each(Blas::trace_ready);
        let bx: Vec<([f32; 3], [f32; 3])> = self
            .inst
            .iter()
            .map(|i| {
                let m = &self.meshes[i.mesh];
                let (mut lo, mut hi) = (V::all(f64::MAX), V::all(f64::MIN));
                for k in 0..8 {
                    let q = i.t.ap(v(
                        if k & 1 == 0 { m.lo.0 } else { m.hi.0 },
                        if k & 2 == 0 { m.lo.1 } else { m.hi.1 },
                        if k & 4 == 0 { m.lo.2 } else { m.hi.2 },
                    ));
                    lo = v(lo.0.min(q.0), lo.1.min(q.1), lo.2.min(q.2));
                    hi = v(hi.0.max(q.0), hi.1.max(q.1), hi.2.max(q.2))
                }
                let e = |x: f64| x.abs() * 3e-7 + 1e-3;
                (S3(lo - lo.map(e)), S3(hi + hi.map(e)))
            })
            .collect();
        self.tree = Tree::build(&bx, 1)
    }
    pub fn tris(&self) -> (usize, usize) {
        (self.meshes.iter().map(|m| m.t.len()).sum(), self.inst.iter().map(|i| self.meshes[i.mesh].t.len()).sum())
    }
    #[inline]
    fn cross(&self, o: V, d: V, far: f64, any: bool) -> Option<(f64, u32, u32, f64, f64)> {
        let mut best: Option<(f64, u32, u32, f64, f64)> = None;
        let mut fr = far;
        let mut ff = far.min(3e37) as f32;
        self.tree.walk(S3(o), S3(d), &mut ff, 1.000001, |a, n, ff| {
            for q in a..a + n {
                let ii = self.tree.order[q as usize];
                let i = &self.inst[ii as usize];
                let m = &self.meshes[i.mesh];
                let lo = i.inv.ap(o - i.t.p);
                let ld = i.inv.ap(d);
                let c = (m.lo + m.hi) * 0.5;
                let rad = (m.hi - m.lo).len() * 0.5;
                let dl = ld.len();
                let sh = ((c - lo).dot(ld) / (dl * dl) - rad / dl).max(0.0);
                let lo2 = S3(lo + ld * sh);
                let l2 = S3(ld);
                let mut lf = (fr - sh).min(3e37) as f32;
                if lf <= 0.0 {
                    continue;
                }
                let stop = m.tree.walk(lo2, l2, &mut lf, 1.0, |a, n, lf| {
                    for k in a..a + n {
                        let t = &m.t[k as usize];
                        if !t.shows(0.0) {
                            continue;
                        }
                        let e1 = [t.p[1][0] - t.p[0][0], t.p[1][1] - t.p[0][1], t.p[1][2] - t.p[0][2]];
                        let e2 = [t.p[2][0] - t.p[0][0], t.p[2][1] - t.p[0][1], t.p[2][2] - t.p[0][2]];
                        let px = [l2[1] * e2[2] - l2[2] * e2[1], l2[2] * e2[0] - l2[0] * e2[2], l2[0] * e2[1] - l2[1] * e2[0]];
                        let det = e1[0] * px[0] + e1[1] * px[1] + e1[2] * px[2];
                        if det == 0.0 {
                            continue;
                        }
                        let id = 1.0 / det;
                        let s = [lo2[0] - t.p[0][0], lo2[1] - t.p[0][1], lo2[2] - t.p[0][2]];
                        let u = (s[0] * px[0] + s[1] * px[1] + s[2] * px[2]) * id;
                        if !(-1e-6..=1.000001).contains(&u) {
                            continue;
                        }
                        let q = [s[1] * e1[2] - s[2] * e1[1], s[2] * e1[0] - s[0] * e1[2], s[0] * e1[1] - s[1] * e1[0]];
                        let w = (l2[0] * q[0] + l2[1] * q[1] + l2[2] * q[2]) * id;
                        if w < -1e-6 || u + w > 1.000001 {
                            continue;
                        }
                        let tt = (e2[0] * q[0] + e2[1] * q[1] + e2[2] * q[2]) * id;
                        if tt > 0.0 && tt < *lf {
                            let mt = &self.mats[t.mat as usize];
                            if any && mt.pat == Pat::Glass {
                                continue;
                            }
                            if mt.pat == Pat::Mesh
                                && unit(hash2(d.0.to_bits() ^ o.1.to_bits(), d.1.to_bits() ^ k as u64)) < mt.size
                            {
                                continue;
                            }
                            *lf = tt;
                            fr = sh + tt as f64;
                            best = Some((fr, ii, k, u as f64, w as f64));
                            if any {
                                return true;
                            }
                        }
                    }
                    false
                });
                if any && stop {
                    return true;
                }
                *ff = fr.min(3e37) as f32 * 1.0000002
            }
            false
        });
        best
    }
    pub fn hit(&self, o: V, d: V, far: f64) -> Option<Hit> {
        let (t, ii, k, u, w) = self.cross(o, d, far, false)?;
        let i = &self.inst[ii as usize];
        let q = &self.meshes[i.mesh].t[k as usize];
        let p = [0, 1, 2].map(|j| d3(q.p[j]));
        let local = p[0] * (1.0 - u - w) + p[1] * u + p[2] * w;
        let (e1, e2) = (p[1] - p[0], p[2] - p[0]);
        let up = |n: V| v(i.inv.0.dot(n), i.inv.1.dot(n), i.inv.2.dot(n)).norm();
        let mut ng = up(e1.cross(e2));
        let mut n = up(d3(q.n[0]) * (1.0 - u - w) + d3(q.n[1]) * u + d3(q.n[2]) * w);
        if ng.dot(d) > 0.0 {
            ng = -ng
        }
        if n.dot(ng) < 0.0 {
            n = -n
        }
        let g = |j: usize| (q.uv[j][0] as f64, q.uv[j][1] as f64);
        let (a, b, c) = (g(0), g(1), g(2));
        let (du1, dv1, du2, dv2) = (b.0 - a.0, b.1 - a.1, c.0 - a.0, c.1 - a.1);
        let det = du1 * dv2 - du2 * dv1;
        let (tu, tv) = if det.abs() > 1e-20 { ((e1 * dv2 - e2 * dv1) / det, (e2 * du1 - e1 * du2) / det) } else { frame(ng) };
        let k = i.t.m.0.len();
        let tu = i.t.m.ap(tu).norm();
        let tv = i.t.m.ap(tv).norm();
        Some(Hit {
            t,
            p: i.t.ap(local),
            ng,
            n,
            mat: q.mat,
            inst: ii,
            uv: ((a.0 * (1.0 - u - w) + b.0 * u + c.0 * w) * k, (a.1 * (1.0 - u - w) + b.1 * u + c.1 * w) * k),
            tu,
            tv,
            local: local * k,
            slim: {
                let e3 = p[2] - p[1];
                let l = e1.dot(e1).max(e2.dot(e2)).max(e3.dot(e3)).sqrt();
                e1.cross(e2).len() / l * k
            },
        })
    }
}
