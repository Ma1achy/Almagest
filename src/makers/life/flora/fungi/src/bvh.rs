use crate::geometry::*;
#[derive(Clone, Copy)]
#[repr(C, align(32))]
struct Node {
    lo: [[f32; 8]; 3],
    hi: [[f32; 8]; 3],
    c: [u32; 8],
}
const NONE: u32 = u32::MAX;
#[derive(Default)]
pub struct Bvh {
    n: Vec<Node>,
}
struct Two {
    lo: V,
    hi: V,
    a: u32,
    b: u32,
    n: u32,
}
fn area(a: V, b: V) -> f32 {
    let d = b - a;
    d.0 * d.1 + d.1 * d.2 + d.2 * d.0
}
impl Bvh {
    pub fn build(bx: &[(V, V)], leaf: usize) -> (Bvh, Vec<u32>) {
        let mut ord: Vec<u32> = (0..bx.len() as u32).collect();
        if bx.is_empty() {
            return (Bvh::default(), ord);
        }
        let mid: Vec<V> = bx.iter().map(|b| (b.0 + b.1) * 0.5).collect();
        let mut t: Vec<Two> = Vec::with_capacity(bx.len());
        let mut todo = vec![(0usize, bx.len(), u32::MAX, false)];
        while let Some((s, e, up, right)) = todo.pop() {
            let me = t.len() as u32;
            if up != u32::MAX {
                if right {
                    t[up as usize].b = me
                } else {
                    t[up as usize].a = me
                }
            }
            let (mut lo, mut hi, mut cl, mut ch) = (V::all(1e30), V::all(-1e30), V::all(1e30), V::all(-1e30));
            for i in &ord[s..e] {
                let (a, b) = bx[*i as usize];
                lo = lo.lo(a);
                hi = hi.hi(b);
                let m = mid[*i as usize];
                cl = cl.lo(m);
                ch = ch.hi(m)
            }
            let n = e - s;
            if n <= leaf {
                t.push(Two { lo, hi, a: s as u32, b: 0, n: n as u32 });
                continue;
            }
            let mut best = (f32::INFINITY, 0usize, 0usize);
            for ax in 0..3 {
                let (a, w) = (cl.get(ax), ch.get(ax) - cl.get(ax));
                if w <= 0.0 {
                    continue;
                }
                let k = 15.999 / w;
                let mut bin = [(V::all(1e30), V::all(-1e30), 0u32); 16];
                for i in &ord[s..e] {
                    let q = &mut bin[((mid[*i as usize].get(ax) - a) * k) as usize];
                    let b = bx[*i as usize];
                    q.0 = q.0.lo(b.0);
                    q.1 = q.1.hi(b.1);
                    q.2 += 1
                }
                let mut r = [(0f32, 0u32); 16];
                let (mut l, mut h, mut c) = (V::all(1e30), V::all(-1e30), 0);
                for j in (1..16).rev() {
                    l = l.lo(bin[j].0);
                    h = h.hi(bin[j].1);
                    c += bin[j].2;
                    r[j] = (if c > 0 { area(l, h) } else { 0.0 }, c)
                }
                let (mut l, mut h, mut c) = (V::all(1e30), V::all(-1e30), 0);
                for j in 0..15 {
                    l = l.lo(bin[j].0);
                    h = h.hi(bin[j].1);
                    c += bin[j].2;
                    if c > 0 && r[j + 1].1 > 0 {
                        let cost = area(l, h) * c as f32 + r[j + 1].0 * r[j + 1].1 as f32;
                        if cost < best.0 {
                            best = (cost, ax, j)
                        }
                    }
                }
            }
            let m = if best.0.is_finite() {
                let (a, w) = (cl.get(best.1), ch.get(best.1) - cl.get(best.1));
                let k = 15.999 / w;
                let (mut i, mut j) = (s, e);
                while i < j {
                    if ((mid[ord[i] as usize].get(best.1) - a) * k) as usize <= best.2 {
                        i += 1
                    } else {
                        j -= 1;
                        ord.swap(i, j)
                    }
                }
                i
            } else {
                (s + e) / 2
            };
            let m = if m <= s || m >= e { (s + e) / 2 } else { m };
            t.push(Two { lo, hi, a: 0, b: 0, n: 0 });
            todo.push((m, e, me, true));
            todo.push((s, m, me, false));
        }
        let mut o = Bvh { n: Vec::with_capacity(t.len() / 4 + 1) };
        o.wide(&t, 0);
        (o, ord)
    }
    fn wide(&mut self, t: &[Two], root: u32) -> u32 {
        let me = self.n.len() as u32;
        self.n.push(Node { lo: [[f32::INFINITY; 8]; 3], hi: [[f32::NEG_INFINITY; 8]; 3], c: [NONE; 8] });
        let mut k = vec![root];
        loop {
            let mut b = (0.0, usize::MAX);
            for (i, q) in k.iter().enumerate() {
                let x = &t[*q as usize];
                if x.n == 0 && area(x.lo, x.hi) >= b.0 {
                    b = (area(x.lo, x.hi), i)
                }
            }
            if b.1 == usize::MAX || k.len() == 8 {
                break;
            }
            let x = &t[k[b.1] as usize];
            k[b.1] = x.a;
            k.push(x.b)
        }
        for (i, q) in k.iter().enumerate() {
            let x = &t[*q as usize];
            let c = if x.n > 0 { 0x8000_0000 | (x.n << 27) | x.a } else { self.wide(t, *q) };
            let n = &mut self.n[me as usize];
            n.c[i] = c;
            for a in 0..3 {
                n.lo[a][i] = x.lo.get(a);
                n.hi[a][i] = x.hi.get(a)
            }
        }
        me
    }
    pub fn open(&self, levels: usize) -> Vec<(V, V, u32)> {
        let mut o = vec![];
        if self.n.is_empty() {
            return o;
        }
        let mut todo = vec![(0u32, levels)];
        while let Some((k, l)) = todo.pop() {
            let n = &self.n[k as usize];
            for i in 0..8 {
                if n.c[i] == NONE {
                    continue;
                }
                if l > 1 && n.c[i] & 0x8000_0000 == 0 {
                    todo.push((n.c[i], l - 1))
                } else {
                    let b = |a: &[[f32; 8]; 3]| V(a[0][i], a[1][i], a[2][i]);
                    o.push((b(&n.lo), b(&n.hi), n.c[i]))
                }
            }
        }
        o
    }
    #[inline]
    pub fn walk(&self, o: V, d: V, t0: f32, t1: f32, f: impl FnMut(u32, u32, f32) -> f32) {
        self.walk_from(0, o, d, t0, t1, f)
    }
    #[inline]
    pub fn walk_from(&self, root: u32, o: V, d: V, t0: f32, t1: f32, mut f: impl FnMut(u32, u32, f32) -> f32) {
        if self.n.is_empty() {
            return;
        }
        let mut far = t1;
        let iv = |x: f32| 1.0 / if x.abs() < 1e-20 { 1e-20 } else { x };
        let r = [iv(d.0), iv(d.1), iv(d.2)];
        let neg = [r[0] < 0.0, r[1] < 0.0, r[2] < 0.0];
        let mut st = [(0u32, 0f32); 128];
        let mut sp = 1;
        st[0] = (root, t0);
        while sp > 0 {
            sp -= 1;
            let (c, tn) = st[sp];
            if tn > far {
                continue;
            }
            if c & 0x8000_0000 != 0 {
                far = f(c & 0x07FF_FFFF, (c >> 27) & 15, far);
                if far < 0.0 {
                    return;
                }
                continue;
            }
            let n = &self.n[c as usize];
            let mut a = [t0; 8];
            let mut b = [far; 8];
            for k in 0..3 {
                let (ok, rk) = ([o.0, o.1, o.2][k], r[k]);
                let (p, q) = if neg[k] { (&n.hi[k], &n.lo[k]) } else { (&n.lo[k], &n.hi[k]) };
                for i in 0..8 {
                    let u = (p[i] - ok) * rk;
                    if u > a[i] {
                        a[i] = u
                    }
                    let w = (q[i] - ok) * rk * 1.0000004;
                    if w < b[i] {
                        b[i] = w
                    }
                }
            }
            let near = a;
            let mut m = 0u32;
            for i in 0..8 {
                if a[i] <= b[i] {
                    m |= 1 << i
                }
            }
            let s0 = sp;
            while m != 0 {
                let i = m.trailing_zeros() as usize;
                m &= m - 1;
                if n.c[i] == NONE {
                    continue;
                }
                let mut j = sp;
                while j > s0 && st[j - 1].1 < near[i] {
                    st[j] = st[j - 1];
                    j -= 1
                }
                st[j] = (n.c[i], near[i]);
                sp += 1
            }
        }
    }
}
