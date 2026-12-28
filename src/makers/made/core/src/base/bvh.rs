#[derive(Clone, Copy)]
pub struct Node {
    pub lo: [f32; 3],
    pub hi: [f32; 3],
    pub a: u32,
    pub n: u32,
}
pub struct Tree {
    pub nodes: Vec<Node>,
    pub order: Vec<u32>,
}
type B = ([f32; 3], [f32; 3]);
const NONE: B = ([f32::MAX; 3], [f32::MIN; 3]);
fn join(a: &mut B, b: &B) {
    for i in 0..3 {
        a.0[i] = a.0[i].min(b.0[i]);
        a.1[i] = a.1[i].max(b.1[i])
    }
}
fn area(b: &B) -> f32 {
    let d = [b.1[0] - b.0[0], b.1[1] - b.0[1], b.1[2] - b.0[2]];
    if d[0] < 0.0 {
        0.0
    } else {
        d[0] * d[1] + d[1] * d[2] + d[2] * d[0]
    }
}
impl Tree {
    pub fn build(boxes: &[B], leaf: usize) -> Tree {
        let mut order: Vec<u32> = (0..boxes.len() as u32).collect();
        let mut nodes = vec![Node { lo: [0.0; 3], hi: [0.0; 3], a: 0, n: 0 }];
        if boxes.is_empty() {
            nodes[0] = Node { lo: [1.0; 3], hi: [-1.0; 3], a: 0, n: 0 };
            return Tree { nodes: vec![], order };
        }
        let mid = |i: u32, k: usize| (boxes[i as usize].0[k] + boxes[i as usize].1[k]) * 0.5;
        let mut stack = vec![(0usize, 0usize, boxes.len(), 0u32)];
        while let Some((at, s, e, deep)) = stack.pop() {
            let (mut b, mut c) = (NONE, NONE);
            for &i in &order[s..e] {
                join(&mut b, &boxes[i as usize]);
                let m = [mid(i, 0), mid(i, 1), mid(i, 2)];
                join(&mut c, &(m, m))
            }
            nodes[at].lo = b.0;
            nodes[at].hi = b.1;
            let n = e - s;
            if n <= leaf {
                nodes[at].a = s as u32;
                nodes[at].n = n as u32;
                continue;
            }
            const K: usize = 16;
            let mut best = (f32::MAX, 0usize, 0usize);
            for k in 0..3 {
                let w = c.1[k] - c.0[k];
                if w <= 0.0 {
                    continue;
                }
                let mut bins = [(NONE, 0u32); K];
                for &i in &order[s..e] {
                    let j = (((mid(i, k) - c.0[k]) / w * K as f32) as usize).min(K - 1);
                    join(&mut bins[j].0, &boxes[i as usize]);
                    bins[j].1 += 1
                }
                let mut right = [0.0f32; K];
                let (mut r, mut m) = (NONE, 0u32);
                for j in (1..K).rev() {
                    join(&mut r, &bins[j].0);
                    m += bins[j].1;
                    right[j] = area(&r) * m as f32
                }
                let (mut l, mut m) = (NONE, 0u32);
                for j in 0..K - 1 {
                    join(&mut l, &bins[j].0);
                    m += bins[j].1;
                    let cost = area(&l) * m as f32 + right[j + 1];
                    if m > 0 && (m as usize) < n && cost < best.0 {
                        best = (cost, k, j)
                    }
                }
            }
            let m = if best.0 == f32::MAX || deep > 50 {
                let k = (0..3)
                    .max_by(|&a, &b| (c.1[a] - c.0[a]).total_cmp(&(c.1[b] - c.0[b])))
                    .expect("there are three spatial axes");
                order[s..e].sort_unstable_by(|&a, &b| mid(a, k).total_cmp(&mid(b, k)).then(a.cmp(&b)));
                s + n / 2
            } else {
                let (_, k, j) = best;
                let w = c.1[k] - c.0[k];
                let mut i = s;
                let mut t = e;
                while i < t {
                    if (((mid(order[i], k) - c.0[k]) / w * K as f32) as usize).min(K - 1) <= j {
                        i += 1
                    } else {
                        t -= 1;
                        order.swap(i, t)
                    }
                }
                i
            };
            let a = nodes.len();
            nodes[at].a = a as u32;
            nodes[at].n = 0;
            let z = nodes[at];
            nodes.push(z);
            nodes.push(z);
            stack.push((a, s, m, deep + 1));
            stack.push((a + 1, m, e, deep + 1));
        }
        Tree { nodes, order }
    }
    #[inline(always)]
    pub fn walk(
        &self,
        o: [f32; 3],
        d: [f32; 3],
        far: &mut f32,
        slack: f32,
        mut hit: impl FnMut(u32, u32, &mut f32) -> bool,
    ) -> bool {
        if self.nodes.is_empty() {
            return false;
        }
        let inv = [1.0 / d[0], 1.0 / d[1], 1.0 / d[2]];
        let mut st = [(0u32, 0f32); 96];
        let mut sp = 1usize;
        let slab = |n: &Node, far: f32| -> f32 {
            let (mut a, mut b) = (0f32, far * slack);
            for k in 0..3 {
                let p = (n.lo[k] - o[k]) * inv[k];
                let q = (n.hi[k] - o[k]) * inv[k];
                let (l, h) = if p < q { (p, q) } else { (q, p) };
                if l > a {
                    a = l
                }
                if h < b {
                    b = h
                }
            }
            if a <= b * 1.0000004 {
                a
            } else {
                f32::MAX
            }
        };
        if slab(&self.nodes[0], *far) == f32::MAX {
            return false;
        }
        while sp > 0 {
            sp -= 1;
            let (i, t) = st[sp];
            if t > *far * slack {
                continue;
            }
            let mut n = &self.nodes[i as usize];
            loop {
                if n.n > 0 {
                    if hit(n.a, n.n, far) {
                        return true;
                    }
                    break;
                }
                let (p, q) = (&self.nodes[n.a as usize], &self.nodes[n.a as usize + 1]);
                let (a, b) = (slab(p, *far), slab(q, *far));
                if a == f32::MAX && b == f32::MAX {
                    break;
                }
                if a <= b {
                    if b != f32::MAX {
                        st[sp] = (n.a + 1, b);
                        sp += 1
                    }
                    n = p
                } else {
                    if a != f32::MAX {
                        st[sp] = (n.a, a);
                        sp += 1
                    }
                    n = q
                }
            }
        }
        false
    }
}
