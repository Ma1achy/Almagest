//! numpy's default_rng: its seed sequence and PCG64 (XSL-RR), so that the old program's arcs come out as they were.
pub struct Rng { state: u128, inc: u128 }
const MUL: u128 = 0x2360ed051fc65da44385df649fccf645;
impl Rng {
    pub fn new(entropy: &[u64]) -> Rng {
        // Each whole number is one word of 32 bits, or two where it needs them; none is a single 0.
        let mut e: Vec<u32> = vec![]; for v in entropy { let mut v = *v; loop { e.push(v as u32); v >>= 32; if v == 0 { break; } } }
        let mut hc = 0x43b0d7e5u32; let mut hashmix = |v: u32| { let mut v = v ^ hc; hc = hc.wrapping_mul(0x931e8875); v = v.wrapping_mul(hc); v ^ (v >> 16) }; let mix = |x: u32, y: u32| { let r = 0xca01f9ddu32.wrapping_mul(x).wrapping_sub(0x4973f715u32.wrapping_mul(y)); r ^ (r >> 16) };
        let mut pool = [0u32; 4]; for i in 0..4 { pool[i] = hashmix(if i < e.len() { e[i] } else { 0 }); } for s in 0..4 { for d in 0..4 { if s != d { pool[d] = mix(pool[d], hashmix(pool[s])); } } } for s in 4..e.len() { for d in 0..4 { pool[d] = mix(pool[d], hashmix(e[s])); } }
        let mut hc = 0x8b51f9ddu32; let mut w = [0u32; 8]; for i in 0..8 { let mut v = pool[i % 4] ^ hc; hc = hc.wrapping_mul(0x58f38ded); v = v.wrapping_mul(hc); w[i] = v ^ (v >> 16); } let q = |i: usize| w[2 * i] as u128 | (w[2 * i + 1] as u128) << 32;
        let seed = q(0) << 64 | q(1); let seq = q(2) << 64 | q(3); let inc = seq << 1 | 1; let mut r = Rng { state: 0, inc }; r.step(); r.state = r.state.wrapping_add(seed); r.step(); r
    }
    fn step(&mut self) { self.state = self.state.wrapping_mul(MUL).wrapping_add(self.inc); }
    fn next(&mut self) -> u64 { self.step(); let s = self.state; (((s >> 64) as u64) ^ (s as u64)).rotate_right((s >> 122) as u32) }
    pub fn random(&mut self) -> f64 { (self.next() >> 11) as f64 / 9007199254740992.0 }
    pub fn uniform(&mut self, a: f64, b: f64) -> f64 { a + (b - a) * self.random() }
}
