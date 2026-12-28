use crate::core::*;
pub type Q = [f32; 4];
#[derive(Clone, Default)]
pub struct Mesh {
    pub p: Vec<V3>,
    pub n: Vec<V3>,
    pub q: Vec<Q>,
    pub f: Vec<[u32; 3]>,
    pub h: Vec<u16>,
    pub tree: Tree,
    pub r: Vec<V3>,
}
pub fn sides(r: f32, e: f32, most: usize) -> usize {
    let k = (1.0 - (e / r.max(1e-9)).min(0.9)).acos();
    ((std::f32::consts::PI / k.max(1e-3)).ceil() as usize).clamp(3, most)
}
impl Mesh {
    pub fn at(&mut self, p: V3, q: Q) -> u32 {
        self.p.push(p);
        self.n.push([0.0; 3]);
        self.q.push(q);
        self.p.len() as u32 - 1
    }
    pub fn tri(&mut self, a: u32, b: u32, c: u32, h: u16) {
        self.f.push([a, b, c]);
        self.h.push(h);
    }
    fn smooth(&mut self, v0: usize, f0: usize, seam: &[(u32, u32)]) {
        for f in &self.f[f0..] {
            let [a, b, c] = f.map(|i| self.p[i as usize]);
            let n = cross(add(b, a, -1.0), add(c, a, -1.0));
            for i in f {
                self.n[*i as usize] = add(self.n[*i as usize], n, 1.0);
            }
        }
        for (a, b) in seam {
            let s = add(self.n[*a as usize], self.n[*b as usize], 1.0);
            self.n[*a as usize] = s;
            self.n[*b as usize] = s;
        }
        for n in self.n[v0..].iter_mut() {
            *n = unit(*n);
        }
    }
    pub fn again(&mut self) {
        for n in self.n.iter_mut() {
            *n = [0.0; 3];
        }
        for f in &self.f {
            let [a, b, c] = f.map(|i| self.p[i as usize]);
            let n = cross(add(b, a, -1.0), add(c, a, -1.0));
            for i in f {
                self.n[*i as usize] = add(self.n[*i as usize], n, 1.0);
            }
        }
        let mut at: std::collections::HashMap<[u32; 3], V3> = std::collections::HashMap::new();
        let key = |p: V3| p.map(|x| (x + 0.0).to_bits());
        for (p, n) in self.p.iter().zip(&self.n) {
            let k = at.entry(key(*p)).or_insert([0.0; 3]);
            if dot(*k, *n) >= 0.0 {
                *k = add(*k, *n, 1.0);
            }
        }
        for (p, n) in self.p.iter().zip(self.n.iter_mut()) {
            let k = at[&key(*p)];
            *n = unit(if dot(k, *n) > 0.0 { k } else { *n });
        }
    }

    pub fn sheet(
        &mut self,
        nu: usize,
        nv: usize,
        h: u16,
        round: bool,
        f: &dyn Fn(f32, f32) -> (V3, f32, f32),
    ) {
        let (v0, f0) = (self.p.len(), self.f.len());
        for i in 0..=nu {
            for j in 0..=nv {
                let (u, v) = (i as f32 / nu as f32, j as f32 / nv as f32);
                let (p, thin, glow) = f(u, if round && j == nv { 0.0 } else { v });
                self.at(p, [u, v, thin, glow]);
            }
        }
        let id = |i: usize, j: usize| (v0 + i * (nv + 1) + j) as u32;
        for i in 0..nu {
            for j in 0..nv {
                let (a, b, c, d) = (id(i, j), id(i + 1, j), id(i + 1, j + 1), id(i, j + 1));
                self.tri(a, b, c, h);
                self.tri(a, c, d, h);
            }
        }
        let seam: Vec<_> = if round { (0..=nu).map(|i| (id(i, 0), id(i, nv))).collect() } else { vec![] };
        self.smooth(v0, f0, &seam);
    }
    pub fn tube(
        &mut self,
        path: &[V3],
        rad: &dyn Fn(f32) -> f32,
        n: usize,
        h: u16,
        flat: f32,
        thin: f32,
        shape: &dyn Fn(f32, f32) -> f32,
    ) {
        let fr = frames(path);
        let m = path.len();
        let (v0, f0) = (self.p.len(), self.f.len());
        for i in 0..m {
            let u = i as f32 / (m - 1) as f32;
            let r = rad(u);
            for j in 0..=n {
                let v = (j % n) as f32 / n as f32;
                let a = v * std::f32::consts::TAU;
                let k = r * shape(u, a);
                self.at(
                    add(add(path[i], fr[i].0, k * a.cos()), fr[i].1, k * a.sin() * flat),
                    [u, j as f32 / n as f32, thin, 0.0],
                );
            }
        }
        let id = |i: usize, j: usize| (v0 + i * (n + 1) + j) as u32;
        for i in 0..m - 1 {
            for j in 0..n {
                let (a, b, c, d) = (id(i, j), id(i, j + 1), id(i + 1, j + 1), id(i + 1, j));
                self.tri(a, b, c, h);
                self.tri(a, c, d, h);
            }
        }
        let seam: Vec<_> = (0..m).map(|i| (id(i, 0), id(i, n))).collect();
        self.smooth(v0, f0, &seam);
    }
    pub fn round(&mut self, path: &[V3], r0: f32, r1: f32, n: usize, h: u16) {
        self.tube(path, &|u| r0 + (r1 - r0) * u, n, h, 1.0, 0.0, &|_, _| 1.0)
    }
    pub fn lathe(
        &mut self,
        c: V3,
        up: V3,
        nu: usize,
        nv: usize,
        h: u16,
        thin: f32,
        prof: &dyn Fn(f32, f32) -> (f32, f32),
    ) {
        let z = unit(up);
        let (x, y) = basis(z);
        self.sheet(nu, nv, h, true, &|u, v| {
            let a = v * std::f32::consts::TAU;
            let (r, l) = prof(u, a);
            (add(add(add(c, x, r * a.cos()), y, r * a.sin()), z, l), thin, 0.0)
        })
    }
    pub fn ball(&mut self, c: V3, r: V3, n: usize, h: u16, thin: f32) {
        let m = n.max(4);
        self.sheet((m / 2).max(3), m, h, true, &|u, v| {
            let (a, b) = (std::f32::consts::PI * u, std::f32::consts::TAU * v);
            (
                [c[0] + r[0] * a.sin() * b.cos(), c[1] + r[1] * a.sin() * b.sin(), c[2] + r[2] * a.cos()],
                thin,
                0.0,
            )
        })
    }
    pub fn done(mut self) -> Mesh {
        debug_assert!(self.p.iter().all(|p| p.iter().all(|x| x.is_finite())));
        let p = &self.p;
        let keep: Vec<bool> =
            self.f.iter().map(|f| f.iter().all(|i| p[*i as usize].iter().all(|x| x.is_finite()))).collect();
        if keep.iter().any(|k| !k) {
            let mut i = 0;
            self.f.retain(|_| {
                i += 1;
                keep[i - 1]
            });
            let mut i = 0;
            self.h.retain(|_| {
                i += 1;
                keep[i - 1]
            });
        }
        let b: Vec<(V3, V3)> = self
            .f
            .iter()
            .map(|f| {
                let [a, b, c] = f.map(|i| self.p[i as usize]);
                (lo(lo(a, b), c), hi(hi(a, b), c))
            })
            .collect();
        self.tree = Tree::new(&b, 4);
        self
    }
    pub fn bound(&self) -> (V3, V3) {
        self.tree.n.first().map_or(([0.0; 3], [0.0; 3]), |n| (n.lo, n.hi))
    }
    pub fn bend(&mut self, f: &dyn Fn(V3) -> V3) {
        let e = 1e-3;
        for i in 0..self.p.len() {
            let (p, n) = (self.p[i], self.n[i]);
            let q = f(p);
            let (a, b) = basis(n);
            let (x, y) = (add(f(add(p, a, e)), q, -1.0), add(f(add(p, b, e)), q, -1.0));
            let m = cross(x, y);
            self.p[i] = q;
            self.n[i] = unit(if dot(m, n) < 0.0 { mul(m, -1.0) } else { m });
        }
    }
    pub fn join(&mut self, o: &Mesh, m: &Place) {
        let v0 = self.p.len() as u32;
        for i in 0..o.p.len() {
            self.p.push(m.out(o.p[i]));
            self.n.push(unit(m.turn(o.n[i])));
            self.q.push(o.q[i]);
        }
        for f in &o.f {
            self.f.push(f.map(|i| i + v0));
        }
        self.h.extend(&o.h);
    }
}
pub fn basis(n: V3) -> (V3, V3) {
    let a = unit(if n[2].abs() < 0.9 { cross([0.0, 0.0, 1.0], n) } else { cross([1.0, 0.0, 0.0], n) });
    (a, cross(n, a))
}
pub fn frames(p: &[V3]) -> Vec<(V3, V3)> {
    let m = p.len();
    let t = |i: usize| unit(add(p[(i + 1).min(m - 1)], p[i.max(1) - 1], -1.0));
    let (mut a, _) = basis(t(0));
    (0..m)
        .map(|i| {
            let d = t(i);
            a = unit(add(a, d, -dot(a, d)));
            (a, cross(d, a))
        })
        .collect()
}
#[inline]
pub fn lo(a: V3, b: V3) -> V3 {
    [a[0].min(b[0]), a[1].min(b[1]), a[2].min(b[2])]
}
#[inline]
pub fn hi(a: V3, b: V3) -> V3 {
    [a[0].max(b[0]), a[1].max(b[1]), a[2].max(b[2])]
}
#[derive(Clone, Copy)]
pub struct Node {
    pub lo: V3,
    pub hi: V3,
    pub a: u32,
    pub n: u32,
}
#[derive(Clone, Default)]
pub struct Tree {
    pub n: Vec<Node>,
    pub o: Vec<u32>,
}
impl Tree {
    pub fn new(b: &[(V3, V3)], leaf: usize) -> Tree {
        if b.is_empty() {
            return Tree::default();
        }
        let mut t = Tree { n: vec![], o: (0..b.len() as u32).collect() };
        let c: Vec<V3> = b.iter().map(|b| mul(add(b.0, b.1, 1.0), 0.5)).collect();
        let whole = |o: &[u32]| {
            o.iter().fold(([f32::MAX; 3], [f32::MIN; 3]), |a, i| {
                (lo(a.0, b[*i as usize].0), hi(a.1, b[*i as usize].1))
            })
        };
        let (l, h) = whole(&t.o);
        t.n.push(Node { lo: l, hi: h, a: 0, n: b.len() as u32 });
        let mut work = vec![0usize];
        let area = |l: V3, h: V3| {
            let d = add(h, l, -1.0);
            if d[0] < 0.0 {
                0.0
            } else {
                d[0] * d[1] + d[1] * d[2] + d[2] * d[0]
            }
        };
        while let Some(k) = work.pop() {
            let (s, m) = (t.n[k].a as usize, t.n[k].n as usize);
            if m <= leaf {
                continue;
            }
            let (cl, ch) = t.o[s..s + m].iter().fold(([f32::MAX; 3], [f32::MIN; 3]), |a, i| {
                (lo(a.0, c[*i as usize]), hi(a.1, c[*i as usize]))
            });
            const B: usize = 12;
            let mut best = (f32::MAX, 0usize, 0usize);
            for ax in 0..3 {
                let w = ch[ax] - cl[ax];
                if w < 1e-9 {
                    continue;
                }
                let mut bin = [([f32::MAX; 3], [f32::MIN; 3], 0u32); B];
                for i in &t.o[s..s + m] {
                    let i = *i as usize;
                    let q = (((c[i][ax] - cl[ax]) / w * B as f32) as usize).min(B - 1);
                    bin[q] = (lo(bin[q].0, b[i].0), hi(bin[q].1, b[i].1), bin[q].2 + 1);
                }
                let mut r = [(0f32, 0u32); B];
                let mut a = ([f32::MAX; 3], [f32::MIN; 3], 0);
                for q in (1..B).rev() {
                    a = (lo(a.0, bin[q].0), hi(a.1, bin[q].1), a.2 + bin[q].2);
                    r[q] = (area(a.0, a.1), a.2);
                }
                let mut a = ([f32::MAX; 3], [f32::MIN; 3], 0);
                for q in 1..B {
                    a = (lo(a.0, bin[q - 1].0), hi(a.1, bin[q - 1].1), a.2 + bin[q - 1].2);
                    if a.2 == 0 || r[q].1 == 0 {
                        continue;
                    }
                    let cost = area(a.0, a.1) * a.2 as f32 + r[q].0 * r[q].1 as f32;
                    if cost < best.0 {
                        best = (cost, ax, q);
                    }
                }
            }
            let mid = if best.0 == f32::MAX {
                s + m / 2
            } else {
                let (ax, q) = (best.1, best.2);
                let w = ch[ax] - cl[ax];
                let mut i = s;
                let mut j = s + m;
                while i < j {
                    let v = (((c[t.o[i] as usize][ax] - cl[ax]) / w * B as f32) as usize).min(B - 1);
                    if v < q {
                        i += 1;
                    } else {
                        j -= 1;
                        t.o.swap(i, j);
                    }
                }
                if i == s || i == s + m {
                    s + m / 2
                } else {
                    i
                }
            };
            let a = t.n.len();
            for (s, m) in [(s, mid - s), (mid, s + m - mid)] {
                let (l, h) = whole(&t.o[s..s + m]);
                t.n.push(Node { lo: l, hi: h, a: s as u32, n: m as u32 });
            }
            t.n[k].a = a as u32;
            t.n[k].n = 0;
            work.push(a);
            work.push(a + 1);
        }
        t
    }
    pub fn tally(&self, o: V3, d: V3, far: f32, item: &mut dyn FnMut(u32)) -> usize {
        if self.n.is_empty() {
            return 0;
        }
        let mut st = vec![0u32];
        let mut n = 0;
        while let Some(i) = st.pop() {
            let q = &self.n[i as usize];
            n += 1;
            let (mut a, mut b) = (0f32, far);
            for k in 0..3 {
                let v = 1.0 / if d[k].abs() < 1e-12 { 1e-12 } else { d[k] };
                let (x, y) = ((q.lo[k] - o[k]) * v, (q.hi[k] - o[k]) * v);
                a = a.max(x.min(y));
                b = b.min(x.max(y));
            }
            if a > b {
                continue;
            }
            if q.n > 0 {
                for t in &self.o[q.a as usize..(q.a + q.n) as usize] {
                    item(*t);
                }
            } else {
                st.push(q.a);
                st.push(q.a + 1);
            }
        }
        n
    }
    #[inline]
    pub fn walk(&self, o: V3, d: V3, mut far: f32, f: &mut dyn FnMut(u32, f32) -> f32) {
        if self.n.is_empty() {
            return;
        }
        let v = d.map(|x| 1.0 / if x.abs() < 1e-12 { 1e-12 } else { x });
        let hit = |n: &Node, far: f32| {
            let (mut a, mut b) = (0f32, far);
            for i in 0..3 {
                let (p, q) = ((n.lo[i] - o[i]) * v[i], (n.hi[i] - o[i]) * v[i]);
                a = a.max(p.min(q));
                b = b.min(p.max(q));
            }
            if a <= b * 1.000001 {
                a
            } else {
                f32::MAX
            }
        };
        let mut st = [(0u32, 0f32); 64];
        let mut k = 0;
        let t = hit(&self.n[0], far);
        if t < f32::MAX {
            st[0] = (0, t);
            k = 1;
        }
        while k > 0 {
            k -= 1;
            let (i, t) = st[k];
            if t > far {
                continue;
            }
            let n = &self.n[i as usize];
            if n.n > 0 {
                for q in &self.o[n.a as usize..(n.a + n.n) as usize] {
                    far = f(*q, far);
                    if far < 0.0 {
                        return;
                    }
                }
            } else {
                let (a, b) = (hit(&self.n[n.a as usize], far), hit(&self.n[n.a as usize + 1], far));
                let (x, y) = (n.a, n.a + 1);
                let (p, q) = if a < b { ((y, b), (x, a)) } else { ((x, a), (y, b)) };
                if p.1 < f32::MAX {
                    st[k] = p;
                    k += 1;
                }
                if q.1 < f32::MAX {
                    st[k] = q;
                    k += 1;
                }
            }
        }
    }
}
#[derive(Clone, Copy, Debug)]
pub struct Place {
    pub x: V3,
    pub y: V3,
    pub z: V3,
    pub s: f32,
    pub o: V3,
}
impl Place {
    pub fn new(o: V3, z: V3, turn: f32, s: f32) -> Place {
        let z = unit(z);
        let (a, b) = basis(z);
        let (c, q) = (turn.cos(), turn.sin());
        let x = add(mul(a, c), b, q);
        Place { x, y: cross(z, x), z, s, o }
    }
    pub fn along(o: V3, f: V3, up: V3, s: f32) -> Place {
        let x = unit(f);
        let z = unit(add(up, x, -dot(up, x)));
        Place { x, y: cross(z, x), z, s, o }
    }
    #[inline]
    pub fn turn(&self, v: V3) -> V3 {
        add(add(mul(self.x, v[0]), self.y, v[1]), self.z, v[2])
    }
    #[inline]
    pub fn out(&self, p: V3) -> V3 {
        add(self.o, self.turn(p), self.s)
    }
    #[inline]
    pub fn back(&self, v: V3) -> V3 {
        [dot(v, self.x), dot(v, self.y), dot(v, self.z)]
    }
    #[inline]
    pub fn home(&self, p: V3) -> V3 {
        mul(self.back(add(p, self.o, -1.0)), 1.0 / self.s)
    }
}
#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn a_ball_is_hit_where_it_is() {
        let mut m = Mesh::default();
        m.ball([0.0; 3], [1.0; 3], 64, 0, 0.0);
        let m = m.done();
        let mut t = 9.0;
        m.tree.walk([-3.0, 0.01, 0.02], [1.0, 0.0, 0.0], 9.0, &mut |i, f| {
            let r =
                super::super::life::cut(&m, i, [-3.0, 0.01, 0.02], [1.0, 0.0, 0.0]).map_or(f, |h| h.0.min(f));
            t = r;
            r
        });
        assert!((t - 2.0).abs() < 0.01, "{t}");
        for (p, n) in m.p.iter().zip(&m.n) {
            assert!(dot(*p, *n).abs() > 0.97);
        }
    }
    #[test]
    fn error_sets_the_sides() {
        assert!(sides(1.0, 0.3, 99) < 6);
        let n = sides(1.0, 0.001, 999) as f32;
        assert!(1.0 - (std::f32::consts::PI / n).cos() <= 0.00101);
        assert_eq!(sides(0.001, 1.0, 99), 3);
    }
    #[test]
    fn places_undo() {
        let p = Place::new([1.0, 2.0, 3.0], [0.2, 0.5, 0.7], 1.1, 2.5);
        let q = p.home(p.out([0.3, -0.4, 0.9]));
        assert!((q[0] - 0.3).abs() < 1e-5 && (q[1] + 0.4).abs() < 1e-5 && (q[2] - 0.9).abs() < 1e-5);
    }
}
#[cfg(test)]
mod count {
    use super::*;
    use crate::alien::grow::*;
    use planet_water::noise::Rand;
    #[test]
    fn rays_stay_cheap() {
        let k = Stalk {
            high: 21.0,
            thick: 0.03,
            gap: [0.85, 0.24],
            blades: [0.8, 2.0],
            blade: [0.80, 0.13],
            float: 0.04,
            lean: 0.24,
            trail: 3.2,
            ruffle: 0.2,
            bare: 0.10,
        };
        let m = stalk(&k, 21.0, [0.32, 0.14, 0.0], Parts::default(), 0.01, &mut Rand(4)).done();
        let b = m.bound();
        let bad = m.p.iter().filter(|p| p.iter().any(|x| !x.is_finite())).count();
        let mut q = Rand(7);
        let (mut n, mut hits) = (0u64, 0u64);
        let t0 = std::time::Instant::now();
        for _ in 0..20000 {
            let o = [0, 1, 2].map(|a| b.0[a] + (b.1[a] - b.0[a]) * q.u() as f32);
            let d = unit([q.n() as f32, q.n() as f32, q.n() as f32]);
            m.tree.walk(o, d, 2.0, &mut |i, f| {
                n += 1;
                if crate::alien::life::cut(&m, i, o, d).is_some() {
                    hits += 1;
                }
                f
            });
        }
        println!(
            "{} triangles, {:?}, bad {bad}, {:.1} tests a ray, {hits} hits, {:.2} us, depth of leaves {}",
            m.f.len(),
            b,
            n as f64 / 20000.0,
            t0.elapsed().as_secs_f64() * 50.0,
            m.tree.n.iter().map(|n| n.n).max().unwrap()
        );
        assert!((n as f64) < 20000.0 * 60.0 && bad == 0);
    }
}
