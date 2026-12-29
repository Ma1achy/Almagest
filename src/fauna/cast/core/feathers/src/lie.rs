//! How a feather lies: a sheet over the skin whose height grows evenly from root to tip.
//!
//! Why this keeps feathers apart: if every feather rises by the same slope, any two that overlap are shifted copies of one
//! another, so the one rooted further forward is higher over the whole overlap. Slope and bed change slowly over the body;
//! where they do not, `check::crossings` counts what is left.
use crate::m::*;

pub trait Skin: Sync {
    /// Signed distance, negative inside.
    fn dist(&self, p: V) -> f32;
    /// The way feathers point here (need not be unit or tangent).
    fn flow(&self, p: V) -> V;
    fn normal(&self, p: V) -> V;
    /// Nearest point of the skin, with its normal.
    fn settle(&self, mut p: V) -> (V, V) {
        let mut n = self.normal(p);
        for _ in 0..3 { let d = self.dist(p); p = p - n * d; n = self.normal(p); }
        (p, n)
    }
}

/// Points and normals over the feather's own measure: along 0..`LONG` (1 = end of the shaft), across -1..1.
#[derive(Clone)]
pub struct Sheet { pub p: Vec<V>, pub n: Vec<V>, pub na: usize }
pub const LONG: f32 = 1.2;
pub const NY: usize = 5;
#[inline] fn cat(a: V, b: V, c: V, d: V, t: f32) -> V {
    let (t2, t3) = (t * t, t * t * t);
    a * (-0.5 * t + t2 - 0.5 * t3) + b * (1.0 - 2.5 * t2 + 1.5 * t3) + c * (0.5 * t + 2.0 * t2 - 1.5 * t3) + d * (0.5 * t3 - 0.5 * t2)
}
impl Sheet {
    pub fn at(&self, a: f32, y: f32) -> (V, V) {
        let fa = (a / LONG).clamp(0.0, 1.0) * (self.na - 1) as f32;
        let fy = (0.5 * y + 0.5) * (NY - 1) as f32; // runs on past the edge
        let i = (fa as usize).min(self.na - 2);
        let j = (fy.max(0.0) as usize).min(NY - 2);
        let (u, v) = (fa - i as f32, fy - j as f32);
        let k = |i: i32, j: i32, s: &Vec<V>| -> V {
            let g = |i: i32, j: i32| -> V { // a row or column past the edge goes on straight
                let ii = i.clamp(0, self.na as i32 - 1) as usize;
                if j < 0 { s[ii * NY] * 2.0 - s[ii * NY + 1] } else if j as usize >= NY { s[ii * NY + NY - 1] * 2.0 - s[ii * NY + NY - 2] } else { s[ii * NY + j as usize] }
            };
            if i < 0 { g(0, j) * 2.0 - g(1, j) } else if i as usize >= self.na { g(self.na as i32 - 1, j) * 2.0 - g(self.na as i32 - 2, j) } else { g(i, j) }
        };
        let (i, j) = (i as i32, j as i32);
        let row = |d: i32| cat(k(i + d, j - 1, &self.p), k(i + d, j, &self.p), k(i + d, j + 1, &self.p), k(i + d, j + 2, &self.p), v);
        let p = cat(row(-1), row(0), row(1), row(2), u);
        let nn = |i: i32, j: i32| k(i, j, &self.n);
        let n = mix(mix(nn(i, j), nn(i, j + 1), v), mix(nn(i + 1, j), nn(i + 1, j + 1), v), u).unit();
        (p, n)
    }
}

/// How one body feather is set.
#[derive(Clone, Copy, Debug)]
pub struct Set {
    pub len: f32,
    pub half: f32,
    /// Height of the root end over the skin, m.
    pub bed: f32,
    /// Rise for each metre along the feather.
    pub lift: f32,
    pub yaw: f32,
    pub roll: f32,
    /// Fall of the edges, as a share of the half width.
    pub camber: f32,
    /// How readily the shaft follows the lie of the coat, 0 straight on, 1 at once.
    pub follow: f32,
    /// Extra rise of the tip: + stands off (loose, fluffed), - presses in.
    pub tip: f32,
}
/// Walks from the root along the flow of the coat and spreads the vane on the skin to both sides.
pub fn lay(skin: &dyn Skin, root: V, s: &Set) -> Sheet {
    let na = 7;
    let ds = s.len * LONG / (na - 1) as f32;
    let (mut q, mut n) = skin.settle(root);
    let tan = |f: V, n: V| { let t = f - n * f.dot(n); if t.len() < 1e-6 { basis(n).0 } else { t.unit() } };
    let mut d = tan(skin.flow(q), n);
    let (sy, cy) = s.yaw.sin_cos();
    d = d * cy + n.cross(d) * sy;
    let mut sh = Sheet { p: Vec::with_capacity(na * NY), n: Vec::with_capacity(na * NY), na };
    for i in 0..na {
        let along = i as f32 * ds;
        let side = n.cross(d); // left of the way it points, seen from outside
        let h0 = s.bed + along * s.lift + s.tip * s.len * (i as f32 / (na - 1) as f32).powi(3);
        for j in 0..NY {
            let y = j as f32 / (NY - 1) as f32 * 2.0 - 1.0;
            let (p, m) = if j == NY / 2 { (q, n) } else { skin.settle(q + side * (y * s.half)) };
            let h = (h0 + s.roll * y * s.half - s.camber * y * y * s.half).max(0.2 * s.bed);
            sh.p.push(p + m * h);
            sh.n.push((m - d * s.lift - side * (s.roll - 2.0 * s.camber * y)).unit());
        }
        let step = q + d * ds;
        let (q2, n2) = skin.settle(step);
        // keep the step's length: the skin may bend away
        q = q2; n = n2;
        d = tan(mix(tan(d, n), tan(skin.flow(q), n), s.follow), n);
    }
    sh
}
