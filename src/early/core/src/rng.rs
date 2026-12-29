//! The numbers of numpy's default_rng(seed).normal: SeedSequence, PCG64 (XSL-RR, 128 bits) and its ziggurat of 256 steps.
pub struct Rng { state: u128, inc: u128 }

fn seeds(seed: u64) -> [u64; 4] {
    // numpy/random/bit_generator.pyx: a pool of four words
    let mut entropy = vec![seed as u32];
    if seed >> 32 != 0 { entropy.push((seed >> 32) as u32); }
    let mut hc: u32 = 0x43b0d7e5;
    let mut hash = |mut v: u32| -> u32 { v ^= hc; hc = hc.wrapping_mul(0x931e8875); v = v.wrapping_mul(hc); v ^ (v >> 16) };
    let mix = |x: u32, y: u32| -> u32 { let r = x.wrapping_mul(0xca01f9dd).wrapping_sub(y.wrapping_mul(0x4973f715)); r ^ (r >> 16) };
    let mut pool = [0u32; 4];
    for i in 0..4 { pool[i] = hash(entropy.get(i).copied().unwrap_or(0)); }
    for s in 0..4 { for d in 0..4 { if s != d { pool[d] = mix(pool[d], hash(pool[s])); } } }
    let mut hb: u32 = 0x8b51f9dd;
    let mut words = [0u32; 8];
    for (i, w) in words.iter_mut().enumerate() { let mut v = pool[i % 4] ^ hb; hb = hb.wrapping_mul(0x58f38ded); v = v.wrapping_mul(hb); *w = v ^ (v >> 16); }
    [0, 1, 2, 3].map(|i| words[2 * i] as u64 | (words[2 * i + 1] as u64) << 32)
}
const MUL: u128 = 0x2360ed051fc65da44385df649fccf645;

impl Rng {
    pub fn new(seed: u64) -> Rng {
        let s = seeds(seed);
        let (start, seq) = ((s[0] as u128) << 64 | s[1] as u128, (s[2] as u128) << 64 | s[3] as u128);
        let inc = seq << 1 | 1;
        let mut r = Rng { state: 0, inc };
        r.turn(); r.state = r.state.wrapping_add(start); r.turn();
        r
    }
    fn turn(&mut self) { self.state = self.state.wrapping_mul(MUL).wrapping_add(self.inc); }
    pub fn next(&mut self) -> u64 {
        self.turn();
        let v = (self.state >> 64) as u64 ^ self.state as u64;
        v.rotate_right((self.state >> 122) as u32)
    }
    pub fn uniform(&mut self) -> f64 { (self.next() >> 11) as f64 / 9007199254740992.0 }
}

const R: f64 = 3.6541528853610087963519472518;
const V: f64 = 0.00492867323397465524494;
/// The steps of the ziggurat, worked out from its two numbers.
pub struct Steps { k: [u64; 256], w: [f64; 256], f: [f64; 256] }
impl Steps {
    pub fn new() -> Steps {
        let m = 4503599627370496.0; // 2^52
        let (mut k, mut w, mut f) = ([0u64; 256], [0f64; 256], [0f64; 256]);
        let (mut d, mut t) = (R, R);
        let q = V / (-0.5 * d * d).exp();
        k[0] = (d / q * m) as u64; k[1] = 0;
        w[0] = q / m; w[255] = d / m;
        f[0] = 1.0; f[255] = (-0.5 * d * d).exp();
        for i in (1..=254).rev() {
            d = (-2.0 * (V / d + (-0.5 * d * d).exp()).ln()).sqrt();
            k[i + 1] = (d / t * m) as u64; t = d;
            f[i] = (-0.5 * d * d).exp(); w[i] = d / m;
        }
        Steps { k, w, f }
    }
    pub fn normal(&self, g: &mut Rng) -> f64 {
        loop {
            let mut r = g.next();
            let i = (r & 0xff) as usize;
            r >>= 8;
            let minus = r & 1 == 1;
            let a = r >> 1 & 0x000fffffffffffff;
            let mut x = a as f64 * self.w[i];
            if minus { x = -x; }
            if a < self.k[i] { return x; }
            if i == 0 {
                loop {
                    let x = -(1.0 / R) * (-g.uniform()).ln_1p();
                    let y = -(-g.uniform()).ln_1p();
                    if y + y > x * x { return if a >> 8 & 1 == 1 { -(R + x) } else { R + x }; }
                }
            } else if (self.f[i - 1] - self.f[i]) * g.uniform() + self.f[i] < (-0.5 * x * x).exp() { return x; }
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn numpys_own_numbers() {
        let mut g = Rng::new(7);
        assert_eq!([g.next(), g.next(), g.next()], [11530976094092348043, 16550673365885938325, 14308875409591826786]);
        let (s, mut g) = (Steps::new(), Rng::new(7));
        let a: Vec<f64> = (0..400000).map(|_| s.normal(&mut g)).collect();
        for (x, y) in a.iter().zip([0.00123015, 0.29874554, -0.27413786, -0.89059184]) { assert!((x - y).abs() < 1e-8); }
        // the last one agrees only if every one before took as many draws
        assert!((a[399999] + 0.4879730919087396).abs() < 1e-12);
        assert!((a.iter().sum::<f64>() - 214.74227695917074).abs() < 1e-6);
    }
}
