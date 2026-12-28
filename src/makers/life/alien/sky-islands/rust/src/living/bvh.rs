use crate::m::*;
#[derive(Clone, Copy)]
pub struct Box3 {
    pub a: V,
    pub b: V,
}
impl Box3 {
    pub const NONE: Box3 = Box3 { a: V(1e30, 1e30, 1e30), b: V(-1e30, -1e30, -1e30) };
    #[inline(always)]
    pub fn add(&mut self, o: &Box3) {
        self.a = self.a.min(o.a);
        self.b = self.b.max(o.b);
    }
    #[inline(always)]
    pub fn pt(&mut self, p: V) {
        self.a = self.a.min(p);
        self.b = self.b.max(p);
    }
    #[inline(always)]
    pub fn area(&self) -> f32 {
        let d = self.b - self.a;
        if d.0 < 0.0 {
            0.0
        } else {
            d.0 * d.1 + d.1 * d.2 + d.2 * d.0
        }
    }
}
#[repr(align(32))]
#[derive(Clone)]
pub struct Node {
    lo: [[f32; 8]; 3],
    hi: [[f32; 8]; 3],
    kid: [u32; 8],
    num: [u32; 8],
}
pub struct Bvh {
    pub nodes: Vec<Node>,
    pub order: Vec<u32>,
    pub all: Box3,
}
struct N2 {
    b: Box3,
    l: u32,
    r: u32,
    first: u32,
    n: u32,
}
const BINS: usize = 12;
impl Bvh {
    pub fn new(boxes: &[Box3], leaf: usize) -> Bvh {
        let mut order: Vec<u32> = (0..boxes.len() as u32).collect();
        let mut all = Box3::NONE;
        for b in boxes {
            all.add(b);
        }
        if boxes.is_empty() {
            return Bvh { nodes: vec![], order, all };
        }
        let mut two: Vec<N2> = Vec::with_capacity(boxes.len());
        two.push(N2 { b: all, l: 0, r: 0, first: 0, n: boxes.len() as u32 });
        let mut stack = vec![0usize];
        let cen = |i: u32| {
            let b = &boxes[i as usize];
            (b.a + b.b) * 0.5
        };
        while let Some(ni) = stack.pop() {
            let (first, n) = (two[ni].first as usize, two[ni].n as usize);
            if n <= 1 {
                continue;
            }
            let items = &mut order[first..first + n];
            let mut cb = Box3::NONE;
            for &i in items.iter() {
                cb.pt(cen(i));
            }
            let (mut best, mut ba, mut bs) = (f32::MAX, 3usize, 0usize);
            for ax in 0..3 {
                let (lo, hi) = (cb.a[ax], cb.b[ax]);
                if hi - lo < 1e-9 {
                    continue;
                }
                let k = BINS as f32 * 0.9999 / (hi - lo);
                let mut bb = [Box3::NONE; BINS];
                let mut bn = [0usize; BINS];
                for &i in items.iter() {
                    let b = ((cen(i)[ax] - lo) * k) as usize;
                    bb[b].add(&boxes[i as usize]);
                    bn[b] += 1;
                }
                let mut ra = [0f32; BINS];
                let mut acc = Box3::NONE;
                let mut c = 0;
                for b in (1..BINS).rev() {
                    acc.add(&bb[b]);
                    c += bn[b];
                    ra[b] = acc.area() * c as f32;
                }
                acc = Box3::NONE;
                c = 0;
                for b in 0..BINS - 1 {
                    acc.add(&bb[b]);
                    c += bn[b];
                    let s = acc.area() * c as f32 + ra[b + 1];
                    if c > 0 && c < n && s < best {
                        best = s;
                        ba = ax;
                        bs = b;
                    }
                }
            }
            let cost = best / two[ni].b.area().max(1e-30) + 1.2;
            if n <= leaf && (ba == 3 || cost >= n as f32) {
                continue;
            }
            let mid = if ba == 3 {
                n / 2
            } else {
                let (lo, hi) = (cb.a[ba], cb.b[ba]);
                let k = BINS as f32 * 0.9999 / (hi - lo);
                let mut i = 0;
                for j in 0..n {
                    if ((cen(items[j])[ba] - lo) * k) as usize <= bs {
                        items.swap(i, j);
                        i += 1;
                    }
                }
                i
            };
            let bx = |s: &[u32]| {
                let mut b = Box3::NONE;
                for &i in s {
                    b.add(&boxes[i as usize]);
                }
                b
            };
            let (bl, br) = (bx(&items[..mid]), bx(&items[mid..]));
            let l = two.len();
            two.push(N2 { b: bl, l: 0, r: 0, first: first as u32, n: mid as u32 });
            two.push(N2 { b: br, l: 0, r: 0, first: (first + mid) as u32, n: (n - mid) as u32 });
            two[ni].l = l as u32;
            two[ni].r = l as u32 + 1;
            two[ni].n = 0;
            stack.push(l);
            stack.push(l + 1);
        }
        let mut nodes = vec![];
        fn wide(two: &[N2], i: u32, out: &mut Vec<Node>) -> u32 {
            let at = out.len();
            out.push(Node { lo: [[1e30; 8]; 3], hi: [[-1e30; 8]; 3], kid: [u32::MAX; 8], num: [0; 8] });
            let mut k: Vec<u32> =
                if two[i as usize].n > 0 { vec![i] } else { vec![two[i as usize].l, two[i as usize].r] };
            while k.len() < 8 {
                let mut b = usize::MAX;
                let mut a = -1.0;
                for (q, &c) in k.iter().enumerate() {
                    let t = &two[c as usize];
                    if t.n == 0 && t.b.area() > a {
                        a = t.b.area();
                        b = q;
                    }
                }
                if b == usize::MAX {
                    break;
                }
                let c = k.swap_remove(b) as usize;
                k.push(two[c].l);
                k.push(two[c].r);
            }
            for (q, &c) in k.iter().enumerate() {
                let t = &two[c as usize];
                for ax in 0..3 {
                    out[at].lo[ax][q] = t.b.a[ax];
                    out[at].hi[ax][q] = t.b.b[ax];
                }
                if t.n > 0 {
                    out[at].kid[q] = t.first;
                    out[at].num[q] = t.n;
                } else {
                    let w = wide(two, c, out);
                    out[at].kid[q] = w;
                }
            }
            at as u32
        }
        wide(&two, 0, &mut nodes);
        nodes.shrink_to_fit();
        Bvh { nodes, order, all }
    }
    #[inline(always)]
    pub fn walk<F: FnMut(usize, usize, &mut f32) -> bool>(
        &self,
        o: V,
        d: V,
        tmin: f32,
        tmax: &mut f32,
        mut f: F,
    ) -> bool {
        if self.nodes.is_empty() {
            return false;
        }
        let iv = |x: f32| if x.abs() < 1e-18 { 1e18f32.copysign(x) } else { 1.0 / x };
        let i = [iv(d.0), iv(d.1), iv(d.2)];
        let oo = [o.0, o.1, o.2];
        let mut st = [std::mem::MaybeUninit::<(u32, u32, f32)>::uninit(); 96];
        let mut sp = 1;
        st[0].write((0, 0, tmin));
        while sp > 0 {
            sp -= 1;
            let (kid, num, tn) = unsafe { st[sp].assume_init() };
            if tn > *tmax {
                continue;
            }
            if num > 0 {
                if f(kid as usize, num as usize, tmax) {
                    return true;
                }
                continue;
            }
            let n = &self.nodes[kid as usize];
            let mut a = [tmin; 8];
            let mut b = [*tmax; 8];
            for ax in 0..3 {
                let (s, q) = (i[ax], oo[ax]);
                let (lo, hi) = if s >= 0.0 { (&n.lo[ax], &n.hi[ax]) } else { (&n.hi[ax], &n.lo[ax]) };
                for k in 0..8 {
                    let x = (lo[k] - q) * s;
                    let y = (hi[k] - q) * s * 1.0000004;
                    a[k] = if x > a[k] { x } else { a[k] };
                    b[k] = if y < b[k] { y } else { b[k] };
                }
            }
            let base = sp;
            for k in 0..8 {
                if a[k] <= b[k] && n.kid[k] != u32::MAX {
                    let mut p = sp;
                    let e = (n.kid[k], n.num[k], a[k]);
                    while p > base && unsafe { st[p - 1].assume_init().2 } < e.2 {
                        st[p] = st[p - 1];
                        p -= 1;
                    }
                    st[p].write(e);
                    sp += 1;
                }
            }
        }
        false
    }
}
