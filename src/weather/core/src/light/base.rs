//! Vectors, the four bands, random numbers, threads.
pub type V = [f32; 3];
/// Four bands: 429, 473, 561, 627 nm.
pub type B = [f32; 4];
pub const PI: f32 = std::f32::consts::PI;
pub const B0: B = [0.0; 4];
pub const B1: B = [1.0; 4];
#[inline(always)] pub fn dot(a: V, b: V) -> f32 { a[0] * b[0] + a[1] * b[1] + a[2] * b[2] }
#[inline(always)] pub fn mad(a: V, b: V, k: f32) -> V { [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k] }
#[inline(always)] pub fn sub(a: V, b: V) -> V { [a[0] - b[0], a[1] - b[1], a[2] - b[2]] }
#[inline(always)] pub fn mul(a: V, k: f32) -> V { [a[0] * k, a[1] * k, a[2] * k] }
#[inline(always)] pub fn unit(a: V) -> V { mul(a, 1.0 / dot(a, a).sqrt()) }
#[inline(always)] pub fn cross(a: V, b: V) -> V { [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]] }
/// Two directions square to d.
#[inline(always)] pub fn around(d: V) -> (V, V) { let s = if d[2] >= 0.0 { 1.0 } else { -1.0 }; let a = -1.0 / (s + d[2]); let b = d[0] * d[1] * a; ([1.0 + s * d[0] * d[0] * a, s * b, -s * d[0]], [b, s + d[1] * d[1] * a, -d[1]]) }
#[inline(always)] pub fn turn(d: V, c: f32, phi: f32) -> V { let (u, v) = around(d); let s = (1.0 - c * c).max(0.0).sqrt(); let (sp, cp) = phi.sin_cos(); unit([d[0] * c + s * (u[0] * cp + v[0] * sp), d[1] * c + s * (u[1] * cp + v[1] * sp), d[2] * c + s * (u[2] * cp + v[2] * sp)]) }
#[inline(always)] pub fn smooth(a: f32, b: f32, x: f32) -> f32 { let t = ((x - a) / (b - a)).clamp(0.0, 1.0); t * t * (3.0 - 2.0 * t) }
#[inline(always)] pub fn mix(a: f32, b: f32, t: f32) -> f32 { a + (b - a) * t }

#[inline(always)] pub fn bmap(f: impl Fn(usize) -> f32) -> B { [f(0), f(1), f(2), f(3)] }
#[inline(always)] pub fn badd(a: &mut B, b: B, k: f32) { for i in 0..4 { a[i] += b[i] * k } }
#[inline(always)] pub fn bmul(a: B, b: B) -> B { bmap(|i| a[i] * b[i]) }
#[inline(always)] pub fn bk(a: B, k: f32) -> B { bmap(|i| a[i] * k) }
#[inline(always)] pub fn bmean(a: B) -> f32 { 0.25 * (a[0] + a[1] + a[2] + a[3]) }
#[inline(always)] pub fn bmax(a: B) -> f32 { a[0].max(a[1]).max(a[2]).max(a[3]) }
#[inline(always)] pub fn blerp(a: B, b: B, t: f32) -> B { bmap(|i| a[i] + (b[i] - a[i]) * t) }
/// exp by a short series: relative error under 3e-7.
#[inline(always)] pub fn ex(x: f32) -> f32 { let x = x.clamp(-87.0, 87.0); let n = (x * 1.442_695 + if x < 0.0 { -0.5 } else { 0.5 }) as i32; let r = x - n as f32 * 0.693_359_4 + n as f32 * 2.121_944_4e-4; (1.0 + r * (1.0 + r * (0.5 + r * (0.166_666_67 + r * (0.041_666_67 + r * (0.008_333_42 + r * 0.001_394)))))) * f32::from_bits(((n + 127) << 23) as u32) }
/// (1 - exp(-t)) / t, right down to t = 0.
#[inline(always)] pub fn mean_t(t: f32) -> f32 { if t < 0.01 { 1.0 - 0.5 * t + t * t / 6.0 } else { (1.0 - ex(-t)) / t } }

/// Small counter-based generator (PCG, public domain recurrence).
pub struct Rng(u64);
impl Rng {
    pub fn new(a: u64, b: u64) -> Rng { let mut r = Rng(a.wrapping_mul(0x9E37_79B9_7F4A_7C15) ^ b.wrapping_mul(0xD1B5_4A32_D192_ED03) ^ 0x2545_F491_4F6C_DD1D); r.next(); r.next(); r }
    #[inline(always)] pub fn next(&mut self) -> u32 { let o = self.0; self.0 = o.wrapping_mul(6364136223846793005).wrapping_add(1442695040888963407); let x = (((o >> 18) ^ o) >> 27) as u32; x.rotate_right((o >> 59) as u32) }
    /// 0 <= u < 1
    #[inline(always)] pub fn u(&mut self) -> f32 { (self.next() >> 8) as f32 * (1.0 / 16777216.0) }
    #[inline(always)] pub fn log(&mut self) -> f32 { -(1.0 - self.u()).ln() }
}
pub use crate::m::{par, threads};
/// Files by name, as they were given (`give`); in a browser there are no others.
static FILES: std::sync::Mutex<Vec<(String, Vec<u8>)>> = std::sync::Mutex::new(vec![]);
pub fn give(name: &str, bytes: Vec<u8>) { let mut f = FILES.lock().unwrap(); f.retain(|x| x.0 != name); f.push((name.into(), bytes)) }
pub fn given(name: &str) -> Option<Vec<u8>> { FILES.lock().unwrap().iter().find(|x| x.0 == name).map(|x| x.1.clone()) }
pub fn has(path: &str) -> bool { FILES.lock().unwrap().iter().any(|x| x.0 == path) || std::path::Path::new(path).exists() }
pub fn file(path: &str) -> Vec<u8> { if let Some(x) = FILES.lock().unwrap().iter().find(|x| x.0 == path) { return x.1.clone() } std::fs::read(path).unwrap_or_else(|e| panic!("{path}: {e}")) }
/// Fills a vector in rows of `row`, each row by one thread.
pub fn fill<T: Copy + Send + Sync>(v: &mut [T], row: usize, f: impl Fn(usize, &mut [T]) + Sync) { let n = v.len() / row; let cells: Vec<std::sync::Mutex<&mut [T]>> = v.chunks_mut(row).map(std::sync::Mutex::new).collect(); par(n, |i| f(i, &mut cells[i].lock().unwrap())) }
pub fn floats(path: &str) -> Vec<f32> { file(path).chunks_exact(4).map(|b| f32::from_le_bytes(b.try_into().unwrap())).collect() }
pub fn save(path: &str, w: usize, h: usize, d: &[f32]) { let mut b: Vec<u8> = Vec::with_capacity(8 + d.len() * 4); b.extend((w as u32).to_le_bytes()); b.extend((h as u32).to_le_bytes()); for x in d { b.extend(x.to_le_bytes()) } std::fs::write(path, b).unwrap() }
