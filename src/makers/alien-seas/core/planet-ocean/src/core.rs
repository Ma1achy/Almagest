use std::sync::atomic::{AtomicUsize, Ordering};
pub type V3 = [f32; 3];
#[inline]
pub fn dot(a: V3, b: V3) -> f32 {
    a[0] * b[0] + a[1] * b[1] + a[2] * b[2]
}
#[inline]
pub fn add(a: V3, b: V3, k: f32) -> V3 {
    [a[0] + k * b[0], a[1] + k * b[1], a[2] + k * b[2]]
}
#[inline]
pub fn mul(a: V3, k: f32) -> V3 {
    [a[0] * k, a[1] * k, a[2] * k]
}
#[inline]
pub fn had(a: V3, b: V3) -> V3 {
    [a[0] * b[0], a[1] * b[1], a[2] * b[2]]
}
#[inline]
pub fn unit(a: V3) -> V3 {
    mul(a, 1.0 / dot(a, a).sqrt().max(1e-20))
}
#[inline]
pub fn cross(a: V3, b: V3) -> V3 {
    [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]
}
#[inline]
pub fn mix(a: f32, b: f32, t: f32) -> f32 {
    a + (b - a) * t
}
#[inline]
pub fn mix3(a: V3, b: V3, t: f32) -> V3 {
    [mix(a[0], b[0], t), mix(a[1], b[1], t), mix(a[2], b[2], t)]
}
#[inline]
pub fn sat(x: f32) -> f32 {
    x.clamp(0.0, 1.0)
}
#[inline]
pub fn smooth(a: f32, b: f32, x: f32) -> f32 {
    let t = ((x - a) / (b - a)).clamp(0.0, 1.0);
    t * t * (3.0 - 2.0 * t)
}
pub fn lum(c: V3) -> f32 {
    0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2]
}
pub fn threads() -> usize {
    std::thread::available_parallelism().map(|x| x.get()).unwrap_or(4)
}
pub fn par<T: Send, F: Fn(usize, &mut [T]) + Sync>(data: &mut [T], size: usize, f: F) {
    if cfg!(target_arch = "wasm32") {
        for (i, d) in data.chunks_mut(size).enumerate() {
            f(i, d);
        }
        return;
    }
    let n = data.len().div_ceil(size);
    let next = AtomicUsize::new(0);
    let len = data.len();
    let p = data.as_mut_ptr() as usize;
    std::thread::scope(|s| {
        for _ in 0..threads().min(n) {
            s.spawn(|| loop {
                let i = next.fetch_add(1, Ordering::Relaxed);
                if i >= n {
                    break;
                }
                let a = i * size;
                let b = (a + size).min(len);
                f(i, unsafe { std::slice::from_raw_parts_mut((p as *mut T).add(a), b - a) });
            });
        }
    });
}
#[derive(Clone)]
pub struct Page<const C: usize> {
    pub n: usize,
    pub cx: f32,
    pub cy: f32,
    pub half: f32,
    pub d: Vec<[f32; C]>,
}
impl<const C: usize> Page<C> {
    pub fn new(n: usize, cx: f32, cy: f32, half: f32) -> Self {
        Page { n, cx, cy, half, d: vec![[0.0; C]; n * n] }
    }
    pub fn texel(&self) -> f32 {
        2.0 * self.half / self.n as f32
    }
    pub fn place(&self, i: usize, j: usize) -> (f32, f32) {
        let t = self.texel();
        (self.cx - self.half + (i as f32 + 0.5) * t, self.cy - self.half + (j as f32 + 0.5) * t)
    }
    #[inline]
    pub fn edge(&self, x: f32, y: f32) -> f32 {
        (x - self.cx).abs().max((y - self.cy).abs()) / self.half
    }
    #[inline]
    pub fn read(&self, x: f32, y: f32) -> [f32; C] {
        let k = self.n as f32 / (2.0 * self.half);
        let m = self.n as f32 - 1.001;
        let px = ((x - self.cx + self.half) * k - 0.5).clamp(0.0, m);
        let py = ((y - self.cy + self.half) * k - 0.5).clamp(0.0, m);
        let (i, j) = (px as usize, py as usize);
        let (p, q) = (px - i as f32, py - j as f32);
        let o = j * self.n + i;
        let (a, b, c, d) = (&self.d[o], &self.d[o + 1], &self.d[o + self.n], &self.d[o + self.n + 1]);
        let mut r = [0.0; C];
        for z in 0..C {
            r[z] = (a[z] * (1.0 - p) + b[z] * p) * (1.0 - q) + (c[z] * (1.0 - p) + d[z] * p) * q;
        }
        r
    }
    pub fn soft(&self, x: f32, y: f32) -> [f32; C] {
        let k = self.n as f32 / (2.0 * self.half);
        let m = self.n as f32 - 3.001;
        let px = ((x - self.cx + self.half) * k - 0.5).clamp(1.0, m);
        let py = ((y - self.cy + self.half) * k - 0.5).clamp(1.0, m);
        let (i, j) = (px as usize, py as usize);
        let w = |t: f32| {
            let u = 1.0 - t;
            [
                u * u * u / 6.0,
                (3.0 * t * t * t - 6.0 * t * t + 4.0) / 6.0,
                (3.0 * u * u * u - 6.0 * u * u + 4.0) / 6.0,
                t * t * t / 6.0,
            ]
        };
        let (wx, wy) = (w(px - i as f32), w(py - j as f32));
        let mut r = [0.0; C];
        for b in 0..4 {
            for a in 0..4 {
                let q = &self.d[(j + b - 1) * self.n + i + a - 1];
                let g = wx[a] * wy[b];
                for z in 0..C {
                    r[z] += g * q[z];
                }
            }
        }
        r
    }
}
