#[derive(Clone)]
pub struct Map {
    pub n: usize,
    pub dx: f32,
    pub x0: f64,
    pub y0: f64,
    pub v: Vec<f32>,
}
impl Map {
    pub fn new(n: usize, dx: f32, x0: f64, y0: f64, v: Vec<f32>) -> Map {
        assert_eq!(v.len(), n * n);
        Map { n, dx, x0, y0, v }
    }
    pub fn like(&self, v: Vec<f32>) -> Map {
        Map::new(self.n, self.dx, self.x0, self.y0, v)
    }
    pub fn at(&self, x: f64, y: f64) -> f32 {
        let n = self.n;
        let q = |t: f64| (t as f32 / self.dx - 0.5).clamp(0.0, n as f32 - 1.001);
        let (a, b) = (q(x - self.x0), q(y - self.y0));
        let (i, j) = (a as usize, b as usize);
        let (p, r) = (a - i as f32, b - j as f32);
        let o = j * n + i;
        (self.v[o] * (1.0 - p) + self.v[o + 1] * p) * (1.0 - r) + (self.v[o + n] * (1.0 - p) + self.v[o + n + 1] * p) * r
    }
    pub fn xy(&self, k: usize) -> (f64, f64) {
        (self.x0 + ((k % self.n) as f64 + 0.5) * self.dx as f64, self.y0 + ((k / self.n) as f64 + 0.5) * self.dx as f64)
    }
    pub fn holds(&self, x: f64, y: f64, edge: f64) -> bool {
        let w = self.n as f64 * self.dx as f64;
        let e = edge * w;
        x > self.x0 + e && y > self.y0 + e && x < self.x0 + w - e && y < self.y0 + w - e
    }
    pub fn blur(&self, r: f32) -> Map {
        let k = (r / self.dx * 0.71).round() as usize;
        self.like(blur(&blur(&self.v, self.n, k), self.n, k))
    }
}
pub fn blur(v: &[f32], n: usize, k: usize) -> Vec<f32> {
    if k == 0 {
        return v.to_vec();
    }
    let k = k.min(n - 1);
    let w = (2 * k + 1) as f64;
    let mut a = vec![0f32; n * n];
    let mut b = vec![0f32; n * n];
    let line = |g: &dyn Fn(usize) -> f32, p: &mut dyn FnMut(usize, f32)| {
        let e = |i: i64| g(i.clamp(0, n as i64 - 1) as usize) as f64;
        let mut s: f64 = (-(k as i64)..=k as i64).map(&e).sum();
        for i in 0..n {
            p(i, (s / w) as f32);
            s += e(i as i64 + k as i64 + 1) - e(i as i64 - k as i64)
        }
    };
    for j in 0..n {
        line(&|i| v[j * n + i], &mut |i, x| a[j * n + i] = x)
    }
    for i in 0..n {
        line(&|j| a[j * n + i], &mut |j, x| b[j * n + i] = x)
    }
    b
}
